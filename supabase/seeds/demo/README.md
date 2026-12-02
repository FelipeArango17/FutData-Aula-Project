# Demo de FutData: limpiar la base y sembrar un club ficticio

Este script deja la base lista para grabar el video: borra los datos de prueba y crea un club "en uso" con jugadores ficticios, acudientes, cobros, documentos y asistencia. **No es una migración y no se sube al repositorio con datos reales** (la carpeta `salida/` y `node_modules/` ya están en su `.gitignore`).

## Qué borra y qué conserva

| Se borra | Se conserva |
| --- | --- |
| Deportistas, acudientes, entrenadores, vínculos | Cuentas de **administrador** (para que puedas entrar) |
| Pagos, documentos, asistencia, entrenamientos, excepciones de horario | Categorías, roles y la tabla de franjas del club (las franjas pasan a tener entrenador) |
| Todas las cuentas que no son administrador (en `usuario` y en Supabase Auth) | El esquema y las migraciones |
| Archivos de los buckets `documentos`, `fotos` y `comprobantes` | |
| Auditoría | |

El consecutivo de comprobantes vuelve a `FD-AAAA-000001`.

## Qué crea

- **43 jugadores** ficticios en las 9 categorías, todos con acudiente (30 familias; dos familias con papá y mamá).
- **38 cuentas** con login: 1 tesorero, 5 entrenadores (uno por Sub-11 a Sub-16; Ricardo lleva Sub-13 y Sub-14) y 32 acudientes. Todas con la misma contraseña (`DEMO_PASSWORD`).
- **Correos con alias** de tu Gmail: `omartama1213+tesorero@…`, `+entrenador`, `+entrenador2` a `+entrenador5`, `+acudiente01` a `+acudiente32`. Todo (2FA y avisos) llega a tu buzón. El archivo `salida/CUENTAS-DEMO.md` lista quién es quién.
- **Cobros de 6 meses** (mensualidad de $70.000, inscripción y uniforme): recaudo por mes, cartera vencida de varios jugadores y cobros por vencer, para que el dashboard y los reportes tengan cifras.
- **165 documentos** con PDF de ejemplo reales en Storage: la mayoría aprobados, 7 pendientes de revisar y 2 rechazados.
- **3 semanas de asistencia** (presentes, ausentes y justificados). Hoy y los días futuros quedan **sin registrar**, para pasar lista en vivo.
- Una **cancelación** pasada (Sub-12, "Lluvia") y un **entrenamiento extra** el próximo sábado (Sub-16).

### Preparado para grabar los clips

- **Familia Montoya** (`+acudiente01`): Samuel (Sub-14) tiene 3 de 4 documentos y le falta la autorización de habeas data (C07: subirla en vivo). Su mensualidad de este mes vence en 3 días (C14: pagar con Wompi). Tomás (Semillero) tiene una mensualidad vencida de octubre.
- **Juan José Restrepo** (`+acudiente02`, Sub-13): su documento de identidad está pendiente para rechazarlo con comentario en vivo (C08 y C09).
- **Luciano y Thomas**: ingresaron hace 3 días (inscripción pendiente, con cobros por pagar).
- **Entrenador `+entrenador`** (Sub-13 y Sub-14): sesiones de hoy sin lista, para C11 y C13.

## Cómo correrlo (en tu PC, con Node 20 o superior)

1. En esta carpeta: `npm install`.
2. Define las variables de entorno (PowerShell):

```powershell
$env:DATABASE_URL = "postgresql://postgres.<ref>:<clave>@aws-0-<region>.pooler.supabase.com:5432/postgres"
$env:SUPABASE_URL = "https://<ref>.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY = "<la llave service_role>"
$env:DEMO_PASSWORD = "<contraseña para todas las cuentas demo>"
```

   - `DATABASE_URL` es la misma conexión de la variable `DB_URL` del backend, pero en formato `postgresql://` (sin `jdbc:`) y con usuario y clave dentro. Usa la cadena del pooler (modo sesión): la directa de Supabase puede ser solo IPv6.
   - `DEMO_PASSWORD`: de 8 a 72 caracteres, con una letra y un número.
   - Opcionales: `DEMO_CORREO_BASE` (por defecto `omartama1213@gmail.com`) y `DEMO_MENSUALIDAD` (por defecto `70000`).
3. **Simulacro** (no cambia nada; muestra qué hay hoy, qué administradores se conservan y qué se crearía):

```powershell
node demo-seed.mjs
```

4. **Ejecutar** (pide escribir `BORRAR`):

```powershell
node demo-seed.mjs --ejecutar
```

El script es repetible: si algo falla o quieres dejar la demo como nueva, vuelve a correrlo. Las fechas son relativas al día en que lo corras.

## Antes y después de correrlo

- **Cron de cobros de n8n:** déjalo apagado mientras grabas. Si lo enciendes, mandará `RECORDATORIO_PAGO` a todos los acudientes (todos llegan a tu buzón).
- **Monto de la mensualidad:** si el backend de Render tiene `FUTDATA_MENSUALIDAD_MONTO` con otro valor, los cobros que genere a futuro saldrán con ese valor. El seed usa 70.000 (`DEMO_MENSUALIDAD`).
- **Gmail y los alias con `+`:** prueba un login con una cuenta demo antes de grabar, para confirmar que el 2FA llega. Los filtros de Gmail por destinatario (`to:omartama1213+acudiente01@gmail.com`) ayudan a ver cada buzón por separado.
- **Fotos de los jugadores:** no se crean (los buckets solo aceptan JPG y PNG). Las pantallas muestran lo que muestren sin foto.
- **Entrenadores ficticios:** los nombres no son los del club (Párvulos, Cachorros y Semillero siguen "por turnos").

## Prueba hecha

El script se probó contra un PostgreSQL local con las migraciones 001 a 012 aplicadas: se corrió varias veces seguidas (con fechas distintas) sin violar ninguna restricción, y la limpieza conservó al administrador. **No se ha corrido contra tu Supabase real**: ese primer paso es el simulacro.
