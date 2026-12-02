-- Datos de DEMOSTRACIÓN para el rol ACUDIENTE. NO es una migración: se corre a mano, una sola vez por base, en el
-- editor SQL de Supabase (primero en el proyecto de PRUEBA, y en el real solo con backup y después de probar).
--
-- Qué hace: enlaza una cuenta ACUDIENTE que YA existe (usuario + usuario_rol, creada desde "Usuarios y roles" o
-- desde Supabase Auth) con 2 jugadores ficticios, para que "Mis jugadores" y "mis-pagos" no salgan vacíos mientras
-- no exista la inscripción única (bloque 2B). Crea, si no existen:
--   1. la fila de acudiente con id_usuario (la cadena que lee el backend: usuario -> acudiente -> acudiente_deportista);
--   2. 2 deportistas ficticios (ids fijos, apellido "Ríos Demo");
--   3. los vínculos con su parentesco.
-- Es idempotente: se puede correr dos veces sin duplicar nada.
--
-- ANTES DE CORRERLO: cambia v_correo por el correo EXACTO de la cuenta. No guardes ese cambio en el repositorio.
--
-- Cuidado con los cobros: los deportistas quedan activos, con fecha_registro de hoy y sin documentos aprobados
-- (inscripción PENDIENTE). Si después se llama a POST /api/pagos/generar-ciclos, el backend les crea la mensualidad,
-- la inscripción y el uniforme: sirve para ensayar el pago con Wompi, pero esos cobros quedan en la base.
--
-- Para quitar los datos de demostración (cobros incluidos), ver el final del archivo.

do $$
declare
    v_correo     constant text := 'CAMBIAR_POR_EL_CORREO_DE_LA_CUENTA';
    v_usuario    uuid;
    v_nombre     text;
    v_apellido   text;
    v_acudiente  uuid;
begin
    select u.id_usuario, u.nombre, u.apellido
      into v_usuario, v_nombre, v_apellido
      from public.usuario u
     where lower(u.correo) = lower(v_correo);

    if v_usuario is null then
        raise exception 'No existe un usuario con el correo %. Crea primero la cuenta (Usuarios y roles) y revisa v_correo.', v_correo;
    end if;

    if not exists (
        select 1
          from public.usuario_rol ur
          join public.rol r on r.id_rol = ur.id_rol
         where ur.id_usuario = v_usuario and r.nombre = 'ACUDIENTE'
    ) then
        raise exception 'El usuario % no tiene el rol ACUDIENTE.', v_correo;
    end if;

    -- 1. Fila de acudiente enlazada a la cuenta (id_usuario es único: una cuenta, un acudiente).
    select a.id_acudiente into v_acudiente from public.acudiente a where a.id_usuario = v_usuario;
    if v_acudiente is null then
        insert into public.acudiente (nombre, apellido, tipo_documento, documento_identidad, fecha_nacimiento, correo, id_usuario)
        values (v_nombre, v_apellido, 'CC', 'DEMO-ACU-' || substr(v_usuario::text, 1, 8), date '1985-01-01', v_correo, v_usuario)
        returning id_acudiente into v_acudiente;
    end if;

    -- 2. Deportistas ficticios (ids fijos para poder repetir el script). La categoría se calcula al leer desde la
    -- fecha de nacimiento: 2018 -> 8 años y 2012 -> 14 años (dentro del rango 4 a 16 del club).
    insert into public.deportista (id_deportista, nombre, apellido, tipo_documento, documento_identidad, fecha_nacimiento, posicion)
    values
        ('00000000-0000-4000-8000-00000000d001', 'Mateo',    'Ríos Demo', 'RC', 'DEMO-DEP-0001', date '2018-03-03', 'Delantero'),
        ('00000000-0000-4000-8000-00000000d002', 'Valentina', 'Ríos Demo', 'TI', 'DEMO-DEP-0002', date '2012-08-15', 'Portera')
    on conflict do nothing;

    -- 3. Vínculos con su parentesco (Madre, Padre, Abuelo, Abuela, Tia, Tio u Otro; sin tildes).
    insert into public.acudiente_deportista (id_acudiente, id_deportista, parentesco)
    values
        (v_acudiente, '00000000-0000-4000-8000-00000000d001', 'Otro'),
        (v_acudiente, '00000000-0000-4000-8000-00000000d002', 'Otro')
    on conflict (id_acudiente, id_deportista) do update set parentesco = excluded.parentesco;
end
$$;

-- Comprobación: debe mostrar los 2 jugadores de demostración con el correo de la cuenta.
select u.correo, d.nombre, d.apellido, d.fecha_nacimiento, ad.parentesco
  from public.acudiente_deportista ad
  join public.acudiente a on a.id_acudiente = ad.id_acudiente
  join public.usuario u on u.id_usuario = a.id_usuario
  join public.deportista d on d.id_deportista = ad.id_deportista
 where d.id_deportista in ('00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000d002')
 order by d.nombre;

-- ---------------------------------------------------------------------------------------------------------
-- LIMPIEZA (quitar los datos de demostración). Descomenta y corre en este orden. Si ya se generaron cobros para
-- estos deportistas, hay que borrarlos primero. Pueden existir filas relacionadas con esos cobros (auditoría,
-- notificaciones): si un delete falla por una llave foránea, el mensaje dice qué tabla las tiene.
-- ---------------------------------------------------------------------------------------------------------
-- delete from public.pago where id_deportista in ('00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000d002');
-- delete from public.acudiente_deportista where id_deportista in ('00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000d002');
-- delete from public.deportista where id_deportista in ('00000000-0000-4000-8000-00000000d001', '00000000-0000-4000-8000-00000000d002');
-- delete from public.acudiente where documento_identidad like 'DEMO-ACU-%';
