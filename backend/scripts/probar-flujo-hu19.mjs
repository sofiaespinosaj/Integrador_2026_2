// HU19 (19-A): prueba de punta a punta, por HTTP contra el backend y contra la base, del REPORTE COMPARATIVO inicial vs. final
// (servicios/:id/reporte-comparativo) con la IA APAGADA: acceso (404 igual al inexistente, 403 por rol), la lectura que NO crea el reporte, la creación
// (modo manual completo), la auditoría del conductor (agregar, descartar, reabrir, marcar «igual», «sin diferencias»), el 409 de confirmar con pendientes,
// la confirmación con el porcentaje definitivo, lo que ve el cliente (sin IA, confianza ni borradores), las URL firmadas, el administrador que lee y no
// escribe, los servicios que no admiten reporte y, con --con-eliminacion, la eliminación de cuentas con un reporte confirmado.
//
// Uso (desde backend/, con el backend desplegado; por defecto http://localhost:3000):
//   npm run test:hu19 -- --prueba-en-seco                    → NO crea ni borra nada: valida variables, tablas, funciones, bucket y backend; LISTA el paso de eliminación
//   npm run test:hu19 -- --confirmo                          → el flujo completo (la IA NO interviene)
//   npm run test:hu19 -- --confirmo --con-eliminacion        → el mismo flujo + eliminar cuentas desechables con un reporte confirmado
//   npm run test:hu19 -- --limpiar --confirmo                → borra lo que una corrida anterior (que murió sin limpiar) dejó sembrado
//   HU19_API_URL=http://localhost:3100 para apuntar a otro puerto.
//
// SE CORRE SIN «*» en COMPARATIVO_IA_CLIENTES_PERMITIDOS (se niega si lo ve en backend/.env) y con el backend con la IA del comparativo apagada o sin las
// cuentas de prueba en su lista: si el primer reporte nace «generando», la corrida se aborta. Nunca se manda una foto a un proveedor.
//
// SEGURIDAD (ver hu19-seguridad.mjs y su prueba):
//  - Se niega a correr sin --confirmo, contra una base distinta de la esperada (evaluarBase) o con cuentas que no sean desechables.
//  - Solo conoce las cuentas que ÉL crea (correo hu19-<corrida>-<n>@example.com, app_metadata.hu19_prueba = <corrida>, contraseña aleatoria).
//    No recibe correos, ids ni tokens de fuera.
//  - REGISTRO persistente en el directorio temporal: anota el correo ANTES de crear la cuenta; la siguiente corrida (o --limpiar) barre los
//    huérfanos solo si prefijo + dominio + marca + registro coinciden.
//  - El administrador desechable (poder real) se crea justo antes de la sección que lo usa y se borra apenas termina.
//  - Las fotos son SINTÉTICAS generadas por código (nunca fotos reales). Las contraseñas y los tokens viven en memoria.
//
// ESCRIBE en la base y en Storage compartidos (cuentas, servicios, inspecciones, reportes y fotos de prueba que luego borra): lo ejecuta Sofía. NO lo
// ejecuta Claude. La limpieza borra los servicios de prueba y el reporte comparativo cae en cascada.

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
  evaluarEntornoIa,
  evaluarHuerfano,
  lineaId,
  lineaIntencion,
  lineaLimpia,
} from './hu19-seguridad.mjs';
try {
  process.loadEnvFile('.env');
} catch {
  console.error('No se encontró backend/.env: corre el script desde backend/ (npm run test:hu19).');
  process.exit(2);
}

let ARGS;
try {
  ARGS = evaluarArgumentos(process.argv.slice(2));
  evaluarBase(process.env.SUPABASE_URL);
  evaluarEntornoIa(process.env);
} catch (e) {
  console.error(`${e.message}. Solo se admiten --confirmo, --con-eliminacion y UNO de: --limpiar, --prueba-en-seco. El script no recibe correos, ids ni tokens, y se corre sin «*» en COMPARATIVO_IA_CLIENTES_PERMITIDOS.`);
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
const API = (process.env.HU19_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const guardia = crearGuardia({ admin, corrida: CORRIDA });
const RUTA_REGISTRO = join(tmpdir(), 'flashwash-hu19-registro.jsonl');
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
const nuevaLicencia = () => `HU19L${CORRIDA}${randomInt(1_000_000)}`;
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const DIRECCION = `Calle HU19 ${CORRIDA} # 1-23 (prueba)`;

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
    reportesComparativos: await cuenta('reportes_comparativos', 'servicio_id', conjunto.servicios),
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
// Columnas reales de servicios, vehiculos y tipos_lavado: las mismas de specs/HU19-inspeccion-final/sql/crear-servicio-prueba-final.sql.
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
    nombre: 'PruebaHU19',
    apellido: `Apellido${contadorCuentas}`,
    cedula: nuevaCedula(),
    fecha_nacimiento: '10-MAY-1995',
    fecha_expedicion: '02-DIC-2015',
    lugar_expedicion: 'BOGOTA D.C.',
    tipo_sangre: 'O+',
    sexo: 'F',
    foto_perfil_url: 'https://hu19.invalid/perfil.jpg',
    foto_cedula_url: 'https://hu19.invalid/cedula.jpg',
    reconocimiento_facial_url: 'https://hu19.invalid/rostro.jpg',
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
      foto_licencia_url: 'https://hu19.invalid/licencia.jpg',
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
    propietario_nombres: 'PROPIETARIO HU19',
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
    fila[m[1]] = /correo|email/.test(m[1]) ? cuenta.email : 'PruebaHU19';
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

// ------------------------------------------------------------------------------------------------ reporte comparativo
const RC = (servicioId) => `/servicios/${servicioId}/reporte-comparativo`;
// El backend limita a 20 escrituras por minuto y usuario: el script se las reparte (esperar un poco es mejor que un 429 que no prueba nada).
const escrituras = new Map();
async function ritmo(token) {
  const ahora = Date.now();
  const marcas = (escrituras.get(token) ?? []).filter((t) => ahora - t < 60_000);
  if (marcas.length >= 17) {
    const espera = 61_000 - (ahora - marcas[0]);
    nota(`(se espera ${Math.ceil(espera / 1000)} s para no pasar el límite de 20 escrituras por minuto del backend)`);
    await pausa(espera);
  }
  marcas.push(Date.now());
  escrituras.set(token, marcas.filter((t) => Date.now() - t < 60_000));
}
const leerRc = (token, servicioId) => http_('GET', RC(servicioId), { token });
const escribirRc = async (metodo, token, servicioId, subruta = '', cuerpo = {}) => {
  await ritmo(token);
  return http_(metodo, `${RC(servicioId)}${subruta}`, { token, cuerpo });
};
const crearRc = (token, servicioId) => escribirRc('POST', token, servicioId);
const agregarRc = (token, servicioId, cuerpo) => escribirRc('POST', token, servicioId, '/diferencias', cuerpo);
const auditarRc = (token, servicioId, diferenciaId, cuerpo) => escribirRc('PATCH', token, servicioId, `/diferencias/${diferenciaId}`, cuerpo);
const marcarRc = (token, servicioId, angulo, marca) => escribirRc('PATCH', token, servicioId, `/angulos/${angulo}`, { marca });
const sinDiferenciasRc = (token, servicioId) => escribirRc('POST', token, servicioId, '/angulos/confirmar-sin-diferencias');
const confirmarRc = (token, servicioId) => escribirRc('POST', token, servicioId, '/confirmar');
const urlRc = (token, servicioId, fotoId) => http_('GET', `${RC(servicioId)}/fotos/${fotoId}/url`, { token });

const reportesDe = async (servicioId) => (await admin.from('reportes_comparativos').select('id, estado, generado_por, motivo_manual').eq('servicio_id', servicioId)).data ?? [];
const diferenciasDe = async (reporteId) => {
  const { data: angulos } = await admin.from('comparativo_angulos').select('id').eq('reporte_id', reporteId);
  const lista = (angulos ?? []).map((a) => a.id);
  if (lista.length === 0) return [];
  return (await admin.from('comparativo_diferencias').select('id, estado, comentario_conductor, comentario_cliente').in('angulo_id', lista)).data ?? [];
};

// Lo mismo que domain/porcentaje.ts y hu19_porcentaje(c, n): (C − N) / C × 100 a un decimal; sin porcentaje si C = 0.
const porcentajeEsperado = (c, n) => (c <= 0 ? null : Math.round(((c - n) * 1000) / c) / 10);
// Claves que el cliente NUNCA debe ver (IA, confianza, borradores, proveedor).
const CLAVES_PROHIBIDAS_AL_CLIENTE = ['banda', 'textoBanda', 'tipoIa', 'confianza', 'descripcion', 'porcentajeIa', 'proveedor', 'modelo', 'versionPrompt', 'llamadas', 'tokens', 'estadoIa', 'preexistentesSugeridos'];
const claves = (valor, acumulado = new Set()) => {
  if (Array.isArray(valor)) for (const v of valor) claves(v, acumulado);
  else if (valor && typeof valor === 'object') for (const [k, v] of Object.entries(valor)) (acumulado.add(k), claves(v, acumulado));
  return acumulado;
};

// =============================================================================================== ESCENARIO 1 · el reporte comparativo (19-A)
async function escenarioComparativo() {
  titulo('Reporte comparativo: acceso, creación, modo manual, auditoría, confirmación y lo que ve el cliente');
  const { C, D, vehiculoId } = await equipoBase();
  const D2 = await crearCuenta('conductor-ajeno', { rol: 'conductor' });
  await aceptarPoliticas(D2);
  const { S } = await finalCerrada(C, D, vehiculoId, 'comparativo');

  titulo('Acceso');
  prueba('sin sesión → 401', (await leerRc(undefined, S)).status === 401);
  const ajeno = await leerRc(D2.token, S);
  const inexistente = await leerRc(D.token, randomUUID());
  prueba('otro conductor → 404 con el MISMO código y mensaje que un servicio inexistente', ajeno.status === 404 && inexistente.status === 404 && estable(ajeno) === estable(inexistente), `HTTP ${ajeno.status}/${inexistente.status}`);
  prueba('otro conductor no puede crear el reporte → 404', (await crearRc(D2.token, S)).status === 404);
  prueba('el cliente no crea el reporte (rol equivocado) → 403', (await crearRc(C.token, S)).status === 403);

  titulo('La lectura NO crea el reporte');
  const antes = await leerRc(D.token, S);
  if (antes.status === 404) {
    prueba('sin reporte, el GET del conductor responde 404 REPORTE_NO_ENCONTRADO', antes.body?.code === 'REPORTE_NO_ENCONTRADO');
    prueba('y no lo creó (la base sigue sin reporte para el servicio)', (await reportesDe(S)).length === 0);
  } else {
    nota(`El barrido (cada 30 s) se adelantó y ya lo creó (GET ${antes.status}): esta comprobación se omite, no falla.`);
  }

  titulo('Creación (IA apagada → modo manual completo)');
  const creado = await crearRc(D.token, S);
  prueba('el conductor asignado crea o retoma el reporte → 201 o 200', [200, 201].includes(creado.status), `HTTP ${creado.status}`);
  if (![200, 201].includes(creado.status)) throw new Abortar(`El reporte no se creó (${creado.status} ${creado.body?.code ?? ''}): se omite el resto del escenario.`);
  if (creado.body?.estado === 'generando') {
    throw new Abortar('El reporte nació «generando»: el backend tiene la IA del comparativo ACTIVA para estas cuentas. test:hu19 se corre con la IA apagada (COMPARATIVO_IA_ACTIVA sin definir o COMPARATIVO_IA_CLIENTES_PERMITIDOS vacía); ajusta backend/.env, reinicia el backend y repite.');
  }
  const vista = creado.body;
  prueba('con la IA apagada nace «borrador_manual», modo manual y motivo «ia_apagada»', vista.estado === 'borrador_manual' && vista.modo === 'manual' && vista.motivoManual === 'ia_apagada', JSON.stringify([vista.estado, vista.modo, vista.motivoManual]));
  const filas = await reportesDe(S);
  prueba('hay UN solo reporte en la base y nace sin llamar a ningún proveedor', filas.length === 1 && filas[0].generado_por === 'manual');
  const reporteId = filas[0]?.id;
  const otra = await crearRc(D.token, S);
  prueba('crear otra vez es idempotente → 200 y un solo reporte', otra.status === 200 && (await reportesDe(S)).length === 1, `HTTP ${otra.status}`);
  const comparables = (vista.angulos ?? []).filter((a) => a.resultado === 'comparable');
  prueba('hay ángulos comparables con su par de fotos (ids opacos, sin rutas)', comparables.length >= 4 && comparables.every((a) => a.fotoInicialId && a.fotoFinalId), `comparables ${comparables.length}`);
  if (comparables.length < 4) throw new Abortar('Menos de 4 ángulos comparables: no se puede seguir el escenario.');
  prueba('el porcentaje es provisional y aún no hay diferencias → 100 %', vista.porcentajeProvisional === true && vista.porcentaje === 100, `${vista.porcentaje}`);
  prueba('el conductor ve la banda de confianza pero nunca el número', !claves(vista).has('confianza'));
  const cliente0 = await leerRc(C.token, S);
  prueba('el cliente aún no ve el borrador → 404', cliente0.status === 404, `HTTP ${cliente0.status}`);

  titulo('Fotos por URL firmada');
  const f = comparables[0];
  const urlInicial = await urlRc(D.token, S, f.fotoInicialId);
  const urlFinal = await urlRc(D.token, S, f.fotoFinalId);
  prueba('el conductor obtiene la URL firmada de las dos fotos del par', urlInicial.status === 200 && urlFinal.status === 200 && typeof urlInicial.body?.url === 'string' && urlInicial.body?.expiraEnSegundos > 0, `HTTP ${urlInicial.status}/${urlFinal.status}`);
  prueba('otro conductor no obtiene la URL → 404', (await urlRc(D2.token, S, f.fotoInicialId)).status === 404);
  prueba('una foto que no es de este reporte → 404', (await urlRc(D.token, S, randomUUID())).status === 404);
  prueba('el cliente no obtiene la URL mientras el reporte es borrador', [403, 404].includes((await urlRc(C.token, S, f.fotoInicialId)).status));

  titulo('Auditoría del conductor');
  prueba('el cliente no agrega diferencias → 403', (await agregarRc(C.token, S, { angulo: f.angulo, tipo: 'golpe' })).status === 403);
  prueba('tipo fuera del enum → 400', (await agregarRc(D.token, S, { angulo: f.angulo, tipo: 'ovni' })).status === 400);
  const fueraDeReporte = await agregarRc(D.token, S, { angulo: 'angulo_inexistente', tipo: 'golpe' });
  prueba('un ángulo que no es del reporte → 400/404, sin guardar nada', [400, 404].includes(fueraDeReporte.status) && (await diferenciasDe(reporteId)).length === 0, `HTTP ${fueraDeReporte.status}`);
  const enlaceFalso = await agregarRc(D.token, S, { angulo: f.angulo, tipo: 'golpe', hallazgoInicialId: randomUUID() });
  prueba('enlazar a un hallazgo inicial inexistente → 400, sin guardar nada', enlaceFalso.status === 400 && (await diferenciasDe(reporteId)).length === 0, `HTTP ${enlaceFalso.status}`);
  const agregada = await agregarRc(D.token, S, { angulo: f.angulo, tipo: 'golpe', comentario: 'Golpe en la zona' });
  prueba('el conductor agrega una diferencia a mano → 201 como «daño nuevo»', agregada.status === 201 && agregada.body?.categoria === 'dano_nuevo' && typeof agregada.body?.id === 'string', `HTTP ${agregada.status}`);
  const diferenciaId = agregada.body?.id;
  const trasAgregar = (await leerRc(D.token, S)).body;
  const angAgregado = trasAgregar?.angulos?.find((a) => a.angulo === f.angulo);
  prueba('queda «agregada_a_mano», origen conductor, y el ángulo pasa a «con_diferencias»', angAgregado?.diferencias?.[0]?.estado === 'agregada_a_mano' && angAgregado?.diferencias?.[0]?.origen === 'conductor' && angAgregado?.marca === 'con_diferencias');
  prueba('el porcentaje provisional baja con el cambio', trasAgregar?.porcentaje === porcentajeEsperado(comparables.length, 1), `${trasAgregar?.porcentaje} (esperado ${porcentajeEsperado(comparables.length, 1)})`);
  prueba('acción desconocida → 400', (await auditarRc(D.token, S, diferenciaId, { accion: 'borrar' })).status === 400);
  prueba('una diferencia que no es de este reporte → 404', (await auditarRc(D.token, S, randomUUID(), { accion: 'descartar' })).status === 404);
  prueba('el cliente no audita → 403', (await auditarRc(C.token, S, diferenciaId, { accion: 'descartar' })).status === 403);
  const descartada = await auditarRc(D.token, S, diferenciaId, { accion: 'descartar' });
  prueba('el conductor la descarta → 200 «descartada»', descartada.status === 200 && descartada.body?.estado === 'descartada', `HTTP ${descartada.status}`);
  const reabierta = await auditarRc(D.token, S, diferenciaId, { accion: 'reabrir' });
  prueba('y la reabre → 200 «agregada_a_mano» otra vez', reabierta.status === 200 && reabierta.body?.estado === 'agregada_a_mano', `HTTP ${reabierta.status}`);

  titulo('Marcas por ángulo, «sin diferencias» y confirmación');
  const g = comparables[1];
  prueba('marca con un valor no permitido («con_diferencias» no se marca a mano) → 400', (await marcarRc(D.token, S, g.angulo, 'con_diferencias')).status === 400);
  const igual = await marcarRc(D.token, S, g.angulo, 'igual');
  prueba('el conductor marca un ángulo «igual» → 200', igual.status === 200 && igual.body?.marca === 'igual', `HTTP ${igual.status}`);
  const prematura = await confirmarRc(D.token, S);
  prueba('confirmar con ángulos sin marcar → 409 QUEDAN_SIN_AUDITAR con cuántos faltan', prematura.status === 409 && prematura.body?.code === 'QUEDAN_SIN_AUDITAR' && Array.isArray(prematura.body?.angulosSinMarca) && prematura.body.angulosSinMarca.length === comparables.length - 2, `HTTP ${prematura.status} ${JSON.stringify(prematura.body?.angulosSinMarca)?.slice(0, 80)}`);
  prueba('el cliente no confirma → 403', (await confirmarRc(C.token, S)).status === 403);
  const resto = await sinDiferenciasRc(D.token, S);
  prueba('«Confirmar los sin diferencias» marca todos los demás → 200', resto.status === 200 && resto.body?.marcados === comparables.length - 2, `HTTP ${resto.status} ${JSON.stringify(resto.body)}`);
  const esperado = porcentajeEsperado(comparables.length, 1);
  const confirmada = await confirmarRc(D.token, S);
  prueba('el conductor confirma el reporte → 200 con el porcentaje definitivo', confirmada.status === 200 && confirmada.body?.repetida === false && confirmada.body?.porcentaje === esperado, `HTTP ${confirmada.status} ${JSON.stringify(confirmada.body)} (esperado ${esperado})`);
  const repetida = await confirmarRc(D.token, S);
  prueba('confirmar otra vez es idempotente → 200 repetida', repetida.status === 200 && repetida.body?.repetida === true && repetida.body?.porcentaje === esperado, `HTTP ${repetida.status}`);
  prueba('ya confirmado no se agregan diferencias → 409', (await agregarRc(D.token, S, { angulo: f.angulo, tipo: 'rayon' })).status === 409);
  prueba('ya confirmado no se audita → 409', (await auditarRc(D.token, S, diferenciaId, { accion: 'descartar' })).status === 409);
  const filaFinal = (await reportesDe(S))[0];
  prueba('la base registra «confirmado_conductor»', filaFinal?.estado === 'confirmado_conductor');

  titulo('Lo que ve el cliente (privacidad)');
  const verCliente = await leerRc(C.token, S);
  prueba('el cliente ve el reporte confirmado → 200', verCliente.status === 200 && verCliente.body?.estado === 'confirmado_conductor', `HTTP ${verCliente.status}`);
  const vistas = claves(verCliente.body);
  const vistas_prohibidas = CLAVES_PROHIBIDAS_AL_CLIENTE.filter((k) => vistas.has(k));
  prueba('sin IA, confianza, banda, borradores, proveedor, tokens ni sugerencias', vistas_prohibidas.length === 0, vistas_prohibidas.join(', '));
  const texto = JSON.stringify(verCliente.body ?? {});
  prueba('sin rutas de Storage ni nombres de archivo en lo que ve el cliente', !/inspecciones-fotos|\.jpg|\.jpeg/i.test(texto));
  prueba('el cliente ve el porcentaje DEFINITIVO y solo las diferencias confirmadas', verCliente.body?.porcentaje === esperado && verCliente.body?.porcentajeProvisional === false && verCliente.body.angulos.flatMap((a) => a.diferencias).length === 1);
  prueba('el cliente obtiene la URL firmada de las fotos desde que está confirmado → 200', (await urlRc(C.token, S, f.fotoInicialId)).status === 200);
  prueba('otro conductor sigue sin verlo → 404', (await leerRc(D2.token, S)).status === 404);

  titulo('Administrador (lee, no escribe)');
  await conAdmin('comparativo', async (A) => {
    const lee = await leerRc(A.token, S);
    prueba('el administrador LEE el reporte con el porcentaje crudo de la IA (200)', lee.status === 200 && 'porcentajeIa' in (lee.body ?? {}), `HTTP ${lee.status}`);
    prueba('el administrador NO confirma (403)', (await confirmarRc(A.token, S)).status === 403);
    prueba('el administrador NO audita (403)', (await auditarRc(A.token, S, diferenciaId, { accion: 'descartar' })).status === 403);
  });
}

// =============================================================================================== ESCENARIO 2 · estados que no admiten reporte
async function escenarioEstados() {
  titulo('Servicios que no admiten el reporte comparativo');
  const { C, D, vehiculoId } = await equipoBase();
  const sinFinal = await servicioEnRegreso(C, D, vehiculoId, 'sin-final');
  const r1 = await crearRc(D.token, sinFinal);
  prueba('en camino de regreso pero con la inspección final sin cerrar → 409 SIN_COMPARACION, y no se crea nada', r1.status === 409 && r1.body?.code === 'SIN_COMPARACION' && (await reportesDe(sinFinal)).length === 0, `HTTP ${r1.status} ${r1.body?.code}`);
  const lavadero = await sembrarServicio(C, vehiculoId, 'lavadero');
  await llevarA(lavadero, 'en_camino_lavadero', D);
  const r2 = await crearRc(D.token, lavadero);
  prueba('con el servicio fuera de «en camino de regreso» → 409 ESTADO_SERVICIO_INVALIDO, y no se crea nada', r2.status === 409 && r2.body?.code === 'ESTADO_SERVICIO_INVALIDO' && (await reportesDe(lavadero)).length === 0, `HTTP ${r2.status} ${r2.body?.code}`);
}

// =============================================================================================== ESCENARIO 3 · eliminación de cuenta (--con-eliminacion)
async function escenarioEliminacion() {
  titulo('Eliminación de cuenta: el reporte permanece y los comentarios libres quedan en NULL');
  const { C, D, vehiculoId } = await equipoBase();
  const { S } = await finalCerrada(C, D, vehiculoId, 'eliminacion');
  const creado = await crearRc(D.token, S);
  if (![200, 201].includes(creado.status) || creado.body?.estado === 'generando') throw new Abortar(`No se pudo preparar el reporte para la eliminación (HTTP ${creado.status}).`);
  const comparables = creado.body.angulos.filter((a) => a.resultado === 'comparable');
  const agregada = await agregarRc(D.token, S, { angulo: comparables[0].angulo, tipo: 'rayon', comentario: 'COMENTARIO-CONDUCTOR-HU19' });
  await sinDiferenciasRc(D.token, S);
  const confirmada = await confirmarRc(D.token, S);
  prueba('preparación: el conductor agrega una diferencia con comentario y confirma → 201 y 200', agregada.status === 201 && confirmada.status === 200, `HTTP ${agregada.status}/${confirmada.status}`);
  const reporteId = (await reportesDe(S))[0]?.id;
  const antes = await diferenciasDe(reporteId);
  prueba('antes: la diferencia guarda el comentario del conductor', antes.length === 1 && antes[0].comentario_conductor === 'COMENTARIO-CONDUCTOR-HU19');
  // bloqueo_cuenta (HU33) rechaza la eliminación con SERVICIO_EN_CURSO mientras el servicio no esté finalizado: se deja así con un UPDATE directo.
  await llevarA(S, 'servicio_finalizado');
  const eliminaD = await http_('DELETE', '/cuenta', { token: D.token });
  if (eliminaD.status === 429) throw new Abortar('DELETE /cuenta respondió 429 (límite de intentos por IP): espera 15 minutos o arranca el backend de prueba con CUENTA_ELIMINAR_LIMITE=100.');
  prueba('el conductor elimina su cuenta (DELETE /cuenta) → 200 «completada»', eliminaD.status === 200 && eliminaD.body?.estado === 'completada', `HTTP ${eliminaD.status} ${JSON.stringify(eliminaD.body)?.slice(0, 160)}`);
  const trasD = await diferenciasDe(reporteId);
  prueba('conductor eliminado: el reporte permanece confirmado y su comentario queda en NULL', (await reportesDe(S))[0]?.estado === 'confirmado_conductor' && trasD.length === 1 && trasD[0].comentario_conductor === null);
  const eliminaC = await http_('DELETE', '/cuenta', { token: C.token });
  if (eliminaC.status === 429) throw new Abortar('DELETE /cuenta respondió 429 (límite de intentos por IP): espera 15 minutos o arranca el backend de prueba con CUENTA_ELIMINAR_LIMITE=100.');
  prueba('el cliente elimina su cuenta (DELETE /cuenta) → 200 «completada»', eliminaC.status === 200 && eliminaC.body?.estado === 'completada', `HTTP ${eliminaC.status}`);
  prueba('cliente eliminado: el reporte y su diferencia permanecen', (await reportesDe(S)).length === 1 && (await diferenciasDe(reporteId)).length === 1);
}

// ---------------------------------------------------------------------------------------- comprobaciones previas
async function comprobacionesPrevias() {
  titulo('Comprobaciones previas (no escriben nada)');
  if (!jpeg) throw new Abortar('No se pudo cargar jpeg-js (ejecuta npm ci en backend/): no se pueden generar las fotos sintéticas.');
  const legal = await http_('GET', '/legal').catch(() => null);
  if (!legal || legal.status !== 200) throw new Abortar(`El backend no responde en ${API} (GET /legal). Arráncalo y repite.`);
  const sinToken = await http_('GET', RC(randomUUID()));
  if (sinToken.status !== 401) throw new Abortar(`GET /servicios/:id/reporte-comparativo sin sesión respondió ${sinToken.status} en vez de 401: el backend no tiene la HU19 desplegada.`);
  const { error: eTabla } = await admin.from('reportes_comparativos').select('id').limit(0);
  if (eTabla) throw new Abortar(`reportes_comparativos no responde (${eTabla.code}): ¿se ejecutó la migración A de la HU19?`);
  const { error: ePorcentaje } = await admin.rpc('hu19_porcentaje', { p_comparables: 4, p_con_cambios: 1 });
  if (ePorcentaje) throw new Abortar(`hu19_porcentaje no responde (${ePorcentaje.code}): ¿se ejecutó la migración B2 de la HU19?`);
  const { error: eFuncion } = await admin.rpc('hu18_comparativo_final', { p_servicio_id: randomUUID(), p_angulos: [] });
  if (eFuncion) throw new Abortar(`hu18_comparativo_final no responde (${eFuncion.code}): ¿se ejecutó la migración B de la HU18?`);
  const { error: eRpc } = await admin.rpc('hu13_registrar_toma', { p_inspeccion_id: randomUUID(), p_angulo: 'frontal', p_clave_toma: randomUUID(), p_ruta: 'x', p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 1 });
  if (eRpc?.code !== 'P0002') throw new Abortar(`hu13_registrar_toma no respondió P0002 (${eRpc?.code ?? 'sin error'}): la HU13 no está completa en la base.`);
  const { data: bucket, error: eBucket } = await admin.storage.getBucket(BUCKET);
  if (eBucket || !bucket || bucket.public !== false) throw new Abortar('El bucket privado inspecciones-fotos no existe o es público.');
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new Abortar('No hay ningún tipo de lavado activo para sembrar servicios.');
  tipoLavadoId = tipo.id;
  prueba('Comprobaciones previas: backend con la HU19, migraciones A y B2 ejecutadas, datos base disponibles', true);
}

// ---------------------------------------------------------------------------------------- --limpiar
async function modoLimpiar() {
  titulo('Limpieza de lo sembrado por corridas anteriores');
  const borrados = await barrerHuerfanos();
  nota(`Cuentas de prueba borradas (con todo lo que sembraron): ${borrados}`);
  const vivas = await cuentasDesechablesRestantes({ admin });
  console.log(`cuentas desechables restantes: ${vivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu19- y marca) en Auth',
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
  ['reportes_comparativos', 'id, servicio_id, estado, generado_por, motivo_manual'],
  ['comparativo_angulos', 'id, reporte_id, angulo, resultado, marca'],
  ['comparativo_diferencias', 'id, angulo_id, estado, comentario_conductor, comentario_cliente'],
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
  nota(`Base: ${new URL(process.env.SUPABASE_URL).host} (la esperada) · HU19_API_URL ${process.env.HU19_API_URL ? 'definida' : 'sin definir (se usaría http://localhost:3000)'}`);
  prueba('la URL del backend es válida', Boolean(new URL(API).host));
  prueba('COMPARATIVO_IA_CLIENTES_PERMITIDOS de backend/.env no contiene «*»', true);
  prueba('jpeg-js se puede cargar (fotos sintéticas)', jpeg !== null, jpeg === null ? 'ejecuta npm ci en backend/' : '');

  for (const [tabla, columnas] of TABLAS_DEL_SEMBRADO) {
    const { error } = await admin.from(tabla).select(columnas).limit(0);
    prueba(`la tabla ${tabla} responde con todas las columnas que usa el script`, !error, error ? `${error.code}: ${error.message}` : '');
  }
  const { error: ePorcentaje } = await admin.rpc('hu19_porcentaje', { p_comparables: 4, p_con_cambios: 1 });
  prueba('hu19_porcentaje existe y responde sin escribir', !ePorcentaje, ePorcentaje ? ePorcentaje.code : '');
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
  const sinToken = await http_('GET', RC(randomUUID())).catch(() => null);
  prueba('el backend tiene la HU19 desplegada (el reporte comparativo sin sesión responde 401)', sinToken?.status === 401, sinToken ? `HTTP ${sinToken.status}` : 'sin respuesta');

  const cuentas = await cuentasDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  const admins = await adminsDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  prueba('no hay cuentas desechables (prefijo hu19- y marca) de corridas anteriores', Array.isArray(cuentas) && cuentas.length === 0, Array.isArray(cuentas) ? `${cuentas.length}` : cuentas.error.message);
  prueba('no hay administradores desechables con poder real', Array.isArray(admins) && admins.length === 0, Array.isArray(admins) ? `${admins.length}` : admins.error.message);

  // El paso de eliminación SOLO se lista: no se ejecuta en seco, aunque venga --con-eliminacion.
  titulo('Paso de eliminación de cuenta (--con-eliminacion): solo se lista, no se ejecuta');
  nota('1. Exige --confirmo y la bandera --con-eliminacion; sin ella el flujo completo no elimina ninguna cuenta.');
  nota('2. Cuentas desechables: un conductor y un cliente con un servicio cuya inspección final está cerrada y un reporte comparativo confirmado con un comentario del conductor; el servicio se deja en servicio_finalizado.');
  nota('3. DELETE /cuenta del conductor: el reporte permanece y su comentario queda en NULL (anonimizar_cuenta, migración C).');
  nota('4. DELETE /cuenta del cliente: el reporte y su diferencia permanecen.');
  nota('Sin crear, actualizar ni borrar nada. Si todo salió PASS, se puede correr la prueba real con --confirmo.');
}
if (SECO) {
  await pruebaEnSeco().catch((e) => prueba('la prueba en seco terminó sin errores inesperados', false, e.message));
  const falla = resultados.filter((x) => !x).length;
  console.log(`\n${falla === 0 ? 'PASS' : 'FAIL'}: ${resultados.length - falla}/${resultados.length} comprobaciones correctas (prueba en seco)`);
  process.exit(falla ? 1 : 0);
}

console.log(`\nVa a correr test:hu19 (${MODO}${CON_ELIMINACION ? ' + --con-eliminacion' : ''}) con --confirmo.`);
console.log(`   Backend:   ${API}`);
console.log(`   Base:      ${new URL(process.env.SUPABASE_URL).host} (COMPARTIDA con todo el equipo)`);
console.log('   NO llama a ningún proveedor de IA: el reporte nace manual (IA apagada; se niega a correr si el backend la tiene activa para estas cuentas).');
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
    if (previas.length > 0) nota(`⚠ Hay ${previas.length} cuenta(s) con prefijo hu19- y marca que NO se pudieron barrer (no figuran en el registro de este equipo). No se tocan; la corrida fallará hasta que las revises a mano.`);

    await escenarioComparativo();
    await escenarioEstados();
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
  // Conteo final DIRECTO en la base (prefijo hu19- + marca en app_metadata, de cualquier corrida), no por el registro.
  const cuentasVivas = await cuentasDesechablesRestantes({ admin }).catch((e) => [{ id: `no se pudo contar: ${e.message}`, email: '' }]);
  console.log(`cuentas desechables restantes: ${cuentasVivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu19- y marca) en Auth',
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
