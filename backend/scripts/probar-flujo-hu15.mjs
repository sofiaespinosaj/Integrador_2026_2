// HU15: prueba de punta a punta, por HTTP contra el backend y contra la base, del reporte de estado inicial (POST/GET
// /servicios/:id/reporte-inicial y sus rutas), de la privacidad de lo que ve el cliente, del candado hacia «en_camino_lavadero» y,
// con --con-eliminacion, de la anonimización de comentarios al eliminar la cuenta (migración D).
//
// Uso (desde backend/, con el backend desplegado; por defecto http://localhost:3000):
//   npm run test:hu15 -- --prueba-en-seco                    → NO crea ni borra nada: valida variables, tablas, funciones y bucket; LISTA el paso de eliminación
//   npm run test:hu15 -- --confirmo                          → el flujo completo (IA apagada: el reporte nace manual)
//   npm run test:hu15 -- --confirmo --con-eliminacion        → el mismo flujo + eliminar cuentas desechables (SOLO con la migración D aplicada)
//   npm run test:hu15 -- --limpiar --confirmo                → borra lo que una corrida anterior (que murió sin limpiar) dejó sembrado
//   HU15_API_URL=http://localhost:3100 para apuntar a otro puerto.
//   HU15_MD5_ANONIMIZAR=<md5 de anonimizar_cuenta> (el campo md5 de sql/D-verificar.sql): lo exige --con-eliminacion; el script no puede leer
//   pg_proc por la API, así que el paso de eliminación se OMITE si ese md5 no es el de la migración D (ver exigirMigracionD en hu15-seguridad.mjs).
//
// SEGURIDAD (misma disciplina que test:hu13; ver hu15-seguridad.mjs y su prueba):
//  - Solo conoce las cuentas que ÉL crea (correo hu15-<corrida>-<n>@example.com, app_metadata.hu15_prueba = <corrida>, contraseña
//    aleatoria). No recibe correos, ids ni tokens de fuera: los únicos argumentos permitidos son los de arriba.
//  - REGISTRO persistente en el directorio temporal: anota el correo ANTES de crear la cuenta. Si una corrida muere sin pasar por
//    el finally, la siguiente (o --limpiar) barre sus huérfanos solo si prefijo + dominio + marca + registro coinciden.
//  - El administrador desechable (poder real) se crea justo antes de la sección que lo usa y se borra apenas termina (conAdmin).
//  - Las fotos son SINTÉTICAS generadas por código (nunca fotos reales). La IA NO se llama: el reporte nace manual (IA apagada) y el
//    hallazgo de IA del paso de eliminación se siembra por la base (proveedor «simulado»).
//  - Las contraseñas y los tokens viven en memoria: no se imprimen ni se escriben en archivos.
//
// ESCRIBE en la base y en Storage compartidos (cuentas, perfiles, servicios, inspecciones, reportes y fotos de prueba que luego borra): lo
// ejecuta Sofía, con su confirmación (--confirmo, o escribir SI en una terminal). NO lo ejecuta Claude.
//
// Con --con-eliminacion, DELETE /cuenta deja filas anonimizadas en solicitudes_eliminacion (user_id NULL, auditoría de HU33): no llevan
// datos personales y no son «restos» de esta prueba.

import { randomInt, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import readline from 'node:readline/promises';
import {
  ErrorSeguridad,
  MARCA,
  adminsDesechablesRestantes,
  contrasenaAleatoria,
  cuentasDesechablesRestantes,
  correoDe,
  crearGuardia,
  crearRegistro,
  evaluarArgumentos,
  estadoDeMigracionD,
  evaluarHuerfano,
  exigirMigracionD,
  lineaId,
  lineaIntencion,
  lineaLimpia,
} from './hu15-seguridad.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');
const jpeg = (await import('jpeg-js')).default;

const MODOS = ['--limpiar', '--prueba-en-seco'];
let ARGS;
try {
  ARGS = evaluarArgumentos(process.argv.slice(2));
} catch (e) {
  console.error(`Argumento no permitido: ${e.message}. Solo se admiten --confirmo, --con-eliminacion y UNO de: ${MODOS.join(', ')}. El script no recibe correos, ids ni tokens.`);
  process.exit(2);
}
const CONFIRMADO = ARGS.confirmado;
const MODO = ARGS.modo;
const SECO = ARGS.seco;
const CON_ELIMINACION = ARGS.conEliminacion;
const API = (process.env.HU15_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const guardia = crearGuardia({ admin, corrida: CORRIDA });
const RUTA_REGISTRO = join(tmpdir(), 'flashwash-hu15-registro.jsonl');
const leerRegistro = () => crearRegistro(existsSync(RUTA_REGISTRO) ? readFileSync(RUTA_REGISTRO, 'utf8') : '');
const anotar = (linea) => appendFileSync(RUTA_REGISTRO, linea);

// ---------------------------------------------------------------------------------------------- utilidades
const resultados = [];
let saltadas = 0;
// Las últimas peticiones HTTP (método, ruta, código y cuerpo recortado; nunca el token ni las URL firmadas). Cada FAIL las imprime SIEMPRE,
// aunque la prueba no pase detalle: sin ellas un 409 y un 500 se ven igual.
const recientes = [];
const resumenCuerpo = (cuerpo) => {
  const texto = JSON.stringify(cuerpo, (k, v) => (k === 'url' ? '[omitida]' : v)) ?? 'sin cuerpo';
  return texto.length > 300 ? `${texto.slice(0, 300)}…` : texto;
};
const prueba = (nombre, ok, detalle = '') => {
  resultados.push(Boolean(ok));
  console.log(`${ok ? '✔ PASS' : '✘ FAIL'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
  if (!ok) for (const r of recientes) console.log(`      HTTP reciente: ${r.metodo} ${r.ruta} → ${r.status} ${resumenCuerpo(r.body)}`);
};
const saltada = (nombre, motivo) => {
  saltadas++;
  console.log(`○ OMITIDA ${nombre} — ${motivo}`);
};
const nota = (texto) => console.log(`   ${texto}`);
const titulo = (texto) => console.log(`\n── ${texto}`);
const ids = (arreglo) => arreglo.map((x) => x.id ?? x);
const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

class Abortar extends Error {}

async function http_(metodo, ruta, { token, cuerpo } = {}) {
  const res = await fetch(API + ruta, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  recientes.push({ metodo, ruta, status: res.status, body });
  if (recientes.length > 3) recientes.shift();
  return { status: res.status, body };
}

const nuevaCedula = () => String(9_000_000_000 + randomInt(999_999_999));
const nuevoTelefono = () => `3${randomInt(100_000_000, 999_999_999)}`;
const nuevaLicencia = () => `HU15L${CORRIDA}${randomInt(1_000_000)}`;
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const DIRECCION = `Calle HU15 ${CORRIDA} # 1-23 (prueba)`;

// Lo que crea el script, para limpiarlo y contarlo.
const rastro = { users: [], clientes: [], conductores: [], vehiculos: [], servicios: [], inspecciones: [] };
let contadorCuentas = 0;
let tipoLavadoId = null;

// ---------------------------------------------------------------------------------------------- limpieza
async function borrar(tabla, columna, valores) {
  const lista = [...new Set(valores.filter(Boolean))];
  if (lista.length === 0) return;
  const { error } = await admin.from(tabla).delete().in(columna, lista);
  if (error) nota(`⚠ no se pudo borrar de ${tabla}.${columna}: ${error.code}`);
}

// Quita del bucket los objetos de las inspecciones de PRUEBA (las de los servicios sembrados y las anotadas). Solo carpetas cuyo
// nombre es el id de una inspección de este conjunto.
async function borrarObjetos(servicios, inspecciones) {
  const lista = new Set(inspecciones);
  if (servicios.size > 0) {
    const { data } = await admin.from('inspecciones').select('id').in('servicio_id', [...servicios]);
    for (const i of data ?? []) lista.add(i.id);
  }
  for (const inspeccionId of lista) {
    const { data } = await admin.storage.from('inspecciones-fotos').list(inspeccionId, { limit: 1000 });
    const rutas = (data ?? []).filter((o) => o.id).map((o) => `${inspeccionId}/${o.name}`);
    if (rutas.length > 0) {
      const { error } = await admin.storage.from('inspecciones-fotos').remove(rutas);
      if (error) nota(`⚠ no se pudieron borrar objetos de ${inspeccionId}: ${error.message}`);
    }
  }
}

// Borra, en orden, todo lo que cuelga de un conjunto de ids de PRUEBA. No borra usuarios de Auth.
async function limpiarConjunto(c) {
  const servicios = new Set(c.servicios ?? []);
  if ((c.clientes ?? []).length) {
    const { data } = await admin.from('servicios').select('id').in('cliente_id', c.clientes);
    for (const s of data ?? []) servicios.add(s.id);
  }
  if ((c.conductores ?? []).length) {
    const { data } = await admin.from('servicios').select('id').in('conductor_id', c.conductores);
    for (const s of data ?? []) servicios.add(s.id);
  }
  // Storage ANTES de las filas: la cascada borra las filas pero NO los objetos del bucket (riesgo de huérfanos documentado).
  await borrarObjetos(servicios, c.inspecciones ?? []);
  // Primero los administradores: son lo único de estas cuentas con poder real.
  await borrar('administradores', 'user_id', c.users ?? []);
  await borrar('servicios', 'id', [...servicios]); // el historial, las inspecciones y sus fotos caen en cascada (candados de la migración B)
  await borrar('vehiculos', 'id', c.vehiculos ?? []);
  await borrar('vehiculos', 'cliente_id', c.clientes ?? []);
  await borrar('conductores', 'id', c.conductores ?? []);
  await borrar('clientes', 'id', c.clientes ?? []);
  await borrar('verificaciones_rostro', 'user_id', c.users ?? []);
  await borrar('aceptaciones_politica', 'user_id', c.users ?? []);
  await borrar('estado_cuenta', 'user_id', c.users ?? []);
  await borrar('solicitudes_eliminacion', 'user_id', c.users ?? []);
}

// Cuenta de Auth de ESTA corrida: pasa por la guardia. Si ya no existe, no hay nada que borrar.
async function borrarCuentaDeAuth(id) {
  const { data } = await admin.auth.admin.getUserById(id);
  if (!data?.user) return 'ya no existe';
  await guardia.cuentaDePrueba(id);
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error && error.code !== 'user_not_found') throw error;
  return 'borrada';
}

// Huérfanos de una corrida anterior que murió sin pasar por el finally. Solo con prefijo + dominio + marca + registro (evaluarHuerfano).
async function buscarPorCorreo(email) {
  for (let pagina = 1; pagina <= 10; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => x.email === email);
    if (u) return u;
    if (data.users.length < 200) break;
  }
  return null;
}

async function borrarHuerfano(usuario) {
  const { data: cl } = await admin.from('clientes').select('id').eq('user_id', usuario.id);
  const { data: co } = await admin.from('conductores').select('id').eq('user_id', usuario.id);
  await limpiarConjunto({ users: [usuario.id], clientes: ids(cl ?? []), conductores: ids(co ?? []), vehiculos: [], servicios: [] });
  const { error } = await admin.auth.admin.deleteUser(usuario.id);
  if (error && error.code !== 'user_not_found') throw error;
}

async function barrerHuerfanos() {
  const registro = leerRegistro();
  let borrados = 0;
  for (const p of registro.pendientes()) {
    if (p.corrida === CORRIDA) continue;
    const usuario = await buscarPorCorreo(p.email);
    if (!usuario) {
      anotar(lineaLimpia(p.email)); // nunca llegó a crearse, o ya no existe
      continue;
    }
    evaluarHuerfano({ usuario, registro }); // lanza ErrorSeguridad si falta cualquiera de las tres condiciones: se aborta la corrida
    await borrarHuerfano(usuario);
    anotar(lineaLimpia(p.email));
    borrados++;
  }
  return borrados;
}

let restos = null;
let limpiando = null;
function limpiar() {
  if (!limpiando) limpiando = limpiarTodo();
  return limpiando;
}
async function contarObjetos(inspecciones) {
  let n = 0;
  for (const id of inspecciones) {
    const { data } = await admin.storage.from('inspecciones-fotos').list(id, { limit: 1000 });
    n += (data ?? []).filter((o) => o.id).length;
  }
  return n;
}
async function limpiarTodo() {
  const conjunto = {
    users: ids(rastro.users),
    clientes: rastro.clientes,
    conductores: rastro.conductores,
    vehiculos: rastro.vehiculos,
    servicios: rastro.servicios,
    inspecciones: rastro.inspecciones,
  };
  await limpiarConjunto(conjunto);
  // Segunda pasada sobre Storage: si una petición quedó en vuelo en el backend (por ejemplo, por un tiempo de espera del script),
  // pudo subir un objeto DESPUÉS del primer barrido. Se espera un momento y se vuelven a barrer SOLO las carpetas anotadas.
  await pausa(4000);
  await borrarObjetos(new Set(), conjunto.inspecciones);
  const sinBorrar = [];
  for (const cuenta of rastro.users) {
    try {
      await borrarCuentaDeAuth(cuenta.id);
      anotar(lineaLimpia(cuenta.email));
    } catch (e) {
      sinBorrar.push(`${cuenta.id} (${e.message})`);
    }
  }
  const cuenta = async (tabla, col, valores) => (valores.length ? (await admin.from(tabla).select('*', { count: 'exact', head: true }).in(col, valores)).count : 0);
  let cuentasAuth = 0;
  for (const id of conjunto.users) if ((await admin.auth.admin.getUserById(id)).data?.user) cuentasAuth++;
  restos = {
    servicios: (await cuenta('servicios', 'cliente_id', conjunto.clientes)) + (await cuenta('servicios', 'id', conjunto.servicios)),
    reportes: await cuenta('reportes_estado_inicial', 'servicio_id', conjunto.servicios),
    serviciosPorConductor: await cuenta('servicios', 'conductor_id', conjunto.conductores),
    vehiculos: await cuenta('vehiculos', 'cliente_id', conjunto.clientes),
    clientes: await cuenta('clientes', 'id', conjunto.clientes),
    conductores: await cuenta('conductores', 'id', conjunto.conductores),
    inspecciones: await cuenta('inspecciones', 'id', conjunto.inspecciones),
    objetosEnStorage: await contarObjetos(conjunto.inspecciones),
    estadoCuenta: await cuenta('estado_cuenta', 'user_id', conjunto.users),
    aceptaciones: await cuenta('aceptaciones_politica', 'user_id', conjunto.users),
    administradores: await cuenta('administradores', 'user_id', conjunto.users),
    cuentasAuth,
  };
  return { sinBorrar };
}

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    console.log(`\n⚠ Señal ${senal}: se limpia lo creado en esta corrida antes de salir…`);
    const r = await limpiar().catch((e) => ({ error: e }));
    console.log(r.error ? `   ⚠ La limpieza falló: ${r.error.message}` : '   Limpieza hecha.');
    process.exit(senal === 'SIGINT' ? 130 : 143);
  });
}

// ------------------------------------------------------------------------------------------------ siembra
async function ins(tabla, fila) {
  const { data, error } = await admin.from(tabla).insert(fila).select('id').single();
  if (error) throw new Error(`No se pudo sembrar ${tabla}: ${error.code} ${error.message}`);
  return data.id;
}

// Cuenta de Auth de prueba (correo verificado, con la marca y contraseña aleatoria) con sesión. rol null = sin rol.
// perfil: 'ninguno' | 'completo' (fila de clientes o conductores con identidad verificada).
async function crearCuenta(etiqueta, { rol = 'cliente', perfil = 'completo' } = {}) {
  contadorCuentas += 1;
  const email = correoDe(CORRIDA, contadorCuentas);
  const password = contrasenaAleatoria();
  const app_metadata = { [MARCA]: CORRIDA, ...(rol ? { role: rol } : {}) };
  anotar(lineaIntencion(CORRIDA, email)); // ANTES de crearla: si el proceso muere aquí, la siguiente corrida la reconoce
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, app_metadata });
  if (error) throw error;
  anotar(lineaId(email, data.user.id));
  const cuenta = { id: data.user.id, email, password, etiqueta, rol, clienteId: null, conductorId: null };
  guardia.registrar(cuenta.id);
  rastro.users.push(cuenta);

  const propio = publico();
  const { data: sesion, error: eSesion } = await propio.auth.signInWithPassword({ email, password });
  if (eSesion) throw eSesion;
  cuenta.token = sesion.session.access_token;
  cuenta.cliente = propio;

  const ahora = new Date().toISOString();
  const base = {
    nombre: 'PruebaHU15',
    apellido: `Apellido${contadorCuentas}`,
    cedula: nuevaCedula(),
    fecha_nacimiento: '10-MAY-1995',
    fecha_expedicion: '02-DIC-2015',
    lugar_expedicion: 'BOGOTA D.C.',
    tipo_sangre: 'O+',
    sexo: 'F',
    foto_perfil_url: 'https://hu15.invalid/perfil.jpg',
    foto_cedula_url: 'https://hu15.invalid/cedula.jpg',
    reconocimiento_facial_url: 'https://hu15.invalid/rostro.jpg',
    rostro_verificado: true,
    rostro_verificado_at: ahora,
  };
  if (perfil === 'completo' && rol === 'cliente') {
    const id = await ins('clientes', { user_id: cuenta.id, correo: email, telefono: nuevoTelefono(), ...base });
    cuenta.clienteId = id;
    rastro.clientes.push(id);
  }
  if (perfil === 'completo' && rol === 'conductor') {
    const id = await ins('conductores', {
      user_id: cuenta.id,
      licencia_conduccion: nuevaLicencia(),
      vencimiento_licencia: '2030-01-01',
      foto_licencia_url: 'https://hu15.invalid/licencia.jpg',
      estado_verificacion: 'verificado',
      estado_disponibilidad: 'disponible',
      ...base,
    });
    cuenta.conductorId = id;
    rastro.conductores.push(id);
  }
  return cuenta;
}

// Documentos que cada rol debe tener aceptados para pasar el guard de re-aceptación (DOCUMENTOS_REGISTRO de legal/domain/documento.ts)
// más la biometría, que se acepta si existe un documento activo. El conductor NO acepta `terminos` sino `terminos_conductor`.
const POLITICAS_POR_ROL = {
  cliente: ['terminos', 'privacidad', 'biometria'],
  conductor: ['terminos_conductor', 'privacidad', 'antecedentes', 'biometria'],
};
const POLITICAS_OBLIGATORIAS = ['terminos', 'terminos_conductor', 'privacidad', 'antecedentes'];

// Deja al día las políticas del rol con el propio token de la cuenta (RLS), como hace la app.
async function aceptarPoliticas(cuenta) {
  for (const tipo of POLITICAS_POR_ROL[cuenta.rol] ?? []) {
    const { data: doc } = await admin.from('documentos_legales').select('version').eq('tipo', tipo).eq('activo', true).maybeSingle();
    if (!doc) continue;
    const { error } = await cuenta.cliente.from('aceptaciones_politica').insert({ user_id: cuenta.id, tipo, version: doc.version });
    if (error) throw error;
  }
}

async function sembrarVehiculo(cuenta) {
  const id = await ins('vehiculos', {
    cliente_id: cuenta.clienteId,
    placa: nuevaPlaca(),
    marca: 'RENAULT',
    linea: 'LOGAN',
    color: 'BLANCO',
    numero_motor: `MOT${randomInt(1_000_000)}`,
    chasis: `CHA${randomInt(1_000_000)}`,
    licencia_transito: `LT${randomInt(1_000_000)}`,
    propietario_nombres: 'PROPIETARIO HU15',
    cedula_propietario: nuevaCedula().slice(0, 12),
  });
  rastro.vehiculos.push(id);
  return id;
}

// Servicio «solicitado» (el trigger fija el precio) con la recogida a `minutos` desde AHORA (hora de la base). Se lleva a otro
// estado con `llevarA` o, para asignarle conductor como lo hará la HU08, con `asignarPorMotor`.
async function sembrarServicio(cliente, vehiculoId, minutos = 24 * 60, etiqueta = '') {
  const id = await ins('servicios', {
    cliente_id: cliente.clienteId,
    vehiculo_id: vehiculoId,
    tipo_lavado_id: tipoLavadoId,
    fecha_hora_recogida: new Date(Date.now() + minutos * 60_000).toISOString(),
    direccion_recogida: etiqueta ? `${DIRECCION} · ${etiqueta}` : DIRECCION,
    latitud_recogida: 5.0703,
    longitud_recogida: -75.5138,
    direccion_entrega: etiqueta ? `${DIRECCION} · ${etiqueta}` : DIRECCION,
    latitud_entrega: 5.0703,
    longitud_entrega: -75.5138,
  });
  rastro.servicios.push(id);
  return id;
}
async function llevarA(id, estado, conductor = null) {
  const cambios = { estado };
  if (conductor) cambios.conductor_id = conductor.conductorId;
  const { error } = await admin.from('servicios').update(cambios).eq('id', id);
  if (error) throw new Error(`No se pudo llevar el servicio a «${estado}»: ${error.code} ${error.message}`);
}

// Fila de administrador de prueba: si la tabla exige más columnas (23502), las va agregando por su nombre.
async function sembrarAdministrador(cuenta) {
  const fila = { user_id: cuenta.id, rol: 'soporte' };
  for (let i = 0; i < 6; i++) {
    const { error } = await admin.from('administradores').insert(fila);
    if (!error) return;
    const m = error.code === '23502' ? /column "([a-z_]+)"/.exec(error.message ?? '') : null;
    if (!m || m[1] in fila) throw new Error(`No se pudo sembrar administradores: ${error.code} ${error.message}`);
    fila[m[1]] = /correo|email/.test(m[1]) ? cuenta.email : 'PruebaHU15';
  }
  throw new Error('No se pudo sembrar administradores: demasiadas columnas obligatorias');
}

// El administrador desechable tiene poder real: se crea justo antes de usarlo y se borra apenas termina la sección,
// pase lo que pase. Si no se pudo borrar, la sección falla y el conteo final lo reporta.
async function eliminarAdmin(cuenta) {
  await borrar('administradores', 'user_id', [cuenta.id]);
  await borrarCuentaDeAuth(cuenta.id);
  anotar(lineaLimpia(cuenta.email));
  const { count } = await admin.from('administradores').select('*', { count: 'exact', head: true }).eq('user_id', cuenta.id);
  const sigueEnAuth = Boolean((await admin.auth.admin.getUserById(cuenta.id)).data?.user);
  if (count !== 0 || sigueEnAuth) throw new Error(`El administrador desechable ${cuenta.id} no se pudo borrar por completo`);
}
async function conAdmin(nombre, fn) {
  const a = await crearCuenta(`admin-${nombre}`, { rol: 'admin', perfil: 'ninguno' });
  try {
    await sembrarAdministrador(a);
    await fn(a);
  } finally {
    await eliminarAdmin(a);
  }
}

// ------------------------------------------------------------------------------------------------ lecturas
const BUCKET = 'inspecciones-fotos';
const transicion = (token, servicioId, cuerpo) => http_('POST', `/servicios/${servicioId}/transicion`, { token, cuerpo });
const abrirInspeccion = (token, servicioId) => http_('POST', `/servicios/${servicioId}/inspeccion`, { token, cuerpo: {} });
const confirmarFoto = (token, servicioId, fotoId, cuerpo = {}) => http_('POST', `/servicios/${servicioId}/inspeccion/fotos/${fotoId}/confirmar`, { token, cuerpo });
const cerrarInspeccion = (token, servicioId) => http_('POST', `/servicios/${servicioId}/inspeccion/cerrar`, { token, cuerpo: {} });

// ------------------------------------------------------------------------------ fotos sintéticas (JPEG generados por código)
const aleatorio = (semilla) => {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
function rgba(ancho, alto, pixel) {
  const datos = Buffer.alloc(ancho * alto * 4);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const [r, g, b] = pixel(x, y);
      const p = (y * ancho + x) * 4;
      datos[p] = r;
      datos[p + 1] = g;
      datos[p + 2] = b;
      datos[p + 3] = 255;
    }
  }
  return datos;
}
// Textura nítida con la «semilla» de cada toma (cada foto es distinta).
function fotoNitida(semilla, ancho = 1280, alto = 720) {
  const rnd = aleatorio(semilla);
  const datos = rgba(ancho, alto, () => {
    const v = 30 + Math.floor(rnd() * 195);
    return [v, v, v];
  });
  return jpeg.encode({ data: datos, width: ancho, height: alto }, 80).data;
}
const OBLIGATORIOS = [
  'frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo',
  'rueda_delantera_izquierda', 'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'rueda_trasera_derecha', 'tablero',
];
let semillaFoto = 100;
const nuevaClave = () => randomUUID();

// ----------------------------------------------------------------------------------------- lecturas de la base y de Storage
const inspeccionDe = async (servicioId) =>
  (await admin.from('inspecciones').select('id, estado, cerrada_por, cerrada_at, version_plantilla').eq('servicio_id', servicioId).eq('tipo', 'inicial').maybeSingle()).data;
const fotosDe = async (inspeccionId) =>
  (await admin.from('inspeccion_fotos').select('id, angulo, intento, estado, foto_url, aceptable, con_advertencias, confirmada_por, confirmada_at, clave_toma').eq('inspeccion_id', inspeccionId).order('created_at', { ascending: true })).data ?? [];
async function equipoBase() {
  const C = await crearCuenta('cliente', { rol: 'cliente' });
  await aceptarPoliticas(C);
  const vehiculoId = await sembrarVehiculo(C);
  const D = await crearCuenta('conductor', { rol: 'conductor' });
  await aceptarPoliticas(D);
  return { C, D, vehiculoId };
}


// ------------------------------------------------------------------------------------------- llamadas del reporte
const reporteDe = (servicioId) => http_('GET', `/servicios/${servicioId}/reporte-inicial`);
const crearReporte = (token, servicioId) => http_('POST', `/servicios/${servicioId}/reporte-inicial`, { token, cuerpo: {} });
const verReporte = (token, servicioId) => http_('GET', `/servicios/${servicioId}/reporte-inicial`, { token });
const agregarHallazgo = (token, servicioId, cuerpo) => http_('POST', `/servicios/${servicioId}/reporte-inicial/hallazgos`, { token, cuerpo });
const auditarHallazgo = (token, servicioId, hallazgoId, cuerpo) => http_('PATCH', `/servicios/${servicioId}/reporte-inicial/hallazgos/${hallazgoId}`, { token, cuerpo });
const enviarReporte = (token, servicioId) => http_('POST', `/servicios/${servicioId}/reporte-inicial/enviar`, { token, cuerpo: {} });
const ajustarReporte = (token, servicioId) => http_('POST', `/servicios/${servicioId}/reporte-inicial/ajustar`, { token, cuerpo: {} });
const responderReporte = (token, servicioId, cuerpo) => http_('POST', `/servicios/${servicioId}/reporte-inicial/responder`, { token, cuerpo });
const urlFotoReporte = (token, servicioId, fotoId) => http_('GET', `/servicios/${servicioId}/reporte-inicial/fotos/${fotoId}/url`, { token });
const reporteVigenteBase = async (servicioId) =>
  (await admin.from('reportes_estado_inicial').select('id, estado, version, generado_por, motivo_manual, ronda').eq('servicio_id', servicioId).neq('estado', 'reemplazado').maybeSingle()).data;
const hallazgosDe = async (reporteId) =>
  (await admin.from('reporte_hallazgos').select('id, foto_id, tipo, origen, estado, comentario, comentario_cliente, no_coincide, autor_id').eq('reporte_id', reporteId).order('created_at', { ascending: true })).data ?? [];

// Una sola foto JPEG pequeña, generada por código, para todos los objetos de relleno (cada objeto va a su propia ruta).
let jpegRelleno = null;
const relleno = () => (jpegRelleno ??= fotoNitida(semillaFoto++, 640, 360));
async function subirObjeto(ruta, bytes) {
  let ultimo = null;
  for (let intento = 1; intento <= 3; intento++) {
    ({ error: ultimo } = await admin.storage.from(BUCKET).upload(ruta, bytes, { contentType: 'image/jpeg', upsert: false }));
    if (!ultimo) return;
    await pausa(1500 * intento);
  }
  throw new Error(`No se pudo subir el objeto de prueba (${ultimo.message})`);
}

// Servicio en «inspeccion_inicial» con la inspección CERRADA y los 10 ángulos obligatorios confirmados. Los objetos se cargan directo en el
// bucket y se registran con la función de la HU13 (como hace test:hu13 tras agotar el cupo); se confirman y se cierran por la API.
async function prepararInspeccionCerrada(C, D, vehiculoId, etiqueta) {
  const S = await sembrarServicio(C, vehiculoId, 24 * 60, etiqueta);
  await llevarA(S, 'inspeccion_inicial', D);
  const abierta = await abrirInspeccion(D.token, S);
  if (abierta.status !== 200) throw new Error(`No se pudo abrir la inspección de ${etiqueta}: HTTP ${abierta.status}`);
  const insp = await inspeccionDe(S);
  rastro.inspecciones.push(insp.id);
  for (const angulo of OBLIGATORIOS) {
    const ruta = `${insp.id}/${randomUUID()}.jpg`;
    await subirObjeto(ruta, relleno());
    const { data, error } = await admin.rpc('hu13_registrar_toma', {
      p_inspeccion_id: insp.id, p_angulo: angulo, p_clave_toma: nuevaClave(), p_ruta: ruta, p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 8,
    });
    if (error) throw new Error(`hu13_registrar_toma falló para ${angulo}: ${error.code}`);
    const confirmada = await confirmarFoto(D.token, S, data.foto.id, {});
    if (confirmada.status !== 200) throw new Error(`No se pudo confirmar ${angulo}: HTTP ${confirmada.status}`);
  }
  const cierre = await cerrarInspeccion(D.token, S);
  if (cierre.status !== 200) throw new Error(`No se pudo cerrar la inspección de ${etiqueta}: HTTP ${cierre.status}`);
  const fotos = (await fotosDe(insp.id)).filter((f) => f.estado === 'confirmada');
  return { S, inspeccionId: insp.id, fotos };
}

// Espera (hasta 20 s) a que el reporte salga de «generando». Con la IA apagada nace ya en borrador manual.
async function esperarBorrador(servicioId) {
  for (let i = 0; i < 20; i++) {
    const r = await reporteVigenteBase(servicioId);
    if (r && r.estado !== 'generando') return r;
    await pausa(1000);
  }
  return reporteVigenteBase(servicioId);
}
// Nada técnico ni de autoría debe llegar al cliente.
const FILTRA_TECNICO = /confianza|banda|proveedor|modelo|tokens|hash|prompt|foto_url|ruta|\.jpg|autor/i;

// =============================================================================================== ESCENARIO
async function escenarioReporte() {
  titulo('Reporte de estado inicial: acceso, borrador, envío, respuesta del cliente, versión nueva y candado');
  const { C, D, vehiculoId } = await equipoBase();
  const D2 = await crearCuenta('conductor-ajeno', { rol: 'conductor' });
  await aceptarPoliticas(D2);
  const { S, fotos } = await prepararInspeccionCerrada(C, D, vehiculoId, 'reporte');
  const foto = fotos[0];

  titulo('Acceso');
  prueba('sin sesión → 401', (await reporteDe(S)).status === 401);
  const ajeno = await verReporte(D2.token, S);
  const inexistente = await verReporte(D.token, randomUUID());
  prueba('otro conductor → 404 con el MISMO cuerpo que un servicio inexistente', ajeno.status === 404 && inexistente.status === 404 && JSON.stringify(ajeno.body) === JSON.stringify(inexistente.body), `HTTP ${ajeno.status}/${inexistente.status}`);
  const crearAjeno = await crearReporte(D2.token, S);
  prueba('otro conductor no puede crear el reporte → 404', crearAjeno.status === 404, `HTTP ${crearAjeno.status}`);
  const crearCliente = await crearReporte(C.token, S);
  prueba('el cliente no crea el reporte (rol equivocado) → 403', crearCliente.status === 403, `HTTP ${crearCliente.status}`);

  titulo('Borrador del conductor (IA apagada → manual)');
  const creado = await crearReporte(D.token, S);
  prueba('el conductor asignado crea el reporte → 201', creado.status === 201, `HTTP ${creado.status}`);
  const base = await esperarBorrador(S);
  prueba('con la IA apagada nace «borrador_manual» (motivo ia_apagada), versión 1', base?.estado === 'borrador_manual' && base.generado_por === 'manual' && base.motivo_manual === 'ia_apagada' && base.version === 1, JSON.stringify(base));
  const otraVez = await crearReporte(D.token, S);
  prueba('crear otra vez es idempotente → 200 y un solo reporte vigente', otraVez.status === 200 && (await admin.from('reportes_estado_inicial').select('id').eq('servicio_id', S)).data?.length === 1, `HTTP ${otraVez.status}`);
  const delCliente = await verReporte(C.token, S);
  prueba('el cliente aún no ve el borrador → 200 {disponible:false}', delCliente.status === 200 && delCliente.body?.disponible === false && Object.keys(delCliente.body).length === 1, JSON.stringify(delCliente.body));

  titulo('Hallazgos del conductor');
  prueba('el cliente no agrega hallazgos al borrador → 403', (await agregarHallazgo(C.token, S, { fotoId: foto.id, tipo: 'rayon' })).status === 403);
  prueba('tipo fuera del enum → 400', (await agregarHallazgo(D.token, S, { fotoId: foto.id, tipo: 'inventado' })).status === 400);
  prueba('zona fuera de la imagen → 400', (await agregarHallazgo(D.token, S, { fotoId: foto.id, tipo: 'rayon', zona: { x: 0.9, y: 0.1, ancho: 0.5, alto: 0.2 } })).status === 400);
  prueba('campo no permitido (autor) → 400', (await agregarHallazgo(D.token, S, { fotoId: foto.id, tipo: 'rayon', autor: C.id })).status === 400);
  const fotoAjena = await agregarHallazgo(D.token, S, { fotoId: randomUUID(), tipo: 'rayon' });
  prueba('una foto que no es de este reporte → 400/404, sin guardar nada', [400, 404].includes(fotoAjena.status) && (await hallazgosDe(base.id)).length === 0, `HTTP ${fotoAjena.status}`);
  const hallazgo = await agregarHallazgo(D.token, S, { fotoId: foto.id, tipo: 'rayon', zona: { x: 0.1, y: 0.1, ancho: 0.2, alto: 0.2 }, comentario: 'Rayón en el capó' });
  prueba('el conductor agrega un hallazgo manual → 201 con su id', hallazgo.status === 201 && typeof hallazgo.body?.hallazgoId === 'string', `HTTP ${hallazgo.status}`);
  const filas = await hallazgosDe(base.id);
  prueba('queda «agregado_a_mano», origen conductor, con el autor puesto por el servidor', filas.length === 1 && filas[0].origen === 'conductor' && filas[0].estado === 'agregado_a_mano' && filas[0].autor_id === D.id, JSON.stringify(filas[0]));
  const auditado = await auditarHallazgo(D.token, S, hallazgo.body?.hallazgoId, { comentario: 'Rayón superficial en el capó' });
  prueba('el conductor comenta su hallazgo → 200', auditado.status === 200, `HTTP ${auditado.status}`);
  prueba('el conductor ve el reporte con sus hallazgos', (await verReporte(D.token, S)).body?.hallazgos?.length === 1);

  titulo('Envío al cliente');
  prueba('el cliente no envía → 403', (await enviarReporte(C.token, S)).status === 403);
  prueba('otro conductor no envía → 404', (await enviarReporte(D2.token, S)).status === 404);
  const enviado = await enviarReporte(D.token, S);
  prueba('el conductor envía el reporte → 200', enviado.status === 200, `HTTP ${enviado.status}`);
  prueba('el reporte queda «enviado_cliente»', (await reporteVigenteBase(S))?.estado === 'enviado_cliente');
  prueba('ya enviado no se agregan hallazgos como conductor → 409', (await agregarHallazgo(D.token, S, { fotoId: foto.id, tipo: 'golpe' })).status === 409);

  titulo('Lo que ve el cliente (privacidad)');
  const vistaCliente = await verReporte(C.token, S);
  prueba('el cliente ve el reporte enviado con su hallazgo', vistaCliente.status === 200 && vistaCliente.body?.disponible === true && vistaCliente.body?.hallazgos?.length === 1, `HTTP ${vistaCliente.status}`);
  prueba('sin confianza, banda, proveedor, tokens, rutas ni autor en lo que ve el cliente', !FILTRA_TECNICO.test(JSON.stringify(vistaCliente.body)));
  const urlC = await urlFotoReporte(C.token, S, foto.id);
  prueba('URL firmada de 180 s para la foto del hallazgo (cliente dueño)', urlC.status === 200 && urlC.body?.expiraEnSegundos === 180 && typeof urlC.body?.url === 'string', `HTTP ${urlC.status}`);
  prueba('otro conductor no obtiene la URL → 404', (await urlFotoReporte(D2.token, S, foto.id)).status === 404);
  const pendientes = await http_('GET', '/reportes-inicial/pendientes', { token: C.token });
  prueba('el cliente ve el reporte entre sus pendientes → 200', pendientes.status === 200 && JSON.stringify(pendientes.body).includes(S), `HTTP ${pendientes.status}`);

  titulo('Candado hacia «en_camino_lavadero»');
  const sinAceptar = await transicion(D.token, S, { estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero' });
  prueba('con el reporte sin aceptar el conductor NO avanza → 409 con el mensaje del candado', sinAceptar.status === 409 && /acepte el reporte/i.test(JSON.stringify(sinAceptar.body)), `HTTP ${sinAceptar.status}`);

  titulo('Respuesta del cliente');
  prueba('el conductor no responde por el cliente → 403', (await responderReporte(D.token, S, { aceptar: true })).status === 403);
  prueba('responder sin «aceptar» booleano → 400', (await responderReporte(C.token, S, { comentario: 'hola' })).status === 400);
  prueba('no aceptar sin indicar nada → 400', (await responderReporte(C.token, S, { aceptar: false })).status === 400);
  const noAcepta = await responderReporte(C.token, S, { aceptar: false, comentario: 'No veo ese rayón', marcas: [{ hallazgoId: hallazgo.body?.hallazgoId, noCoincide: true, comentario: 'No coincide con la foto' }] });
  prueba('el cliente no está de acuerdo → 200 con_discrepancia', noAcepta.status === 200 && noAcepta.body?.resultado === 'con_discrepancia', `HTTP ${noAcepta.status} ${JSON.stringify(noAcepta.body)}`);
  const repetida = await responderReporte(C.token, S, { aceptar: false, comentario: 'No veo ese rayón', marcas: [{ hallazgoId: hallazgo.body?.hallazgoId, noCoincide: true }] });
  const rondaTras = (await reporteVigenteBase(S))?.ronda;
  prueba('repetir la misma respuesta es idempotente (no cuenta otra ronda)', repetida.status === 200 && rondaTras === 1, `HTTP ${repetida.status} ronda ${rondaTras}`);
  const conDiscrepancia = await transicion(D.token, S, { estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero' });
  prueba('con discrepancia el conductor sigue sin avanzar → 409', conDiscrepancia.status === 409, `HTTP ${conDiscrepancia.status}`);

  titulo('Versión nueva (sin IA) y aceptación');
  prueba('el cliente no ajusta → 403', (await ajustarReporte(C.token, S)).status === 403);
  const ajuste = await ajustarReporte(D.token, S);
  const v2 = await reporteVigenteBase(S);
  prueba('el conductor ajusta desde la discrepancia → 201 (versión 2)', ajuste.status === 201 && v2?.version === 2, `HTTP ${ajuste.status}`);
  const v1 = (await admin.from('reportes_estado_inicial').select('estado').eq('servicio_id', S).eq('version', 1).single()).data;
  prueba('la versión 2 es manual por ajuste (sin llamar a la IA) y la 1 queda «reemplazado»', v2?.generado_por === 'manual' && v2.motivo_manual === 'ajuste_discrepancia' && v1?.estado === 'reemplazado', JSON.stringify(v2));
  prueba('ajustar otra vez es idempotente → 200', (await ajustarReporte(D.token, S)).status === 200);
  // El «no coincide» del cliente devuelve el hallazgo a «propuesto» en la versión 2 (hu15_ajustar_reporte): hay que decidirlo antes de enviar.
  const vistaV2 = await verReporte(D.token, S);
  const propuestosV2 = (vistaV2.body?.hallazgos ?? []).filter((h) => h.estado === 'propuesto');
  prueba('la versión 2 trae «propuesto» el hallazgo que el cliente marcó «no coincide»', vistaV2.status === 200 && propuestosV2.length === 1, `propuestos: ${propuestosV2.length}`);
  const sinRevisar = await enviarReporte(D.token, S);
  prueba('enviar la versión 2 con un hallazgo «propuesto» → 409 HALLAZGOS_SIN_REVISAR con cuántos faltan', sinRevisar.status === 409 && sinRevisar.body?.code === 'HALLAZGOS_SIN_REVISAR' && sinRevisar.body?.pendientes === 1, `HTTP ${sinRevisar.status} ${resumenCuerpo(sinRevisar.body)}`);
  prueba('y el reporte sigue en borrador (no se envió)', (await reporteVigenteBase(S))?.estado === 'borrador_manual');
  for (const h of propuestosV2) {
    const revisado = await auditarHallazgo(D.token, S, h.id, { estado: 'confirmado' });
    prueba('el conductor revisa el hallazgo (lo confirma) → 200', revisado.status === 200 && revisado.body?.estado === 'confirmado', `HTTP ${revisado.status}`);
  }
  prueba('el conductor envía la versión 2 ya revisada → 200', (await enviarReporte(D.token, S)).status === 200);
  const acepta = await responderReporte(C.token, S, { aceptar: true });
  prueba('el cliente acepta → 200 aceptado', acepta.status === 200 && acepta.body?.resultado === 'aceptado', `HTTP ${acepta.status} ${JSON.stringify(acepta.body)}`);
  const ajusteTarde = await ajustarReporte(D.token, S);
  const respuestaTarde = await responderReporte(C.token, S, { aceptar: false, comentario: 'x' });
  prueba('«aceptado» es terminal: no se ajusta ni se vuelve a responder → 409', ajusteTarde.status === 409 && respuestaTarde.status === 409, `HTTP ${ajusteTarde.status}/${respuestaTarde.status}`);
  const final = await reporteVigenteBase(S);
  const filaFinal = (await admin.from('reportes_estado_inicial').select('respondido_por, respondido_at').eq('id', final.id).single()).data;
  prueba('la base registra «aceptado» con quién (el cliente) y la hora del servidor', final?.estado === 'aceptado' && filaFinal?.respondido_por === C.id && Boolean(filaFinal?.respondido_at));

  titulo('Con el reporte aceptado el conductor avanza');
  const avanza = await transicion(D.token, S, { estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero' });
  prueba('el conductor pasa a «en_camino_lavadero» → 200', avanza.status === 200, `HTTP ${avanza.status}`);

  titulo('Administrador (lee, no escribe)');
  await conAdmin('reporte', async (A) => {
    const lee = await verReporte(A.token, S);
    prueba('el administrador LEE el reporte (200)', lee.status === 200 && lee.body?.disponible === true, `HTTP ${lee.status}`);
    const escribe = await agregarHallazgo(A.token, S, { fotoId: foto.id, tipo: 'golpe' });
    prueba('el administrador NO escribe en el reporte (403)', escribe.status === 403, `HTTP ${escribe.status}`);
  });
}

// ============================================================================================== ELIMINACIÓN DE CUENTA (--con-eliminacion)
// Con cuentas DESECHABLES: deja un reporte con comentarios del conductor (sobre un hallazgo de IA, sin autor_id, y uno propio) y del cliente,
// elimina la cuenta con DELETE /cuenta (anonimizar_cuenta, migración D) y comprueba que el reporte y los hallazgos PERMANECEN y los comentarios
// libres quedan en NULL. Un hallazgo de origen «cliente» con comentario NO se borra al anonimizar al conductor.
async function escenarioEliminacion() {
  titulo('Eliminación de cuenta: el reporte permanece y los comentarios libres quedan en NULL');
  exigirMigracionD(process.env.HU15_MD5_ANONIMIZAR); // lanza ErrorSeguridad (la corrida se aborta) si D no está aplicada
  prueba('la migración D figura aplicada (md5 declarado de anonimizar_cuenta = el de la migración D)', true);

  const { C, D, vehiculoId } = await equipoBase();
  const { S, inspeccionId, fotos } = await prepararInspeccionCerrada(C, D, vehiculoId, 'eliminacion');
  const [f1, f2] = fotos;
  // Reporte con IA «simulada» (solo la base, sin proveedor): nace «generando», se le inserta un hallazgo de IA y se cierra el análisis.
  const { data: nuevo, error: eCrear } = await admin.rpc('hu15_crear_reporte', { p_inspeccion_id: inspeccionId, p_ia_activa: true });
  if (eCrear) throw new Error(`hu15_crear_reporte falló: ${eCrear.code}`);
  const reporteId = nuevo.id;
  const { data: hIA, error: eIA } = await admin.from('reporte_hallazgos').insert({ reporte_id: reporteId, foto_id: f1.id, tipo: 'golpe', confianza: 0.9, origen: 'ia', estado: 'propuesto' }).select('id').single();
  if (eIA) throw new Error(`No se pudo sembrar el hallazgo de IA: ${eIA.code} ${eIA.message}`);
  const { error: eFin } = await admin.rpc('hu15_terminar_analisis', { p_reporte_id: reporteId, p_proveedor: 'simulado', p_modelo: 'simulado', p_version_prompt: 'danos-v1', p_hash: 'simulado', p_motivo_manual: null, p_parcial: false });
  if (eFin) throw new Error(`hu15_terminar_analisis falló: ${eFin.code}`);

  const COM_IA = 'COMENTARIO-CONDUCTOR-SOBRE-IA';
  const COM_MANUAL = 'COMENTARIO-CONDUCTOR-HALLAZGO-PROPIO';
  const COM_GENERAL = 'COMENTARIO-CLIENTE-GENERAL';
  const COM_MARCA = 'COMENTARIO-CLIENTE-SOBRE-HALLAZGO';
  const COM_AGREGADO = 'COMENTARIO-CLIENTE-HALLAZGO-AGREGADO';
  const sobreIA = await auditarHallazgo(D.token, S, hIA.id, { estado: 'confirmado', comentario: COM_IA });
  const propio = await agregarHallazgo(D.token, S, { fotoId: f2.id, tipo: 'rayon', comentario: COM_MANUAL });
  const envio = await enviarReporte(D.token, S);
  prueba('preparación: el conductor comenta el hallazgo de IA, agrega uno propio y envía', sobreIA.status === 200 && propio.status === 201 && envio.status === 200, `HTTP ${sobreIA.status}/${propio.status}/${envio.status}`);
  const responde = await responderReporte(C.token, S, {
    aceptar: true,
    comentario: COM_GENERAL,
    marcas: [{ hallazgoId: hIA.id, noCoincide: true, comentario: COM_MARCA }],
    agregados: [{ fotoId: f1.id, tipo: 'abolladura', comentario: COM_AGREGADO }],
  });
  prueba('preparación: el cliente acepta con comentarios, una marca y un hallazgo agregado', responde.status === 200 && responde.body?.resultado === 'aceptado', `HTTP ${responde.status} ${JSON.stringify(responde.body)}`);

  const antes = await hallazgosDe(reporteId);
  const porOrigen = (lista, origen) => lista.find((h) => h.origen === origen);
  prueba('antes: 3 hallazgos (IA sin autor, conductor, cliente) con sus comentarios guardados', antes.length === 3 && porOrigen(antes, 'ia')?.comentario === COM_IA && porOrigen(antes, 'ia')?.autor_id === null && porOrigen(antes, 'conductor')?.comentario === COM_MANUAL && porOrigen(antes, 'cliente')?.comentario === COM_AGREGADO, JSON.stringify(antes.map((h) => [h.origen, h.comentario])));
  const cabeceraAntes = (await admin.from('reportes_estado_inicial').select('estado, version, comentario_cliente').eq('id', reporteId).single()).data;
  prueba('antes: el reporte está aceptado con el comentario general del cliente', cabeceraAntes?.estado === 'aceptado' && cabeceraAntes.comentario_cliente === COM_GENERAL);

  // El servicio debe estar en un estado que no bloquee la eliminación (HU33): finalizado.
  await llevarA(S, 'servicio_finalizado');

  // ---- 1) Se elimina al CONDUCTOR
  const eliminaD = await http_('DELETE', '/cuenta', { token: D.token });
  prueba('el conductor elimina su cuenta (DELETE /cuenta) → 200', eliminaD.status === 200, `HTTP ${eliminaD.status} ${JSON.stringify(eliminaD.body)?.slice(0, 160)}`);
  const trasD = await hallazgosDe(reporteId);
  prueba('conductor eliminado: el reporte y los 3 hallazgos permanecen', trasD.length === 3 && (await reporteVigenteBase(S))?.estado === 'aceptado');
  prueba('conductor eliminado: sus comentarios (sobre el hallazgo de IA, sin autor, y sobre el propio) quedan en NULL', porOrigen(trasD, 'ia')?.comentario === null && porOrigen(trasD, 'conductor')?.comentario === null, JSON.stringify(trasD.map((h) => [h.origen, h.comentario])));
  prueba('conductor eliminado: el hallazgo de origen «cliente» con comentario NO se borra ni se vacía', porOrigen(trasD, 'cliente')?.comentario === COM_AGREGADO && porOrigen(trasD, 'ia')?.comentario_cliente === COM_MARCA);
  const generalTrasD = (await admin.from('reportes_estado_inicial').select('comentario_cliente').eq('id', reporteId).single()).data?.comentario_cliente;
  prueba('conductor eliminado: el comentario general del cliente sigue en el reporte', generalTrasD === COM_GENERAL);
  prueba('conductor eliminado: el hallazgo propio conserva tipo y estado', porOrigen(trasD, 'conductor')?.tipo === 'rayon' && porOrigen(trasD, 'conductor')?.estado === 'agregado_a_mano');

  // ---- 2) Se elimina al CLIENTE
  const eliminaC = await http_('DELETE', '/cuenta', { token: C.token });
  prueba('el cliente elimina su cuenta (DELETE /cuenta) → 200', eliminaC.status === 200, `HTTP ${eliminaC.status} ${JSON.stringify(eliminaC.body)?.slice(0, 160)}`);
  const trasC = await hallazgosDe(reporteId);
  const cabeceraTras = (await admin.from('reportes_estado_inicial').select('estado, version, comentario_cliente').eq('id', reporteId).single()).data;
  prueba('cliente eliminado: el reporte y los 3 hallazgos permanecen (aceptado, misma versión)', trasC.length === 3 && cabeceraTras?.estado === 'aceptado' && cabeceraTras.version === cabeceraAntes.version);
  prueba('cliente eliminado: el comentario general, los de hallazgos y el del hallazgo agregado quedan en NULL', cabeceraTras?.comentario_cliente === null && trasC.every((h) => h.comentario === null && h.comentario_cliente === null), JSON.stringify(trasC.map((h) => [h.origen, h.comentario, h.comentario_cliente])));
}

async function confirmar() {
  if (!process.stdin.isTTY && !CONFIRMADO) {
    console.log('Esta prueba escribe en la base compartida y pide confirmación en una terminal interactiva: no se hizo nada.');
    return false;
  }
  const host = new URL(process.env.SUPABASE_URL).host;
  console.log(`\nVa a correr test:hu15 (${MODO}${CON_ELIMINACION ? ' + --con-eliminacion' : ''}).`);
  console.log(`   Backend:   ${API}`);
  console.log(`   Base:      ${host} (COMPARTIDA con todo el equipo)`);
  if (MODO === '--limpiar') {
    console.log('   Borra SOLO lo que una corrida anterior de este script dejó sembrado: cuentas con prefijo hu15-, dominio de prueba, marca y registro.');
  } else {
    console.log(`   Crea cuentas temporales (hu15-${CORRIDA}-N@example.com, contraseñas aleatorias), servicios, inspecciones y reportes de prueba, y los borra al final.`);
    console.log('   Crea un ADMINISTRADOR desechable (poder real) solo mientras dura la sección del administrador y lo borra apenas termina.');
    console.log('   NO llama a ningún proveedor de IA: el reporte nace manual (IA apagada).');
    if (CON_ELIMINACION) console.log('   ELIMINA con DELETE /cuenta las cuentas desechables del paso de eliminación (anonimiza sus datos; solo con la migración D aplicada).');
  }
  console.log('   Sube fotos SINTÉTICAS al bucket privado inspecciones-fotos y las borra al final (también las de una corrida que muera).');
  console.log('   NUNCA toca una cuenta que no haya creado el propio script (registro en ' + RUTA_REGISTRO + ').');
  if (CONFIRMADO) {
    console.log('   Confirmación dada con --confirmo (la persona responsable la dio por escrito antes de lanzar el script).');
    return true;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const respuesta = await rl.question('Escribe SI para continuar: ');
  rl.close();
  return respuesta.trim() === 'SI';
}

async function comprobacionesPrevias() {
  titulo('Comprobaciones previas (no escriben nada)');
  const legal = await http_('GET', '/legal').catch(() => null);
  if (!legal || legal.status !== 200) throw new Abortar(`El backend no responde en ${API} (GET /legal). Arráncalo y repite.`);
  const sinToken = await http_('GET', `/servicios/${randomUUID()}/reporte-inicial`);
  if (sinToken.status !== 401) throw new Abortar(`GET /servicios/:id/reporte-inicial sin sesión respondió ${sinToken.status} en vez de 401: el backend no tiene la HU15 desplegada.`);
  for (const tabla of ['reportes_estado_inicial', 'reporte_hallazgos']) {
    const { error } = await admin.from(tabla).select('id').limit(0);
    if (error) throw new Abortar(`${tabla} no responde (${error.code}): ¿se ejecutó la migración A de la HU15?`);
  }
  const { error: eFuncion } = await admin.rpc('hu15_crear_reporte', { p_inspeccion_id: randomUUID(), p_ia_activa: false });
  if (eFuncion?.code !== 'H1508') throw new Abortar(`hu15_crear_reporte no respondió H1508 (${eFuncion?.code ?? 'sin error'}): ¿se ejecutó la migración B de la HU15?`);
  const { error: eRpc } = await admin.rpc('hu13_registrar_toma', { p_inspeccion_id: randomUUID(), p_angulo: 'frontal', p_clave_toma: randomUUID(), p_ruta: 'x', p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 1 });
  if (eRpc?.code !== 'P0002') throw new Abortar(`hu13_registrar_toma no respondió P0002 (${eRpc?.code ?? 'sin error'}): la HU13 no está completa en la base.`);
  const { data: bucket, error: eBucket } = await admin.storage.getBucket('inspecciones-fotos');
  if (eBucket || !bucket || bucket.public !== false) throw new Abortar('El bucket privado inspecciones-fotos no existe o es público (migración D de la HU13).');
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new Abortar('No hay ningún tipo de lavado activo para sembrar servicios.');
  tipoLavadoId = tipo.id;
  prueba('Comprobaciones previas: backend con la HU15, migraciones A y B de la HU15 ejecutadas, datos base disponibles', true);
}

// ---------------------------------------------------------------------------------------- --limpiar
// Borra lo que una corrida anterior dejó sembrado (murió sin pasar por el finally). Solo cuentas con prefijo hu15-, dominio de
// prueba, marca Y registro (evaluarHuerfano); no crea nada. Lo que no figure en el registro NO se toca: solo se reporta.
async function modoLimpiar() {
  titulo('Limpieza de lo sembrado por corridas anteriores');
  const borrados = await barrerHuerfanos();
  nota(`Cuentas de prueba borradas (con todo lo que sembraron): ${borrados}`);
  const vivas = await cuentasDesechablesRestantes({ admin });
  console.log(`cuentas desechables restantes: ${vivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu15- y marca) en Auth',
    vivas.length === 0,
    vivas.length > 0 ? `no figuran en el registro de este equipo y NO se tocan; revísalas a mano → ${vivas.map((c) => c.id).join(', ')}` : '',
  );
}

// ---------------------------------------------------------------------------------------- --prueba-en-seco
// SOLO LEE: selects de 0 filas, lecturas de Auth y de Storage, y llamadas a las funciones con argumentos que se rechazan antes de
// tocar nada. No crea, actualiza ni borra, no escribe el registro ni barre huérfanos, y no pide confirmación.
const TABLAS_DEL_SEMBRADO = [
  ['clientes', 'user_id, correo, telefono, nombre, apellido, cedula, rostro_verificado'],
  ['conductores', 'user_id, licencia_conduccion, vencimiento_licencia, estado_verificacion, estado_disponibilidad, rostro_verificado'],
  ['vehiculos', 'cliente_id, placa, marca, linea, color, numero_motor, chasis, licencia_transito, propietario_nombres, cedula_propietario'],
  ['servicios', 'id, cliente_id, vehiculo_id, conductor_id, tipo_lavado_id, estado, fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega'],
  ['inspecciones', 'id, servicio_id, tipo, estado, cerrada_por, cerrada_at, version_plantilla, observaciones_conductor'],
  ['inspeccion_fotos', 'id, inspeccion_id, angulo, foto_url, intento, estado, clave_toma, metricas, aceptable, problemas, con_advertencias, confirmada_por, confirmada_at, created_at'],
  ['reportes_estado_inicial', 'id, inspeccion_id, servicio_id, version, estado, generado_por, motivo_manual, ronda, respondido_por, respondido_at, comentario_cliente'],
  ['reporte_hallazgos', 'id, reporte_id, foto_id, tipo, origen, estado, comentario, comentario_cliente, no_coincide, autor_id, confianza'],
  ['administradores', 'user_id, rol'],
  ['tipos_lavado', 'id, activo'],
  ['documentos_legales', 'tipo, version, activo'],
  ['aceptaciones_politica', 'user_id, tipo, version'],
  ['estado_cuenta', 'user_id, estado'],
  ['verificaciones_rostro', 'user_id'],
  ['solicitudes_eliminacion', 'user_id'],
];
async function pruebaEnSeco() {
  titulo(`Prueba en seco (no escribe nada). Backend: ${API}`);
  const faltan = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_PUBLISHABLE_KEY'].filter((v) => !process.env[v]);
  prueba('variables de entorno de Supabase presentes en backend/.env', faltan.length === 0, faltan.length ? `faltan: ${faltan.join(', ')}` : '');
  if (faltan.length > 0) return;
  nota(`Base: ${new URL(process.env.SUPABASE_URL).host} · HU15_API_URL ${process.env.HU15_API_URL ? 'definida' : 'sin definir (se usaría http://localhost:3000)'}`);
  prueba('la URL del backend es válida', Boolean(new URL(API).host));

  for (const [tabla, columnas] of TABLAS_DEL_SEMBRADO) {
    const { error } = await admin.from(tabla).select(columnas).limit(0);
    prueba(`la tabla ${tabla} responde con todas las columnas que usa el script`, !error, error ? `${error.code}: ${error.message}` : '');
  }
  const { error: eCrear } = await admin.rpc('hu15_crear_reporte', { p_inspeccion_id: randomUUID(), p_ia_activa: false });
  prueba('hu15_crear_reporte existe y rechaza una inspección inexistente (H1508) sin escribir', eCrear?.code === 'H1508', eCrear ? eCrear.code : 'respondió sin error');
  const { error: eRegistrar } = await admin.rpc('hu13_registrar_toma', { p_inspeccion_id: randomUUID(), p_angulo: 'frontal', p_clave_toma: randomUUID(), p_ruta: 'x', p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 1 });
  prueba('hu13_registrar_toma existe y rechaza una inspección inexistente (P0002) sin escribir', eRegistrar?.code === 'P0002', eRegistrar ? eRegistrar.code : 'respondió sin error');
  const { data: bucket, error: eBucket } = await admin.storage.getBucket('inspecciones-fotos');
  prueba('el bucket inspecciones-fotos existe y es PRIVADO', !eBucket && bucket?.public === false, eBucket ? eBucket.message : `público: ${bucket?.public}`);
  const { data: documentos, error: eDocumentos } = await admin.from('documentos_legales').select('tipo').eq('activo', true);
  const activos = new Set((documentos ?? []).map((d) => d.tipo));
  const sinDocumento = POLITICAS_OBLIGATORIAS.filter((t) => !activos.has(t));
  prueba('hay un documento legal activo para cada política que acepta el sembrado', !eDocumentos && sinDocumento.length === 0, eDocumentos ? eDocumentos.code : sinDocumento.join(', '));
  const { error: eAuth } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  prueba('la llave de servicio puede consultar Auth (listUsers)', !eAuth, eAuth?.message ?? '');

  const legal = await http_('GET', '/legal').catch(() => null);
  prueba('el backend responde (GET /legal)', legal?.status === 200, legal ? `HTTP ${legal.status}` : 'sin respuesta');
  const sinToken = await http_('GET', `/servicios/${randomUUID()}/reporte-inicial`).catch(() => null);
  prueba('el backend tiene la HU15 desplegada (reporte sin sesión responde 401)', sinToken?.status === 401, sinToken ? `HTTP ${sinToken.status}` : 'sin respuesta');

  const cuentas = await cuentasDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  const admins = await adminsDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  prueba('no hay cuentas desechables (prefijo hu15- y marca) de corridas anteriores', Array.isArray(cuentas) && cuentas.length === 0, Array.isArray(cuentas) ? `${cuentas.length}` : cuentas.error.message);
  prueba('no hay administradores desechables con poder real', Array.isArray(admins) && admins.length === 0, Array.isArray(admins) ? `${admins.length}` : admins.error.message);

  // El paso de eliminación SOLO se lista: no se ejecuta en seco, aunque venga --con-eliminacion.
  titulo('Paso de eliminación de cuenta (--con-eliminacion): solo se lista, no se ejecuta');
  nota('1. Se exige --confirmo y la migración D aplicada (HU15_MD5_ANONIMIZAR = md5 de la migración D); si no, el paso sale OMITIDA (no falla).');
  nota('2. Cuentas desechables: un conductor y un cliente con un reporte aceptado (hallazgo de IA sin autor, uno del conductor, uno del cliente, comentarios).');
  nota('3. DELETE /cuenta del conductor: el reporte y los hallazgos permanecen; sus comentarios (también el del hallazgo de IA) quedan en NULL; el hallazgo de origen «cliente» con comentario NO se borra.');
  nota('4. DELETE /cuenta del cliente: el reporte y los hallazgos permanecen; sus comentarios libres quedan en NULL.');
  const estadoD = estadoDeMigracionD((process.env.HU15_MD5_ANONIMIZAR ?? '').trim().toLowerCase());
  nota(`Estado declarado de la migración D (HU15_MD5_ANONIMIZAR): ${process.env.HU15_MD5_ANONIMIZAR ? estadoD : 'sin declarar (el paso se negaría)'}`);
  nota('Sin crear, actualizar ni borrar nada. Si todo salió PASS, se puede correr la prueba real con --confirmo.');
}
if (SECO) {
  await pruebaEnSeco().catch((e) => prueba('la prueba en seco terminó sin errores inesperados', false, e.message));
  const falla = resultados.filter((x) => !x).length;
  console.log(`\n${falla === 0 ? 'PASS' : 'FAIL'}: ${resultados.length - falla}/${resultados.length} comprobaciones correctas (prueba en seco)`);
  process.exit(falla ? 1 : 0);
}

let abortado = false;
try {
  if (!(await confirmar())) process.exit(0);

  if (MODO === '--limpiar') {
    await modoLimpiar();
  } else {
    await comprobacionesPrevias();

    const huerfanos = await barrerHuerfanos();
    if (huerfanos > 0) nota(`Se borraron ${huerfanos} cuenta(s) de prueba de una corrida anterior que murió sin limpiar (todas figuraban en el registro y tenían la marca).`);
    // Búsqueda DIRECTA en Auth (prefijo + marca), no solo por el registro: lo que no figure en el registro NO se borra solo.
    const previas = await cuentasDesechablesRestantes({ admin });
    if (previas.length > 0) nota(`⚠ Hay ${previas.length} cuenta(s) con prefijo hu15- y marca que NO se pudieron barrer (no figuran en el registro de este equipo). No se tocan; se reportarán al final como restantes y la corrida fallará hasta que las revises a mano.`);

    await escenarioReporte();
    if (CON_ELIMINACION) {
      // Sin la migración D declarada el paso se OMITE (no falla ni siembra nada); exigirMigracionD dentro del paso es la segunda defensa.
      const estadoD = estadoDeMigracionD((process.env.HU15_MD5_ANONIMIZAR ?? '').trim().toLowerCase());
      if (estadoD === 'aplicada') await escenarioEliminacion();
      else {
        const motivo = !process.env.HU15_MD5_ANONIMIZAR ? 'HU15_MD5_ANONIMIZAR sin declarar' : estadoD === 'sin_aplicar' ? 'la migración D no está aplicada (md5 de la HU33)' : 'md5 desconocido: no se pudo confirmar la migración D';
        saltada('paso de eliminación de cuenta', motivo);
      }
    }
  }
} catch (e) {
  abortado = true;
  if (e instanceof Abortar || e instanceof ErrorSeguridad) {
    console.log(`\n⛔ ${e.message}`);
    if (e instanceof ErrorSeguridad) console.log('   La corrida se aborta: no se borra nada más que lo que la guardia permite.');
  } else {
    prueba('El script terminó sin errores inesperados', false, e.stack ?? e.message);
  }
} finally {
  titulo('Limpieza');
  const { sinBorrar } = await limpiar().catch((e) => ({ sinBorrar: [`error de limpieza: ${e.message}`] }));
  if (restos) {
    console.log(`Quedó sin limpiar → ${Object.entries(restos).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    prueba('limpieza completa: no queda ninguna fila ni cuenta temporal (todo en 0)', Object.values(restos).every((n) => n === 0) && sinBorrar.length === 0);
  }
  if (sinBorrar.length > 0) console.log(`⚠ Cuentas que la guardia NO dejó borrar (revisar a mano): ${sinBorrar.join('; ')}`);
  // Conteo final DIRECTO en la base (prefijo hu15- + marca en app_metadata, de cualquier corrida), no por el registro.
  const cuentasVivas = await cuentasDesechablesRestantes({ admin }).catch((e) => [{ id: `no se pudo contar: ${e.message}`, email: '' }]);
  console.log(`cuentas desechables restantes: ${cuentasVivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu15- y marca) en Auth',
    cuentasVivas.length === 0,
    cuentasVivas.length > 0 ? `ATENCIÓN: revisa y borra a mano → ${cuentasVivas.map((c) => c.id).join(', ')}` : '',
  );
  const vivos = await adminsDesechablesRestantes({ admin }).catch((e) => [`no se pudo contar: ${e.message}`]);
  console.log(`admins desechables restantes: ${vivos.length}`);
  prueba(
    'no queda ningún administrador desechable con poder real',
    vivos.length === 0,
    vivos.length > 0 ? `ATENCIÓN: bórralos a mano de la tabla administradores y de Auth → ${vivos.join(', ')}` : '',
  );
}
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${fallos === 0 && !abortado ? 'PASS' : 'FAIL'}: ${resultados.length - fallos}/${resultados.length} comprobaciones correctas${saltadas ? `, ${saltadas} omitidas (no cuentan como aprobadas)` : ''}${abortado ? ' (corrida abortada)' : ''}`);
process.exit(fallos || abortado ? 1 : 0);
