// HU18 (versión REDUCIDA): prueba de punta a punta, por HTTP contra el backend y contra la base, de la inspección FINAL del vehículo
// (servicios/:id/inspeccion-final): abrirla, subir y confirmar tomas, excepciones (tope y sustitución), cierre, el candado hacia
// «vehiculo_entregado» (capa 1 del backend y ES425 de la base), el bypass del administrador con motivo, el acceso (cliente 403, conductor
// ajeno 404) y, con --con-eliminacion, la eliminación de cuentas con una final cerrada.
//
// Uso (desde backend/, con el backend desplegado; por defecto http://localhost:3000):
//   npm run test:hu18 -- --prueba-en-seco                    → NO crea ni borra nada: valida variables, tablas, funciones, bucket y backend; LISTA el paso de eliminación
//   npm run test:hu18 -- --confirmo                          → el flujo completo (IA no interviene: la final no usa IA)
//   npm run test:hu18 -- --confirmo --con-eliminacion        → el mismo flujo + eliminar cuentas desechables con una final cerrada
//   npm run test:hu18 -- --limpiar --confirmo                → borra lo que una corrida anterior (que murió sin limpiar) dejó sembrado
//   HU18_API_URL=http://localhost:3100 para apuntar a otro puerto.
//
// SEGURIDAD (ver hu18-seguridad.mjs y su prueba):
//  - Se niega a correr sin --confirmo, contra una base distinta de la esperada (evaluarBase) o con cuentas que no sean desechables.
//  - Solo conoce las cuentas que ÉL crea (correo hu18-<corrida>-<n>@example.com, app_metadata.hu18_prueba = <corrida>, contraseña aleatoria).
//    No recibe correos, ids ni tokens de fuera.
//  - REGISTRO persistente en el directorio temporal: anota el correo ANTES de crear la cuenta; la siguiente corrida (o --limpiar) barre los
//    huérfanos solo si prefijo + dominio + marca + registro coinciden.
//  - El administrador desechable (poder real) se crea justo antes de la sección que lo usa y se borra apenas termina.
//  - Las fotos son SINTÉTICAS generadas por código (nunca fotos reales). Las contraseñas y los tokens viven en memoria.
//
// ESCRIBE en la base y en Storage compartidos (cuentas, servicios, inspecciones, excepciones y fotos de prueba que luego borra): lo ejecuta
// Sofía. NO lo ejecuta Claude.
//
// ES425 (migración C): mientras la migración C no esté ejecutada, esa comprobación sale OMITIDA (no cuenta como aprobada) y se restaura el
// estado del servicio de prueba; la capa 1 del backend se prueba siempre.

import { randomInt, randomUUID } from 'node:crypto';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  ErrorSeguridad,
  MARCA,
  adminsDesechablesRestantes,
  contrasenaAleatoria,
  correoDe,
  crearGuardia,
  crearRegistro,
  cuentasDesechablesRestantes,
  evaluarArgumentos,
  evaluarBase,
  evaluarHuerfano,
  lineaId,
  lineaIntencion,
  lineaLimpia,
} from './hu18-seguridad.mjs';
try {
  process.loadEnvFile('.env');
} catch {
  console.error('No se encontró backend/.env: corre el script desde backend/ (npm run test:hu18).');
  process.exit(2);
}

let ARGS;
try {
  ARGS = evaluarArgumentos(process.argv.slice(2));
  evaluarBase(process.env.SUPABASE_URL);
} catch (e) {
  console.error(`${e.message}. Solo se admiten --confirmo, --con-eliminacion y UNO de: --limpiar, --prueba-en-seco. El script no recibe correos, ids ni tokens.`);
  process.exit(2);
}
let createClient;
try {
  ({ createClient } = await import('@supabase/supabase-js'));
} catch {
  console.error('No se pudo cargar @supabase/supabase-js: ejecuta npm ci en backend/.');
  process.exit(2);
}
// jpeg-js solo hace falta para las fotos sintéticas: si no carga, la prueba en seco lo dice y el flujo completo se detiene con un mensaje claro.
let jpeg = null;
try {
  jpeg = (await import('jpeg-js')).default;
} catch {
  jpeg = null;
}

const MODO = ARGS.modo;
const SECO = ARGS.seco;
const CON_ELIMINACION = ARGS.conEliminacion;
const API = (process.env.HU18_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const guardia = crearGuardia({ admin, corrida: CORRIDA });
const RUTA_REGISTRO = join(tmpdir(), 'flashwash-hu18-registro.jsonl');
const leerRegistro = () => crearRegistro(existsSync(RUTA_REGISTRO) ? readFileSync(RUTA_REGISTRO, 'utf8') : '');
const anotar = (linea) => appendFileSync(RUTA_REGISTRO, linea);

// ---------------------------------------------------------------------------------------------- utilidades
const resultados = [];
let saltadas = 0;
// Las últimas peticiones HTTP (método, ruta, código y cuerpo recortado; nunca el token ni las URL firmadas). Cada FAIL las imprime.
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

async function http_(metodo, ruta, { token, cuerpo, formulario } = {}) {
  const res = await fetch(API + ruta, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}),
    ...(formulario ? { body: formulario } : {}),
    signal: AbortSignal.timeout(60_000),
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
const nuevaLicencia = () => `HU18L${CORRIDA}${randomInt(1_000_000)}`;
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const DIRECCION = `Calle HU18 ${CORRIDA} # 1-23 (prueba)`;

// Lo que crea el script, para limpiarlo y contarlo.
const rastro = { users: [], clientes: [], conductores: [], vehiculos: [], servicios: [], inspecciones: [] };
let contadorCuentas = 0;
let tipoLavadoId = null;
const BUCKET = 'inspecciones-fotos';

// ---------------------------------------------------------------------------------------------- limpieza
async function borrar(tabla, columna, valores) {
  const lista = [...new Set(valores.filter(Boolean))];
  if (lista.length === 0) return;
  const { error } = await admin.from(tabla).delete().in(columna, lista);
  if (error) nota(`⚠ no se pudo borrar de ${tabla}.${columna}: ${error.code}`);
}

// Quita del bucket los objetos de las inspecciones de PRUEBA. Solo carpetas cuyo nombre es el id de una inspección de este conjunto.
async function borrarObjetos(servicios, inspecciones) {
  const lista = new Set(inspecciones);
  if (servicios.size > 0) {
    const { data } = await admin.from('inspecciones').select('id').in('servicio_id', [...servicios]);
    for (const i of data ?? []) lista.add(i.id);
  }
  for (const inspeccionId of lista) {
    const { data } = await admin.storage.from(BUCKET).list(inspeccionId, { limit: 1000 });
    const rutas = (data ?? []).filter((o) => o.id).map((o) => `${inspeccionId}/${o.name}`);
    if (rutas.length > 0) {
      const { error } = await admin.storage.from(BUCKET).remove(rutas);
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
  // Los objetos de Storage ANTES de las filas: la cascada borra las filas pero NO los objetos del bucket.
  await borrarObjetos(servicios, c.inspecciones ?? []);
  // Primero los administradores: son lo único de estas cuentas con poder real.
  await borrar('administradores', 'user_id', c.users ?? []);
  await borrar('servicios', 'id', [...servicios]); // historial, inspecciones, fotos y excepciones caen en cascada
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

// Huérfanos de una corrida anterior que murió sin pasar por el finally. Solo con prefijo + dominio + marca + registro (evaluarHuerfano).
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
    const { data } = await admin.storage.from(BUCKET).list(id, { limit: 1000 });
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
  // Segunda pasada sobre Storage: una petición en vuelo pudo subir un objeto DESPUÉS del primer barrido.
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
    serviciosPorConductor: await cuenta('servicios', 'conductor_id', conjunto.conductores),
    vehiculos: await cuenta('vehiculos', 'cliente_id', conjunto.clientes),
    clientes: await cuenta('clientes', 'id', conjunto.clientes),
    conductores: await cuenta('conductores', 'id', conjunto.conductores),
    inspecciones: await cuenta('inspecciones', 'servicio_id', conjunto.servicios),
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
// Columnas reales de servicios, vehiculos y tipos_lavado: las mismas de specs/HU18-inspeccion-final/sql/crear-servicio-prueba-final.sql.
async function ins(tabla, fila) {
  const { data, error } = await admin.from(tabla).insert(fila).select('id').single();
  if (error) throw new Error(`No se pudo sembrar ${tabla}: ${error.code} ${error.message}`);
  return data.id;
}

// Cuenta de Auth de prueba (correo verificado, con la marca y contraseña aleatoria) con sesión. rol null = sin rol.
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
    nombre: 'PruebaHU18',
    apellido: `Apellido${contadorCuentas}`,
    cedula: nuevaCedula(),
    fecha_nacimiento: '10-MAY-1995',
    fecha_expedicion: '02-DIC-2015',
    lugar_expedicion: 'BOGOTA D.C.',
    tipo_sangre: 'O+',
    sexo: 'F',
    foto_perfil_url: 'https://hu18.invalid/perfil.jpg',
    foto_cedula_url: 'https://hu18.invalid/cedula.jpg',
    reconocimiento_facial_url: 'https://hu18.invalid/rostro.jpg',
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
      foto_licencia_url: 'https://hu18.invalid/licencia.jpg',
      estado_verificacion: 'verificado',
      estado_disponibilidad: 'disponible',
      ...base,
    });
    cuenta.conductorId = id;
    rastro.conductores.push(id);
  }
  return cuenta;
}

// Documentos que cada rol debe tener aceptados para pasar el guard de re-aceptación (como en test:hu15).
const POLITICAS_POR_ROL = {
  cliente: ['terminos', 'privacidad', 'biometria'],
  conductor: ['terminos_conductor', 'privacidad', 'antecedentes', 'biometria'],
};
const POLITICAS_OBLIGATORIAS = ['terminos', 'terminos_conductor', 'privacidad', 'antecedentes'];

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
    propietario_nombres: 'PROPIETARIO HU18',
    cedula_propietario: nuevaCedula().slice(0, 12),
  });
  rastro.vehiculos.push(id);
  return id;
}

// Servicio «solicitado» (el trigger fija el precio). Se lleva a otro estado con `llevarA` (UPDATE directo, sin pasar por el motor).
async function sembrarServicio(cliente, vehiculoId, etiqueta = '') {
  const id = await ins('servicios', {
    cliente_id: cliente.clienteId,
    vehiculo_id: vehiculoId,
    tipo_lavado_id: tipoLavadoId,
    fecha_hora_recogida: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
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
    fila[m[1]] = /correo|email/.test(m[1]) ? cuenta.email : 'PruebaHU18';
  }
  throw new Error('No se pudo sembrar administradores: demasiadas columnas obligatorias');
}

// El administrador desechable tiene poder real: se crea justo antes de usarlo y se borra apenas termina la sección, pase lo que pase.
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

// Lo estable de una respuesta de error: estado, código y mensaje (el cuerpo completo pudiera traer datos que cambian en cada llamada).
const estable = (r) => JSON.stringify([r.status, r.body?.code ?? null, r.body?.message ?? null]);

// ------------------------------------------------------------------------------------------------ llamadas
const transicion = (token, servicioId, cuerpo) => http_('POST', `/servicios/${servicioId}/transicion`, { token, cuerpo });
const abrirInicial = (token, servicioId) => http_('POST', `/servicios/${servicioId}/inspeccion`, { token, cuerpo: {} });
const confirmarInicial = (token, servicioId, fotoId) => http_('POST', `/servicios/${servicioId}/inspeccion/fotos/${fotoId}/confirmar`, { token, cuerpo: {} });
const cerrarInicial = (token, servicioId) => http_('POST', `/servicios/${servicioId}/inspeccion/cerrar`, { token, cuerpo: {} });

const FINAL = (servicioId) => `/servicios/${servicioId}/inspeccion-final`;
const verFinal = (token, servicioId) => http_('GET', FINAL(servicioId), { token });
const abrirFinal = (token, servicioId) => http_('POST', FINAL(servicioId), { token, cuerpo: {} });
const guiaFinal = (token, servicioId, angulo) => http_('GET', `${FINAL(servicioId)}/angulos/${angulo}/foto-inicial`, { token });
const confirmarFinal = (token, servicioId, fotoId, cuerpo = {}) => http_('POST', `${FINAL(servicioId)}/fotos/${fotoId}/confirmar`, { token, cuerpo });
const registrarExcepcion = (token, servicioId, cuerpo) => http_('POST', `${FINAL(servicioId)}/excepciones`, { token, cuerpo });
const retirarExcepcion = (token, servicioId, excepcionId) => http_('POST', `${FINAL(servicioId)}/excepciones/${excepcionId}/retirar`, { token, cuerpo: {} });
const cerrarFinal = (token, servicioId) => http_('POST', `${FINAL(servicioId)}/cerrar`, { token, cuerpo: {} });
function subirFinal(token, servicioId, angulo, claveToma, bytes) {
  const formulario = new FormData();
  formulario.append('angulo', angulo);
  formulario.append('claveToma', claveToma);
  formulario.append('file', new Blob([bytes], { type: 'image/jpeg' }), 'foto.jpg');
  return http_('POST', `${FINAL(servicioId)}/fotos`, { token, formulario });
}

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
// Textura nítida con la «semilla» de cada toma (cada foto es distinta).
function fotoNitida(semilla, ancho = 1280, alto = 720) {
  if (!jpeg) throw new Abortar('No se pudo cargar jpeg-js (ejecuta npm ci en backend/): no se pueden generar las fotos sintéticas.');
  const rnd = aleatorio(semilla);
  const datos = Buffer.alloc(ancho * alto * 4);
  for (let p = 0; p < ancho * alto; p++) {
    const v = 30 + Math.floor(rnd() * 195);
    datos[p * 4] = v;
    datos[p * 4 + 1] = v;
    datos[p * 4 + 2] = v;
    datos[p * 4 + 3] = 255;
  }
  return jpeg.encode({ data: datos, width: ancho, height: alto }, 80).data;
}
const OBLIGATORIOS = [
  'frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo',
  'rueda_delantera_izquierda', 'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'rueda_trasera_derecha', 'tablero',
];
let semillaFoto = 100;
const nuevaClave = () => randomUUID();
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

// ----------------------------------------------------------------------------------------- lecturas de la base
const inspeccionDe = async (servicioId, tipo) =>
  (await admin.from('inspecciones').select('id, estado, cerrada_por, cerrada_at').eq('servicio_id', servicioId).eq('tipo', tipo).maybeSingle()).data;
const fotosDe = async (inspeccionId) =>
  (await admin.from('inspeccion_fotos').select('id, angulo, estado').eq('inspeccion_id', inspeccionId)).data ?? [];
const excepcionesDe = async (inspeccionId) =>
  (await admin.from('inspeccion_excepciones').select('id, angulo, motivo, estado').eq('inspeccion_id', inspeccionId)).data ?? [];
const estadoDe = async (servicioId) => (await admin.from('servicios').select('estado').eq('id', servicioId).single()).data?.estado;
const historialDe = async (servicioId) =>
  (await admin.from('historial_estados').select('estado, rol, motivo').eq('servicio_id', servicioId).order('created_at', { ascending: true })).data ?? [];

async function equipoBase() {
  const C = await crearCuenta('cliente', { rol: 'cliente' });
  await aceptarPoliticas(C);
  const vehiculoId = await sembrarVehiculo(C);
  const D = await crearCuenta('conductor', { rol: 'conductor' });
  await aceptarPoliticas(D);
  return { C, D, vehiculoId };
}

// Registra una toma en una inspección (los objetos van directo al bucket y se registran con la función de la HU13) y la confirma por la API
// que corresponda. Así no se agota el cupo de subidas del backend.
async function tomaConfirmada(confirmar, token, servicioId, inspeccionId, angulo) {
  const ruta = `${inspeccionId}/${randomUUID()}.jpg`;
  await subirObjeto(ruta, relleno());
  const { data, error } = await admin.rpc('hu13_registrar_toma', {
    p_inspeccion_id: inspeccionId, p_angulo: angulo, p_clave_toma: nuevaClave(), p_ruta: ruta, p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 8,
  });
  if (error) throw new Error(`hu13_registrar_toma falló para ${angulo}: ${error.code}`);
  const confirmada = await confirmar(token, servicioId, data.foto.id);
  if (confirmada.status !== 200) throw new Error(`No se pudo confirmar ${angulo}: HTTP ${confirmada.status}`);
  return data.foto.id;
}

// Servicio con la inspección INICIAL cerrada (10 obligatorias confirmadas) y llevado a «en_camino_regreso», asignado al conductor.
async function servicioEnRegreso(C, D, vehiculoId, etiqueta, { conInicial = true } = {}) {
  const S = await sembrarServicio(C, vehiculoId, etiqueta);
  if (conInicial) {
    await llevarA(S, 'inspeccion_inicial', D);
    const abierta = await abrirInicial(D.token, S);
    if (abierta.status !== 200) throw new Error(`No se pudo abrir la inspección inicial de ${etiqueta}: HTTP ${abierta.status}`);
    const inicial = await inspeccionDe(S, 'inicial');
    rastro.inspecciones.push(inicial.id);
    for (const angulo of OBLIGATORIOS) await tomaConfirmada(confirmarInicial, D.token, S, inicial.id, angulo);
    const cierre = await cerrarInicial(D.token, S);
    if (cierre.status !== 200) throw new Error(`No se pudo cerrar la inspección inicial de ${etiqueta}: HTTP ${cierre.status}`);
  }
  await llevarA(S, 'en_camino_regreso', D);
  return S;
}

// Inspección FINAL cerrada: abre, confirma todos los ángulos exigidos salvo `excepciones` (que justifica con un motivo) y cierra.
async function finalCerrada(C, D, vehiculoId, etiqueta, excepciones = 0) {
  const S = await servicioEnRegreso(C, D, vehiculoId, etiqueta);
  const abierta = await abrirFinal(D.token, S);
  if (![200, 201].includes(abierta.status)) throw new Error(`No se pudo abrir la inspección final de ${etiqueta}: HTTP ${abierta.status}`);
  const final = await inspeccionDe(S, 'final');
  rastro.inspecciones.push(final.id);
  const exigidos = abierta.body.angulos.filter((a) => a.exigido).map((a) => a.id);
  const motivo = abierta.body.motivos[0].codigo;
  for (const [i, angulo] of exigidos.entries()) {
    if (i < excepciones) {
      const r = await registrarExcepcion(D.token, S, { angulo, motivo });
      if (r.status !== 201) throw new Error(`No se pudo registrar la excepción de ${angulo}: HTTP ${r.status}`);
    } else {
      await tomaConfirmada(confirmarFinal, D.token, S, final.id, angulo);
    }
  }
  const cierre = await cerrarFinal(D.token, S);
  if (cierre.status !== 200) throw new Error(`No se pudo cerrar la inspección final de ${etiqueta}: HTTP ${cierre.status}`);
  return { S, finalId: final.id };
}

// =============================================================================================== ESCENARIO 1 · la inspección final
async function escenarioFinal() {
  titulo('Inspección final: acceso, abrir, tomas, excepciones (tope y sustitución), cierre y entrega');
  const { C, D, vehiculoId } = await equipoBase();
  const D2 = await crearCuenta('conductor-ajeno', { rol: 'conductor' });
  await aceptarPoliticas(D2);
  const S = await servicioEnRegreso(C, D, vehiculoId, 'final');

  titulo('Acceso');
  prueba('sin sesión → 401', (await verFinal(undefined, S)).status === 401);
  const ajeno = await verFinal(D2.token, S);
  const inexistente = await verFinal(D.token, randomUUID());
  prueba('otro conductor → 404 con el MISMO código y mensaje que un servicio inexistente', ajeno.status === 404 && inexistente.status === 404 && estable(ajeno) === estable(inexistente), `HTTP ${ajeno.status}/${inexistente.status}`);
  prueba('otro conductor no puede abrir la final → 404', (await abrirFinal(D2.token, S)).status === 404);
  prueba('el cliente no ve la final → 403', (await verFinal(C.token, S)).status === 403);
  prueba('el cliente no abre la final → 403', (await abrirFinal(C.token, S)).status === 403);

  titulo('Abrir');
  const abierta = await abrirFinal(D.token, S);
  const vista = abierta.body;
  const exigidos = (vista?.angulos ?? []).filter((a) => a.exigido).map((a) => a.id);
  prueba('el conductor asignado abre la final → 200/201 con los ángulos exigidos y los motivos del servidor', [200, 201].includes(abierta.status) && exigidos.length >= 4 && vista.motivos?.length >= 1 && Number.isInteger(vista.maxExcepciones), `HTTP ${abierta.status} exigidos ${exigidos.length}`);
  if (![200, 201].includes(abierta.status) || exigidos.length < 4) throw new Abortar('La final no abrió como se esperaba: se omite el resto del escenario.');
  const otraVez = await abrirFinal(D.token, S);
  prueba('abrirla otra vez es idempotente → 200 y una sola final', otraVez.status === 200 && (await admin.from('inspecciones').select('id').eq('servicio_id', S).eq('tipo', 'final')).data?.length === 1, `HTTP ${otraVez.status}`);
  const final = await inspeccionDe(S, 'final');
  rastro.inspecciones.push(final.id);
  const guia = await guiaFinal(D.token, S, exigidos[0]);
  prueba('la foto inicial de guía está disponible para el conductor', guia.status === 200 && guia.body?.disponible === true && typeof guia.body.url === 'string', `HTTP ${guia.status}`);
  prueba('el cliente no pide la foto de guía → 403', (await guiaFinal(C.token, S, exigidos[0])).status === 403);

  titulo('Cierre prematuro y candado de la capa 1 (backend)');
  const prematuro = await cerrarFinal(D.token, S);
  prueba('cerrar con ángulos sin cubrir → 409 FALTAN_ANGULOS con la lista', prematuro.status === 409 && prematuro.body?.code === 'FALTAN_ANGULOS' && Array.isArray(prematuro.body.faltan) && prematuro.body.faltan.length === exigidos.length, `HTTP ${prematuro.status}`);
  const sinCerrar = await transicion(D.token, S, { estadoEsperado: 'en_camino_regreso', estadoDestino: 'vehiculo_entregado' });
  prueba('con la final abierta el conductor NO entrega → 409 con el mensaje del candado', sinCerrar.status === 409 && /inspecci[oó]n final/i.test(JSON.stringify(sinCerrar.body)), `HTTP ${sinCerrar.status}`);
  prueba('el servicio sigue en «en_camino_regreso»', (await estadoDe(S)) === 'en_camino_regreso');

  titulo('Tomas');
  const max = vista.maxExcepciones;
  const nFotos = exigidos.length - (max + 1); // deja max + 1 ángulos pendientes para probar el tope
  const clave = nuevaClave();
  const subida = await subirFinal(D.token, S, exigidos[0], clave, fotoNitida(semillaFoto++));
  const fotoApi = subida.body?.foto;
  prueba('subir una toma sintética por la API → 201 con su id', subida.status === 201 && typeof fotoApi?.id === 'string', `HTTP ${subida.status}`);
  const repetida = await subirFinal(D.token, S, exigidos[0], clave, fotoNitida(semillaFoto++));
  prueba('reintentar con la MISMA claveToma → 200 y la misma foto (sin duplicar)', repetida.status === 200 && repetida.body?.foto?.id === fotoApi?.id, `HTTP ${repetida.status}`);
  let conAviso = await confirmarFinal(D.token, S, fotoApi?.id);
  if (conAviso.status === 409) conAviso = await confirmarFinal(D.token, S, fotoApi?.id, { aceptoAdvertencias: true });
  prueba('el conductor confirma la toma → 200', conAviso.status === 200, `HTTP ${conAviso.status}`);
  for (const angulo of exigidos.slice(1, nFotos)) await tomaConfirmada(confirmarFinal, D.token, S, final.id, angulo);
  const confirmadas = (await fotosDe(final.id)).filter((f) => f.estado === 'confirmada');
  prueba(`quedan ${nFotos} ángulos con foto confirmada en la base`, confirmadas.length === nFotos, `${confirmadas.length}`);

  titulo('Excepciones: lista cerrada, tope y sustitución');
  const pendientes = exigidos.slice(nFotos);
  const motivos = vista.motivos.map((m) => m.codigo);
  prueba('un motivo fuera de la lista → 400', (await registrarExcepcion(D.token, S, { angulo: pendientes[0], motivo: 'porque_si' })).status === 400);
  const conFoto = await registrarExcepcion(D.token, S, { angulo: exigidos[0], motivo: motivos[0] });
  prueba('un ángulo que ya tiene foto confirmada no admite excepción → 409 EXCEPCION_NO_PERMITIDA', conFoto.status === 409 && conFoto.body?.code === 'EXCEPCION_NO_PERMITIDA', `HTTP ${conFoto.status}`);
  const primeras = [];
  for (const angulo of pendientes.slice(0, max)) primeras.push(await registrarExcepcion(D.token, S, { angulo, motivo: motivos[0] }));
  prueba(`registrar ${max} excepciones (el máximo) → 201 cada una`, primeras.every((r) => r.status === 201 && r.body?.excepcion?.estado === 'activa'), primeras.map((r) => r.status).join('/'));
  const repetidaExc = await registrarExcepcion(D.token, S, { angulo: pendientes[0], motivo: motivos[0] });
  prueba('repetir la misma excepción es idempotente → 200', repetidaExc.status === 200, `HTTP ${repetidaExc.status}`);
  const otroMotivo = await registrarExcepcion(D.token, S, { angulo: pendientes[0], motivo: motivos[1] ?? motivos[0] });
  prueba('otro motivo en un ángulo que ya tiene excepción → 409 EXCEPCION_YA_REGISTRADA', otroMotivo.status === 409 && otroMotivo.body?.code === 'EXCEPCION_YA_REGISTRADA', `HTTP ${otroMotivo.status}`);
  const ultimo = pendientes[max];
  const sobreTope = await registrarExcepcion(D.token, S, { angulo: ultimo, motivo: motivos[0] });
  prueba(`la excepción número ${max + 1} → 409 TOPE_EXCEPCIONES con el máximo`, sobreTope.status === 409 && sobreTope.body?.code === 'TOPE_EXCEPCIONES' && (sobreTope.body?.max === undefined || sobreTope.body.max === max), `HTTP ${sobreTope.status}`);

  const primera = primeras[0].body?.excepcion;
  const retirada = await retirarExcepcion(D.token, S, primera?.id);
  prueba('retirar una excepción → 200 {retirada: true}', retirada.status === 200 && retirada.body?.retirada === true && retirada.body?.repetida === false, `HTTP ${retirada.status}`);
  const retiradaOtraVez = await retirarExcepcion(D.token, S, primera?.id);
  prueba('retirarla otra vez es idempotente → 200 repetida', retiradaOtraVez.status === 200 && retiradaOtraVez.body?.repetida === true, `HTTP ${retiradaOtraVez.status}`);
  const ajena = await retirarExcepcion(D.token, S, randomUUID());
  prueba('retirar una excepción que no existe → 4xx', ajena.status >= 400 && ajena.status < 500, `HTTP ${ajena.status}`);
  const sustituta = await registrarExcepcion(D.token, S, { angulo: ultimo, motivo: motivos[0] });
  prueba('con el cupo liberado, la sustituta se registra → 201', sustituta.status === 201, `HTTP ${sustituta.status}`);
  await tomaConfirmada(confirmarFinal, D.token, S, final.id, pendientes[0]);
  const filas = await excepcionesDe(final.id);
  prueba('en la base: las activas son las del tope y la retirada queda como «retirada»', filas.filter((f) => f.estado === 'activa').length === max && filas.filter((f) => f.estado === 'retirada').length === 1, JSON.stringify(filas.map((f) => f.estado)));

  titulo('Cierre');
  const lista = await verFinal(D.token, S);
  prueba('la vista dice que ya se puede cerrar', lista.status === 200 && lista.body?.puedeCerrar === true && lista.body?.faltan?.length === 0, JSON.stringify(lista.body?.faltan));
  const cierre = await cerrarFinal(D.token, S);
  prueba('cerrar → 200 {cerrada: true} con el número de excepciones', cierre.status === 200 && cierre.body?.cerrada === true && cierre.body?.excepciones === max, `HTTP ${cierre.status} ${JSON.stringify(cierre.body)}`);
  const cierreOtraVez = await cerrarFinal(D.token, S);
  prueba('cerrar otra vez es idempotente → 200 repetida', cierreOtraVez.status === 200 && cierreOtraVez.body?.repetida === true, `HTTP ${cierreOtraVez.status}`);
  const cerrada = await inspeccionDe(S, 'final');
  prueba('la base la registra «cerrada» con quién y la hora del servidor', cerrada?.estado === 'cerrada' && cerrada.cerrada_por === D.id && Boolean(cerrada.cerrada_at));
  const tarde = await registrarExcepcion(D.token, S, { angulo: exigidos[0], motivo: motivos[0] });
  prueba('con la final cerrada ya no se registran excepciones → 409', tarde.status === 409, `HTTP ${tarde.status}`);
  prueba('el cliente sigue sin ver la final cerrada → 403', (await verFinal(C.token, S)).status === 403);

  titulo('Entrega');
  const entrega = await transicion(D.token, S, { estadoEsperado: 'en_camino_regreso', estadoDestino: 'vehiculo_entregado' });
  // Desde HU19 la final cerrada ya no basta: el candado del reporte comparativo exige que el cliente lo valide (o que administración lo resuelva). La entrega con éxito se prueba en test:hu19.
  prueba('con la final cerrada, pero sin reporte comparativo validado, el conductor NO entrega → 409 (candado de HU19)', entrega.status === 409 && /reporte comparativo/i.test(String(entrega.body?.message ?? '')), `HTTP ${entrega.status}`);
  prueba('el servicio sigue en «en_camino_regreso»', (await estadoDe(S)) === 'en_camino_regreso');
}

// =============================================================================================== ESCENARIO 2 · candado y bypass del administrador
async function escenarioCandado() {
  titulo('Candado hacia «vehiculo_entregado»: ES425 (base) y entrega del administrador con motivo');
  const { C, D, vehiculoId } = await equipoBase();

  // ---- Capa 2 (la base): cambiar_estado_servicio con rol conductor y sin final cerrada. Antes de la migración C no hay ES425.
  const S3 = await servicioEnRegreso(C, D, vehiculoId, 'es425', { conInicial: false });
  const { error: eBase } = await admin.rpc('cambiar_estado_servicio', {
    p_servicio_id: S3, p_estado_esperado: 'en_camino_regreso', p_estado_destino: 'vehiculo_entregado', p_actor: D.id, p_rol: 'conductor', p_motivo: null, p_conductor_id: null,
  });
  if (eBase?.code === 'ES425') {
    prueba('ES425: la base rechaza la entrega del conductor sin la final cerrada', true);
    prueba('ES425: el servicio no cambió de estado', (await estadoDe(S3)) === 'en_camino_regreso');
  } else if (!eBase) {
    // Sin la migración C la función dejó pasar la entrega: se restaura el estado del servicio de prueba y la comprobación sale OMITIDA.
    await llevarA(S3, 'en_camino_regreso');
    saltada('ES425 en cambiar_estado_servicio', 'la migración C no está ejecutada (esperado antes de T27); se restauró el estado del servicio de prueba');
  } else {
    prueba('ES425: la base responde con un error inesperado', false, `${eBase.code} ${eBase.message}`);
  }

  // ---- Servicio sin ninguna inspección, en camino de regreso.
  const S = await servicioEnRegreso(C, D, vehiculoId, 'bypass', { conInicial: false });
  const conductor = await transicion(D.token, S, { estadoEsperado: 'en_camino_regreso', estadoDestino: 'vehiculo_entregado' });
  prueba('el conductor sin la final cerrada → 409 con el mensaje del candado (capa 1)', conductor.status === 409 && /inspecci[oó]n final/i.test(JSON.stringify(conductor.body)), `HTTP ${conductor.status}`);
  prueba('el servicio sigue en «en_camino_regreso»', (await estadoDe(S)) === 'en_camino_regreso');

  await conAdmin('bypass', async (A) => {
    // El administrador LEE la final (con las horas de D19) y NO escribe: abrirla y registrar excepciones son del conductor asignado.
    const lectura = await verFinal(A.token, S);
    prueba('el administrador LEE la final → 200 con las horas (hitos)', lectura.status === 200 && typeof lectura.body?.hitos === 'object' && lectura.body.hitos !== null, `HTTP ${lectura.status}`);
    const abre = await abrirFinal(A.token, S);
    prueba('el administrador NO abre la final → 403', abre.status === 403, `HTTP ${abre.status}`);
    const registra = await registrarExcepcion(A.token, S, { angulo: 'frontal', motivo: 'acceso_bloqueado' });
    prueba('el administrador NO registra excepciones → 403', registra.status === 403, `HTTP ${registra.status}`);
    prueba('lo que el administrador intentó no creó nada: la final sigue sin abrir', (await inspeccionDe(S, 'final')) === null);
    const sinMotivo = await transicion(A.token, S, { estadoEsperado: 'en_camino_regreso', estadoDestino: 'vehiculo_entregado' });
    prueba('el administrador SIN motivo → 400', sinMotivo.status === 400, `HTTP ${sinMotivo.status}`);
    const corto = await transicion(A.token, S, { estadoEsperado: 'en_camino_regreso', estadoDestino: 'vehiculo_entregado', motivo: 'corto' });
    prueba('el administrador con un motivo de menos de 10 caracteres → 400', corto.status === 400, `HTTP ${corto.status}`);
    prueba('hasta aquí el servicio no cambió', (await estadoDe(S)) === 'en_camino_regreso');
    const MOTIVO = 'Entrega sin final: el conductor no pudo fotografiar el vehículo';
    const entrega = await transicion(A.token, S, { estadoEsperado: 'en_camino_regreso', estadoDestino: 'vehiculo_entregado', motivo: MOTIVO });
    prueba('el administrador con motivo de 10 o más caracteres entrega → 200', entrega.status === 200, `HTTP ${entrega.status}`);
    prueba('el servicio queda «vehiculo_entregado»', (await estadoDe(S)) === 'vehiculo_entregado');
    const historial = await historialDe(S);
    prueba('el historial guarda el motivo del administrador', historial.some((h) => h.estado === 'vehiculo_entregado' && h.motivo === MOTIVO), JSON.stringify(historial.at(-1)));
  });
}

// =============================================================================================== ESCENARIO 2b · concurrencia en las excepciones
// Con UN solo cupo libre, dos registros simultáneos a ángulos distintos: la base serializa con FOR UPDATE (hu18_registrar_excepcion), así que exactamente
// uno entra (201) y el otro recibe 409 TOPE_EXCEPCIONES; las excepciones activas quedan EN el tope, nunca por encima. Las excepciones no necesitan fotos.
async function escenarioConcurrencia() {
  titulo('Concurrencia: dos excepciones a la vez con un solo cupo');
  const { C, D, vehiculoId } = await equipoBase();
  const S = await servicioEnRegreso(C, D, vehiculoId, 'concurrencia', { conInicial: false });
  const abierta = await abrirFinal(D.token, S);
  const exigidos = (abierta.body?.angulos ?? []).filter((a) => a.exigido).map((a) => a.id);
  const max = abierta.body?.maxExcepciones;
  const motivo = abierta.body?.motivos?.[0]?.codigo;
  if (![200, 201].includes(abierta.status) || !Number.isInteger(max) || max < 1 || exigidos.length < max + 1 || !motivo) {
    throw new Abortar('La final no abrió como se esperaba para la prueba de concurrencia: se omite el resto de la corrida.');
  }
  const final = await inspeccionDe(S, 'final');
  rastro.inspecciones.push(final.id);

  // Se ocupan todos los cupos menos uno.
  for (const angulo of exigidos.slice(0, max - 1)) {
    const r = await registrarExcepcion(D.token, S, { angulo, motivo });
    if (r.status !== 201) throw new Abortar(`No se pudo preparar el cupo de la prueba de concurrencia (${angulo}): HTTP ${r.status}`);
  }
  const [a, b] = exigidos.slice(max - 1, max + 1);
  const resultados = await Promise.all([registrarExcepcion(D.token, S, { angulo: a, motivo }), registrarExcepcion(D.token, S, { angulo: b, motivo })]);
  const estados = resultados.map((r) => r.status).sort();
  prueba('dos registros simultáneos con un solo cupo: exactamente uno entra (201) y el otro se rechaza (409)', estados[0] === 201 && estados[1] === 409, `HTTP ${estados.join('/')}`);
  const rechazada = resultados.find((r) => r.status === 409);
  prueba('el rechazado es TOPE_EXCEPCIONES', rechazada?.body?.code === 'TOPE_EXCEPCIONES', JSON.stringify(rechazada?.body));
  const filas = await excepcionesDe(final.id);
  prueba('en la base las excepciones activas quedan exactamente en el tope', filas.filter((f) => f.estado === 'activa').length === max, JSON.stringify(filas.map((f) => f.estado)));
}

// =============================================================================================== ESCENARIO 3 · eliminación de cuenta (--con-eliminacion)
// Con cuentas DESECHABLES: deja una final cerrada con una excepción, elimina la cuenta del conductor y la del cliente con DELETE /cuenta
// (anonimizar_cuenta) y comprueba que la final cerrada y su excepción PERMANECEN (el trigger de la final exceptúa a anonimizar_cuenta).
async function escenarioEliminacion() {
  titulo('Paso de eliminación de cuenta: la final cerrada y su excepción permanecen');
  const { C, D, vehiculoId } = await equipoBase();
  const { S, finalId } = await finalCerrada(C, D, vehiculoId, 'eliminacion', 1);
  // bloqueo_cuenta (HU33) rechaza la eliminación con SERVICIO_EN_CURSO mientras el servicio no esté en solicitado, servicio_finalizado o
  // cancelado. Se deja el servicio en «servicio_finalizado» con un UPDATE directo (como llevarA): la prueba es de la FINAL, no del motor.
  await llevarA(S, 'servicio_finalizado');
  const antes = await excepcionesDe(finalId);
  prueba('preparación: final cerrada con una excepción activa y el servicio finalizado (no bloquea la eliminación)', (await inspeccionDe(S, 'final'))?.estado === 'cerrada' && antes.length === 1 && (await estadoDe(S)) === 'servicio_finalizado');

  // Contrato de DELETE /cuenta: sin cuerpo ni parámetros (el id sale del token); 200 {estado: 'completada'}; 429 pasados 5 intentos por IP en 15 min.
  const eliminaD = await http_('DELETE', '/cuenta', { token: D.token });
  if (eliminaD.status === 429) throw new Abortar('DELETE /cuenta respondió 429 (límite de intentos por IP): espera 15 minutos o arranca el backend de prueba con CUENTA_ELIMINAR_LIMITE=100.');
  prueba('el conductor elimina su cuenta (DELETE /cuenta) → 200 «completada»', eliminaD.status === 200 && eliminaD.body?.estado === 'completada', `HTTP ${eliminaD.status} ${JSON.stringify(eliminaD.body)?.slice(0, 160)}`);
  const trasD = await inspeccionDe(S, 'final');
  prueba('conductor eliminado: la final sigue «cerrada» y su excepción permanece', trasD?.estado === 'cerrada' && (await excepcionesDe(finalId)).length === 1);

  const eliminaC = await http_('DELETE', '/cuenta', { token: C.token });
  if (eliminaC.status === 429) throw new Abortar('DELETE /cuenta respondió 429 (límite de intentos por IP): espera 15 minutos o arranca el backend de prueba con CUENTA_ELIMINAR_LIMITE=100.');
  prueba('el cliente elimina su cuenta (DELETE /cuenta) → 200 «completada»', eliminaC.status === 200 && eliminaC.body?.estado === 'completada', `HTTP ${eliminaC.status} ${JSON.stringify(eliminaC.body)?.slice(0, 160)}`);
  prueba('cliente eliminado: la final sigue «cerrada» y su excepción permanece', (await inspeccionDe(S, 'final'))?.estado === 'cerrada' && (await excepcionesDe(finalId)).length === 1);
}

// ---------------------------------------------------------------------------------------- comprobaciones previas
async function comprobacionesPrevias() {
  titulo('Comprobaciones previas (no escriben nada)');
  if (!jpeg) throw new Abortar('No se pudo cargar jpeg-js (ejecuta npm ci en backend/): no se pueden generar las fotos sintéticas.');
  const legal = await http_('GET', '/legal').catch(() => null);
  if (!legal || legal.status !== 200) throw new Abortar(`El backend no responde en ${API} (GET /legal). Arráncalo y repite.`);
  const sinToken = await http_('GET', `${FINAL(randomUUID())}`);
  if (sinToken.status !== 401) throw new Abortar(`GET /servicios/:id/inspeccion-final sin sesión respondió ${sinToken.status} en vez de 401: el backend no tiene la HU18 desplegada.`);
  const { error: eTabla } = await admin.from('inspeccion_excepciones').select('id').limit(0);
  if (eTabla) throw new Abortar(`inspeccion_excepciones no responde (${eTabla.code}): ¿se ejecutó la migración A de la HU18?`);
  const { error: eFuncion } = await admin.rpc('hu18_comparativo_final', { p_servicio_id: randomUUID(), p_angulos: [] });
  if (eFuncion) throw new Abortar(`hu18_comparativo_final no responde (${eFuncion.code}): ¿se ejecutó la migración B de la HU18?`);
  const { error: eRpc } = await admin.rpc('hu13_registrar_toma', { p_inspeccion_id: randomUUID(), p_angulo: 'frontal', p_clave_toma: randomUUID(), p_ruta: 'x', p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 1 });
  if (eRpc?.code !== 'P0002') throw new Abortar(`hu13_registrar_toma no respondió P0002 (${eRpc?.code ?? 'sin error'}): la HU13 no está completa en la base.`);
  const { data: bucket, error: eBucket } = await admin.storage.getBucket(BUCKET);
  if (eBucket || !bucket || bucket.public !== false) throw new Abortar('El bucket privado inspecciones-fotos no existe o es público.');
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new Abortar('No hay ningún tipo de lavado activo para sembrar servicios.');
  tipoLavadoId = tipo.id;
  prueba('Comprobaciones previas: backend con la HU18, migraciones A y B de la HU18 ejecutadas, datos base disponibles', true);
}

// ---------------------------------------------------------------------------------------- --limpiar
async function modoLimpiar() {
  titulo('Limpieza de lo sembrado por corridas anteriores');
  const borrados = await barrerHuerfanos();
  nota(`Cuentas de prueba borradas (con todo lo que sembraron): ${borrados}`);
  const vivas = await cuentasDesechablesRestantes({ admin });
  console.log(`cuentas desechables restantes: ${vivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu18- y marca) en Auth',
    vivas.length === 0,
    vivas.length > 0 ? `no figuran en el registro de este equipo y NO se tocan; revísalas a mano → ${vivas.map((c) => c.id).join(', ')}` : '',
  );
}

// ---------------------------------------------------------------------------------------- --prueba-en-seco
// SOLO LEE: selects de 0 filas, lecturas de Auth y de Storage, y llamadas que no escriben. No crea, actualiza ni borra, no escribe el
// registro ni barre huérfanos.
const TABLAS_DEL_SEMBRADO = [
  ['clientes', 'user_id, correo, telefono, nombre, apellido, cedula, rostro_verificado'],
  ['conductores', 'user_id, licencia_conduccion, vencimiento_licencia, estado_verificacion, estado_disponibilidad, rostro_verificado'],
  ['vehiculos', 'cliente_id, placa, marca, linea, color, numero_motor, chasis, licencia_transito, propietario_nombres, cedula_propietario'],
  ['servicios', 'id, cliente_id, vehiculo_id, conductor_id, tipo_lavado_id, estado, fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega'],
  ['historial_estados', 'id, servicio_id, estado, actor, rol, motivo, created_at'],
  ['inspecciones', 'id, servicio_id, tipo, estado, cerrada_por, cerrada_at, version_plantilla'],
  ['inspeccion_fotos', 'id, inspeccion_id, angulo, foto_url, intento, estado, clave_toma, aceptable, confirmada_por'],
  ['inspeccion_excepciones', 'id, inspeccion_id, angulo, motivo, estado, creada_por, retirada_por, retirada_at'],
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
  nota(`Base: ${new URL(process.env.SUPABASE_URL).host} (la esperada) · HU18_API_URL ${process.env.HU18_API_URL ? 'definida' : 'sin definir (se usaría http://localhost:3000)'}`);
  prueba('la URL del backend es válida', Boolean(new URL(API).host));
  prueba('jpeg-js se puede cargar (fotos sintéticas)', jpeg !== null, jpeg === null ? 'ejecuta npm ci en backend/' : '');

  for (const [tabla, columnas] of TABLAS_DEL_SEMBRADO) {
    const { error } = await admin.from(tabla).select(columnas).limit(0);
    prueba(`la tabla ${tabla} responde con todas las columnas que usa el script`, !error, error ? `${error.code}: ${error.message}` : '');
  }
  const { error: eComparativo } = await admin.rpc('hu18_comparativo_final', { p_servicio_id: randomUUID(), p_angulos: [] });
  prueba('hu18_comparativo_final existe y responde sin escribir', !eComparativo, eComparativo ? eComparativo.code : '');
  const { error: eRegistrar } = await admin.rpc('hu13_registrar_toma', { p_inspeccion_id: randomUUID(), p_angulo: 'frontal', p_clave_toma: randomUUID(), p_ruta: 'x', p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 1 });
  prueba('hu13_registrar_toma existe y rechaza una inspección inexistente (P0002) sin escribir', eRegistrar?.code === 'P0002', eRegistrar ? eRegistrar.code : 'respondió sin error');
  const { data: bucket, error: eBucket } = await admin.storage.getBucket(BUCKET);
  prueba('el bucket inspecciones-fotos existe y es PRIVADO', !eBucket && bucket?.public === false, eBucket ? eBucket.message : `público: ${bucket?.public}`);
  const { data: documentos, error: eDocumentos } = await admin.from('documentos_legales').select('tipo').eq('activo', true);
  const activos = new Set((documentos ?? []).map((d) => d.tipo));
  const sinDocumento = POLITICAS_OBLIGATORIAS.filter((t) => !activos.has(t));
  prueba('hay un documento legal activo para cada política que acepta el sembrado', !eDocumentos && sinDocumento.length === 0, eDocumentos ? eDocumentos.code : sinDocumento.join(', '));
  const { error: eAuth } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  prueba('la llave de servicio puede consultar Auth (listUsers)', !eAuth, eAuth?.message ?? '');

  const legal = await http_('GET', '/legal').catch(() => null);
  prueba('el backend responde (GET /legal)', legal?.status === 200, legal ? `HTTP ${legal.status}` : 'sin respuesta');
  const sinToken = await http_('GET', FINAL(randomUUID())).catch(() => null);
  prueba('el backend tiene la HU18 desplegada (la final sin sesión responde 401)', sinToken?.status === 401, sinToken ? `HTTP ${sinToken.status}` : 'sin respuesta');

  const cuentas = await cuentasDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  const admins = await adminsDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  prueba('no hay cuentas desechables (prefijo hu18- y marca) de corridas anteriores', Array.isArray(cuentas) && cuentas.length === 0, Array.isArray(cuentas) ? `${cuentas.length}` : cuentas.error.message);
  prueba('no hay administradores desechables con poder real', Array.isArray(admins) && admins.length === 0, Array.isArray(admins) ? `${admins.length}` : admins.error.message);

  // El paso de eliminación SOLO se lista: no se ejecuta en seco, aunque venga --con-eliminacion.
  titulo('Paso de eliminación de cuenta (--con-eliminacion): solo se lista, no se ejecuta');
  nota('1. Exige --confirmo y la bandera --con-eliminacion; sin ella el flujo completo no elimina ninguna cuenta.');
  nota('2. Cuentas desechables: un conductor y un cliente con un servicio cuya inspección final está cerrada con una excepción; el servicio se deja en servicio_finalizado (si no, bloqueo_cuenta lo rechaza).');
  nota('3. DELETE /cuenta del conductor: la final sigue «cerrada» y su excepción permanece (el trigger de la final exceptúa a anonimizar_cuenta).');
  nota('4. DELETE /cuenta del cliente: la final sigue «cerrada» y su excepción permanece.');
  nota('Sin crear, actualizar ni borrar nada. Si todo salió PASS, se puede correr la prueba real con --confirmo.');
}
if (SECO) {
  await pruebaEnSeco().catch((e) => prueba('la prueba en seco terminó sin errores inesperados', false, e.message));
  const falla = resultados.filter((x) => !x).length;
  console.log(`\n${falla === 0 ? 'PASS' : 'FAIL'}: ${resultados.length - falla}/${resultados.length} comprobaciones correctas (prueba en seco)`);
  process.exit(falla ? 1 : 0);
}

console.log(`\nVa a correr test:hu18 (${MODO}${CON_ELIMINACION ? ' + --con-eliminacion' : ''}) con --confirmo.`);
console.log(`   Backend:   ${API}`);
console.log(`   Base:      ${new URL(process.env.SUPABASE_URL).host} (COMPARTIDA con todo el equipo)`);
console.log(`   NUNCA toca una cuenta que no haya creado el propio script (registro en ${RUTA_REGISTRO}).`);

let abortado = false;
try {
  if (MODO === '--limpiar') {
    await modoLimpiar();
  } else {
    await comprobacionesPrevias();

    const huerfanos = await barrerHuerfanos();
    if (huerfanos > 0) nota(`Se borraron ${huerfanos} cuenta(s) de prueba de una corrida anterior que murió sin limpiar (todas figuraban en el registro y tenían la marca).`);
    // Búsqueda DIRECTA en Auth (prefijo + marca), no solo por el registro: lo que no figure en el registro NO se borra solo.
    const previas = await cuentasDesechablesRestantes({ admin });
    if (previas.length > 0) nota(`⚠ Hay ${previas.length} cuenta(s) con prefijo hu18- y marca que NO se pudieron barrer (no figuran en el registro de este equipo). No se tocan; la corrida fallará hasta que las revises a mano.`);

    await escenarioFinal();
    await escenarioCandado();
    await escenarioConcurrencia();
    if (CON_ELIMINACION) await escenarioEliminacion();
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
  // Conteo final DIRECTO en la base (prefijo hu18- + marca en app_metadata, de cualquier corrida), no por el registro.
  const cuentasVivas = await cuentasDesechablesRestantes({ admin }).catch((e) => [{ id: `no se pudo contar: ${e.message}`, email: '' }]);
  console.log(`cuentas desechables restantes: ${cuentasVivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu18- y marca) en Auth',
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
