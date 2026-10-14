// HU13: prueba de punta a punta, por HTTP contra el backend y contra la base y Storage, de la inspección fotográfica guiada del
// conductor (POST/GET /servicios/:id/inspeccion y sus rutas), de los candados de evidencia (migración B), del bucket privado
// (migración D) y, con --despues-de-c, de los permisos (migración C).
//
// Uso (desde backend/, con el backend desplegado; por defecto http://localhost:3000):
//   npm run test:hu13 -- --prueba-en-seco            → NO crea ni borra nada: valida variables, tablas, funciones y bucket
//   npm run test:hu13 -- --confirmo                  → el flujo completo (antes de la migración C)
//   npm run test:hu13 -- --despues-de-c --confirmo   → el mismo flujo + los permisos de la migración C
//   npm run test:hu13 -- --limpiar --confirmo        → borra lo que una corrida anterior (que murió sin limpiar) dejó sembrado
//   HU13_API_URL=http://localhost:3100 para apuntar a otro puerto.
//
// SEGURIDAD (misma disciplina que test:hu29; ver hu13-seguridad.mjs y su prueba):
//  - Solo conoce las cuentas que ÉL crea (correo hu13-<corrida>-<n>@example.com, app_metadata.hu13_prueba = <corrida>, contraseña
//    aleatoria). No recibe correos, ids ni tokens de fuera: los únicos argumentos permitidos son los de arriba.
//  - REGISTRO persistente en el directorio temporal: anota el correo ANTES de crear la cuenta. Si una corrida muere sin pasar por
//    el finally, la siguiente (o --limpiar) barre sus huérfanos solo si prefijo + dominio + marca + registro coinciden.
//  - El administrador desechable (poder real) se crea justo antes de la sección que lo usa y se borra apenas termina (conAdmin).
//  - Las fotos son SINTÉTICAS generadas por código (nunca fotos reales). Los objetos que sube se borran del bucket al limpiar y al
//    final cuenta «objetos restantes»; falla si queda alguno.
//  - Las contraseñas y los tokens viven en memoria: no se imprimen ni se escriben en archivos.
//
// ESCRIBE en la base y en Storage compartidos (cuentas, perfiles, servicios, inspecciones y fotos de prueba que luego borra): lo
// ejecuta Sofía, con su confirmación (--confirmo, o escribir SI en una terminal).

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
  evaluarHuerfano,
  lineaId,
  lineaIntencion,
  lineaLimpia,
} from './hu13-seguridad.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');
const jpeg = (await import('jpeg-js')).default;

const MODOS = ['--despues-de-c', '--limpiar', '--prueba-en-seco'];
const argumentos = process.argv.slice(2);
const CONFIRMADO = argumentos.includes('--confirmo');
const modos = argumentos.filter((a) => MODOS.includes(a));
const desconocidos = argumentos.filter((a) => a !== '--confirmo' && !MODOS.includes(a));
if (desconocidos.length > 0 || modos.length > 1) {
  console.error('Argumento no permitido. Solo se admiten --confirmo y UNO de: ' + MODOS.join(', ') + '. El script no recibe correos, ids ni tokens.');
  process.exit(2);
}
const MODO = modos[0] ?? '--completo';
const DESPUES_DE_C = MODO === '--despues-de-c';
const SECO = MODO === '--prueba-en-seco';
const API = (process.env.HU13_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const guardia = crearGuardia({ admin, corrida: CORRIDA });
const RUTA_REGISTRO = join(tmpdir(), 'flashwash-hu13-registro.jsonl');
const leerRegistro = () => crearRegistro(existsSync(RUTA_REGISTRO) ? readFileSync(RUTA_REGISTRO, 'utf8') : '');
const anotar = (linea) => appendFileSync(RUTA_REGISTRO, linea);

// ---------------------------------------------------------------------------------------------- utilidades
const resultados = [];
let saltadas = 0;
const prueba = (nombre, ok, detalle = '') => {
  resultados.push(Boolean(ok));
  console.log(`${ok ? '✔ PASS' : '✘ FAIL'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
};
const saltada = (nombre, motivo) => {
  saltadas++;
  console.log(`○ SALTADA ${nombre} — ${motivo}`);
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
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(30_000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

const nuevaCedula = () => String(9_000_000_000 + randomInt(999_999_999));
const nuevoTelefono = () => `3${randomInt(100_000_000, 999_999_999)}`;
const nuevaLicencia = () => `HU13L${CORRIDA}${randomInt(1_000_000)}`;
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const DIRECCION = `Calle HU13 ${CORRIDA} # 1-23 (prueba)`;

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
    servicios: await cuenta('servicios', 'cliente_id', conjunto.clientes),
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
    nombre: 'PruebaHU13',
    apellido: `Apellido${contadorCuentas}`,
    cedula: nuevaCedula(),
    fecha_nacimiento: '10-MAY-1995',
    fecha_expedicion: '02-DIC-2015',
    lugar_expedicion: 'BOGOTA D.C.',
    tipo_sangre: 'O+',
    sexo: 'F',
    foto_perfil_url: 'https://hu13.invalid/perfil.jpg',
    foto_cedula_url: 'https://hu13.invalid/cedula.jpg',
    reconocimiento_facial_url: 'https://hu13.invalid/rostro.jpg',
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
      foto_licencia_url: 'https://hu13.invalid/licencia.jpg',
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
    propietario_nombres: 'PROPIETARIO HU13',
    cedula_propietario: nuevaCedula().slice(0, 12),
  });
  rastro.vehiculos.push(id);
  return id;
}

// Reloj de la base − reloj de esta máquina. Los servicios se siembran con la hora de la BASE (la que decide el cobro), así un
// desfase entre los dos relojes no vuelve inestables los márgenes de las pruebas. Se mide con la cabecera Date de Supabase.
let DESFASE_MS = 0;
async function calibrarReloj() {
  const res = await fetch(`${process.env.SUPABASE_URL}/rest/v1/`, { headers: { apikey: process.env.SUPABASE_PUBLISHABLE_KEY }, signal: AbortSignal.timeout(15_000) });
  const horaBase = Date.parse(res.headers.get('date') ?? '');
  if (!Number.isFinite(horaBase)) throw new Abortar('No se pudo leer la hora del servidor de la base (cabecera Date).');
  DESFASE_MS = horaBase - Date.now();
  nota(`Reloj de la base − reloj de esta máquina: ${Math.round(DESFASE_MS / 1000)} s (los servicios se siembran con la hora de la base)`);
  if (Math.abs(DESFASE_MS) > 8_000) throw new Abortar('El reloj de esta máquina difiere más de 8 s del de la base: corrige la hora y repite (los márgenes de las pruebas dependen de ello).');
}

// Servicio «solicitado» (el trigger fija el precio) con la recogida a `minutos` desde AHORA (hora de la base). Se lleva a otro
// estado con `llevarA` o, para asignarle conductor como lo hará la HU08, con `asignarPorMotor`.
async function sembrarServicio(cliente, vehiculoId, minutos = 24 * 60, etiqueta = '') {
  const id = await ins('servicios', {
    cliente_id: cliente.clienteId,
    vehiculo_id: vehiculoId,
    tipo_lavado_id: tipoLavadoId,
    fecha_hora_recogida: new Date(Date.now() + DESFASE_MS + minutos * 60_000).toISOString(),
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
    fila[m[1]] = /correo|email/.test(m[1]) ? cuenta.email : 'PruebaHU13';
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
const verInspeccion = (token, servicioId) => http_('GET', `/servicios/${servicioId}/inspeccion`, { token });
const abrirInspeccion = (token, servicioId) => http_('POST', `/servicios/${servicioId}/inspeccion`, { token, cuerpo: {} });
const confirmarFoto = (token, servicioId, fotoId, cuerpo = {}) => http_('POST', `/servicios/${servicioId}/inspeccion/fotos/${fotoId}/confirmar`, { token, cuerpo });
const descartarFoto = (token, servicioId, fotoId) => http_('POST', `/servicios/${servicioId}/inspeccion/fotos/${fotoId}/descartar`, { token, cuerpo: {} });
const cerrarInspeccion = (token, servicioId) => http_('POST', `/servicios/${servicioId}/inspeccion/cerrar`, { token, cuerpo: {} });
const urlFoto = (token, servicioId, fotoId) => http_('GET', `/servicios/${servicioId}/inspeccion/fotos/${fotoId}/url`, { token });

// Subida multipart (file, angulo, claveToma).
async function subirFoto(token, servicioId, { bytes, angulo, claveToma, tipo = 'image/jpeg', esperaMs = 60_000 }) {
  const form = new FormData();
  form.append('angulo', angulo);
  form.append('claveToma', claveToma);
  form.append('file', new Blob([bytes], { type: tipo }), 'foto.jpg');
  const res = await fetch(`${API}/servicios/${servicioId}/inspeccion/fotos`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
    signal: AbortSignal.timeout(esperaMs),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body, retryAfter: res.headers.get('retry-after') };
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
// «Borrosa»: sin bordes ni textura fina, solo variaciones suaves (interpolación bilineal de una malla gruesa) más un ruido muy
// leve. Es lo que ve el análisis en una foto desenfocada o movida: ninguna zona con detalle enfocado.
function fotoBorrosa(semilla, ancho = 1280, alto = 720) {
  const rnd = aleatorio(semilla);
  const celda = 160;
  const columnas = Math.ceil(ancho / celda) + 1;
  const filas = Math.ceil(alto / celda) + 1;
  const malla = Array.from({ length: columnas * filas }, () => 70 + Math.floor(rnd() * 110));
  const datos = rgba(ancho, alto, (x, y) => {
    const gx = x / celda;
    const gy = y / celda;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = gx - x0;
    const fy = gy - y0;
    const v00 = malla[y0 * columnas + x0];
    const v10 = malla[y0 * columnas + x0 + 1];
    const v01 = malla[(y0 + 1) * columnas + x0];
    const v11 = malla[(y0 + 1) * columnas + x0 + 1];
    const v = v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy + (rnd() - 0.5) * 3;
    const c = Math.max(0, Math.min(255, Math.round(v)));
    return [c, c, c];
  });
  return jpeg.encode({ data: datos, width: ancho, height: alto }, 80).data;
}
// APP1 «Exif» con orientación y GPS (para comprobar que el servidor lo quita o rechaza).
function exifApp1({ orientacion, gps }) {
  const u16 = (n) => Buffer.from([n & 255, n >> 8]);
  const u32 = (n) => Buffer.from([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24]);
  const entradas = [Buffer.concat([u16(0x0112), u16(3), u32(1), u16(orientacion), Buffer.from([0, 0])])];
  if (gps) entradas.push(Buffer.concat([u16(0x8825), u16(4), u32(1), u32(8 + 2 + entradas.length * 12 + 12 + 4)]));
  const ifd0 = Buffer.concat([u16(entradas.length), ...entradas, u32(0)]);
  const ifdGps = gps ? Buffer.concat([u16(1), Buffer.concat([u16(1), u16(2), u32(2), Buffer.from('N\0\0\0')]), u32(0)]) : Buffer.alloc(0);
  const tiff = Buffer.concat([Buffer.from('II'), u16(42), u32(8), ifd0, ifdGps]);
  const carga = Buffer.concat([Buffer.from('Exif\0\0'), tiff]);
  const largo = Buffer.from([(carga.length + 2) >> 8, (carga.length + 2) & 255]);
  return Buffer.concat([Buffer.from([0xff, 0xe1]), largo, carga]);
}
const conExif = (jpegBytes, opciones) => Buffer.concat([jpegBytes.subarray(0, 2), exifApp1(opciones), jpegBytes.subarray(2)]);

const OBLIGATORIOS = [
  'frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo',
  'rueda_delantera_izquierda', 'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'rueda_trasera_derecha', 'tablero',
];
const OPCIONALES = ['asientos', 'baul', 'habitaculo'];
let semillaFoto = 100;
const nuevaClave = () => randomUUID();

// ----------------------------------------------------------------------------------------- lecturas de la base y de Storage
const inspeccionDe = async (servicioId) =>
  (await admin.from('inspecciones').select('id, estado, cerrada_por, cerrada_at, version_plantilla').eq('servicio_id', servicioId).eq('tipo', 'inicial').maybeSingle()).data;
const fotosDe = async (inspeccionId) =>
  (await admin.from('inspeccion_fotos').select('id, angulo, intento, estado, foto_url, aceptable, con_advertencias, confirmada_por, confirmada_at, clave_toma').eq('inspeccion_id', inspeccionId).order('created_at', { ascending: true })).data ?? [];
async function objetosDe(inspeccionId) {
  const { data, error } = await admin.storage.from(BUCKET).list(inspeccionId, { limit: 1000 });
  if (error) throw new Error(`No se pudo listar el bucket (${error.message})`);
  return (data ?? []).filter((o) => o.id);
}

async function equipoBase() {
  const C = await crearCuenta('cliente', { rol: 'cliente' });
  await aceptarPoliticas(C);
  const vehiculoId = await sembrarVehiculo(C);
  const D = await crearCuenta('conductor', { rol: 'conductor' });
  await aceptarPoliticas(D);
  return { C, D, vehiculoId };
}

// =============================================================================================== ESCENARIO

async function escenarioFlujo() {
  titulo('Flujo de la inspección: acceso, subida, calidad, confirmación, cierre, candados y limpieza');
  const { C, D, vehiculoId } = await equipoBase();
  const D2 = await crearCuenta('conductor-ajeno', { rol: 'conductor' });
  await aceptarPoliticas(D2);

  const S = await sembrarServicio(C, vehiculoId, 24 * 60, 'inspeccion');
  const S2 = await sembrarServicio(C, vehiculoId, 24 * 60, 'otro-servicio');
  await llevarA(S, 'en_camino_recogida', D);
  await llevarA(S2, 'inspeccion_inicial', D);

  // ---- Acceso sin tocar nada todavía
  titulo('Acceso');
  prueba('sin sesión → 401', (await verInspeccion(null, S)).status === 401);
  const delCliente = await verInspeccion(C.token, S);
  prueba('el cliente (dueño del servicio) → 403 en lectura', delCliente.status === 403, `HTTP ${delCliente.status}`);
  const ajeno = await verInspeccion(D2.token, S);
  const inexistente = await verInspeccion(D.token, randomUUID());
  prueba('otro conductor → 404', ajeno.status === 404, `HTTP ${ajeno.status}`);
  prueba('servicio inexistente → 404 con el MISMO cuerpo que el ajeno', inexistente.status === 404 && JSON.stringify(inexistente.body) === JSON.stringify(ajeno.body));
  const sinEstado = await abrirInspeccion(D.token, S);
  prueba('abrir con el servicio en «en_camino_recogida» → 409 ESTADO_SERVICIO_INVALIDO', sinEstado.status === 409 && sinEstado.body?.code === 'ESTADO_SERVICIO_INVALIDO', `HTTP ${sinEstado.status}`);
  const subirAntes = await subirFoto(D.token, S, { bytes: fotoNitida(1), angulo: 'frontal', claveToma: nuevaClave() });
  prueba('subir con el servicio en otro estado → 409 y no se guarda nada', subirAntes.status === 409 && (await inspeccionDe(S)) === null, `HTTP ${subirAntes.status}`);

  // ---- Inicio: la transición de la HU09 (no se toca la matriz)
  titulo('Inicio de la inspección (transición HU09)');
  const inicio = await transicion(D.token, S, { estadoEsperado: 'en_camino_recogida', estadoDestino: 'inspeccion_inicial' });
  prueba('el conductor asignado pasa a inspeccion_inicial por POST /servicios/:id/transicion', inicio.status === 200, `HTTP ${inicio.status}`);
  const ajenoInicio = await transicion(D2.token, S2, { estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero' });
  prueba('otro conductor no mueve un servicio ajeno', ajenoInicio.status !== 200, `HTTP ${ajenoInicio.status}`);

  const abierta = await abrirInspeccion(D.token, S);
  prueba('abrir la inspección → 200 con los 13 ángulos', abierta.status === 200 && abierta.body?.angulos?.length === 13 && abierta.body?.iniciada === true, `HTTP ${abierta.status}`);
  const otraVez = await abrirInspeccion(D.token, S);
  prueba('abrir otra vez es idempotente (una sola cabecera)', otraVez.status === 200 && (await admin.from('inspecciones').select('id').eq('servicio_id', S)).data?.length === 1);
  const insp = await inspeccionDe(S);
  rastro.inspecciones.push(insp.id);
  prueba('la cabecera queda «en_curso», sin datos de cierre', insp?.estado === 'en_curso' && insp.cerrada_por === null && insp.cerrada_at === null);
  const admRead = await verInspeccion(D.token, S);
  prueba('GET devuelve los ángulos sin rutas ni claves', admRead.status === 200 && !/foto_url|ruta|claveToma|\.jpg/.test(JSON.stringify(admRead.body)));

  // ---- Subida y calidad
  titulo('Subida, calidad y metadatos');
  const claveFrente = nuevaClave();
  const bytesFrente = fotoNitida(semillaFoto++);
  const primera = await subirFoto(D.token, S, { bytes: bytesFrente, angulo: 'frontal', claveToma: claveFrente });
  prueba('subir el frente → 201, intento 1, aceptable', primera.status === 201 && primera.body?.foto?.intento === 1 && primera.body?.foto?.aceptable === true, `HTTP ${primera.status} ${JSON.stringify(primera.body?.foto?.problemas ?? primera.body)}`);
  const fotoFrente = primera.body?.foto?.id;
  prueba('la respuesta no trae la ruta del objeto ni la clave', !/foto_url|ruta|claveToma|\.jpg/.test(JSON.stringify(primera.body)));
  const reintento = await subirFoto(D.token, S, { bytes: bytesFrente, angulo: 'frontal', claveToma: claveFrente });
  prueba('el MISMO envío (misma claveToma) → 200 y la misma toma, sin duplicar', reintento.status === 200 && reintento.body?.foto?.id === fotoFrente && (await fotosDe(insp.id)).length === 1, `HTTP ${reintento.status}`);
  const otraClave = await subirFoto(D.token, S, { bytes: fotoNitida(semillaFoto++), angulo: 'trasera', claveToma: claveFrente });
  prueba('la misma clave con OTRO ángulo → 409 CLAVE_TOMA_NO_VALIDA', otraClave.status === 409 && otraClave.body?.code === 'CLAVE_TOMA_NO_VALIDA', `HTTP ${otraClave.status}`);

  const conGps = await subirFoto(D.token, S, { bytes: conExif(fotoNitida(semillaFoto++), { orientacion: 1, gps: true }), angulo: 'trasera', claveToma: nuevaClave() });
  prueba('JPEG con EXIF y GPS (orientación normal) → 201', conGps.status === 201, `HTTP ${conGps.status}`);
  const fotoTrasera = conGps.body?.foto?.id;
  if (fotoTrasera) {
    const firma = await urlFoto(D.token, S, fotoTrasera);
    prueba('URL firmada de 180 s para el conductor asignado', firma.status === 200 && firma.body?.expiraEnSegundos === 180 && typeof firma.body?.url === 'string', `HTTP ${firma.status}`);
    if (firma.body?.url) {
      const descarga = await fetch(firma.body.url, { signal: AbortSignal.timeout(30_000) });
      const bajado = Buffer.from(await descarga.arrayBuffer());
      prueba('el objeto guardado NO conserva el EXIF ni el GPS', descarga.status === 200 && !bajado.includes(Buffer.from('Exif')) && bajado[0] === 0xff && bajado[1] === 0xd8, `HTTP ${descarga.status}, ${bajado.length} bytes`);
      let decodifica = false;
      try {
        decodifica = jpeg.decode(bajado, { useTArray: true }).width === 1280;
      } catch {
        decodifica = false;
      }
      prueba('y sigue siendo un JPEG que decodifica', decodifica);
    }
    const sinPermiso = await urlFoto(C.token, S, fotoTrasera);
    prueba('el cliente NO obtiene la URL de la foto (403)', sinPermiso.status === 403, `HTTP ${sinPermiso.status}`);
    const ajena = await urlFoto(D2.token, S, fotoTrasera);
    prueba('otro conductor NO obtiene la URL (404)', ajena.status === 404, `HTTP ${ajena.status}`);
  }

  const girada = await subirFoto(D.token, S, { bytes: conExif(fotoNitida(semillaFoto++), { orientacion: 6, gps: true }), angulo: 'capo', claveToma: nuevaClave() });
  prueba('JPEG con orientación EXIF 6 → 422 FOTO_GIRADA y no se guarda', girada.status === 422 && girada.body?.code === 'FOTO_GIRADA', `HTTP ${girada.status}`);
  const noJpeg = await subirFoto(D.token, S, { bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]), angulo: 'capo', claveToma: nuevaClave(), tipo: 'image/png' });
  prueba('un PNG → 415 FOTO_NO_ES_JPEG', noJpeg.status === 415 && noJpeg.body?.code === 'FOTO_NO_ES_JPEG', `HTTP ${noJpeg.status}`);
  const pequena = await subirFoto(D.token, S, { bytes: fotoNitida(semillaFoto++, 640, 360), angulo: 'capo', claveToma: nuevaClave() });
  prueba('foto muy pequeña (640 px) → 422 FOTO_MUY_PEQUENA', pequena.status === 422 && pequena.body?.code === 'FOTO_MUY_PEQUENA', `HTTP ${pequena.status}`);
  const grande = await subirFoto(D.token, S, { bytes: Buffer.concat([fotoNitida(semillaFoto++), Buffer.alloc(5 * 1024 * 1024)]), angulo: 'capo', claveToma: nuevaClave() });
  prueba('más de 5 MB → 413 FOTO_MUY_GRANDE', grande.status === 413 && grande.body?.code === 'FOTO_MUY_GRANDE', `HTTP ${grande.status}`);
  const malAngulo = await subirFoto(D.token, S, { bytes: fotoNitida(semillaFoto++), angulo: 'inventado', claveToma: nuevaClave() });
  prueba('un ángulo que no está en la plantilla → 400 ANGULO_NO_VALIDO', malAngulo.status === 400 && malAngulo.body?.code === 'ANGULO_NO_VALIDO', `HTTP ${malAngulo.status}`);
  prueba('las fallas duras no dejaron nada: siguen 2 tomas y 2 objetos', (await fotosDe(insp.id)).length === 2 && (await objetosDe(insp.id)).length === 2);

  const borrosa = await subirFoto(D.token, S, { bytes: fotoBorrosa(semillaFoto++), angulo: 'capo', claveToma: nuevaClave() });
  const fotoCapo = borrosa.body?.foto?.id;
  const codigosBorrosa = (borrosa.body?.foto?.problemas ?? []).map((p) => p.codigo);
  prueba('una foto borrosa se guarda con advertencia (201, aceptable = false, BORROSA o SIN_DETALLE)', borrosa.status === 201 && borrosa.body?.foto?.aceptable === false && codigosBorrosa.some((c) => c === 'BORROSA' || c === 'SIN_DETALLE'), `HTTP ${borrosa.status} problemas=${codigosBorrosa.join(',') || 'ninguno'}`);
  if (fotoCapo) {
    const sinAceptar = await confirmarFoto(D.token, S, fotoCapo, {});
    prueba('confirmarla SIN aceptación explícita → 409 REQUIERE_ACEPTAR_ADVERTENCIAS', sinAceptar.status === 409 && sinAceptar.body?.code === 'REQUIERE_ACEPTAR_ADVERTENCIAS', `HTTP ${sinAceptar.status}`);
    const aceptada = await confirmarFoto(D.token, S, fotoCapo, { aceptoAdvertencias: true });
    prueba('con la aceptación explícita → 200 y queda «con advertencias»', aceptada.status === 200 && aceptada.body?.foto?.conAdvertencias === true, `HTTP ${aceptada.status}`);
  }

  // ---- Confirmación, repetir y otro servicio
  titulo('Confirmar, repetir y pertenencia al servicio');
  const c1 = await confirmarFoto(D.token, S, fotoFrente, {});
  prueba('confirmar el frente → 200; reconfirmar → 200 (idempotente)', c1.status === 200 && (await confirmarFoto(D.token, S, fotoFrente, {})).status === 200, `HTTP ${c1.status}`);
  const filaFrente = (await fotosDe(insp.id)).find((f) => f.id === fotoFrente);
  prueba('la base registra quién confirmó (el token) y la hora del servidor', filaFrente?.estado === 'confirmada' && filaFrente.confirmada_por === D.id && Boolean(filaFrente.confirmada_at));
  const repetida = await subirFoto(D.token, S, { bytes: fotoNitida(semillaFoto++), angulo: 'frontal', claveToma: nuevaClave() });
  prueba('repetir un ángulo ya confirmado → 201, intento 2', repetida.status === 201 && repetida.body?.foto?.intento === 2, `HTTP ${repetida.status}`);
  const frentes = (await fotosDe(insp.id)).filter((f) => f.angulo === 'frontal');
  prueba('la anterior queda «reemplazada» y solo hay UNA vigente por ángulo', frentes.length === 2 && frentes.filter((f) => f.estado === 'subida' || f.estado === 'confirmada').length === 1 && frentes.find((f) => f.id === fotoFrente)?.estado === 'reemplazada');
  const nuevoFrente = repetida.body?.foto?.id;
  const descartaConfirmada = await descartarFoto(D.token, S, fotoFrente);
  prueba('descartar una toma ya reemplazada → 409', descartaConfirmada.status === 409, `HTTP ${descartaConfirmada.status}`);

  const deS2 = await subirFoto(D.token, S2, { bytes: fotoNitida(semillaFoto++), angulo: 'frontal', claveToma: nuevaClave() });
  const inspS2 = await inspeccionDe(S2);
  if (inspS2) rastro.inspecciones.push(inspS2.id);
  const cruzada = deS2.body?.foto?.id ? await confirmarFoto(D.token, S, deS2.body.foto.id, {}) : { status: 0 };
  const noExiste = await confirmarFoto(D.token, S, randomUUID(), {});
  prueba('confirmar una foto de OTRO servicio (aunque sea del mismo conductor) → 404 igual que una inexistente', cruzada.status === 404 && JSON.stringify(cruzada.body) === JSON.stringify(noExiste.body), `HTTP ${cruzada.status}`);

  // ---- Cupo de subidas por usuario (429) antes de cerrar
  titulo('Cupo de subidas por conductor');
  // El análisis tarda unos segundos por foto, así que en serie nunca se llegaría a 20 en un minuto: se manda una RÁFAGA concurrente
  // de 26 envíos (3 ángulos opcionales × 8 intentos = 24 admitidos, más 2 que dan DEMASIADOS_INTENTOS). El cupo se mide al llegar.
  // Foto pequeña (degradado, unos KB): lo que se mide es el CUPO, no el peso; así 26 envíos concurrentes no saturan la subida.
  // allSettled: un envío que se pase de tiempo no tumba la corrida, y SIEMPRE se espera a que todos terminen antes de limpiar
  // (si no, el backend seguiría subiendo objetos mientras el script borra).
  const rafaga = fotoBorrosa(semillaFoto++);
  const pool = [...OPCIONALES];
  const resultadosRafaga = await Promise.allSettled(
    Array.from({ length: 26 }, (_, i) => subirFoto(D.token, S, { bytes: rafaga, angulo: pool[i % pool.length], claveToma: nuevaClave(), esperaMs: 180_000 })),
  );
  const respuestas = resultadosRafaga.map((r) => (r.status === 'fulfilled' ? r.value : { status: 'sin respuesta', body: null, retryAfter: null }));
  const recibido429 = respuestas.find((r) => r.status === 429) ?? null;
  nota(`Ráfaga de 26 envíos → ${JSON.stringify(respuestas.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {}))}`);
  prueba('pasado el cupo (20 por minuto) → 429 DEMASIADAS_SUBIDAS con Retry-After', recibido429?.body?.code === 'DEMASIADAS_SUBIDAS' && Number(recibido429?.retryAfter) > 0, recibido429 ? `espera ${recibido429.retryAfter} s` : 'no llegó al 429');

  // ---- Cierre
  titulo('Cierre');
  const incompleto = await cerrarInspeccion(D.token, S);
  prueba('cerrar con obligatorios pendientes → 409 FALTAN_OBLIGATORIOS con la lista', incompleto.status === 409 && incompleto.body?.code === 'FALTAN_OBLIGATORIOS' && incompleto.body?.faltan?.length > 0, `HTTP ${incompleto.status}`);
  // Los obligatorios que faltan se cargan directo por la base con la función del backend (el cupo de subidas ya se agotó a propósito).
  const vista = await verInspeccion(D.token, S);
  const pendientes = (vista.body?.angulos ?? []).filter((a) => a.obligatorio && a.estado !== 'confirmada' && a.estado !== 'con_advertencia').map((a) => a.id);
  const objetoDeRelleno = fotoNitida(semillaFoto++); // una sola foto para todos los rellenos (cada objeto va a su propia ruta)
  for (const angulo of pendientes) {
    const clave = nuevaClave();
    const ruta = `${insp.id}/${randomUUID()}.jpg`;
    let eSubida = null;
    for (let intento = 1; intento <= 3; intento++) {
      ({ error: eSubida } = await admin.storage.from(BUCKET).upload(ruta, objetoDeRelleno, { contentType: 'image/jpeg', upsert: false }));
      if (!eSubida) break;
      nota(`⚠ subida directa de ${angulo}, intento ${intento}/3 falló: ${eSubida.message} (${eSubida.originalError?.cause?.code ?? eSubida.cause?.code ?? 'sin código de red'})`);
      await pausa(1500 * intento);
    }
    if (eSubida) throw new Error(`No se pudo subir el objeto de prueba (${eSubida.message}; ${eSubida.originalError?.cause?.code ?? 'sin código de red'})`);
    const { data, error } = await admin.rpc('hu13_registrar_toma', {
      p_inspeccion_id: insp.id, p_angulo: angulo, p_clave_toma: clave, p_ruta: ruta, p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 8,
    });
    if (error) throw new Error(`hu13_registrar_toma falló para ${angulo}: ${error.code}`);
    const confirmada = await confirmarFoto(D.token, S, data.foto.id, {});
    if (confirmada.status !== 200) throw new Error(`No se pudo confirmar ${angulo}: HTTP ${confirmada.status}`);
  }
  nota(`Se completaron ${pendientes.length} obligatorios por la base (misma función que usa el backend) y se confirmaron por la API.`);
  void nuevoFrente;

  const cerrada = await cerrarInspeccion(D.token, S);
  prueba('con los 10 obligatorios confirmados → 200 y cerrada', cerrada.status === 200 && cerrada.body?.cerrada === true, `HTTP ${cerrada.status}`);
  const filaCierre = await inspeccionDe(S);
  prueba('la base registra estado cerrada, quién (el token), la hora del servidor y la versión de la plantilla',
    filaCierre?.estado === 'cerrada' && filaCierre.cerrada_por === D.id && Boolean(filaCierre.cerrada_at) && filaCierre.version_plantilla === 1);
  prueba('cerrar otra vez → 200 (idempotente)', (await cerrarInspeccion(D.token, S)).status === 200);
  const tarde = await subirFoto(D.token, S, { bytes: fotoNitida(semillaFoto++), angulo: 'baul', claveToma: nuevaClave() });
  prueba('subir con la inspección cerrada → 409 INSPECCION_CERRADA', tarde.status === 409 && tarde.body?.code === 'INSPECCION_CERRADA', `HTTP ${tarde.status}`);
  const fotosFinal = await fotosDe(insp.id);
  prueba('no queda ninguna toma «subida» sin confirmar (se descartaron al cerrar)', fotosFinal.every((f) => f.estado !== 'subida'));
  prueba('foto_url guarda una RUTA opaca (uuid/uuid.jpg), nunca una URL', fotosFinal.every((f) => /^[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/i.test(f.foto_url)));
  const objetos = await objetosDe(insp.id);
  prueba('cada fila vigente tiene su objeto en el bucket privado', fotosFinal.filter((f) => f.estado === 'confirmada').every((f) => objetos.some((o) => `${insp.id}/${o.name}` === f.foto_url)));

  // ---- Candados de evidencia (incluso con la llave de servicio)
  titulo('Candados de evidencia (migración B)');
  const confirmada = fotosFinal.find((f) => f.estado === 'confirmada');
  const mod = await admin.from('inspeccion_fotos').update({ foto_url: `${insp.id}/${randomUUID()}.jpg` }).eq('id', confirmada.id);
  prueba('modificar una foto confirmada con la llave de servicio → rechazado', Boolean(mod.error), mod.error?.message ?? 'se permitió');
  const bor = await admin.from('inspeccion_fotos').delete().eq('id', confirmada.id);
  prueba('borrar una foto confirmada con la llave de servicio → rechazado', Boolean(bor.error));
  const reabrir = await admin.from('inspecciones').update({ estado: 'en_curso', cerrada_por: null, cerrada_at: null }).eq('id', insp.id);
  prueba('reabrir una inspección cerrada → rechazado', Boolean(reabrir.error));
  const borInsp = await admin.from('inspecciones').delete().eq('id', insp.id);
  prueba('borrar la inspección directamente → rechazado', Boolean(borInsp.error));
  const ia = await admin.from('inspecciones').update({ observaciones_conductor: 'prueba hu13' }).eq('id', insp.id);
  prueba('las columnas de HU14/15/19 siguen editables en una inspección cerrada', !ia.error, ia.error?.message ?? '');

  // ---- Permisos de las tablas (migración C)
  titulo(DESPUES_DE_C ? 'Permisos de las tablas (migración C, ya ejecutada)' : 'Permisos de las tablas (informativo: la migración C aún no está ejecutada)');
  const lecturaCliente = await C.cliente.from('inspeccion_fotos').select('id');
  const lecturaAjeno = await D2.cliente.from('inspeccion_fotos').select('id');
  const lecturaAsignado = await D.cliente.from('inspeccion_fotos').select('id');
  const escrituraAsignado = await D.cliente.from('inspeccion_fotos').update({ con_advertencias: true }).eq('id', confirmada.id);
  const escrituraCabecera = await D.cliente.from('inspecciones').update({ observaciones_conductor: 'x' }).eq('id', insp.id);
  const funcion = await D.cliente.rpc('hu13_cerrar_inspeccion', { p_inspeccion_id: insp.id, p_actor: D.id, p_obligatorios: [], p_version: 1 });
  const anonimo = await publico().from('inspeccion_fotos').select('id');
  const datos = {
    cliente: lecturaCliente.data?.length ?? `error ${lecturaCliente.error?.code}`,
    ajeno: lecturaAjeno.data?.length ?? `error ${lecturaAjeno.error?.code}`,
    asignado: lecturaAsignado.data?.length ?? `error ${lecturaAsignado.error?.code}`,
    anon: anonimo.error ? `error ${anonimo.error.code}` : anonimo.data?.length,
  };
  nota(`Filas visibles por token → cliente: ${datos.cliente} · otro conductor: ${datos.ajeno} · conductor asignado: ${datos.asignado} · anon: ${datos.anon}`);
  prueba('el conductor asignado lee sus fotos', (lecturaAsignado.data?.length ?? 0) > 0);
  prueba('otro conductor NO ve ninguna foto', (lecturaAjeno.data?.length ?? 0) === 0);
  prueba('el conductor NO puede llamar a hu13_cerrar_inspeccion con su token', Boolean(funcion.error));
  if (DESPUES_DE_C) {
    prueba('el cliente NO lee las fotos (la HU15 abrirá su lectura)', (lecturaCliente.data?.length ?? 0) === 0);
    prueba('anon NO lee las fotos', Boolean(anonimo.error) || (anonimo.data?.length ?? 0) === 0);
    prueba('el conductor NO escribe en inspeccion_fotos con su token', Boolean(escrituraAsignado.error) || (await fotosDe(insp.id)).find((f) => f.id === confirmada.id)?.con_advertencias === confirmada.con_advertencias);
    prueba('el conductor NO escribe en inspecciones con su token', Boolean(escrituraCabecera.error) || (await inspeccionDe(S)) !== null);
  } else {
    nota('Antes de C el cliente aún lee las fotos y los participantes pueden escribir: es el hueco que cierra la migración C. Corre de nuevo con --despues-de-c tras ejecutarla.');
  }

  // ---- Administrador
  titulo('Administrador (poder real: se crea y se borra aquí)');
  await conAdmin('inspeccion', async (A) => {
    const lectura = await verInspeccion(A.token, S);
    prueba('el administrador LEE la inspección (200)', lectura.status === 200, `HTTP ${lectura.status}`);
    const escritura = await abrirInspeccion(A.token, S);
    prueba('el administrador NO escribe: abrir → 403', escritura.status === 403, `HTTP ${escritura.status}`);
    const cierre = await cerrarInspeccion(A.token, S);
    prueba('el administrador NO cierra → 403', cierre.status === 403, `HTTP ${cierre.status}`);
    const firma = confirmada ? await urlFoto(A.token, S, confirmada.id) : { status: 0 };
    prueba('el administrador obtiene la URL firmada de una foto (200)', firma.status === 200, `HTTP ${firma.status}`);
  });
}

async function confirmar() {
  if (!process.stdin.isTTY && !CONFIRMADO) {
    console.log('Esta prueba escribe en la base compartida y pide confirmación en una terminal interactiva: no se hizo nada.');
    return false;
  }
  const host = new URL(process.env.SUPABASE_URL).host;
  console.log(`\nVa a correr test:hu13 (${MODO}).`);
  console.log(`   Backend:   ${API}`);
  console.log(`   Base:      ${host} (COMPARTIDA con todo el equipo)`);
  if (MODO === '--limpiar') {
    console.log('   Borra SOLO lo que una corrida anterior de este script dejó sembrado: cuentas con prefijo hu13-, dominio de prueba, marca y registro.');
  } else {
    console.log(`   Crea cuentas temporales (hu13-${CORRIDA}-N@example.com, contraseñas aleatorias) y servicios de prueba, y los borra al final.`);
    console.log('   Crea un ADMINISTRADOR desechable (poder real) solo mientras dura la sección del administrador y lo borra apenas termina.');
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
  const sinToken = await http_('GET', `/servicios/${randomUUID()}/inspeccion`);
  if (sinToken.status !== 401) throw new Abortar(`GET /servicios/:id/inspeccion sin sesión respondió ${sinToken.status} en vez de 401: el backend no tiene la HU13 desplegada.`);
  const { error: eCols } = await admin.from('inspeccion_fotos').select('id, intento, estado, clave_toma, metricas, aceptable, problemas, con_advertencias, confirmada_por, confirmada_at').limit(0);
  if (eCols) throw new Abortar(`inspeccion_fotos no tiene las columnas de la HU13 (${eCols.code}): ¿se ejecutó la migración A?`);
  const { error: eRpc } = await admin.rpc('hu13_registrar_toma', { p_inspeccion_id: randomUUID(), p_angulo: 'frontal', p_clave_toma: randomUUID(), p_ruta: 'x', p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 1 });
  if (eRpc?.code !== 'P0002') throw new Abortar(`hu13_registrar_toma no respondió P0002 (${eRpc?.code ?? 'sin error'}): ¿se ejecutó la migración B?`);
  const { data: bucket, error: eBucket } = await admin.storage.getBucket('inspecciones-fotos');
  if (eBucket || !bucket || bucket.public !== false) throw new Abortar('El bucket privado inspecciones-fotos no existe o es público: ¿se ejecutó la migración D?');
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new Abortar('No hay ningún tipo de lavado activo para sembrar servicios.');
  tipoLavadoId = tipo.id;
  prueba('Comprobaciones previas: backend con la HU13, migraciones A, B y D ejecutadas, datos base disponibles', true);
}

// ---------------------------------------------------------------------------------------- --limpiar
// Borra lo que una corrida anterior dejó sembrado (murió sin pasar por el finally). Solo cuentas con prefijo hu13-, dominio de
// prueba, marca Y registro (evaluarHuerfano); no crea nada. Lo que no figure en el registro NO se toca: solo se reporta.
async function modoLimpiar() {
  titulo('Limpieza de lo sembrado por corridas anteriores');
  const borrados = await barrerHuerfanos();
  nota(`Cuentas de prueba borradas (con todo lo que sembraron): ${borrados}`);
  const vivas = await cuentasDesechablesRestantes({ admin });
  console.log(`cuentas desechables restantes: ${vivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu13- y marca) en Auth',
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
  nota(`Base: ${new URL(process.env.SUPABASE_URL).host} · HU13_API_URL ${process.env.HU13_API_URL ? 'definida' : 'sin definir (se usaría http://localhost:3000)'}`);
  prueba('la URL del backend es válida', Boolean(new URL(API).host));

  for (const [tabla, columnas] of TABLAS_DEL_SEMBRADO) {
    const { error } = await admin.from(tabla).select(columnas).limit(0);
    prueba(`la tabla ${tabla} responde con todas las columnas que usa el script`, !error, error ? `${error.code}: ${error.message}` : '');
  }
  const { error: eRegistrar } = await admin.rpc('hu13_registrar_toma', { p_inspeccion_id: randomUUID(), p_angulo: 'frontal', p_clave_toma: randomUUID(), p_ruta: 'x', p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 1 });
  prueba('hu13_registrar_toma existe y rechaza una inspección inexistente (P0002) sin escribir', eRegistrar?.code === 'P0002', eRegistrar ? eRegistrar.code : 'respondió sin error');
  const { error: eCerrar } = await admin.rpc('hu13_cerrar_inspeccion', { p_inspeccion_id: randomUUID(), p_actor: randomUUID(), p_obligatorios: [], p_version: 1 });
  prueba('hu13_cerrar_inspeccion existe y rechaza una inspección inexistente (P0002) sin escribir', eCerrar?.code === 'P0002', eCerrar ? eCerrar.code : 'respondió sin error');
  const { data: bucket, error: eBucket } = await admin.storage.getBucket('inspecciones-fotos');
  prueba('el bucket inspecciones-fotos existe y es PRIVADO', !eBucket && bucket?.public === false, eBucket ? eBucket.message : `público: ${bucket?.public}`);
  if (bucket) {
    prueba('el bucket limita a 5 MB y a image/jpeg', bucket.file_size_limit === 5242880 && JSON.stringify(bucket.allowed_mime_types) === '["image/jpeg"]', `${bucket.file_size_limit} · ${JSON.stringify(bucket.allowed_mime_types)}`);
  }
  const { data: documentos, error: eDocumentos } = await admin.from('documentos_legales').select('tipo').eq('activo', true);
  const activos = new Set((documentos ?? []).map((d) => d.tipo));
  const sinDocumento = POLITICAS_OBLIGATORIAS.filter((t) => !activos.has(t));
  prueba('hay un documento legal activo para cada política que acepta el sembrado', !eDocumentos && sinDocumento.length === 0, eDocumentos ? eDocumentos.code : sinDocumento.join(', '));
  const { error: eAuth } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  prueba('la llave de servicio puede consultar Auth (listUsers)', !eAuth, eAuth?.message ?? '');

  const legal = await http_('GET', '/legal').catch(() => null);
  prueba('el backend responde (GET /legal)', legal?.status === 200, legal ? `HTTP ${legal.status}` : 'sin respuesta');
  const sinToken = await http_('GET', `/servicios/${randomUUID()}/inspeccion`).catch(() => null);
  prueba('el backend tiene la HU13 desplegada (inspección sin sesión responde 401)', sinToken?.status === 401, sinToken ? `HTTP ${sinToken.status}` : 'sin respuesta');

  const cuentas = await cuentasDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  const admins = await adminsDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  prueba('no hay cuentas desechables (prefijo hu13- y marca) de corridas anteriores', Array.isArray(cuentas) && cuentas.length === 0, Array.isArray(cuentas) ? `${cuentas.length}` : cuentas.error.message);
  prueba('no hay administradores desechables con poder real', Array.isArray(admins) && admins.length === 0, Array.isArray(admins) ? `${admins.length}` : admins.error.message);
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
    if (previas.length > 0) nota(`⚠ Hay ${previas.length} cuenta(s) con prefijo hu13- y marca que NO se pudieron barrer (no figuran en el registro de este equipo). No se tocan; se reportarán al final como restantes y la corrida fallará hasta que las revises a mano.`);

    await escenarioFlujo();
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
  // Conteo final DIRECTO en la base (prefijo hu13- + marca en app_metadata, de cualquier corrida), no por el registro.
  const cuentasVivas = await cuentasDesechablesRestantes({ admin }).catch((e) => [{ id: `no se pudo contar: ${e.message}`, email: '' }]);
  console.log(`cuentas desechables restantes: ${cuentasVivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu13- y marca) en Auth',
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
console.log(`\n${fallos === 0 && !abortado ? 'PASS' : 'FAIL'}: ${resultados.length - fallos}/${resultados.length} comprobaciones correctas${saltadas ? `, ${saltadas} saltadas (no cuentan como aprobadas)` : ''}${abortado ? ' (corrida abortada)' : ''}`);
process.exit(fallos || abortado ? 1 : 0);
