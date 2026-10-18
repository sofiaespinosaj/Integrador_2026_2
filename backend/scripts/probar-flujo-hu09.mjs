// HU09: prueba de punta a punta, por HTTP contra el backend y contra la base, del motor de transición de estados
// (POST /servicios/:id/transicion y la función cambiar_estado_servicio), del historial y del candado de la migración 3.
//
// Uso (desde backend/, con un backend de PRUEBA arriba, de preferencia en el puerto 3100 y sin tocar el 3000):
//   HU09_API_URL=http://localhost:3100 npm run test:hu09 -- --confirmo                      → sección por defecto: el ciclo completo; detecta SOLO si el candado de la HU15 está activo (ver abajo)
//   HU09_API_URL=http://localhost:3100 npm run test:hu09 -- --candado --confirmo            → después de ejecutar M3
//   HU09_API_URL=http://localhost:3100 npm run test:hu09 -- --manual                        → prueba en el celular (terminal interactiva)
//   HU09_API_URL=http://localhost:3100 npm run test:hu09 -- --realtime --confirmo           → Realtime de `servicios` con tokens reales (tras desplegar T36)
//   npm run test:hu09 -- --prueba-en-seco   → NO crea ni borra nada: valida las variables de entorno y que las tablas y columnas
//                                              que usa el sembrado respondan (select de 0 filas). Córrelo antes de la primera corrida real.
//
// Requisitos: migraciones M1 y M2 ejecutadas y verificadas, y el backend con la HU09 desplegado. `--candado` exige además M3. (`--antes-del-candado` se acepta pero es lo mismo que no poner modo: su nombre es histórico y se refiere a la M3 de la HU09, no al candado de la HU15.)
//
// HU15 (candado hacia «en_camino_lavadero»): el conductor no pasa a ese estado sin un reporte de estado inicial ACEPTADO por el cliente. En la
// sección por defecto, el script detecta por COMPORTAMIENTO (sin variables ni banderas, con peticiones que no cambian nada) si el backend trae la
// precondición y si la migración C está aplicada; si alguna de las dos capas está activa, el E1 comprueba el 409 (y el ES424 de la base) sin reporte
// y luego deja el reporte aceptado por el camino real (inspección cerrada con fotos SINTÉTICAS, reporte manual, envío y aceptación del cliente).
// Sin ninguna de las dos capas (un entorno anterior a la HU15) el E1 sigue como antes. Necesita la IA apagada (DANOS_IA_ACTIVA sin definir).
// Lo sembrado (inspecciones, reportes y objetos del bucket inspecciones-fotos) se borra al limpiar y la limpieza debe terminar en 0.
//
// SEGURIDAD (ver hu09-seguridad.mjs y su prueba):
//  - Solo conoce las cuentas que ÉL crea (correo hu09-<corrida>-<n>@example.com, app_metadata.hu09_prueba = <corrida>, contraseña
//    aleatoria). No recibe correos, ids ni tokens de fuera: los únicos argumentos permitidos son los de arriba.
//  - REGISTRO persistente en el directorio temporal: anota el correo ANTES de crear la cuenta. Si una corrida muere sin pasar por
//    el finally (kill, corte de red), la siguiente barre sus huérfanos solo si prefijo + dominio + marca + registro coinciden.
//  - El administrador desechable (tiene poder real en la base) se crea justo antes de la sección que lo usa y se borra apenas
//    termina esa sección (conAdmin). Al final imprime «admins desechables restantes: N» y falla si N > 0.
//  - Solo en --manual se imprimen credenciales, y solo las del cliente.
//
// ESCRIBE en la base compartida (cuentas, perfiles, servicios de prueba que luego borra): lo ejecuta Sofía, con su confirmación
// (--confirmo cuando la dio por escrito, o escribir SI en una terminal). Si el backend no responde o falta una migración, aborta sin tocar nada.
import { createHash, randomInt, randomUUID } from 'node:crypto';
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
} from './hu09-seguridad.mjs';
import { borrarObjetosDeInspecciones, contarObjetos, dejarReporteAceptado } from './hu15-reporte-aceptado.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');
const jpeg = (await import('jpeg-js')).default;

const MODOS = ['--antes-del-candado', '--candado', '--manual', '--realtime', '--prueba-en-seco'];
const argumentos = process.argv.slice(2);
const CONFIRMADO = argumentos.includes('--confirmo');
const modos = argumentos.filter((a) => MODOS.includes(a));
const desconocidos = argumentos.filter((a) => a !== '--confirmo' && !MODOS.includes(a));
if (desconocidos.length > 0 || modos.length > 1) {
  console.error('Argumento no permitido. Solo se admiten --confirmo y UNO de: ' + MODOS.join(', ') + '. El script no recibe correos, ids ni tokens.');
  process.exit(2);
}
const MODO = modos[0] ?? '--antes-del-candado';
const MANUAL = MODO === '--manual';
const SECO = MODO === '--prueba-en-seco';
const API = (process.env.HU09_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

// Hash de la forma canónica de la matriz (el mismo de M2-verificar.sql; hu09-seguridad.spec.ts comprueba que coincide con el dominio).
const HASH_MATRIZ = 'b4ec1fd26c3f510886b1175a90ef7af2';
const TOTAL_MATRIZ = 86;
const PASOS_CONDUCTOR = [
  'en_camino_recogida',
  'inspeccion_inicial',
  'en_camino_lavadero',
  'en_lavadero',
  'lavado_en_proceso',
  'lavado_terminado',
  'en_camino_regreso',
  'vehiculo_entregado',
];

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const guardia = crearGuardia({ admin, corrida: CORRIDA });
const RUTA_REGISTRO = join(tmpdir(), 'flashwash-hu09-registro.jsonl');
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
const nuevaLicencia = () => `HU09L${CORRIDA}${randomInt(1_000_000)}`;
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const DIRECCION = `Calle HU09 ${CORRIDA} # 1-23 (prueba)`;
const MOTIVO = 'Corrección de prueba de test:hu09';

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
  // Storage ANTES de las filas: la cascada borra las filas pero NO los objetos del bucket (HU15: el candado hacia el lavadero obliga a sembrar
  // inspecciones con fotos y reportes en el ciclo del E1).
  await borrarObjetosDeInspecciones({ admin, servicios, inspecciones: c.inspecciones ?? [], nota });
  // Primero los administradores: son lo único de estas cuentas con poder real.
  await borrar('administradores', 'user_id', c.users ?? []);
  await borrar('servicios', 'id', [...servicios]); // el historial, las inspecciones, sus fotos y los reportes caen en cascada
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
    reportes: await cuenta('reportes_estado_inicial', 'servicio_id', conjunto.servicios),
    inspecciones: await cuenta('inspecciones', 'servicio_id', conjunto.servicios),
    objetosEnStorage: await contarObjetos({ admin, inspecciones: conjunto.inspecciones }),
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
    nombre: 'PruebaHU09',
    apellido: `Apellido${contadorCuentas}`,
    cedula: nuevaCedula(),
    fecha_nacimiento: '10-MAY-1995',
    fecha_expedicion: '02-DIC-2015',
    lugar_expedicion: 'BOGOTA D.C.',
    tipo_sangre: 'O+',
    sexo: 'F',
    foto_perfil_url: 'https://hu09.invalid/perfil.jpg',
    foto_cedula_url: 'https://hu09.invalid/cedula.jpg',
    reconocimiento_facial_url: 'https://hu09.invalid/rostro.jpg',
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
      foto_licencia_url: 'https://hu09.invalid/licencia.jpg',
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
    propietario_nombres: 'PROPIETARIO HU09',
    cedula_propietario: nuevaCedula().slice(0, 12),
  });
  rastro.vehiculos.push(id);
  return id;
}

// Servicio «solicitado» (el trigger fija el precio). Se lleva a otro estado con `llevarA` (llave de servicio: no pasa por el motor).
async function sembrarServicio(cliente, vehiculoId) {
  const id = await ins('servicios', {
    cliente_id: cliente.clienteId,
    vehiculo_id: vehiculoId,
    tipo_lavado_id: tipoLavadoId,
    fecha_hora_recogida: '2030-01-01T15:00:00Z',
    direccion_recogida: DIRECCION,
    latitud_recogida: 5.0703,
    longitud_recogida: -75.5138,
    direccion_entrega: DIRECCION,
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
    fila[m[1]] = /correo|email/.test(m[1]) ? cuenta.email : 'PruebaHU09';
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
const historialDe = async (servicioId) =>
  (await admin.from('historial_estados').select('id, estado, created_at, actor, rol, motivo').eq('servicio_id', servicioId).order('created_at', { ascending: true })).data ?? [];
const servicioDe = async (id) => (await admin.from('servicios').select('estado, conductor_id, cancelado_por').eq('id', id).maybeSingle()).data;
const transicion = (token, servicioId, cuerpo) => http_('POST', `/servicios/${servicioId}/transicion`, { token, cuerpo });
// Compara el estado y las filas del historial antes y después de una petición que NO debe cambiar nada.
async function sinCambios(servicioId, accion) {
  const antes = { s: await servicioDe(servicioId), h: (await historialDe(servicioId)).length };
  const r = await accion();
  const despues = { s: await servicioDe(servicioId), h: (await historialDe(servicioId)).length };
  return { r, intacto: antes.s?.estado === despues.s?.estado && antes.s?.conductor_id === despues.s?.conductor_id && antes.h === despues.h };
}
const estrictamenteCreciente = (filas) => filas.every((f, i) => i === 0 || Date.parse(f.created_at) > Date.parse(filas[i - 1].created_at));

async function equipoBase() {
  const C = await crearCuenta('cliente', { rol: 'cliente' });
  await aceptarPoliticas(C);
  const vehiculoId = await sembrarVehiculo(C);
  const D = await crearCuenta('conductor', { rol: 'conductor' });
  await aceptarPoliticas(D);
  return { C, D, vehiculoId };
}

// ---------------------------------------------------------------------------------- HU15: candado hacia «en_camino_lavadero»
// Desde la HU15 el conductor no pasa a «en_camino_lavadero» sin un reporte de estado inicial ACEPTADO por el cliente. Son DOS capas
// independientes y el script las detecta por su COMPORTAMIENTO (nunca por una variable), con peticiones que no cambian nada porque usan un
// servicio inexistente:
//  · capa 1, el backend (PrecondicionReporteAceptado, corre ANTES de la base): un conductor que pide la transición recibe 409 con el mensaje del
//    candado; sin la HU15 desplegada, la base responde 404 (servicio inexistente);
//  · capa 2, la base (migración C, bloque ES424 de cambiar_estado_servicio): con la llave de servicio, un conductor real y un servicio inexistente
//    la función responde ES424; sin la migración, ES404.
// Si la respuesta no es ninguna de las dos esperadas, aborta: no adivina.
const CANDADO = { backend: 'desconocido', base: 'desconocida', exigeReporte: false };
const MENSAJE_CANDADO = /acepte el reporte/i;
const PASO_AL_LAVADERO = { estadoEsperado: 'inspeccion_inicial', estadoDestino: 'en_camino_lavadero' };
const alLavaderoPorBase = (servicioId, actor) =>
  admin.rpc('cambiar_estado_servicio', {
    p_servicio_id: servicioId,
    p_estado_esperado: PASO_AL_LAVADERO.estadoEsperado,
    p_estado_destino: PASO_AL_LAVADERO.estadoDestino,
    p_actor: actor,
    p_rol: 'conductor',
    p_motivo: null,
    p_conductor_id: null,
  });

async function detectarCandadoHu15({ D }) {
  titulo('HU15 · Detección del candado hacia «en_camino_lavadero» (sin cambiar nada)');
  const web = await transicion(D.token, randomUUID(), PASO_AL_LAVADERO);
  CANDADO.backend = web.status === 409 && MENSAJE_CANDADO.test(JSON.stringify(web.body)) ? 'activo' : web.status === 404 ? 'inactivo' : 'desconocido';
  const { error } = await alLavaderoPorBase(randomUUID(), D.id);
  CANDADO.base = error?.code === 'ES424' ? 'aplicada' : error?.code === 'ES404' ? 'sin_aplicar' : 'desconocida';
  nota(`Capa 1 (backend): ${CANDADO.backend} (HTTP ${web.status}) · Capa 2 (migración C en la base): ${CANDADO.base} (${error?.code ?? 'sin error'})`);
  if (CANDADO.backend === 'desconocido' || CANDADO.base === 'desconocida') {
    throw new Abortar(`No se pudo determinar si el candado de la HU15 está activo (backend: HTTP ${web.status}; base: ${error?.code ?? 'sin error'}): no se adivina, se aborta.`);
  }
  CANDADO.exigeReporte = CANDADO.backend === 'activo' || CANDADO.base === 'aplicada';
}

// Con el candado activo: comprueba que SIN reporte aceptado el conductor no avanza (por las dos capas) y deja el reporte aceptado por el
// camino real (inspección cerrada con fotos sintéticas, reporte manual, envío y aceptación del cliente). El servicio sigue en «inspeccion_inicial».
async function candadoDelReporte({ C, D, S }) {
  if (CANDADO.backend === 'activo') {
    const { r, intacto } = await sinCambios(S, () => transicion(D.token, S, PASO_AL_LAVADERO));
    prueba(
      'E1 · HU15 · capa 1: sin reporte aceptado el conductor NO pasa a «en_camino_lavadero»: 409 con el mensaje del candado y sin cambios',
      r.status === 409 && MENSAJE_CANDADO.test(JSON.stringify(r.body)) && intacto,
      `HTTP ${r.status} ${JSON.stringify(r.body)}`,
    );
  } else {
    saltada('E1 · HU15 · capa 1 (backend)', 'el backend no tiene la precondición de la HU15 desplegada');
  }
  if (CANDADO.base === 'aplicada') {
    const { r, intacto } = await sinCambios(S, () => alLavaderoPorBase(S, D.id));
    prueba(
      'E1 · HU15 · capa 2: la base (migración C) responde ES424 con la pista «reporte_no_aceptado» y no cambia nada',
      r.error?.code === 'ES424' && r.error?.hint === 'reporte_no_aceptado' && intacto,
      `${r.error?.code ?? 'sin error'} ${r.error?.hint ?? ''}`,
    );
  } else {
    saltada('E1 · HU15 · capa 2 (migración C)', 'la migración C no está aplicada');
  }
  await dejarReporteAceptado({ admin, http_, jpeg, rastro, nota, cliente: C, conductor: D, servicioId: S });
  prueba('E1 · HU15 · el reporte queda ACEPTADO por el camino real (el conductor puede seguir el ciclo)', true);
}

// =============================================================================================== ESCENARIOS
// E1 · Ciclo completo de los 10 hitos por HTTP, hora del servidor, una fila por cambio real, idempotencia y actor huérfano.
async function escenarioCiclo({ C, D, vehiculoId }) {
  titulo('E1 · Ciclo completo: admin asigna, el conductor avanza los hitos y el admin finaliza');
  const S = await sembrarServicio(C, vehiculoId);
  let filas = await historialDe(S);
  prueba('E1 · el alta deja UNA fila «solicitado» (la crea el trigger) con la hora del servidor', filas.length === 1 && filas[0].estado === 'solicitado');
  let ultimoAdminId = null;

  await conAdmin('ciclo', async (A) => {
    ultimoAdminId = A.id;
    let r = await transicion(A.token, S, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: D.conductorId });
    prueba('E1 · el admin asigna: 200 «cambiado»', r.status === 200 && r.body?.resultado === 'cambiado', `HTTP ${r.status} ${JSON.stringify(r.body)}`);
    filas = await historialDe(S);
    const asignacion = filas.at(-1);
    prueba('E1 · la asignación guarda actor = el admin, rol «admin» y conductor_id en el servicio', asignacion?.actor === A.id && asignacion?.rol === 'admin' && (await servicioDe(S))?.conductor_id === D.conductorId);

    let anterior = 'conductor_asignado';
    for (const destino of PASOS_CONDUCTOR) {
      if (destino === 'en_camino_lavadero' && CANDADO.exigeReporte) await candadoDelReporte({ C, D, S });
      const antes = (await historialDe(S)).length;
      r = await transicion(D.token, S, { estadoEsperado: anterior, estadoDestino: destino });
      const despues = await historialDe(S);
      const ultima = despues.at(-1);
      prueba(
        `E1 · el conductor avanza a «${destino}»: 200 «cambiado», UNA fila nueva con su id y rol «conductor»`,
        r.status === 200 && r.body?.resultado === 'cambiado' && despues.length === antes + 1 && ultima?.estado === destino && ultima?.actor === D.id && ultima?.rol === 'conductor' && ultima?.motivo === null,
        `HTTP ${r.status} ${JSON.stringify(r.body)}`,
      );
      anterior = destino;
    }

    r = await transicion(A.token, S, { estadoEsperado: 'vehiculo_entregado', estadoDestino: 'servicio_finalizado' });
    prueba('E1 · el admin finaliza desde «vehiculo_entregado»: 200 «cambiado»', r.status === 200 && r.body?.resultado === 'cambiado', `HTTP ${r.status} ${JSON.stringify(r.body)}`);

    filas = await historialDe(S);
    prueba('E1 · el historial tiene las 11 filas esperadas, una por estado y en orden', filas.length === 11 && ['solicitado', 'conductor_asignado', ...PASOS_CONDUCTOR, 'servicio_finalizado'].every((e, i) => filas[i]?.estado === e));
    prueba('E1 · la hora es del servidor: estrictamente creciente y razonablemente cercana a ahora', estrictamenteCreciente(filas) && Math.abs(Date.now() - Date.parse(filas.at(-1).created_at)) < 10 * 60_000);

    const reintento = await transicion(D.token, S, { estadoEsperado: 'vehiculo_entregado', estadoDestino: 'servicio_finalizado' }).catch(() => null);
    prueba('E1 · repetir la finalización (aunque lo pida el conductor) no es un éxito silencioso: 409 por la matriz', reintento?.status === 409);
    const repetido = await transicion(A.token, S, { estadoEsperado: 'vehiculo_entregado', estadoDestino: 'servicio_finalizado' });
    prueba('E1 · repetir la MISMA transición es idempotente: 200 «idempotente» y sin fila nueva', repetido.status === 200 && repetido.body?.resultado === 'idempotente' && (await historialDe(S)).length === 11, `HTTP ${repetido.status} ${JSON.stringify(repetido.body)}`);

    const { r: rTerminalAdmin, intacto: i1 } = await sinCambios(S, () => transicion(A.token, S, { estadoEsperado: 'servicio_finalizado', estadoDestino: 'vehiculo_entregado', motivo: MOTIVO }));
    const { r: rTerminalCond, intacto: i2 } = await sinCambios(S, () => transicion(D.token, S, { estadoEsperado: 'servicio_finalizado', estadoDestino: 'vehiculo_entregado' }));
    prueba('E1 · de «servicio_finalizado» no sale nadie, ni el admin con motivo: 409 sin cambios', rTerminalAdmin.status === 409 && rTerminalCond.status === 409 && i1 && i2);
  });

  const despuesDelAdmin = await historialDe(S);
  prueba(
    'E1 / HU33 · borrado el admin, su actor queda huérfano en el historial y NADA se rompe (mismas 11 filas)',
    despuesDelAdmin.length === 11 && despuesDelAdmin.some((f) => f.actor === ultimoAdminId),
  );
  return S;
}

// E2 · Pares prohibidos, rol, cuerpo inválido y conductor ajeno: siempre sin cambiar datos.
async function escenarioProhibidos({ C, D, vehiculoId }) {
  titulo('E2 · Pares prohibidos, roles y conductor ajeno (nada cambia)');
  const S = await sembrarServicio(C, vehiculoId);
  await llevarA(S, 'en_lavadero', D);
  const D2 = await crearCuenta('conductor-ajeno', { rol: 'conductor' });
  await aceptarPoliticas(D2);

  await conAdmin('prohibidos', async (A) => {
    const casos = [
      ['el conductor salta un hito', () => transicion(D.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_terminado' }), 409],
      ['el conductor retrocede', () => transicion(D.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'en_camino_lavadero' }), 409],
      ['el conductor intenta finalizar', () => transicion(D.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'servicio_finalizado' }), 409],
      ['el conductor intenta cancelar', () => transicion(D.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'cancelado' }), 409],
      ['el cliente usa el motor', () => transicion(C.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_en_proceso' }), 403],
      ['sin sesión', () => transicion(undefined, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_en_proceso' }), 401],
      ['el admin corrige SIN motivo', () => transicion(A.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'en_camino_lavadero' }), 400],
      ['el admin corrige con un motivo de 9 caracteres', () => transicion(A.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'en_camino_lavadero', motivo: '123456789' }), 400],
      ['el admin intenta volver a «solicitado»', () => transicion(A.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'solicitado', motivo: MOTIVO }), 409],
      ['el admin cancela desde «en_lavadero» (solo se cancela hasta «en_camino_recogida»)', () => transicion(A.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'cancelado', motivo: MOTIVO }), 409],
      ['el admin finaliza desde «en_lavadero»', () => transicion(A.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'servicio_finalizado' }), 409],
      ['el cuerpo trae «actor»', () => transicion(D.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_en_proceso', actor: A.id }), 400],
      ['el cuerpo trae «rol»', () => transicion(D.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_en_proceso', rol: 'admin' }), 400],
      ['el cuerpo trae «hora» (la hora la pone el servidor)', () => transicion(D.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_en_proceso', hora: '2020-01-01T00:00:00Z' }), 400],
      ['estado esperado equivocado (el servicio ya está en otro)', () => transicion(D.token, S, { estadoEsperado: 'lavado_en_proceso', estadoDestino: 'lavado_terminado' }), 409],
      ['un conductor que NO es el asignado', () => transicion(D2.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_en_proceso' }), 404],
      ['un servicio que no existe', () => transicion(D.token, randomUUID(), { estadoEsperado: 'en_lavadero', estadoDestino: 'lavado_en_proceso' }), 404],
    ];
    for (const [nombre, accion, esperado] of casos) {
      const { r, intacto } = await sinCambios(S, accion);
      prueba(`E2 · ${nombre}: ${esperado} y sin cambios`, r.status === esperado && intacto, `HTTP ${r.status} ${JSON.stringify(r.body)}`);
    }

    // Una corrección válida del admin (retroceso con motivo) se registra con su motivo y rol.
    const antes = (await historialDe(S)).length;
    const r = await transicion(A.token, S, { estadoEsperado: 'en_lavadero', estadoDestino: 'en_camino_lavadero', motivo: `  ${MOTIVO}  ` });
    const ultima = (await historialDe(S)).at(-1);
    prueba(
      'E2 · el admin SÍ corrige con motivo (retroceso): 200, una fila con actor, rol «admin» y motivo recortado',
      r.status === 200 && (await historialDe(S)).length === antes + 1 && ultima?.actor === A.id && ultima?.rol === 'admin' && ultima?.motivo === MOTIVO,
      `HTTP ${r.status} ${JSON.stringify(r.body)}`,
    );
  });
}

// E3 · Asignación con conductor inválido: nunca asigna.
async function escenarioAsignacion({ C, D, vehiculoId }) {
  titulo('E3 · Asignación: conductor inexistente, no verificado, inactivo o con la cuenta no activa');
  const S = await sembrarServicio(C, vehiculoId);
  const restaurar = async () => {
    await admin.from('conductores').update({ estado_disponibilidad: 'disponible', estado_verificacion: 'verificado' }).eq('id', D.conductorId);
    await admin.from('estado_cuenta').delete().eq('user_id', D.id);
  };
  await conAdmin('asignacion', async (A) => {
    const asignar = (conductorId) => transicion(A.token, S, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId });
    const casos = [
      ['un conductor que no existe', async () => {}, randomUUID(), 'No encontramos al conductor'],
      ['un conductor «inactivo» (como deja HU33 al anonimizado)', async () => admin.from('conductores').update({ estado_disponibilidad: 'inactivo' }).eq('id', D.conductorId), D.conductorId, 'El conductor no está disponible'],
      ['un conductor con la verificación «pendiente»', async () => admin.from('conductores').update({ estado_verificacion: 'pendiente' }).eq('id', D.conductorId), D.conductorId, 'El conductor no está verificado'],
      ['un conductor con la cuenta «desactivada»', async () => admin.from('estado_cuenta').insert({ user_id: D.id, estado: 'desactivada' }), D.conductorId, 'La cuenta del conductor no está activa'],
    ];
    try {
      for (const [nombre, preparar, conductorId, mensaje] of casos) {
        await restaurar();
        await preparar();
        const { r, intacto } = await sinCambios(S, () => asignar(conductorId));
        prueba(`E3 · ${nombre}: 409 «${mensaje}» y sin cambios`, r.status === 409 && r.body?.message === mensaje && intacto, `HTTP ${r.status} ${JSON.stringify(r.body)}`);
      }
    } finally {
      await restaurar();
    }
    const { r: sinConductor, intacto } = await sinCambios(S, () => transicion(A.token, S, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado' }));
    prueba('E3 · asignar SIN indicar el conductor: 400 y sin cambios', sinConductor.status === 400 && intacto);
    const ok = await asignar(D.conductorId);
    const reintento = await asignar(D.conductorId);
    prueba('E3 · con un conductor válido asigna (200 «cambiado») y el reintento es idempotente', ok.status === 200 && ok.body?.resultado === 'cambiado' && reintento.status === 200 && reintento.body?.resultado === 'idempotente');
    nota('Los cambios temporales del conductor de prueba (disponibilidad, verificación, estado de cuenta) se restauraron.');
  });
}

// E4 · Concurrencia real: dos peticiones simultáneas.
async function escenarioConcurrencia({ C, D, vehiculoId }) {
  titulo('E4 · Concurrencia real (peticiones simultáneas)');
  const S1 = await sembrarServicio(C, vehiculoId);
  await llevarA(S1, 'conductor_asignado', D);
  const antes = (await historialDe(S1)).length;
  const [a, b] = await Promise.all([
    transicion(D.token, S1, { estadoEsperado: 'conductor_asignado', estadoDestino: 'en_camino_recogida' }),
    transicion(D.token, S1, { estadoEsperado: 'conductor_asignado', estadoDestino: 'en_camino_recogida' }),
  ]);
  const resultadosHttp = [a.body?.resultado, b.body?.resultado].sort();
  prueba(
    'E4 · dos peticiones IGUALES a la vez: ambas 200, una «cambiado» y otra «idempotente», y UNA sola fila nueva',
    a.status === 200 && b.status === 200 && resultadosHttp[0] === 'cambiado' && resultadosHttp[1] === 'idempotente' && (await historialDe(S1)).length === antes + 1,
    `${a.status}/${b.status} ${JSON.stringify(resultadosHttp)}`,
  );

  const S2 = await sembrarServicio(C, vehiculoId);
  await llevarA(S2, 'en_camino_recogida', D);
  const antes2 = (await historialDe(S2)).length;
  await conAdmin('concurrencia', async (A) => {
    const [avanzar, cancelar] = await Promise.all([
      transicion(D.token, S2, { estadoEsperado: 'en_camino_recogida', estadoDestino: 'inspeccion_inicial' }),
      transicion(A.token, S2, { estadoEsperado: 'en_camino_recogida', estadoDestino: 'cancelado', motivo: MOTIVO }),
    ]);
    const estados = [avanzar.status, cancelar.status].sort();
    const final = (await servicioDe(S2))?.estado;
    const ganador = avanzar.status === 200 ? 'inspeccion_inicial' : 'cancelado';
    prueba(
      'E4 · avanzar y cancelar a la vez: una gana (200) y la otra recibe 409; el estado final es el del ganador y hay UNA fila nueva',
      estados[0] === 200 && estados[1] === 409 && final === ganador && (await historialDe(S2)).length === antes2 + 1,
      `avanzar ${avanzar.status}, cancelar ${cancelar.status}, final ${final}`,
    );
  });
}

// E5 · Rol «sistema» y rechazos de la función con la llave de servicio.
async function escenarioFuncion({ C, D, vehiculoId }) {
  titulo('E5 · La función con la llave de servicio: rol «sistema», actores inválidos y la app sin acceso');
  const S = await sembrarServicio(C, vehiculoId);
  await llevarA(S, 'vehiculo_entregado', D);
  const llamar = (cliente, p) => cliente.rpc('cambiar_estado_servicio', p);
  const base = { p_servicio_id: S, p_estado_esperado: 'vehiculo_entregado', p_estado_destino: 'servicio_finalizado', p_motivo: null, p_conductor_id: null };

  const sinPermiso = await llamar(C.cliente, { ...base, p_actor: C.id, p_rol: 'admin' });
  prueba('E5 · un usuario de la app NO puede llamar a la función (permission denied)', sinPermiso.error?.code === '42501', `código ${sinPermiso.error?.code}`);
  const conductorSinActor = await llamar(admin, { ...base, p_actor: null, p_rol: 'conductor' });
  prueba('E5 · el rol «conductor» sin actor se rechaza (ES400)', conductorSinActor.error?.code === 'ES400');
  const adminInexistente = await llamar(admin, { ...base, p_actor: randomUUID(), p_rol: 'admin' });
  prueba('E5 · un «admin» que no existe en administradores se rechaza (ES400, hint rol)', adminInexistente.error?.code === 'ES400' && adminInexistente.error?.hint === 'rol');
  prueba('E5 · nada de lo anterior cambió el servicio', (await servicioDe(S))?.estado === 'vehiculo_entregado');

  const antes = (await historialDe(S)).length;
  const sistema = await llamar(admin, { ...base, p_actor: null, p_rol: 'sistema' });
  const ultima = (await historialDe(S)).at(-1);
  prueba(
    'E5 · «sistema» finaliza con actor NULO: «cambiado», una fila con rol «sistema» y actor nulo',
    sistema.data?.resultado === 'cambiado' && (await historialDe(S)).length === antes + 1 && ultima?.rol === 'sistema' && ultima?.actor === null,
    JSON.stringify(sistema.error ?? sistema.data),
  );
  const otraVez = await llamar(admin, { ...base, p_actor: null, p_rol: 'sistema' });
  prueba('E5 · repetir la finalización es idempotente y no agrega filas', otraVez.data?.resultado === 'idempotente' && (await historialDe(S)).length === antes + 1);

  // Un UPDATE que no cambia el estado no agrega fila (el trigger compara).
  const n = (await historialDe(S)).length;
  await admin.from('servicios').update({ estado: 'servicio_finalizado' }).eq('id', S);
  prueba('E5 · un UPDATE con el MISMO estado no agrega ninguna fila al historial', (await historialDe(S)).length === n);
}

// E6 · La matriz de la base es la del dominio.
async function escenarioMatriz() {
  titulo('E6 · La tabla transiciones_estado coincide con la matriz del dominio');
  const { data, error } = await admin.from('transiciones_estado').select('origen, destino, rol, requiere_motivo');
  if (error) {
    prueba('E6 · se puede leer transiciones_estado', false, error.code);
    return;
  }
  const orden = ['solicitado', 'conductor_asignado', 'en_camino_recogida', 'inspeccion_inicial', 'en_camino_lavadero', 'en_lavadero', 'lavado_en_proceso', 'lavado_terminado', 'en_camino_regreso', 'vehiculo_entregado', 'servicio_finalizado', 'cancelado'];
  const canonica = [...data]
    .sort((a, b) => orden.indexOf(a.origen) - orden.indexOf(b.origen) || orden.indexOf(a.destino) - orden.indexOf(b.destino) || (a.rol < b.rol ? -1 : a.rol > b.rol ? 1 : 0))
    .map((t) => `${t.origen}>${t.destino}:${t.rol}:${t.requiere_motivo}`)
    .join(',');
  const por = (rol) => data.filter((t) => t.rol === rol).length;
  prueba(`E6 · ${TOTAL_MATRIZ} filas (admin 77, conductor 8, sistema 1)`, data.length === TOTAL_MATRIZ && por('admin') === 77 && por('conductor') === 8 && por('sistema') === 1);
  prueba('E6 · el hash de la forma canónica es el de la constante del dominio', createHash('md5').update(canonica).digest('hex') === HASH_MATRIZ);
  nota('El orden del enum lo comprueba la propia migración 2 (se detiene si no es el esperado).');
}

// E7 · Historial inmutable con tokens reales; lectura por RLS.
async function escenarioInmutabilidad({ C, D, vehiculoId }) {
  titulo('E7 · El historial no se puede alterar desde la app (tokens reales)');
  const S = await sembrarServicio(C, vehiculoId);
  const D2 = await crearCuenta('conductor-sin-vinculo', { rol: 'conductor' });
  const antes = await historialDe(S);
  const ins_ = await C.cliente.from('historial_estados').insert({ servicio_id: S, estado: 'cancelado' });
  const upd = await C.cliente.from('historial_estados').update({ estado: 'cancelado' }).eq('servicio_id', S).select();
  const del = await C.cliente.from('historial_estados').delete().eq('servicio_id', S).select();
  prueba('E7 · el cliente NO puede insertar, actualizar ni borrar el historial (permiso denegado)', ins_.error?.code === '42501' && upd.error?.code === '42501' && del.error?.code === '42501', `${ins_.error?.code}/${upd.error?.code}/${del.error?.code}`);
  prueba('E7 · el historial quedó igual', (await historialDe(S)).length === antes.length);
  const propio = await C.cliente.from('historial_estados').select('estado').eq('servicio_id', S);
  const ajeno = await D2.cliente.from('historial_estados').select('estado').eq('servicio_id', S);
  prueba('E7 · el dueño ve su historial y un tercero no ve nada (RLS)', (propio.data ?? []).length === antes.length && (ajeno.data ?? []).length === 0);
  void D;
}

// E8 · El historial de un servicio sobrevive a que su cliente elimine la cuenta (HU33).
async function escenarioCuentaEliminada() {
  titulo('E8 · Eliminar la cuenta del cliente conserva el historial (HU33)');
  const C3 = await crearCuenta('cliente-que-se-elimina', { rol: 'cliente' });
  await aceptarPoliticas(C3);
  const v = await sembrarVehiculo(C3);
  const S = await sembrarServicio(C3, v);
  await llevarA(S, 'cancelado');
  const antes = (await historialDe(S)).length;
  await guardia.tokenDeCuentaDePrueba(C3.id, C3.token); // solo se elimina una cuenta de ESTA corrida y con SU token
  const r = await http_('DELETE', '/cuenta', { token: C3.token });
  if (r.status === 429) throw new Abortar('El backend respondió 429 en DELETE /cuenta. Arráncalo con CUENTA_ELIMINAR_LIMITE=100 y repite.');
  prueba('E8 · DELETE /cuenta del cliente: 200', r.status === 200, `HTTP ${r.status} ${JSON.stringify(r.body)}`);
  const despues = await historialDe(S);
  prueba('E8 · el servicio y su historial se conservan intactos', despues.length === antes && (await servicioDe(S))?.estado === 'cancelado');
}

// -------------------------------------------------------------------------------------------- sección --candado
async function escenarioCandado({ C, D, vehiculoId }) {
  titulo('CANDADO · Tras la migración 3, la app ya no cambia estado ni conductor (tokens reales)');
  const S = await sembrarServicio(C, vehiculoId);
  const S2 = await sembrarServicio(C, vehiculoId);
  const bloqueado = (r) => Boolean(r.error) && /Cambio no permitido/.test(r.error.message ?? '');

  const cEstado = await D.cliente.from('servicios').update({ conductor_id: D.conductorId, estado: 'conductor_asignado' }).eq('id', S).select();
  prueba('CANDADO · el conductor NO se asigna solo ni cambia el estado por la API', bloqueado(cEstado), cEstado.error?.message ?? 'PERMITIDO (¿falta ejecutar M3?)');
  const cSolo = await D.cliente.from('servicios').update({ conductor_id: D.conductorId }).eq('id', S).select();
  prueba('CANDADO · el conductor NO se asigna solo (solo conductor_id)', bloqueado(cSolo), cSolo.error?.message ?? 'PERMITIDO (¿falta ejecutar M3?)');
  prueba('CANDADO · el servicio sigue «solicitado» y sin conductor', (await servicioDe(S))?.estado === 'solicitado' && (await servicioDe(S))?.conductor_id === null);

  await conAdmin('candado', async (A) => {
    const aEstado = await A.cliente.from('servicios').update({ estado: 'conductor_asignado' }).eq('id', S).select();
    prueba('CANDADO · el ADMIN tampoco cambia el estado directo por la API', bloqueado(aEstado), aEstado.error?.message ?? 'PERMITIDO (¿falta ejecutar M3?)');
    const aConductor = await A.cliente.from('servicios').update({ conductor_id: D.conductorId }).eq('id', S).select();
    prueba('CANDADO · el ADMIN tampoco asigna el conductor directo', bloqueado(aConductor), aConductor.error?.message ?? 'PERMITIDO (¿falta ejecutar M3?)');
    const aCancela = await A.cliente.from('servicios').update({ cancelado_at: new Date().toISOString() }).eq('id', S).select();
    prueba('CANDADO · ni cancelado_at', bloqueado(aCancela), aCancela.error?.message ?? 'PERMITIDO');

    const fila = { cliente_id: C.clienteId, vehiculo_id: vehiculoId, tipo_lavado_id: tipoLavadoId, fecha_hora_recogida: '2030-01-01T15:00:00Z', direccion_recogida: DIRECCION, latitud_recogida: 5.07, longitud_recogida: -75.51, direccion_entrega: DIRECCION, latitud_entrega: 5.07, longitud_entrega: -75.51 };
    const altaEstado = await A.cliente.from('servicios').insert({ ...fila, estado: 'conductor_asignado' }).select('id');
    prueba('CANDADO · el admin NO crea un servicio ya «conductor_asignado»', bloqueado(altaEstado), altaEstado.error?.message ?? 'PERMITIDO (¿falta ejecutar M3?)');
    const altaConductor = await A.cliente.from('servicios').insert({ ...fila, conductor_id: D.conductorId }).select('id');
    prueba('CANDADO · el admin NO crea un servicio con conductor', bloqueado(altaConductor), altaConductor.error?.message ?? 'PERMITIDO (¿falta ejecutar M3?)');
    const altaCliente = await C.cliente.from('servicios').insert({ ...fila, estado: 'conductor_asignado' }).select('id');
    prueba('CANDADO · el cliente tampoco (el trigger o la RLS lo frenan)', Boolean(altaCliente.error));
    for (const intento of [altaEstado, altaConductor, altaCliente]) if (intento.data?.[0]?.id) rastro.servicios.push(intento.data[0].id); // por si alguno se coló: se limpia

    const rpc = await A.cliente.rpc('cancelar_servicio', { p_servicio_id: S2 });
    prueba('CANDADO · cancelar_servicio (SECURITY DEFINER) SIGUE funcionando para el admin', !rpc.error && rpc.data?.estado === 'cancelado', rpc.error?.message ?? '');

    const motor = await transicion(A.token, S, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: D.conductorId });
    prueba('CANDADO · el motor SIGUE funcionando: el admin asigna por el endpoint', motor.status === 200 && motor.body?.resultado === 'cambiado', `HTTP ${motor.status} ${JSON.stringify(motor.body)}`);
  });

  const S3 = await sembrarServicio(C, vehiculoId);
  const cancelarHttp = await http_('POST', `/servicios/${S3}/cancelar`, { token: C.token });
  prueba('CANDADO · el backend (llave de servicio) SIGUE cancelando por su ruta (POST /servicios/:id/cancelar)', cancelarHttp.status === 200 && cancelarHttp.body?.estado === 'cancelado', `HTTP ${cancelarHttp.status}`);
  const creacion = await sembrarServicio(C, vehiculoId).then(() => true).catch(() => false);
  prueba('CANDADO · la llave de servicio SIGUE pudiendo crear servicios', creacion);
}

// E7 · Trazabilidad por HTTP: la del cliente (sin actor ni motivo, ajeno = 404) y la del administrador (con actor, rol y motivo).
async function escenarioTrazabilidad({ C, D, vehiculoId }) {
  titulo('E7 · Trazabilidad: cliente (GET /servicios/:id/trazabilidad) y administrador (GET /admin/servicios/:id/trazabilidad)');
  const S = await sembrarServicio(C, vehiculoId);
  const OTRO = await crearCuenta('cliente-ajeno', { rol: 'cliente' });
  await aceptarPoliticas(OTRO);

  const inicial = await http_('GET', `/servicios/${S}/trazabilidad`, { token: C.token });
  prueba('E7 · el cliente ve la trazabilidad de su servicio recién creado: 200, estado «solicitado» y un evento', inicial.status === 200 && inicial.body?.estado === 'solicitado' && inicial.body?.eventos?.length === 1, `HTTP ${inicial.status}`);

  await conAdmin('trazabilidad', async (A) => {
    const asignar = await transicion(A.token, S, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: D.conductorId });
    const avanzar = await transicion(D.token, S, { estadoEsperado: 'conductor_asignado', estadoDestino: 'en_camino_recogida' });
    const corregir = await transicion(A.token, S, { estadoEsperado: 'en_camino_recogida', estadoDestino: 'conductor_asignado', motivo: MOTIVO });
    prueba('E7 · el servicio queda con historial real: asignado, en camino y corregido hacia atrás con motivo', asignar.status === 200 && avanzar.status === 200 && corregir.status === 200, `${asignar.status}/${avanzar.status}/${corregir.status}`);

    const c = await http_('GET', `/servicios/${S}/trazabilidad`, { token: C.token });
    const estadosC = c.body?.eventos?.map((e) => e.estado);
    prueba('E7 · el cliente ve los hitos en orden, con la hora del servidor', c.status === 200 && JSON.stringify(estadosC) === JSON.stringify(['solicitado', 'conductor_asignado', 'en_camino_recogida', 'conductor_asignado']), `${JSON.stringify(estadosC)}`);
    prueba('E7 · el DTO del cliente tiene las claves exactas (sin actor, rol, motivo ni datos del conductor)', JSON.stringify(Object.keys(c.body ?? {}).sort()) === JSON.stringify(['estado', 'eventos', 'generadoAt', 'servicioId']) && (c.body?.eventos ?? []).every((e) => JSON.stringify(Object.keys(e).sort()) === JSON.stringify(['estado', 'fechaHora'])) && !/actor|"rol"|motivo|cedula|telefono|licencia/i.test(JSON.stringify(c.body)));
    prueba('E7 · generadoAt es de ahora (hora del servidor) y los eventos tienen hora válida', Math.abs(Date.now() - Date.parse(c.body?.generadoAt)) < 10 * 60_000 && (c.body?.eventos ?? []).every((e) => Number.isFinite(Date.parse(e.fechaHora))));

    const ajeno = await http_('GET', `/servicios/${S}/trazabilidad`, { token: OTRO.token });
    const inexistente = await http_('GET', `/servicios/${randomUUID()}/trazabilidad`, { token: C.token });
    prueba('E7 · un cliente ajeno y un servicio inexistente dan el mismo 404 (nunca 403)', ajeno.status === 404 && inexistente.status === 404 && ajeno.body?.message === inexistente.body?.message, `${ajeno.status}/${inexistente.status}`);
    const delConductor = await http_('GET', `/servicios/${S}/trazabilidad`, { token: D.token });
    prueba('E7 · el conductor no usa la ruta del cliente: 403', delConductor.status === 403, `HTTP ${delConductor.status}`);

    const a = await http_('GET', `/admin/servicios/${S}/trazabilidad`, { token: A.token });
    const evA = a.body?.eventos ?? [];
    prueba('E7 · el admin ve los mismos hitos con actor y rol', a.status === 200 && evA.length === 4 && evA[1]?.actor?.id === A.id && evA[1]?.actor?.rol === 'admin' && evA[2]?.actor?.id === D.id && evA[2]?.actor?.rol === 'conductor', `HTTP ${a.status}`);
    prueba('E7 · el admin ve el motivo de la corrección y los demás motivos en null', evA[3]?.motivo === MOTIVO && evA.slice(0, 3).every((e) => e.motivo === null));
    prueba('E7 · el DTO del admin tiene las claves exactas y no filtra cédula, teléfono ni licencia', JSON.stringify(Object.keys(a.body ?? {}).sort()) === JSON.stringify(['estado', 'eventos', 'generadoAt', 'servicioId']) && evA.every((e) => JSON.stringify(Object.keys(e).sort()) === JSON.stringify(['actor', 'estado', 'fechaHora', 'motivo'])) && !/cedula|telefono|licencia/i.test(JSON.stringify(a.body)));
    const noExiste = await http_('GET', `/admin/servicios/${randomUUID()}/trazabilidad`, { token: A.token });
    prueba('E7 · un servicio que no existe da 404 al admin', noExiste.status === 404, `HTTP ${noExiste.status}`);
  });

  const deCliente = await http_('GET', `/admin/servicios/${S}/trazabilidad`, { token: C.token });
  const deConductor = await http_('GET', `/admin/servicios/${S}/trazabilidad`, { token: D.token });
  const sinSesion = await http_('GET', `/admin/servicios/${S}/trazabilidad`);
  prueba('E7 · el endpoint de admin rechaza al cliente (403), al conductor (403) y a quien no tiene sesión (401)', deCliente.status === 403 && deConductor.status === 403 && sinSesion.status === 401, `${deCliente.status}/${deConductor.status}/${sinSesion.status}`);
}

// ------------------------------------------------------------------------------------------ sección --realtime
// Espera hasta que `condicion()` sea verdadera o se agote el plazo; devuelve cuánto tardó (ms) o null.
async function esperarHasta(condicion, plazoMs) {
  const inicio = Date.now();
  while (Date.now() - inicio < plazoMs) {
    if (condicion()) return Date.now() - inicio;
    await pausa(100);
  }
  return condicion() ? Date.now() - inicio : null;
}
// Suscribe un cliente de supabase-js (autenticado con el token de la cuenta) a los UPDATE de `servicios` y anota SOLO los ids
// que llegan (esto es una prueba: la app nunca lee el contenido de un evento).
async function suscribir(cuenta, nombre, filtro) {
  const vistos = [];
  const estados = [];
  await cuenta.cliente.realtime.setAuth(cuenta.token);
  const cambios = { event: 'UPDATE', schema: 'public', table: 'servicios', ...(filtro ? { filter: filtro } : {}) };
  const canal = cuenta.cliente
    .channel(`hu09-${CORRIDA}-${nombre}`)
    .on('postgres_changes', cambios, (carga) => vistos.push(carga?.new?.id))
    .subscribe((estado) => estados.push(estado));
  const espera = await esperarHasta(() => estados.includes('SUBSCRIBED') || estados.includes('CHANNEL_ERROR') || estados.includes('TIMED_OUT'), 15_000);
  return { canal, vistos, estados, suscrito: espera !== null && estados.includes('SUBSCRIBED') };
}
async function escenarioRealtime({ C, D, vehiculoId }) {
  titulo('REALTIME · Cada cliente recibe los UPDATE de SU servicio (token real) y no los de otro');
  const OTRO = await crearCuenta('cliente-ajeno', { rol: 'cliente' });
  await aceptarPoliticas(OTRO);
  const vehiculoOtro = await sembrarVehiculo(OTRO);
  const S = await sembrarServicio(C, vehiculoId);
  const S2 = await sembrarServicio(OTRO, vehiculoOtro);

  const propio = await suscribir(C, 'propio', `id=eq.${S}`);
  const amplio = await suscribir(C, 'amplio', null);
  const delAjeno = await suscribir(OTRO, 'ajeno', null);
  const canales = [propio, amplio, delAjeno];
  try {
    prueba('REALTIME · los tres canales quedan SUBSCRIBED con el token de cada cuenta', canales.every((c) => c.suscrito), canales.map((c) => c.estados.join('>')).join(' | '));
    if (!canales.every((c) => c.suscrito)) {
      nota('Sin canal no hay nada que probar. Revisa que `servicios` esté en la publicación supabase_realtime (con UPDATE) y que la clave publicable sea válida.');
      return;
    }

    await conAdmin('realtime', async (A) => {
      const t0 = Date.now();
      const asignar = await transicion(A.token, S, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: D.conductorId });
      prueba('REALTIME · el admin asigna el servicio del cliente por el motor', asignar.status === 200, `HTTP ${asignar.status}`);
      const llegoPropio = await esperarHasta(() => propio.vistos.includes(S), 8_000);
      prueba('REALTIME · el cliente recibe el UPDATE de su servicio tras un cambio por el motor (filtro por id)', llegoPropio !== null, llegoPropio !== null ? `llegó ${llegoPropio} ms después de la respuesta de la API (${Date.now() - t0} ms desde la petición)` : 'no llegó en 8 s');
      prueba('REALTIME · el canal sin filtro del mismo cliente también lo recibe', (await esperarHasta(() => amplio.vistos.includes(S), 3_000)) !== null);

      const avanzar = await transicion(D.token, S, { estadoEsperado: 'conductor_asignado', estadoDestino: 'en_camino_recogida' });
      const antes = propio.vistos.filter((x) => x === S).length;
      const llegoAvance = await esperarHasta(() => propio.vistos.filter((x) => x === S).length > antes, 8_000);
      prueba('REALTIME · el avance del conductor también llega al cliente', avanzar.status === 200 && llegoAvance !== null, `HTTP ${avanzar.status}`);

      const asignar2 = await transicion(A.token, S2, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: D.conductorId });
      const llegoAjeno = await esperarHasta(() => delAjeno.vistos.includes(S2), 8_000);
      prueba('REALTIME · el otro cliente recibe el UPDATE de SU servicio', asignar2.status === 200 && llegoAjeno !== null, `HTTP ${asignar2.status}`);
      await pausa(3_000); // margen para que un evento ajeno, si se filtrara, llegue
      prueba('REALTIME · el cliente NO recibe el UPDATE del servicio de otro (la RLS aplica en Realtime)', !propio.vistos.includes(S2) && !amplio.vistos.includes(S2));
      prueba('REALTIME · el otro cliente tampoco recibe el del primero', !delAjeno.vistos.includes(S));
    });
  } finally {
    for (const c of canales) await c.canal.unsubscribe().catch(() => null);
    for (const cuenta of [C, OTRO]) await cuenta.cliente.removeAllChannels().catch(() => null);
  }
}

// ---------------------------------------------------------------------------------------------- sección --manual
async function escenarioManual() {
  if (!process.stdin.isTTY) throw new Abortar('--manual necesita una terminal interactiva.');
  titulo('MANUAL · prueba en el celular (Expo Go)');
  const { C, D, vehiculoId } = await equipoBase();
  const S = await sembrarServicio(C, vehiculoId);
  console.log('\nInicia sesión en la app con ESTA cuenta de CLIENTE (es desechable y se borra al terminar):');
  console.log(`   correo:      ${C.email}`);
  console.log(`   contraseña:  ${C.password}`);
  await conAdmin('manual-asignar', async (A) => {
    const r = await transicion(A.token, S, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: D.conductorId });
    if (r.status !== 200) throw new Abortar(`No se pudo asignar el conductor (HTTP ${r.status}).`);
  });
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  let estado = 'conductor_asignado';
  try {
    for (const destino of PASOS_CONDUCTOR) {
      const orden = (await rl.question(`\nServicio en «${estado}». Enter = el conductor avanza a «${destino}» · j = salto del admin a «vehiculo_entregado» · c = el admin cancela · q = terminar: `)).trim().toLowerCase();
      if (orden === 'q') break;
      if (orden === 'j' || orden === 'c') {
        await conAdmin('manual-admin', async (A) => {
          const cuerpo = orden === 'j'
            ? { estadoEsperado: estado, estadoDestino: 'vehiculo_entregado', motivo: MOTIVO }
            : { estadoEsperado: estado, estadoDestino: 'cancelado', motivo: MOTIVO };
          const r = await transicion(A.token, S, cuerpo);
          console.log(`   → ${r.status} ${JSON.stringify(r.body)}`);
          if (r.status === 200) estado = r.body.estado;
        });
        if (estado === 'cancelado') break;
        if (estado === 'vehiculo_entregado') break;
        continue;
      }
      const r = await transicion(D.token, S, { estadoEsperado: estado, estadoDestino: destino });
      console.log(`   → ${r.status} ${JSON.stringify(r.body)}`);
      if (r.status === 200) estado = r.body.estado;
    }
    if (estado === 'vehiculo_entregado') {
      await rl.question('\nEnter = finalizar el servicio como «sistema» · : ');
      const fin = await admin.rpc('cambiar_estado_servicio', { p_servicio_id: S, p_estado_esperado: 'vehiculo_entregado', p_estado_destino: 'servicio_finalizado', p_actor: null, p_rol: 'sistema', p_motivo: null, p_conductor_id: null });
      console.log(`   → ${JSON.stringify(fin.error ?? fin.data)}`);
    }
    await rl.question('\nFin de la prueba. Enter para borrar las cuentas y el servicio de prueba… ');
  } finally {
    rl.close();
  }
}

// --------------------------------------------------------------------------------------------------- principal
async function confirmar() {
  if (!process.stdin.isTTY && !CONFIRMADO) {
    console.log('Esta prueba escribe en la base compartida y pide confirmación en una terminal interactiva: no se hizo nada.');
    return false;
  }
  const host = new URL(process.env.SUPABASE_URL).host;
  console.log(`\nVa a correr test:hu09 (${MODO}).`);
  console.log(`   Backend:   ${API}`);
  console.log(`   Base:      ${host} (COMPARTIDA con todo el equipo)`);
  console.log(`   Crea cuentas temporales (hu09-${CORRIDA}-N@example.com, contraseñas aleatorias) y servicios de prueba, y los borra al final.`);
  console.log('   Crea un ADMINISTRADOR desechable (poder real) solo mientras dura cada sección y lo borra apenas termina.');
  if (!MANUAL && MODO !== '--candado' && MODO !== '--realtime') {
    console.log('   Con el candado de la HU15 activo, siembra una inspección con 10 fotos SINTÉTICAS (bucket privado inspecciones-fotos) y un reporte aceptado, y los borra al final.');
  }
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
  const sinToken = await http_('POST', `/servicios/${randomUUID()}/transicion`, { cuerpo: {} });
  if (sinToken.status !== 401) throw new Abortar(`POST /servicios/:id/transicion sin sesión respondió ${sinToken.status} en vez de 401: el backend no tiene la HU09 desplegada.`);
  if (MODO !== '--candado') {
    const sinSesionAdmin = await http_('GET', `/admin/servicios/${randomUUID()}/trazabilidad`);
    if (sinSesionAdmin.status !== 401) throw new Abortar(`GET /admin/servicios/:id/trazabilidad sin sesión respondió ${sinSesionAdmin.status} en vez de 401: el backend no tiene desplegados T23 y T34 (T36).`);
  }
  const { count: filasMatriz, error: eMatriz } = await admin.from('transiciones_estado').select('*', { count: 'exact', head: true });
  if (eMatriz || filasMatriz !== TOTAL_MATRIZ) throw new Abortar(`transiciones_estado no tiene ${TOTAL_MATRIZ} filas (${eMatriz?.code ?? filasMatriz}): ¿se ejecutó la migración 2?`);
  const { error: eHistorial } = await admin.from('historial_estados').select('actor, rol, motivo', { head: true, count: 'exact' });
  if (eHistorial) throw new Abortar(`historial_estados no tiene actor, rol y motivo (${eHistorial.code}): ¿se ejecutó la migración 1?`);
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new Abortar('No hay ningún tipo de lavado activo para sembrar servicios.');
  tipoLavadoId = tipo.id;
  prueba('Comprobaciones previas: backend con la HU09, migraciones 1 y 2 ejecutadas, datos base disponibles', true);
}

// ---------------------------------------------------------------------------------------- --prueba-en-seco
// SOLO LEE: selects de 0 filas, una consulta de lectura a Auth y una llamada a la función con un rol inválido (rechaza antes
// de tocar nada). No crea, actualiza ni borra, no escribe el registro ni barre huérfanos, y no pide confirmación.
const COLUMNAS_BASE_PERFIL = 'nombre, apellido, cedula, fecha_nacimiento, fecha_expedicion, lugar_expedicion, tipo_sangre, sexo, foto_perfil_url, foto_cedula_url, reconocimiento_facial_url, rostro_verificado, rostro_verificado_at';
const TABLAS_DEL_SEMBRADO = [
  ['clientes', `user_id, correo, telefono, ${COLUMNAS_BASE_PERFIL}`],
  ['conductores', `user_id, licencia_conduccion, vencimiento_licencia, foto_licencia_url, estado_verificacion, estado_disponibilidad, ${COLUMNAS_BASE_PERFIL}`],
  ['vehiculos', 'cliente_id, placa, marca, linea, color, numero_motor, chasis, licencia_transito, propietario_nombres, cedula_propietario'],
  ['servicios', 'id, cliente_id, vehiculo_id, conductor_id, tipo_lavado_id, estado, fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega, cancelado_at, cancelado_por'],
  ['historial_estados', 'id, servicio_id, estado, created_at, actor, rol, motivo'],
  ['administradores', 'user_id, rol'],
  ['transiciones_estado', 'origen, destino, rol, requiere_motivo'],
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
  nota(`Base: ${new URL(process.env.SUPABASE_URL).host} · HU09_API_URL ${process.env.HU09_API_URL ? 'definida' : 'sin definir (se usaría http://localhost:3000)'}`);
  prueba('la URL del backend es válida', Boolean(new URL(API).host));

  for (const [tabla, columnas] of TABLAS_DEL_SEMBRADO) {
    const { error } = await admin.from(tabla).select(columnas).limit(0);
    prueba(`la tabla ${tabla} responde con todas las columnas que usa el script`, !error, error ? `${error.code}: ${error.message}` : '');
  }
  // Los documentos que el sembrado hace aceptar a cliente y conductor deben tener una versión activa; si falta uno, el guard de
  // políticas respondería 403 a las cuentas de prueba (es lo que pasó en la primera corrida con `terminos_conductor`).
  const { data: documentos, error: eDocumentos } = await admin.from('documentos_legales').select('tipo').eq('activo', true);
  const activos = new Set((documentos ?? []).map((d) => d.tipo));
  const sinDocumento = POLITICAS_OBLIGATORIAS.filter((t) => !activos.has(t));
  prueba('hay un documento legal activo para cada política que acepta el sembrado (cliente y conductor)', !eDocumentos && sinDocumento.length === 0, eDocumentos ? eDocumentos.code : sinDocumento.length ? `faltan: ${sinDocumento.join(', ')}` : '');
  const { error: eAuth } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  prueba('la llave de servicio puede consultar Auth (listUsers)', !eAuth, eAuth?.message ?? '');

  // Un rol inválido se rechaza al principio de la función, antes de leer o escribir nada.
  const { error: eFuncion } = await admin.rpc('cambiar_estado_servicio', {
    p_servicio_id: randomUUID(),
    p_estado_esperado: 'solicitado',
    p_estado_destino: 'conductor_asignado',
    p_actor: null,
    p_rol: 'prueba-en-seco',
    p_motivo: null,
    p_conductor_id: null,
  });
  prueba('la función cambiar_estado_servicio existe y rechaza un rol inválido sin tocar nada (ES400)', eFuncion?.code === 'ES400', eFuncion ? `${eFuncion.code}` : 'respondió sin error');

  const legal = await http_('GET', '/legal').catch(() => null);
  prueba('el backend responde (GET /legal)', legal?.status === 200, legal ? `HTTP ${legal.status}` : 'sin respuesta');
  const sinToken = await http_('POST', `/servicios/${randomUUID()}/transicion`, { cuerpo: {} }).catch(() => null);
  prueba('el backend tiene la HU09 desplegada (la transición sin sesión responde 401)', sinToken?.status === 401, sinToken ? `HTTP ${sinToken.status}` : 'sin respuesta');

  const cuentas = await cuentasDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  const admins = await adminsDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  prueba('no hay cuentas desechables (prefijo hu09- y marca) de corridas anteriores', Array.isArray(cuentas) && cuentas.length === 0, Array.isArray(cuentas) ? `${cuentas.length}` : cuentas.error.message);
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
  await comprobacionesPrevias();

  const huerfanos = await barrerHuerfanos();
  if (huerfanos > 0) nota(`Se borraron ${huerfanos} cuenta(s) de prueba de una corrida anterior que murió sin limpiar (todas figuraban en el registro y tenían la marca).`);
  // Búsqueda DIRECTA en Auth (prefijo + marca), no solo por el registro: lo que no figure en el registro NO se borra solo.
  const previas = await cuentasDesechablesRestantes({ admin });
  if (previas.length > 0) nota(`⚠ Hay ${previas.length} cuenta(s) con prefijo hu09- y marca que NO se pudieron barrer (no figuran en el registro de este equipo). No se tocan; se reportarán al final como restantes y la corrida fallará hasta que las revises a mano.`);

  if (MANUAL) {
    await escenarioManual();
  } else if (MODO === '--candado') {
    await escenarioCandado(await equipoBase());
  } else if (MODO === '--realtime') {
    await escenarioRealtime(await equipoBase());
  } else {
    const equipo = await equipoBase();
    await detectarCandadoHu15(equipo);
    await escenarioCiclo(equipo);
    await escenarioProhibidos(equipo);
    await escenarioAsignacion(equipo);
    await escenarioConcurrencia(equipo);
    await escenarioFuncion(equipo);
    await escenarioMatriz();
    await escenarioInmutabilidad(equipo);
    await escenarioCuentaEliminada();
    await escenarioTrazabilidad(equipo);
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
  // Conteo final DIRECTO en la base (prefijo hu09- + marca en app_metadata, de cualquier corrida), no por el registro.
  const cuentasVivas = await cuentasDesechablesRestantes({ admin }).catch((e) => [{ id: `no se pudo contar: ${e.message}`, email: '' }]);
  console.log(`cuentas desechables restantes: ${cuentasVivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu09- y marca) en Auth',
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
