#!/usr/bin/env node
// Demo de FutData: limpia la base y la vuelve a sembrar con un club ficticio "en uso".
//
//   node demo-seed.mjs             -> simulacro: muestra qué borraría y qué crearía; no cambia nada
//   node demo-seed.mjs --ejecutar  -> borra y siembra (pide escribir BORRAR; --si salta la pregunta)
//
// Variables de entorno (ver README.md): DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, DEMO_PASSWORD.
// Opcionales: DEMO_CORREO_BASE (alias de Gmail), DEMO_MENSUALIDAD, DEMO_HOY (AAAA-MM-DD, para pruebas).
// DEMO_SIN_SUPABASE=1 es solo para probar contra un Postgres local sin Supabase (Auth y Storage simulados).

import { randomUUID } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import pg from 'pg'

const AQUI = dirname(fileURLToPath(import.meta.url))
const BUCKETS = ['documentos', 'fotos', process.env.SUPABASE_BUCKET_COMPROBANTES || 'comprobantes']
const DOCUMENTOS_OBLIGATORIOS = [
  ['DOCUMENTO_IDENTIDAD', 'documento-identidad.pdf', 'Documento de identidad'],
  ['CERTIFICADO_ESTUDIO', 'certificado-estudio.pdf', 'Certificado de estudio'],
  ['FORMULARIO_INSCRIPCION', 'formulario-inscripcion.pdf', 'Formulario de inscripcion'],
  ['AUTORIZACION_HABEAS_DATA', 'autorizacion-habeas-data.pdf', 'Autorizacion de habeas data'],
]

// ---------------------------------------------------------------------------------------------------------------
// Fechas (texto AAAA-MM-DD, sin zonas horarias)
// ---------------------------------------------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, '0')
const deFecha = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)) }
const aFecha = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
const sumarDias = (s, n) => { const d = deFecha(s); d.setUTCDate(d.getUTCDate() + n); return aFecha(d) }
const diaSemana = (s) => { const w = deFecha(s).getUTCDay(); return w === 0 ? 7 : w } // 1 = lunes ... 7 = domingo
const ultimoDia = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate()
const primerDiaMes = (s, delta = 0) => { const d = deFecha(s); return aFecha(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1))) }
const fechaEnMes = (inicioMes, dia) => { const [y, m] = inicioMes.split('-').map(Number); return `${y}-${pad(m)}-${pad(Math.min(dia, ultimoDia(y, m)))}` }
const restarMeses = (s, n) => {
  const [y, m, d] = s.split('-').map(Number)
  const i = y * 12 + (m - 1) - n
  const yy = Math.floor(i / 12), mm = (i % 12) + 1
  return `${yy}-${pad(mm)}-${pad(Math.min(d, ultimoDia(yy, mm)))}`
}
const fechaBogota = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' })
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
const nombreMes = (inicioMes) => `${MESES[Number(inicioMes.slice(5, 7)) - 1]} ${inicioMes.slice(0, 4)}`

function mulberry32(semilla) {
  let a = semilla
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Datos ficticios
// ---------------------------------------------------------------------------------------------------------------
// Franjas del club (las mismas de supabase/seeds/franjas_club.sql). Solo se cargan si la tabla está vacía.
const FRANJAS_CLUB = [
  ['Párvulos', 2, '08:30', '10:00', 'UVA El Paraíso', null], ['Párvulos', 6, '09:00', '10:00', 'Horizontes', null],
  ['Cachorros', 2, '07:30', '09:00', 'UVA El Paraíso', 'mañana'], ['Cachorros', 4, '07:30', '09:00', 'UVA El Paraíso', 'mañana'],
  ['Cachorros', 2, '16:30', '18:00', 'UVA El Paraíso', 'tarde'], ['Cachorros', 4, '16:30', '18:00', 'UVA El Paraíso', 'tarde'],
  ['Cachorros', 6, '08:30', '10:00', 'Horizontes', null],
  ['Semillero', 2, '07:30', '09:00', 'UVA El Paraíso', 'mañana'], ['Semillero', 4, '07:30', '09:00', 'UVA El Paraíso', 'mañana'],
  ['Semillero', 2, '16:30', '18:00', 'UVA El Paraíso', 'tarde'], ['Semillero', 4, '16:30', '18:00', 'UVA El Paraíso', 'tarde'],
  ['Semillero', 6, '08:30', '10:00', 'Horizontes', null],
  ['Sub-11', 2, '20:00', '21:00', 'Horizontes', null], ['Sub-11', 3, '19:00', '20:00', 'Horizontes', null], ['Sub-11', 4, '19:00', '20:00', 'Horizontes', null],
  ['Sub-12', 1, '19:00', '20:00', 'Horizontes', null], ['Sub-12', 4, '19:00', '20:00', 'Horizontes', null], ['Sub-12', 2, '18:00', '19:00', 'Horizontes', null],
  ['Sub-13', 1, '19:00', '20:00', 'Horizontes', null], ['Sub-13', 3, '19:00', '20:00', 'Horizontes', null], ['Sub-13', 5, '19:00', '20:00', 'Horizontes', null],
  ['Sub-14', 1, '18:00', '19:00', 'Horizontes', null], ['Sub-14', 3, '18:00', '19:00', 'Horizontes', null], ['Sub-14', 5, '18:00', '19:00', 'Horizontes', null],
  ['Sub-15', 1, '18:00', '19:00', 'Horizontes', null], ['Sub-15', 4, '18:00', '19:00', 'Horizontes', null], ['Sub-15', 2, '20:00', '21:00', 'Horizontes', null],
  ['Sub-16', 2, '16:30', '18:00', 'Horizontes', null], ['Sub-16', 4, '16:30', '18:00', 'Horizontes', null], ['Sub-16', 3, '18:00', '19:00', 'Horizontes', null],
]

// Entrenadores: uno por categoría de Sub-11 a Sub-16 (Ricardo lleva Sub-13 y Sub-14: es el entrenador "principal" de la demo).
const ENTRENADORES = [
  { clave: 'entrenador', alias: 'entrenador', nombre: 'Ricardo', apellido: 'Vélez Arango', categorias: ['Sub-13', 'Sub-14'] },
  { clave: 'entrenador2', alias: 'entrenador2', nombre: 'Esteban', apellido: 'Mejía Pineda', categorias: ['Sub-11'] },
  { clave: 'entrenador3', alias: 'entrenador3', nombre: 'Daniel', apellido: 'Cuartas Bedoya', categorias: ['Sub-12'] },
  { clave: 'entrenador4', alias: 'entrenador4', nombre: 'Gustavo', apellido: 'Ospina Duque', categorias: ['Sub-15'] },
  { clave: 'entrenador5', alias: 'entrenador5', nombre: 'Héctor', apellido: 'Palacio Rojas', categorias: ['Sub-16'] },
]
const TESORERO = { clave: 'tesorero', alias: 'tesorero', nombre: 'Paula', apellido: 'Henao Giraldo' }

// Familias (30). `ac` es el acudiente principal; `par` su parentesco. Los hijos están en JUGADORES.
const FAMILIAS = [
  ['Montoya Ríos', 'Marcela', 'Madre'], ['Restrepo Gil', 'Luz Adriana', 'Madre'], ['Zapata Mora', 'Diana', 'Madre'],
  ['Giraldo Pérez', 'Paola', 'Madre'], ['Ocampo Ruiz', 'Jorge', 'Padre'], ['Henao Arias', 'Natalia', 'Madre'],
  ['Villa Cano', 'Claudia', 'Madre'], ['Arias Soto', 'Viviana', 'Madre'], ['Londoño Vega', 'Fernando', 'Padre'],
  ['Bedoya Franco', 'Johana', 'Madre'], ['Uribe Tamayo', 'Sandra', 'Madre'], ['Quintero Lara', 'Mónica', 'Madre'],
  ['Salazar Cruz', 'Liliana', 'Madre'], ['Duque Peña', 'Oscar', 'Padre'], ['Marín Cortés', 'Katherine', 'Madre'],
  ['Osorio Rendón', 'Yuliana', 'Madre'], ['Cadavid Mejía', 'Gloria', 'Abuela'], ['Echeverri Toro', 'Carolina', 'Madre'],
  ['Gaviria Montes', 'Alexandra', 'Madre'], ['Isaza Builes', 'Beatriz', 'Madre'], ['Jaramillo Sierra', 'Rubén', 'Padre'],
  ['Lopera Cuesta', 'Leidy', 'Madre'], ['Múnera Pineda', 'Andrea', 'Madre'], ['Naranjo Gómez', 'Milena', 'Madre'],
  ['Patiño Correa', 'Wilson', 'Padre'], ['Roldán Acevedo', 'Lorena', 'Madre'], ['Tobón Agudelo', 'Yesica', 'Madre'],
  ['Valencia Henao', 'Patricia', 'Tia'], ['Yepes Ramírez', 'Julieth', 'Madre'], ['Betancur Osorio', 'Hernán', 'Abuelo'],
].map(([apellido, nombre, parentesco], i) => ({ n: i + 1, apellido, nombre, parentesco }))

// Segundo acudiente (el papá) de dos familias, para mostrar la relación muchos a muchos.
const SEGUNDOS = [{ familia: 1, nombre: 'Carlos', parentesco: 'Padre' }, { familia: 4, nombre: 'Mauricio', parentesco: 'Padre' }]

// [nombre, familia, categoría, posición]
const JUGADORES = [
  ['Samuel', 1, 'Sub-14', 'Mediocampista'], ['Tomás', 1, 'Semillero', 'Delantero'],
  ['Juan José', 2, 'Sub-13', 'Defensa'], ['Emmanuel', 3, 'Sub-13', 'Portero'],
  ['Mateo', 4, 'Sub-14', 'Delantero'], ['Isaac', 4, 'Cachorros', 'Mediocampista'],
  ['Santiago', 5, 'Sub-14', 'Defensa'], ['Andrés', 6, 'Sub-13', 'Mediocampista'], ['Simón', 6, 'Párvulos', 'Delantero'],
  ['Miguel Ángel', 7, 'Sub-13', 'Delantero'], ['Alejandro', 8, 'Sub-14', 'Defensa'],
  ['Thiago', 9, 'Sub-12', 'Delantero'], ['Dylan', 10, 'Sub-12', 'Mediocampista'], ['Joaquín', 10, 'Cachorros', 'Defensa'],
  ['Gabriel', 11, 'Sub-12', 'Portero'], ['Maximiliano', 12, 'Sub-12', 'Defensa'],
  ['Emilio', 13, 'Sub-12', 'Delantero'], ['Martín', 13, 'Semillero', 'Mediocampista'],
  ['Jerónimo', 14, 'Sub-11', 'Mediocampista'], ['Lucas', 15, 'Sub-11', 'Defensa'],
  ['Camilo', 16, 'Sub-11', 'Delantero'], ['Benjamín', 16, 'Párvulos', 'Mediocampista'],
  ['Sebastián', 17, 'Sub-11', 'Portero'], ['Daniel', 18, 'Sub-11', 'Mediocampista'], ['Iker', 18, 'Cachorros', 'Delantero'],
  ['Valentino', 19, 'Sub-15', 'Delantero'], ['Kevin', 20, 'Sub-15', 'Defensa'], ['Jacobo', 20, 'Sub-13', 'Mediocampista'],
  ['Brayan', 21, 'Sub-15', 'Mediocampista'], ['Johan', 22, 'Sub-15', 'Portero'], ['Matías', 22, 'Sub-14', 'Defensa'],
  ['Cristian', 23, 'Sub-16', 'Defensa'], ['Liam', 23, 'Semillero', 'Delantero'], ['Yeison', 24, 'Sub-16', 'Delantero'],
  ['Stiven', 25, 'Sub-16', 'Mediocampista'], ['Ángel', 25, 'Sub-14', 'Mediocampista'],
  ['Jhoan', 26, 'Sub-16', 'Portero'], ['Samir', 26, 'Sub-13', 'Defensa'],
  ['Dilan', 27, 'Semillero', 'Defensa'], ['Ian', 27, 'Cachorros', 'Mediocampista'],
  ['Luciano', 28, 'Semillero', 'Delantero'], ['Bastián', 29, 'Cachorros', 'Delantero'], ['Thomas', 30, 'Párvulos', 'Mediocampista'],
]

const EDADES = { Párvulos: [4, 5, 6], Cachorros: [7, 8], Semillero: [9, 10] }
const EPS = ['Sura', 'Sanitas', 'Nueva EPS', 'Salud Total', 'Coosalud']
const OBSERVACIONES_JUSTIFICADO = ['Cita médica', 'Examen en el colegio', 'Viaje familiar', 'Gripa']
const METODOS = [['EFECTIVO', 0.30], ['TRANSFERENCIA', 0.20], ['NEQUI', 0.22], ['TARJETA', 0.12], ['PSE', 0.10], ['BOTON_BANCOLOMBIA', 0.06]]
const METODOS_WOMPI = new Set(['NEQUI', 'TARJETA', 'PSE', 'QR', 'BOTON_BANCOLOMBIA', 'WOMPI_OTRO'])

// ---------------------------------------------------------------------------------------------------------------
// PDF mínimo (para que "ver documento" abra algo real). Solo ASCII.
// ---------------------------------------------------------------------------------------------------------------
function crearPdf(titulo, lineas) {
  const ascii = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7e]/g, '?').replace(/([()\\])/g, '\\$1')
  const texto = ['BT', '/F1 20 Tf', '72 760 Td', `(${ascii(titulo)}) Tj`, '/F1 12 Tf']
  for (const l of lineas) texto.push('0 -24 Td', `(${ascii(l)}) Tj`)
  texto.push('ET')
  const flujo = texto.join('\n')
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 5 0 R /Resources << /Font << /F1 4 0 R >> >> >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${flujo.length} >>\nstream\n${flujo}\nendstream`,
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = []
  objetos.forEach((o, i) => { offsets.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n` })
  const xref = pdf.length
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  for (const o of offsets) pdf += `${String(o).padStart(10, '0')} 00000 n \n`
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}

// ---------------------------------------------------------------------------------------------------------------
// Plan: todo lo que se va a crear, calculado en memoria (sin tocar la base). `uid(clave)` da el id de la cuenta.
// ---------------------------------------------------------------------------------------------------------------
function construirPlan({ hoy, correoBase, mensualidad, uid }) {
  const rnd = mulberry32(20261116)
  const entre = (a, b) => a + Math.floor(rnd() * (b - a + 1))
  const elegir = (arr) => arr[Math.floor(rnd() * arr.length)]
  const prob = (p) => rnd() < p
  const barajar = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]] } return a }
  const [local, dominio] = correoBase.toLowerCase().split('@')
  const correo = (alias) => `${local}+${alias}@${dominio}`
  const anioHoy = Number(hoy.slice(0, 4))
  const mesActual = primerDiaMes(hoy)
  const meses = [5, 4, 3, 2, 1, 0].map((k) => primerDiaMes(hoy, -k)) // 6 meses, el actual al final
  const PRIMER_MES = meses[0]

  // --- cuentas y personas
  const cuentas = [] // { clave, rol, nombre, apellido, correo }
  cuentas.push({ clave: TESORERO.clave, rol: 'TESORERO', nombre: TESORERO.nombre, apellido: TESORERO.apellido, correo: correo(TESORERO.alias) })
  for (const e of ENTRENADORES) cuentas.push({ clave: e.clave, rol: 'ENTRENADOR', nombre: e.nombre, apellido: e.apellido, correo: correo(e.alias) })

  const entrenadores = ENTRENADORES.map((e, i) => ({
    id: randomUUID(), clave: e.clave, nombre: e.nombre, apellido: e.apellido, tipo_documento: 'CC',
    documento: `97${String(i + 1).padStart(8, '0')}`, nacimiento: `${1980 + i * 2}-0${(i % 9) + 1}-1${i}`,
    telefono: `31155500${pad(i + 1)}`, correo: correo(e.alias), categorias: e.categorias,
  }))

  const acudientes = [] // { id, clave, nombre, apellido, parentesco, correo, telefono, documento, familia }
  let nAcu = 0
  const nuevoAcudiente = (familia, nombre, parentesco) => {
    nAcu += 1
    const clave = `acudiente${pad(nAcu)}`
    const a = {
      id: randomUUID(), clave, nombre, apellido: familia.apellido, parentesco, familia: familia.n, correo: correo(clave),
      telefono: `310555${String(nAcu).padStart(4, '0')}`, documento: `98${String(nAcu).padStart(8, '0')}`,
    }
    acudientes.push(a)
    cuentas.push({ clave, rol: 'ACUDIENTE', nombre, apellido: familia.apellido, correo: a.correo })
    return a
  }
  const principalDe = new Map()
  for (const f of FAMILIAS) principalDe.set(f.n, nuevoAcudiente(f, f.nombre, f.parentesco))
  const segundoDe = new Map()
  for (const s of SEGUNDOS) segundoDe.set(s.familia, nuevoAcudiente(FAMILIAS[s.familia - 1], s.nombre, s.parentesco))

  // --- deportistas
  const NUEVOS = new Set(['Thomas', 'Luciano']) // ingresaron hace 3 días: inscripción pendiente
  const contadorCategoria = {}
  const deportistas = JUGADORES.map(([nombre, familiaN, categoria, posicion], i) => {
    const familia = FAMILIAS[familiaN - 1]
    contadorCategoria[categoria] = (contadorCategoria[categoria] ?? 0) + 1
    const k = contadorCategoria[categoria]
    const edad = EDADES[categoria] ? EDADES[categoria][(k - 1) % EDADES[categoria].length] : Number(categoria.slice(4))
    const nacimiento = `${anioHoy - edad}-${pad(1 + ((i * 5) % 12))}-${pad(1 + ((i * 7) % 27))}`
    const grupo = categoria === 'Cachorros' || categoria === 'Semillero' ? (k % 2 === 1 ? 'tarde' : 'mañana') : null
    let registro
    if (nombre === 'Samuel') registro = restarMeses(sumarDias(hoy, 3), 5) // su cobro de este mes vence en 3 días
    else if (NUEVOS.has(nombre)) registro = sumarDias(hoy, -3)
    else if (nombre === 'Tomás') registro = sumarDias(hoy, -400)
    else registro = sumarDias(hoy, -(categoria === 'Párvulos' ? entre(15, 300) : prob(0.4) ? entre(15, 150) : entre(200, 700)))
    return {
      id: randomUUID(), nombre, apellido: familia.apellido, familiaN, categoria, posicion, grupo, nacimiento, registro,
      tipo_documento: edad >= 7 ? 'TI' : 'RC', documento: `99${String(i + 1).padStart(8, '0')}`, eps: elegir(EPS),
      telefono: principalDe.get(familiaN).telefono, nuevo: NUEVOS.has(nombre), demo: familiaN === 1, edad,
    }
  })
  const porNombre = (n) => deportistas.find((d) => d.nombre === n)
  const vinculos = []
  for (const d of deportistas) {
    vinculos.push({ acudiente: principalDe.get(d.familiaN).id, deportista: d.id, parentesco: principalDe.get(d.familiaN).parentesco })
    const s = segundoDe.get(d.familiaN)
    if (s) vinculos.push({ acudiente: s.id, deportista: d.id, parentesco: s.parentesco })
  }
  const acudienteDe = (d) => principalDe.get(d.familiaN)

  // --- documentos
  const situacion = { // por nombre: tipo -> 'PENDIENTE' | 'RECHAZADO:motivo' | 'FALTA'; lo no listado va APROBADO
    Samuel: { AUTORIZACION_HABEAS_DATA: 'FALTA' },
    'Juan José': { DOCUMENTO_IDENTIDAD: 'PENDIENTE' },
    Emmanuel: { CERTIFICADO_ESTUDIO: 'PENDIENTE', FORMULARIO_INSCRIPCION: 'PENDIENTE' },
    Dylan: { AUTORIZACION_HABEAS_DATA: 'PENDIENTE' },
    Kevin: { DOCUMENTO_IDENTIDAD: 'PENDIENTE' },
    Brayan: { FORMULARIO_INSCRIPCION: 'RECHAZADO:La firma del acudiente no se lee bien. Escanea el formulario de nuevo.' },
    Cristian: { CERTIFICADO_ESTUDIO: 'RECHAZADO:Falta el sello del colegio en el certificado.' },
    Luciano: { DOCUMENTO_IDENTIDAD: 'PENDIENTE', FORMULARIO_INSCRIPCION: 'PENDIENTE', CERTIFICADO_ESTUDIO: 'FALTA', AUTORIZACION_HABEAS_DATA: 'FALTA' },
    Thomas: { DOCUMENTO_IDENTIDAD: 'FALTA', CERTIFICADO_ESTUDIO: 'FALTA', FORMULARIO_INSCRIPCION: 'FALTA', AUTORIZACION_HABEAS_DATA: 'FALTA' },
  }
  const documentos = []
  for (const d of deportistas) {
    const reglas = situacion[d.nombre] ?? {}
    let completa = true
    for (const [tipo, archivo, etiqueta] of DOCUMENTOS_OBLIGATORIOS) {
      const regla = reglas[tipo] ?? 'APROBADO'
      if (regla === 'FALTA') { completa = false; continue }
      const estado = regla.startsWith('RECHAZADO') ? 'RECHAZADO' : regla
      if (estado !== 'APROBADO') completa = false
      const subido = estado === 'PENDIENTE' ? sumarDias(hoy, -entre(1, 3)) : sumarDias(d.registro, entre(0, 1))
      const cargado = `${subido > hoy ? hoy : subido}T15:00:00-05:00`
      const revisadoFecha = sumarDias(subido, 1)
      documentos.push({
        id: randomUUID(), deportista: d.id, tipo, archivo, etiqueta, estado, comentario: estado === 'RECHAZADO' ? regla.split(':')[1] : null,
        cargadoPor: acudienteDe(d).clave, cargadoEn: cargado,
        revisadoEn: estado === 'PENDIENTE' ? null : `${revisadoFecha > hoy ? hoy : revisadoFecha}T10:00:00-05:00`,
        ruta: `${d.id}/${randomUUID()}.pdf`,
      })
    }
    d.completa = completa
  }

  // --- pagos
  const pagos = []
  const sinDeudas = new Set(deportistas.filter((d) => d.demo).map((d) => d.id))
  const candidatos = barajar(deportistas.filter((d) => !d.nuevo && !d.demo && d.registro <= sumarDias(hoy, -40)))
  const g3 = new Set(candidatos.slice(0, 1).map((d) => d.id)) // debe septiembre, octubre y noviembre
  const g2 = new Set(candidatos.slice(1, 3).map((d) => d.id)) // debe octubre y noviembre
  const g1 = new Set(candidatos.slice(3, 7).map((d) => d.id)) // debe noviembre
  const tomas = porNombre('Tomás')
  const mesOctubre = meses[4], mesSeptiembre = meses[3]
  const metodoAleatorio = () => { let x = rnd(); for (const [m, p] of METODOS) { if ((x -= p) < 0) return m } return 'EFECTIVO' }
  const nuevoPago = (d, { tipo, concepto, periodo = null, vence, monto, pagado, fechaPago = null, nota = null }) => {
    const id = randomUUID()
    let metodo = null, referencia = null, transaccion = null, registrado = null
    if (pagado) {
      metodo = metodoAleatorio()
      if (METODOS_WOMPI.has(metodo)) {
        referencia = `FD-${id}`
        transaccion = `${entre(11000, 11999)}-${Math.floor(deFecha(fechaPago).getTime() / 1000) + 54000}-${entre(10000, 99999)}`
      } else registrado = uid(TESORERO.clave)
    }
    pagos.push({
      id, deportista: d.id, tipo, concepto, periodo, vence, monto, estado: pagado ? 'APROBADO' : 'PENDIENTE', fechaPago: pagado ? fechaPago : null,
      metodo, referencia, transaccion, registrado, nota, creadoEn: `${sumarDias(vence, -5) < d.registro ? d.registro : sumarDias(vence, -5)}T06:00:00-05:00`,
    })
    return id
  }
  for (const d of deportistas) {
    // Inscripción y uniforme: solo a quien ingresó dentro del historial de 6 meses.
    if (d.registro >= PRIMER_MES) {
      for (const [tipo, concepto, monto] of [['INSCRIPCION', `Inscripción ${anioHoy}`, 150000], ['UNIFORME', 'Uniforme del club', 90000]]) {
        const pagado = !d.nuevo
        nuevoPago(d, {
          tipo, concepto, vence: d.nuevo ? hoy : d.registro, monto, pagado,
          fechaPago: pagado ? (sumarDias(d.registro, entre(0, 2)) > hoy ? hoy : sumarDias(d.registro, entre(0, 2))) : null,
        })
      }
    }
    // Mensualidades: una por mes desde el ingreso, con el día de la fecha de registro (ciclo de ingreso).
    for (const mes of meses) {
      const dia = Number(d.registro.slice(8, 10))
      let vence = fechaEnMes(mes, dia)
      if (vence < d.registro) continue
      if (d.nuevo) vence = hoy // el generador corrió tarde: vence hoy
      if (vence > sumarDias(hoy, 5)) continue
      const esActual = mes === mesActual
      let pagado = true
      if (vence > hoy) pagado = false
      else if (d.demo) pagado = !(d.id === tomas.id && mes === mesOctubre)
      else if (d.nuevo) pagado = false
      else if (g3.has(d.id)) pagado = !(mes === mesSeptiembre || mes === mesOctubre || esActual)
      else if (g2.has(d.id)) pagado = !(mes === mesOctubre || esActual)
      else if (g1.has(d.id)) pagado = !esActual
      else if (esActual) pagado = prob(0.9)
      let fechaPago = null
      if (pagado) { fechaPago = sumarDias(vence, entre(0, 3)); if (fechaPago > hoy) fechaPago = hoy }
      nuevoPago(d, { tipo: 'MENSUALIDAD', concepto: `Mensualidad ${nombreMes(mes)}`, periodo: mes, vence, monto: mensualidad, pagado, fechaPago })
    }
  }
  // Dos intentos de pago rechazados en Wompi (el acudiente reintentó y pagó).
  for (const d of candidatos.slice(7, 9)) {
    const mensual = pagos.find((p) => p.deportista === d.id && p.periodo === mesActual && p.estado === 'APROBADO')
    if (!mensual) continue
    const id = randomUUID()
    pagos.push({
      id, deportista: d.id, tipo: 'MENSUALIDAD', concepto: mensual.concepto, periodo: mesActual, vence: mensual.vence, monto: mensualidad,
      estado: 'RECHAZADO', fechaPago: null, metodo: null, referencia: `FD-${id}`, transaccion: null, registrado: null,
      nota: 'Transacción rechazada por Wompi (DECLINED)', creadoEn: `${sumarDias(mensual.fechaPago, -1)}T09:00:00-05:00`,
    })
  }

  // --- horario: entrenamientos pasados con asistencia, una cancelación pasada y un extra próximo
  const porCategoria = (cat) => deportistas.filter((d) => d.categoria === cat)
  const franjas = FRANJAS_CLUB.map(([categoria, dia, ini, fin, sede, grupo]) => ({ categoria, dia, ini, fin, sede, grupo }))
  const entrenadorDe = (categoria) => entrenadores.find((e) => e.categorias.includes(categoria))?.id ?? null
  const cancelada = (() => {
    for (let k = 1; k <= 7; k++) { const f = sumarDias(hoy, -k); if (diaSemana(f) === 4) return { fecha: f, categoria: 'Sub-12', dia: 4 } }
    return null
  })()
  const entrenamientos = [], asistencias = []
  for (let k = 21; k >= 1; k--) {
    const fecha = sumarDias(hoy, -k)
    const dia = diaSemana(fecha)
    if (dia === 7) continue
    for (const f of franjas.filter((x) => x.dia === dia)) {
      if (cancelada && cancelada.fecha === fecha && cancelada.categoria === f.categoria) continue
      const idEntrenamiento = randomUUID()
      const idEntrenador = entrenadorDe(f.categoria)
      entrenamientos.push({ id: idEntrenamiento, categoria: f.categoria, entrenador: idEntrenador, fecha, ini: f.ini, fin: f.fin, sede: f.sede })
      for (const d of porCategoria(f.categoria)) {
        if (d.registro > fecha) continue
        if (f.grupo && d.grupo !== f.grupo) continue
        const x = rnd()
        const estado = x < 0.78 ? 'PRESENTE' : x < 0.92 ? 'AUSENTE' : 'JUSTIFICADO'
        asistencias.push({
          id: randomUUID(), deportista: d.id, entrenador: idEntrenador, entrenamiento: idEntrenamiento, estado,
          observaciones: estado === 'JUSTIFICADO' ? elegir(OBSERVACIONES_JUSTIFICADO) : null, registradoEn: `${fecha}T${f.fin}:00-05:00`,
        })
      }
    }
  }
  let sabado = sumarDias(hoy, 1)
  while (diaSemana(sabado) !== 6) sabado = sumarDias(sabado, 1)
  const extra = { fecha: sabado, categoria: 'Sub-16', ini: '09:00', fin: '10:30', sede: 'Horizontes', motivo: 'Partido amistoso' }

  return {
    hoy, mensualidad, cuentas, entrenadores, acudientes, deportistas, vinculos, documentos, pagos, entrenamientos, asistencias, cancelada, extra,
    resumen: {
      cuentas: cuentas.length, entrenadores: entrenadores.length, acudientes: acudientes.length, deportistas: deportistas.length,
      documentos: documentos.length, pagos: pagos.length, entrenamientos: entrenamientos.length, asistencias: asistencias.length,
    },
    uid,
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Acceso a la base y a Supabase
// ---------------------------------------------------------------------------------------------------------------
const TIPOS = {
  uuid: 'uuid', texto: 'text', fecha: 'date', hora: 'time', num: 'numeric', ts: 'timestamptz', ent: 'integer',
}
async function insertar(cliente, tabla, columnas, filas) {
  if (filas.length === 0) return
  const lista = columnas.map(([n]) => n).join(', ')
  const selects = columnas.map(([, t], i) => `$${i + 1}::${TIPOS[t]}[]`).join(', ')
  const valores = columnas.map((_, i) => filas.map((f) => f[i]))
  await cliente.query(`insert into public.${tabla} (${lista}) select * from unnest(${selects})`, valores)
}

function conexionSupabase() {
  if (process.env.DEMO_SIN_SUPABASE === '1') return null
  const url = process.env.SUPABASE_URL, clave = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !clave) throw new Error('Faltan SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY (o DEMO_SIN_SUPABASE=1 para pruebas locales).')
  return import('@supabase/supabase-js').then(({ createClient }) => createClient(url, clave, { auth: { persistSession: false, autoRefreshToken: false } }))
}

async function vaciarBucket(sb, bucket) {
  const borrar = async (prefijo) => {
    const { data, error } = await sb.storage.from(bucket).list(prefijo, { limit: 1000 })
    if (error) { if (/not found/i.test(error.message)) return 0; throw new Error(`Storage ${bucket}: ${error.message}`) }
    let n = 0
    const archivos = []
    for (const item of data ?? []) {
      const ruta = prefijo ? `${prefijo}/${item.name}` : item.name
      if (item.id === null || item.id === undefined) n += await borrar(ruta)
      else archivos.push(ruta)
    }
    for (let i = 0; i < archivos.length; i += 100) {
      const { error: e } = await sb.storage.from(bucket).remove(archivos.slice(i, i + 100))
      if (e) throw new Error(`Storage ${bucket}: ${e.message}`)
    }
    return n + archivos.length
  }
  return borrar('')
}

const TABLAS_A_CONTAR = ['asistencia', 'entrenamiento', 'excepcion_horario', 'documento', 'pago', 'acudiente_deportista', 'deportista', 'acudiente', 'entrenador', 'usuario', 'auditoria']

async function contar(cliente) {
  const filas = {}
  for (const t of TABLAS_A_CONTAR) filas[t] = Number((await cliente.query(`select count(*) from public.${t}`)).rows[0].count)
  return filas
}

async function administradores(cliente) {
  return (await cliente.query(`select u.id_usuario, u.correo from public.usuario u
      join public.usuario_rol ur on ur.id_usuario = u.id_usuario join public.rol r on r.id_rol = ur.id_rol
     where r.nombre = 'ADMINISTRADOR' and u.activo order by u.creado_en`)).rows
}

async function limpiar(cliente, sb) {
  console.log('→ Limpiando la base…')
  await cliente.query('begin')
  try {
    for (const t of ['notificacion', 'notificacion_pago', 'asistencia', 'entrenamiento', 'excepcion_horario', 'inscripcion_torneo', 'torneo', 'documento', 'pago', 'venta',
      'reporte_financiero', 'acudiente_deportista', 'deportista', 'acudiente']) await cliente.query(`delete from public.${t}`)
    await cliente.query('update public.franja_horario set id_entrenador = null')
    await cliente.query('update public.categoria set id_entrenador = null')
    await cliente.query('delete from public.entrenador')
    await cliente.query('delete from public.auditoria')
    await cliente.query(`delete from public.usuario where id_usuario not in (
        select ur.id_usuario from public.usuario_rol ur join public.rol r on r.id_rol = ur.id_rol where r.nombre = 'ADMINISTRADOR')`)
    await cliente.query('alter sequence public.pago_comprobante_seq restart with 1')
    await cliente.query('commit')
  } catch (e) { await cliente.query('rollback'); throw e }

  const conservar = new Set((await administradores(cliente)).map((a) => a.id_usuario))
  if (sb) {
    for (const b of BUCKETS) console.log(`  · Storage "${b}": ${await vaciarBucket(sb, b)} archivo(s) borrados`)
    const todas = []
    for (let pagina = 1; ; pagina++) {
      const { data, error } = await sb.auth.admin.listUsers({ page: pagina, perPage: 200 })
      if (error) throw new Error(`Auth: ${error.message}`)
      todas.push(...data.users)
      if (data.users.length < 200) break
    }
    let borradas = 0
    for (const u of todas) {
      if (conservar.has(u.id)) continue
      const { error: e } = await sb.auth.admin.deleteUser(u.id)
      if (e) throw new Error(`Auth: no pude borrar una cuenta (${e.message})`)
      borradas += 1
    }
    console.log(`  · Auth: ${borradas} cuenta(s) borradas (se conservaron ${conservar.size} administrador(es))`)
  } else {
    await cliente.query('delete from auth.users where id <> all($1::uuid[])', [[...conservar]])
  }
}

async function crearCuentas(cliente, sb, cuentas, password) {
  const ids = new Map()
  for (const c of cuentas) {
    if (sb) {
      const { data, error } = await sb.auth.admin.createUser({ email: c.correo, password, email_confirm: true })
      if (error) throw new Error(`Auth: no pude crear ${c.correo} (${error.message})`)
      ids.set(c.clave, data.user.id)
    } else {
      ids.set(c.clave, (await cliente.query('insert into auth.users (email) values ($1) returning id', [c.correo])).rows[0].id)
    }
  }
  return ids
}

async function sembrar(cliente, sb, plan, ids, adminId, tesoreroId) {
  const uid = (clave) => ids.get(clave)
  console.log('→ Sembrando datos…')
  await cliente.query('begin')
  try {
    // franjas del club (si no están) y catálogo de roles
    const { rows: [{ n: nFranjas }] } = await cliente.query('select count(*)::int as n from public.franja_horario')
    if (nFranjas === 0) {
      const cats = new Map((await cliente.query('select nombre, id_categoria from public.categoria')).rows.map((r) => [r.nombre, r.id_categoria]))
      await insertar(cliente, 'franja_horario', [['id_categoria', 'uuid'], ['dia', 'ent'], ['hora_inicio', 'hora'], ['hora_fin', 'hora'], ['sede', 'texto'], ['grupo', 'texto']],
        FRANJAS_CLUB.map(([c, d, i, f, s, g]) => [cats.get(c), d, i, f, s, g]))
    }
    const roles = new Map((await cliente.query('select nombre, id_rol from public.rol')).rows.map((r) => [r.nombre, r.id_rol]))

    await insertar(cliente, 'usuario', [['id_usuario', 'uuid'], ['nombre', 'texto'], ['apellido', 'texto'], ['correo', 'texto']],
      plan.cuentas.map((c) => [uid(c.clave), c.nombre, c.apellido, c.correo]))
    await insertar(cliente, 'usuario_rol', [['id_usuario', 'uuid'], ['id_rol', 'uuid']], plan.cuentas.map((c) => [uid(c.clave), roles.get(c.rol)]))

    await insertar(cliente, 'entrenador',
      [['id_entrenador', 'uuid'], ['nombre', 'texto'], ['apellido', 'texto'], ['tipo_documento', 'texto'], ['documento_identidad', 'texto'], ['fecha_nacimiento', 'fecha'],
        ['telefono', 'texto'], ['correo', 'texto'], ['id_usuario', 'uuid']],
      plan.entrenadores.map((e) => [e.id, e.nombre, e.apellido, e.tipo_documento, e.documento, e.nacimiento, e.telefono, e.correo, uid(e.clave)]))
    for (const e of plan.entrenadores) {
      await cliente.query('update public.categoria set id_entrenador = $1 where nombre = any($2::text[])', [e.id, e.categorias])
    }
    await cliente.query(`update public.franja_horario f set id_entrenador = c.id_entrenador from public.categoria c
        where c.id_categoria = f.id_categoria and c.id_entrenador is not null`)

    await insertar(cliente, 'acudiente',
      [['id_acudiente', 'uuid'], ['nombre', 'texto'], ['apellido', 'texto'], ['tipo_documento', 'texto'], ['documento_identidad', 'texto'], ['telefono', 'texto'], ['correo', 'texto'], ['id_usuario', 'uuid']],
      plan.acudientes.map((a) => [a.id, a.nombre, a.apellido, 'CC', a.documento, a.telefono, a.correo, uid(a.clave)]))

    const cats = new Map((await cliente.query('select nombre, id_categoria from public.categoria')).rows.map((r) => [r.nombre, r.id_categoria]))
    await insertar(cliente, 'deportista',
      [['id_deportista', 'uuid'], ['nombre', 'texto'], ['apellido', 'texto'], ['tipo_documento', 'texto'], ['documento_identidad', 'texto'], ['fecha_nacimiento', 'fecha'],
        ['posicion', 'texto'], ['eps', 'texto'], ['telefono', 'texto'], ['fecha_registro', 'fecha'], ['id_categoria', 'uuid'], ['grupo', 'texto'], ['estado_inscripcion', 'texto']],
      plan.deportistas.map((d) => [d.id, d.nombre, d.apellido, d.tipo_documento, d.documento, d.nacimiento, d.posicion, d.eps, d.telefono, d.registro, cats.get(d.categoria), d.grupo,
        d.completa ? 'ACTIVA' : 'PENDIENTE']))
    await insertar(cliente, 'acudiente_deportista', [['id_acudiente', 'uuid'], ['id_deportista', 'uuid'], ['parentesco', 'texto']],
      plan.vinculos.map((v) => [v.acudiente, v.deportista, v.parentesco]))

    await insertar(cliente, 'documento',
      [['id_documento', 'uuid'], ['id_deportista', 'uuid'], ['tipo', 'texto'], ['ruta', 'texto'], ['nombre_original', 'texto'], ['tipo_contenido', 'texto'], ['tamano_bytes', 'ent'],
        ['estado', 'texto'], ['comentario', 'texto'], ['cargado_por', 'uuid'], ['cargado_en', 'ts'], ['revisado_por', 'uuid'], ['revisado_en', 'ts']],
      plan.documentos.map((d) => [d.id, d.deportista, d.tipo, d.ruta, d.archivo, 'application/pdf', d.pdf.length, d.estado, d.comentario, uid(d.cargadoPor), d.cargadoEn,
        d.revisadoEn ? adminId : null, d.revisadoEn]))

    // comprobantes en orden de fecha de pago
    const aprobados = plan.pagos.filter((p) => p.estado === 'APROBADO').sort((a, b) => a.fechaPago.localeCompare(b.fechaPago) || a.id.localeCompare(b.id))
    const numeros = (await cliente.query('select public.siguiente_numero_comprobante() as n from generate_series(1, $1)', [aprobados.length])).rows.map((r) => r.n).sort()
    aprobados.forEach((p, i) => { p.numero = numeros[i] })
    await insertar(cliente, 'pago',
      [['id_pago', 'uuid'], ['id_deportista', 'uuid'], ['tipo_pago', 'texto'], ['concepto', 'texto'], ['monto', 'num'], ['periodo', 'fecha'], ['fecha_vencimiento', 'fecha'],
        ['estado_pago', 'texto'], ['fecha_pago', 'fecha'], ['metodo', 'texto'], ['referencia_wompi', 'texto'], ['id_transaccion_wompi', 'texto'], ['numero_comprobante', 'texto'],
        ['nota_interna', 'texto'], ['registrado_por', 'uuid'], ['creado_en', 'ts']],
      plan.pagos.map((p) => [p.id, p.deportista, p.tipo, p.concepto, p.monto, p.periodo, p.vence, p.estado, p.fechaPago, p.metodo, p.referencia, p.transaccion, p.numero ?? null,
        p.nota, p.registrado, p.creadoEn]))

    await insertar(cliente, 'entrenamiento',
      [['id_entrenamiento', 'uuid'], ['id_categoria', 'uuid'], ['id_entrenador', 'uuid'], ['fecha', 'fecha'], ['hora_inicio', 'hora'], ['hora_fin', 'hora'], ['lugar', 'texto']],
      plan.entrenamientos.map((e) => [e.id, cats.get(e.categoria), e.entrenador, e.fecha, e.ini, e.fin, e.sede]))
    await insertar(cliente, 'asistencia',
      [['id_asistencia', 'uuid'], ['id_deportista', 'uuid'], ['id_entrenador', 'uuid'], ['id_entrenamiento', 'uuid'], ['estado', 'texto'], ['observaciones', 'texto'], ['registrado_en', 'ts']],
      plan.asistencias.map((a) => [a.id, a.deportista, a.entrenador, a.entrenamiento, a.estado, a.observaciones, a.registradoEn]))

    // excepciones: una cancelación pasada y un extra próximo
    if (plan.cancelada) {
      await cliente.query(`insert into public.excepcion_horario (tipo, fecha, id_franja, motivo, creado_por)
          select 'CANCELACION', $1::date, f.id_franja, 'Lluvia: cancha en mal estado', $2 from public.franja_horario f
            join public.categoria c on c.id_categoria = f.id_categoria where c.nombre = $3 and f.dia = $4`, [plan.cancelada.fecha, adminId, plan.cancelada.categoria, plan.cancelada.dia])
    }
    const e = plan.extra
    await cliente.query(`insert into public.excepcion_horario (tipo, fecha, id_categoria, hora_inicio, hora_fin, sede, id_entrenador, motivo, creado_por)
        select 'EXTRA', $1::date, c.id_categoria, $2::time, $3::time, $4, c.id_entrenador, $5, $6 from public.categoria c where c.nombre = $7`,
      [e.fecha, e.ini, e.fin, e.sede, e.motivo, adminId, e.categoria])
    await cliente.query('commit')
  } catch (err) { await cliente.query('rollback'); throw err }

  if (sb) {
    console.log(`→ Subiendo ${plan.documentos.length} documentos de ejemplo a Storage…`)
    const cola = [...plan.documentos]
    let hechos = 0
    await Promise.all(Array.from({ length: 8 }, async () => {
      for (let d = cola.shift(); d; d = cola.shift()) {
        const { error } = await sb.storage.from('documentos').upload(d.ruta, d.pdf, { contentType: 'application/pdf', upsert: true })
        if (error) throw new Error(`Storage: no pude subir un documento (${error.message})`)
        hechos += 1
      }
    }))
    console.log(`  · ${hechos} archivos subidos`)
  }
}

function escribirCuentas(plan, ids, correoBase) {
  const salida = join(AQUI, 'salida')
  mkdirSync(salida, { recursive: true })
  const jugadoresDe = (a) => plan.vinculos.filter((v) => v.acudiente === a.id).map((v) => plan.deportistas.find((d) => d.id === v.deportista))
  const lineas = [
    '# Cuentas de la demo', '', `Todas usan la contraseña que pusiste en \`DEMO_PASSWORD\`. Los correos llegan al buzón ${correoBase} (alias con "+").`, '',
    '| Rol | Nombre | Correo | Detalle |', '| --- | --- | --- | --- |',
  ]
  for (const e of plan.entrenadores) lineas.push(`| Entrenador | ${e.nombre} ${e.apellido} | ${e.correo} | ${e.categorias.join(', ')} |`)
  for (const c of plan.cuentas.filter((x) => x.rol === 'TESORERO')) lineas.push(`| Tesorero | ${c.nombre} ${c.apellido} | ${c.correo} | Pagos y reportes |`)
  for (const a of plan.acudientes) lineas.push(`| Acudiente | ${a.nombre} ${a.apellido} (${a.parentesco}) | ${a.correo} | ${jugadoresDe(a).map((d) => `${d.nombre} (${d.categoria})`).join(', ')} |`)
  lineas.push('', 'El administrador es el que ya tenías: la limpieza no toca las cuentas de administrador.')
  writeFileSync(join(salida, 'CUENTAS-DEMO.md'), lineas.join('\n') + '\n')
  return join(salida, 'CUENTAS-DEMO.md')
}

// ---------------------------------------------------------------------------------------------------------------
async function principal() {
  const ejecutar = process.argv.includes('--ejecutar')
  const url = process.env.DATABASE_URL
  if (!url) throw new Error('Falta DATABASE_URL (la cadena postgresql://… de la base).')
  const password = process.env.DEMO_PASSWORD
  if (!password || password.length < 8 || password.length > 72 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new Error('DEMO_PASSWORD debe tener entre 8 y 72 caracteres, con al menos una letra y un número.')
  }
  const hoy = process.env.DEMO_HOY ?? fechaBogota()
  const correoBase = process.env.DEMO_CORREO_BASE ?? 'omartama1213@gmail.com'
  const mensualidad = Number(process.env.DEMO_MENSUALIDAD ?? 70000)
  let destino
  try { destino = new URL(url) } catch { destino = null }
  if (!destino || (url.match(/postgres(ql)?:\/\//g) ?? []).length > 1 || !/^postgres(ql)?:$/.test(destino.protocol) || !/^[a-z0-9.-]+$/i.test(destino.hostname) || !destino.username) {
    throw new Error('DATABASE_URL no tiene el formato postgresql://USUARIO:CLAVE@HOST:5432/postgres (revisa que "postgresql://" aparezca una sola vez y que la clave esté codificada: en PowerShell, [uri]::EscapeDataString("tu clave")).')
  }
  destino.searchParams.delete('sslmode')
  console.log(`Base de datos: ${destino.hostname}:${destino.port || 5432}${destino.pathname}  (usuario ${decodeURIComponent(destino.username)})`)
  if (process.env.SUPABASE_URL) console.log(`Supabase:      ${process.env.SUPABASE_URL}`)
  console.log(`Fecha "hoy":   ${hoy}   ·   mensualidad: $${mensualidad.toLocaleString('es-CO')}   ·   alias: ${correoBase}`)

  const cliente = new pg.Client({ connectionString: destino.toString(), ssl: /supabase|pooler/.test(destino.hostname) ? { rejectUnauthorized: false } : undefined })
  await cliente.connect()
  try {
    const admins = await administradores(cliente)
    const antes = await contar(cliente)
    console.log('\nLo que hay hoy en la base:', JSON.stringify(antes))
    console.log(`Administradores que se CONSERVAN (${admins.length}): ${admins.map((a) => a.correo).join(', ') || 'ninguno'}`)
    const simulacro = construirPlan({ hoy, correoBase, mensualidad, uid: (c) => `id-${c}` })
    console.log('\nLo que se va a crear:', JSON.stringify(simulacro.resumen))
    if (!ejecutar) { console.log('\nSimulacro: no se cambió nada. Para ejecutar de verdad: node demo-seed.mjs --ejecutar'); return }
    if (admins.length === 0) throw new Error('No hay ningún administrador activo: la limpieza te dejaría sin acceso. Cancelado.')

    if (!process.argv.includes('--si')) {
      const rl = createInterface({ input: process.stdin, output: process.stdout })
      const r = await rl.question('\nSe BORRARÁN todos los datos de esa base (menos administradores, categorías y franjas). Escribe BORRAR para continuar: ')
      rl.close()
      if (r.trim() !== 'BORRAR') { console.log('Cancelado.'); return }
    }

    const sb = await conexionSupabase()
    await limpiar(cliente, sb)
    const adminId = (await administradores(cliente))[0].id_usuario

    console.log('→ Creando cuentas…')
    const ids = await crearCuentas(cliente, sb, simulacro.cuentas, password)
    const plan = construirPlan({ hoy, correoBase, mensualidad, uid: (c) => ids.get(c) })
    for (const d of plan.documentos) {
      const dep = plan.deportistas.find((x) => x.id === d.deportista)
      d.pdf = crearPdf('DEMO - FutData', [d.etiqueta, `Deportista: ${dep.nombre} ${dep.apellido}`, `Documento ${dep.tipo_documento} ${dep.documento}`, 'Archivo de ejemplo generado para la demo.'])
    }
    await sembrar(cliente, sb, plan, ids, adminId, ids.get(TESORERO.clave))
    const ruta = escribirCuentas(plan, ids, correoBase)
    console.log(`\nListo. Cuentas y jugadores: ${ruta}`)
    console.log('Resumen creado:', JSON.stringify(plan.resumen))
  } finally {
    await cliente.end()
  }
}

principal().catch((e) => { console.error(`\nERROR: ${e.message}`); process.exit(1) })
