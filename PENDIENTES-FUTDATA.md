# FutData: pendientes y reparto del trabajo

Estado a 2 de diciembre de 2026. Sale de `PRESENTACION-TECNICA.md` (sección 9.6), que es la fuente de verdad.

## 1. Cómo quedó el reparto

- **Omar:** todo lo que toca **n8n**, más documentos, horario, reenvío del enlace, avisos dentro de la app y el documento técnico.
- **Felipe:** inscripción pública, respaldo, pagos, asistencia, deuda técnica y limpieza de Torneos.
- Los dos pueden hacer backend y frontend. **Solo Omar hace n8n.**
- **Juan Sebastián:** conserva la colección Postman (HU-057).
- **Torneos:** descartado. El sistema ya no gestiona torneos. Solo se conserva el tipo de cobro `TORNEO` (inscripción a un torneo).

## 2. Ya resuelto (no hay que hacerlo)

- La plantilla `BIENVENIDA_ACUDIENTE` está publicada en n8n Cloud y verificada de punta a punta: 16 pruebas en verde el 30 de noviembre, e inscripción real con `correoEnviado: true`, correo recibido, contraseña creada y 2FA.
- El documento técnico ya refleja la plantilla, el descarte de torneos y este reparto. El commit está en la rama `feature/plantilla-bienvenida-acudiente`.

## 3. Para cerrar ya

| Qué | Quién |
|---|---|
| Hacer `git push` de la rama y fusionar el PR de la plantilla de bienvenida a `develop` | Omar |
| Reemplazar la copia del documento en el Project de claude.ai (la que está allí es del 6 de noviembre) | Omar |
| Corregir el responsable del bloque 4C en la sección 9.1 (dice "Por confirmar"; en la 9.2 figura Felipe) | Omar |

## 4. Tareas de Omar

| # | Tarea | Tipo |
|---|---|---|
| O1 | Confirmar o reactivar el cron de cobros (`POST /api/pagos/generar-ciclos`) y limpiar los datos de prueba, incluidos el jugador y el acudiente de la prueba de bienvenida | n8n |
| O2 | n8n Cloud con *Header Auth* devuelve `403` sin token y `N8nClient` solo reconoce `401`. Un `datos` que no es objeto da `500` en vez de `400` | n8n + backend |
| O3 | Horario: `PUT /api/horario-semana/extras` con el aviso `MODIFICADO` y su plantilla. Que el aviso llegue solo al grupo de la sesión. Sacar el envío del aviso de la petición (hoy puede tardar hasta 5 s por bloque) | backend + frontend + n8n |
| O4 | Documentos: reemplazar o corregir un documento APROBADO. Vencimientos con aviso (evento nuevo de n8n). Índice único en una migración nueva (013) | backend + frontend + n8n |
| O5 | Reenvío del enlace para crear la contraseña del acudiente (hoy solo existe para entrenadores) | backend + frontend |
| O6 | Avisos dentro de la app: endpoint que guarde y liste los avisos, campana, pantallas "Notificaciones" del acudiente y "Avisos" del tesorero. Luego activar la clave `avisos` | backend + frontend |
| O7 | Documento técnico: las tres tareas de la sección 3 | documento |

## 5. Tareas de Felipe

| # | Tarea | Tipo |
|---|---|---|
| F1 | Inscripción pública (`/inscripcion`): endpoint público con límite por IP, verificación y revisión del administrador, y su pantalla. Luego activar `inscripcionpublica` | backend + frontend |
| F2 | Limpieza de Torneos: quitar las pantallas de gestión de torneos del administrador y del entrenador y la clave `torneos` de `VITE_API_MODULOS` y `menus.js`. Revisar si `inscripcion_torneo` sigue haciendo falta | frontend + backend |
| F3 | Respaldo del administrador: definir qué se respalda y cómo se dispara desde la app, con su endpoint y su prueba. Luego activar `respaldo` | backend + frontend |
| F4 | Pagos: confirmar el monto de la mensualidad con el club. Decidir si se excluyen los inactivos de las mensualidades. Migrar `PagoDAOImpl` de `deportista.id_categoria` y `estado_inscripcion` a la categoría calculada. Confirmar o hacer la prueba de punta a punta con Wompi sandbox | backend |
| F5 | Asistencia: historial por deportista, reportes, vista del acudiente y auditoría | backend + frontend |
| F6 | `ReglasDeportista.validar` lanza `NullPointerException` si `tipoDocumento` es nulo (puede afectar a `POST /api/deportistas`) | backend |
| F7 | Despliegue del bloque 5: revisar en los logs de Render que llegue `CF-Connecting-IP` y confirmar los ajustes de Supabase Auth (enlace de 1 hora y política de contraseña) | Render y Supabase |
| F8 | Verificar de dónde salen los datos de los reportes y del dashboard (la sección 9.0 los marca conectados, pero la §8 no lista endpoints) | frontend + backend |

## 6. Para cualquiera de los dos

- Crear en la base a los entrenadores de las 30 franjas (David Mesa, Nicolás, Jhon Cardona, Giovanny y Jhon Ramírez) y asignarles su franja con `PUT`. Son datos, no código.

## 7. Decisiones abiertas

| Decisión | Quién | Dónde afecta |
|---|---|---|
| ¿La tabla `inscripcion_torneo` sigue haciendo falta? Si no, se borra con una migración nueva. El tipo de cobro `TORNEO` se queda | Felipe | F2 |
| Monto de la mensualidad: sin él no se generan cobros | Felipe, con el club | F4 |
| ¿Se excluyen los deportistas inactivos de las mensualidades? Un deportista con la inscripción pendiente queda activo, así que seguiría recibiendo el cobro | Felipe | F4 |
| ¿El cron de cobros está encendido? ¿Desde cuándo? ¿Qué datos de prueba quedan en la base? | Omar | O1 |
| ¿Quién es el responsable real del bloque 4C? | Omar | O7 |

## 8. Fuera de alcance por ahora

- **Límites de uso en memoria** (se pierden al reiniciar y no se comparten entre instancias): solo importan si se pasa de una instancia en Render.
- **Torneos:** descartado.
- **Colección Postman:** sigue con Juan Sebastián.

## 9. Dónde está cada cosa

- Documento técnico: `docs/PRESENTACION-TECNICA.md`. El reparto está en la sección 9.6 y las decisiones de hoy en el registro de cambios (sección 11).
- Contrato del webhook de n8n: `docs/info-sprints/sprint-2/contrato-webhook-notificaciones.md`.
- Flujo de n8n Cloud: `n8n/workflows/futdata-notificaciones_cloud.json`.
