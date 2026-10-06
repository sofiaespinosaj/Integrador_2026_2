// HU28: prueba de punta a punta, por HTTP contra el backend (el contenedor `lavacarti-backend`), de la aceptación
// previa de la política de servicio. Reemplaza las pruebas manuales con SQL de T19 a T21 (los SQL 02, 03, 04 y 05
// de specs/HU28-politica-servicio/sql/ quedan como plan B).
//
// Uso (desde backend/, con el backend arriba):
//   npm run test:hu28                                   → modo por defecto: NO cambia la política vigente
//   npm run test:hu28 -- --con-cambio-de-version        → además prueba el cambio de versión (pide escribir SI)
//
// Solo usa CUENTAS TEMPORALES que crea el propio script (con correo verificado) y las borra al terminar, también
// en un error y al recibir SIGINT o SIGTERM. Nunca usa la cuenta real de pruebas ni la de otra persona.
// Escribe en la base compartida (cuentas, un vehículo y servicios temporales; con el modo opcional, además,
// cambia la política vigente durante unos segundos): lo ejecuta Sofía, con su confirmación.
// Si el backend no responde, aborta con un mensaje claro y no toca nada.
//
// Variables opcionales: HU28_API_URL (por omisión http://localhost:3000).
import { randomInt, randomUUID } from 'node:crypto';
import readline from 'node:readline/promises';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');

const API = (process.env.HU28_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const CON_CAMBIO = process.argv.includes('--con-cambio-de-version');
const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

// ---------------------------------------------------------------------------------------------- utilidades
const resultados = [];
const prueba = (nombre, ok, detalle = '') => {
  resultados.push(ok);
  console.log(`${ok ? '✔ PASS' : '✘ FAIL'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
};
const nota = (texto) => console.log(`   ${texto}`);
const titulo = (texto) => console.log(`\n── ${texto}`);

async function http(metodo, ruta, { token, cuerpo } = {}) {
  const res = await fetch(API + ruta, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}
const claves = (objeto) => Object.keys(objeto ?? {}).sort().join(',');
const stamp = Date.now();
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;

// Lo que crea el script (para limpiarlo y contarlo).
const rastro = { users: [], clientes: [], vehiculos: [] };
const ids = (arreglo) => arreglo.map((x) => x.id);

// Estado de la ventana del cambio de versión (modo opcional).
const ventana = { abierta: false, original: null, vigenteDesdeOriginal: null, versionPrueba: '1.1-prueba', copiaCreada: false };
const TIPO = 'servicio';
const MSG_PENDIENTE = 'Debes aceptar la política de servicio y cancelación';

// ------------------------------------------------------------------------------- limpieza y restauración
// Devuelve la política a su estado original. Idempotente: se puede llamar varias veces y en cualquier punto.
async function restaurarPolitica() {
  if (!ventana.abierta) return true;
  // Primero se desactiva la de prueba y después se reactiva la original (un solo activo por tipo).
  await admin.from('documentos_legales').update({ activo: false }).eq('tipo', TIPO).eq('version', ventana.versionPrueba);
  await admin.from('documentos_legales').update({ activo: true }).eq('tipo', TIPO).eq('version', ventana.original);
  const { data } = await admin.from('documentos_legales').select('version, vigente_desde').eq('tipo', TIPO).eq('activo', true);
  const ok = data?.length === 1 && data[0].version === ventana.original && data[0].vigente_desde === ventana.vigenteDesdeOriginal;
  if (ok) ventana.abierta = false;
  return ok;
}

let restos = null;
let limpiando = null;
function limpiar() {
  if (!limpiando) limpiando = limpiarTodo();
  return limpiando;
}
async function limpiarTodo() {
  // 1) La política primero: es lo único que afecta a otras personas.
  let politicaRestaurada = true;
  if (ventana.abierta) {
    politicaRestaurada = await restaurarPolitica();
    if (!politicaRestaurada) politicaRestaurada = await restaurarPolitica(); // un reintento
  }
  // 2) Servicios (el historial se borra en cascada), vehículos, filas de clientes y cuentas (las aceptaciones se borran en cascada).
  const clienteIds = ids(rastro.clientes);
  if (clienteIds.length) await admin.from('servicios').delete().in('cliente_id', clienteIds);
  if (rastro.vehiculos.length) await admin.from('vehiculos').delete().in('id', ids(rastro.vehiculos));
  if (clienteIds.length) await admin.from('clientes').delete().in('id', clienteIds);
  for (const u of rastro.users) await admin.auth.admin.deleteUser(u.id);
  // 3) La copia de la política de prueba (solo si aún nadie más la referencia).
  let copiaBorrada = true;
  if (ventana.copiaCreada && !ventana.abierta) {
    const { error } = await admin.from('documentos_legales').delete().eq('tipo', TIPO).eq('version', ventana.versionPrueba).eq('activo', false);
    copiaBorrada = !error;
  }

  const cuenta = async (tabla, col, valores) => (valores.length ? (await admin.from(tabla).select('*', { count: 'exact', head: true }).in(col, valores)).count : 0);
  const userIds = ids(rastro.users);
  let cuentasAuth = 0;
  for (const id of userIds) if ((await admin.auth.admin.getUserById(id)).data?.user) cuentasAuth++;
  restos = {
    servicios: await cuenta('servicios', 'cliente_id', clienteIds),
    vehiculos: await cuenta('vehiculos', 'id', ids(rastro.vehiculos)),
    clientes: await cuenta('clientes', 'id', clienteIds),
    aceptaciones: await cuenta('aceptaciones_politica', 'user_id', userIds),
    cuentasAuth,
  };
  return { politicaRestaurada, copiaBorrada };
}

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    console.log(`\n⚠ Señal ${senal}: se restaura la política (si se había cambiado) y se limpia todo antes de salir…`);
    const r = await limpiar().catch((e) => ({ politicaRestaurada: false, error: e }));
    console.log(r.politicaRestaurada ? '   Política original restaurada o sin cambios.' : '   ⚠⚠ NO se pudo verificar la política original: corre sql/03-revertir-1.1-prueba.sql y luego 01-verificar-antes.sql.');
    process.exit(senal === 'SIGINT' ? 130 : 143);
  });
}

// ------------------------------------------------------------------------------------ ayudas de cuentas
let versionesGenerales = null; // { terminos, privacidad } vigentes, para dejar al día a las cuentas de prueba
async function leerVersionesGenerales() {
  const { data, error } = await admin.from('documentos_legales').select('tipo, version').eq('activo', true).in('tipo', ['terminos', 'privacidad']);
  if (error) throw error;
  versionesGenerales = Object.fromEntries(data.map((d) => [d.tipo, d.version]));
}

// Cuenta temporal con correo verificado. `cliente` agrega la fila de clientes con la identidad verificada y un
// vehículo; `politicasGenerales` deja al día términos y privacidad (por RLS, con su propio token), que el guard
// global exige para crear servicios.
async function crearCuenta(etiqueta, { rol = 'cliente', cliente = false, politicasGenerales = false } = {}) {
  const email = `hu28-flujo-${etiqueta}-${stamp}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({ email, password: 'Lavado2026', email_confirm: true, app_metadata: { role: rol } });
  if (error) throw error;
  const cuenta = { id: data.user.id, email, etiqueta, rol, clienteId: null, vehiculoId: null };
  rastro.users.push(cuenta);

  const propio = publico();
  const { data: sesion, error: eSesion } = await propio.auth.signInWithPassword({ email, password: 'Lavado2026' });
  if (eSesion) throw eSesion;
  cuenta.token = sesion.session.access_token;
  cuenta.cliente = propio;

  if (cliente) {
    const { data: fila, error: eCliente } = await admin
      .from('clientes')
      .insert({ user_id: cuenta.id, nombre: 'PruebaHU28', apellido: etiqueta, cedula: String(9_000_000_000 + randomInt(999_999_999)), correo: email, rostro_verificado: true })
      .select('id')
      .single();
    if (eCliente) throw eCliente;
    cuenta.clienteId = fila.id;
    rastro.clientes.push({ id: fila.id });
    const { data: veh, error: eVeh } = await admin.from('vehiculos').insert({ cliente_id: fila.id, placa: nuevaPlaca() }).select('id').single();
    if (eVeh) throw eVeh;
    cuenta.vehiculoId = veh.id;
    rastro.vehiculos.push({ id: veh.id });
  }
  if (politicasGenerales) {
    for (const tipo of ['terminos', 'privacidad']) {
      const { error: eAcepta } = await propio.from('aceptaciones_politica').insert({ user_id: cuenta.id, tipo, version: versionesGenerales[tipo] });
      if (eAcepta) throw eAcepta;
    }
  }
  return cuenta;
}

// Primera franja válida según las reglas y la hora del servidor: el primer día hábil, a las 10:00 de Colombia.
function franjaValida(reglas) {
  const ahora = Date.parse(reglas.ahoraUtc);
  for (let d = 2; d < reglas.horizonteDias; d += 1) {
    const local = new Date(ahora + d * 86_400_000 + reglas.utcOffsetMinutos * 60_000);
    if (!reglas.diasHabiles.includes(local.getUTCDay())) continue;
    const utc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), 10, 0, 0) - reglas.utcOffsetMinutos * 60_000;
    const falta = utc - ahora;
    if (falta >= (reglas.plazoMinimoMinutos + 60) * 60_000 && falta <= reglas.horizonteDias * 86_400_000) return new Date(utc).toISOString();
  }
  throw new Error('No se encontró una franja válida con las reglas del servidor');
}

const contarServicios = async (clienteId) => (await admin.from('servicios').select('*', { count: 'exact', head: true }).eq('cliente_id', clienteId)).count;
const filasAceptacion = async (userId) => (await admin.from('aceptaciones_politica').select('version, aceptado_at').eq('user_id', userId).eq('tipo', TIPO)).data ?? [];

// ------------------------------------------------------------------------------------------- flujo principal
let abortar = null;
try {
  // 0) El backend debe responder: si no, se aborta sin tocar nada.
  try {
    const res = await http('GET', '/legal');
    if (res.status !== 200) throw new Error(`GET /legal respondió ${res.status}`);
  } catch (e) {
    abortar = `El backend no responde en ${API} (${e.message}). Levanta el contenedor lavacarti-backend (docker compose up -d) y vuelve a intentar. No se tocó nada.`;
  }
  if (abortar) throw new Error(abortar);

  // Política de servicio vigente (solo se lee).
  const { data: activas, error: eActiva } = await admin.from('documentos_legales').select('version, vigente_desde').eq('tipo', TIPO).eq('activo', true);
  if (eActiva) throw eActiva;
  if (activas.length !== 1) throw new Error(`Se esperaba exactamente una versión activa de la política de servicio y hay ${activas.length}. No se tocó nada.`);
  const vigente = activas[0].version;
  console.log(`Backend: ${API} · política de servicio vigente: ${vigente} · modo: ${CON_CAMBIO ? 'CON cambio de versión (pide confirmación)' : 'por defecto (no cambia la política)'}`);

  await leerVersionesGenerales();
  const { data: tipoReal, error: eTipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (eTipo) throw eTipo;

  // Cuentas temporales del modo por defecto.
  titulo('Preparación: cuentas temporales (correo verificado) con la identidad verificada y las políticas generales al día');
  const cuentaA = await crearCuenta('a', { cliente: true, politicasGenerales: true });
  const cuentaB = await crearCuenta('b', { cliente: true, politicasGenerales: true });
  nota(`cuenta A (sin aceptar la política de servicio) y cuenta B (con un servicio creado por el administrador, sin aceptar la política): creadas`);

  const reglas = (await http('GET', '/servicios/reglas', { token: cuentaA.token })).body;
  const franja = franjaValida(reglas);
  const cuerpoServicio = (parcial = {}) => ({
    id: randomUUID(),
    tipoLavadoId: tipoReal.id,
    vehiculoId: cuentaA.vehiculoId,
    direccion: 'DIRECCION DE PRUEBA HU28 FLUJO',
    latitud: 0,
    longitud: 0,
    fechaHoraRecogida: franja,
    indicacionesAcceso: 'prueba automática HU28',
    ...parcial,
  });
  const authA = { token: cuentaA.token };

  titulo('Cuenta A: la puerta de aceptación');
  // 1
  let r = await http('GET', '/aceptaciones/estado?tipo=servicio', authA);
  prueba('1. cuenta nueva sin aceptación: el estado dice aceptada = false', r.status === 200 && r.body?.aceptada === false && r.body?.versionVigente === vigente && r.body?.aceptadoAt === null, `HTTP ${r.status}, ${JSON.stringify(r.body)}`);

  // 2
  const intento = cuerpoServicio();
  r = await http('POST', '/servicios', { ...authA, cuerpo: intento });
  const cuerpoEsperado = { statusCode: 403, message: MSG_PENDIENTE, code: 'POLITICA_SERVICIO_PENDIENTE' };
  prueba('2. POST /servicios sin aceptación: 403 con el cuerpo EXACTO {statusCode, message, code}', r.status === 403 && JSON.stringify(r.body) === JSON.stringify(cuerpoEsperado), `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  prueba('2b. y no se creó ningún servicio', (await contarServicios(cuentaA.clienteId)) === 0);

  // 3
  r = await http('POST', '/aceptaciones', { ...authA, cuerpo: { tipo: TIPO, version: '0.0-hu28-no-vigente' } });
  prueba('3. POST /aceptaciones con una versión que no es la vigente: 409 con code VERSION_NO_VIGENTE', r.status === 409 && r.body?.code === 'VERSION_NO_VIGENTE' && claves(r.body) === 'code,message,statusCode', `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  prueba('3b. y no se registró nada', (await filasAceptacion(cuentaA.id)).length === 0);

  // 4
  r = await http('POST', '/aceptaciones', { ...authA, cuerpo: { tipo: TIPO, version: '1 0;' } });
  prueba('4. POST /aceptaciones con una versión de formato inválido: 400', r.status === 400 && r.body?.message === 'La versión no es válida' && claves(r.body) === 'message,statusCode', `HTTP ${r.status}, ${JSON.stringify(r.body)}`);

  // 5
  r = await http('POST', '/aceptaciones', { ...authA, cuerpo: { tipo: TIPO, version: vigente } });
  prueba('5. POST /aceptaciones con la versión vigente: se registra (201 o 200)', (r.status === 201 || r.status === 200) && r.body?.version === vigente, `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  r = await http('GET', '/aceptaciones/estado?tipo=servicio', authA);
  prueba('5b. el estado pasa a aceptada = true con aceptadoAt', r.body?.aceptada === true && typeof r.body?.aceptadoAt === 'string' && !Number.isNaN(Date.parse(r.body.aceptadoAt)), `aceptadoAt ${r.body?.aceptadoAt ?? '—'}`);

  // 6
  r = await http('POST', '/aceptaciones', { ...authA, cuerpo: { tipo: TIPO, version: vigente } });
  prueba('6. repetir la aceptación: no se duplica (sigue habiendo una sola fila)', (r.status === 201 || r.status === 200) && (await filasAceptacion(cuentaA.id)).length === 1, `HTTP ${r.status}, filas ${(await filasAceptacion(cuentaA.id)).length}`);

  // 7
  const body7 = cuerpoServicio();
  r = await http('POST', '/servicios', { ...authA, cuerpo: body7 });
  prueba('7. POST /servicios con la política aceptada: 201', r.status === 201 && r.body?.id === body7.id, `HTTP ${r.status}, ${JSON.stringify(r.body)?.slice(0, 120)}`);
  const { data: creado } = await admin.from('servicios').select('created_at').eq('id', body7.id).maybeSingle();
  const [aceptacion] = await filasAceptacion(cuentaA.id);
  prueba('7b. la aceptación es anterior o igual a la creación del servicio', !!creado && !!aceptacion && Date.parse(aceptacion.aceptado_at) <= Date.parse(creado.created_at), `aceptado_at ${aceptacion?.aceptado_at ?? '—'} · created_at ${creado?.created_at ?? '—'}`);

  // 8
  r = await http('POST', '/servicios', { ...authA, cuerpo: body7 });
  prueba('8. el mismo UUID de idempotencia reenviado: 200 con el mismo servicio y sin crear otro', r.status === 200 && r.body?.id === body7.id && (await contarServicios(cuentaA.clienteId)) === 1, `HTTP ${r.status}, servicios de la cuenta ${await contarServicios(cuentaA.clienteId)}`);

  titulo('Cuenta B: editar, consultar y cancelar NO exigen la aceptación (servicio creado por el administrador, política sin aceptar)');
  // 9
  const servicioB = randomUUID();
  const { error: eSemilla } = await admin.from('servicios').insert({
    id: servicioB,
    cliente_id: cuentaB.clienteId,
    vehiculo_id: cuentaB.vehiculoId,
    tipo_lavado_id: tipoReal.id,
    fecha_hora_recogida: franja,
    direccion_recogida: 'DIRECCION DE PRUEBA HU28 FLUJO',
    latitud_recogida: 0,
    longitud_recogida: 0,
    direccion_entrega: 'DIRECCION DE PRUEBA HU28 FLUJO',
    latitud_entrega: 0,
    longitud_entrega: 0,
  });
  if (eSemilla) throw eSemilla;
  const authB = { token: cuentaB.token };
  r = await http('GET', '/aceptaciones/estado?tipo=servicio', authB);
  prueba('9. la cuenta B sigue sin aceptar la política (aceptada = false)', r.body?.aceptada === false && (await filasAceptacion(cuentaB.id)).length === 0);
  r = await http('GET', '/servicios', authB);
  prueba('9a. consultar la lista (GET /servicios): 200 y trae el servicio', r.status === 200 && Array.isArray(r.body) && r.body.some((s) => s.id === servicioB), `HTTP ${r.status}`);
  r = await http('GET', `/servicios/${servicioB}`, authB);
  prueba('9b. consultar el detalle (GET /servicios/:id): 200', r.status === 200 && r.body?.id === servicioB, `HTTP ${r.status}`);
  r = await http('PATCH', `/servicios/${servicioB}`, { ...authB, cuerpo: { indicacionesAcceso: 'editado por la prueba HU28' } });
  prueba('9c. editar (PATCH /servicios/:id): 200', r.status === 200 && r.body?.indicacionesAcceso === 'editado por la prueba HU28', `HTTP ${r.status}, ${JSON.stringify(r.body)?.slice(0, 100)}`);
  for (const ruta of ['/servicios/reglas', '/servicios/catalogo', '/servicios/vehiculos']) {
    r = await http('GET', ruta, authB);
    prueba(`9d. ${ruta} sin la política aceptada: 200`, r.status === 200, `HTTP ${r.status}`);
  }
  r = await http('POST', `/servicios/${servicioB}/cancelar`, authB);
  prueba('9e. cancelar (POST /servicios/:id/cancelar): 200 y queda cancelado', r.status === 200 && r.body?.estado === 'cancelado', `HTTP ${r.status}, estado ${r.body?.estado ?? '—'}`);
  r = await http('POST', '/servicios', { ...authB, cuerpo: { ...cuerpoServicio(), vehiculoId: cuentaB.vehiculoId } });
  prueba('9f. en cambio, crear con la cuenta B (sin aceptar) sigue dando 403 con el código', r.status === 403 && r.body?.code === 'POLITICA_SERVICIO_PENDIENTE', `HTTP ${r.status}`);
  prueba('9g. y la cuenta B no aceptó nada durante estas llamadas', (await filasAceptacion(cuentaB.id)).length === 0 && (await contarServicios(cuentaB.clienteId)) === 1);

  titulo('POST /aceptaciones SIN version: los flujos de siempre (registro, biometría, conductor) siguen igual');
  // 10: cuenta nueva (como en el registro) y cuenta de conductor
  const cuentaC = await crearCuenta('c'); // cliente recién registrado, sin nada aceptado
  for (const tipo of ['terminos', 'privacidad', 'servicio']) {
    r = await http('POST', '/aceptaciones', { token: cuentaC.token, cuerpo: { tipo } });
    const esperada = tipo === 'servicio' ? vigente : versionesGenerales[tipo];
    prueba(`10. cliente: POST /aceptaciones { tipo: '${tipo}' } sin version registra la vigente`, (r.status === 201 || r.status === 200) && r.body?.tipo === tipo && r.body?.version === esperada, `HTTP ${r.status}, versión ${r.body?.version ?? '—'}`);
  }
  r = await http('GET', '/aceptaciones/pendientes', { token: cuentaC.token });
  prueba('10b. cliente: no le quedan documentos pendientes (re-aceptación al día)', r.status === 200 && Array.isArray(r.body) && r.body.length === 0, `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  const { data: docsConductor } = await admin.from('documentos_legales').select('tipo, version').eq('activo', true).in('tipo', ['terminos_conductor', 'antecedentes']);
  if ((docsConductor ?? []).length === 0) {
    nota('10c. conductor: OMITIDA (no hay versión vigente de los documentos de conductor en la base)');
  } else {
    const cuentaD = await crearCuenta('d', { rol: 'conductor' });
    for (const d of docsConductor) {
      r = await http('POST', '/aceptaciones', { token: cuentaD.token, cuerpo: { tipo: d.tipo } });
      prueba(`10c. conductor: POST /aceptaciones { tipo: '${d.tipo}' } sin version registra la vigente`, (r.status === 201 || r.status === 200) && r.body?.version === d.version, `HTTP ${r.status}, versión ${r.body?.version ?? '—'}`);
    }
  }

  titulo('Otros errores del filtro conservan el cuerpo exacto {statusCode, message}, sin code');
  // 11
  r = await http('POST', '/servicios', { ...authA, cuerpo: { ...cuerpoServicio(), precio: 1 } });
  prueba('11a. 400 de validación (campo «precio» no permitido): cuerpo exacto, sin code', r.status === 400 && JSON.stringify(r.body) === JSON.stringify({ statusCode: 400, message: 'El campo "precio" no está permitido' }), `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  r = await http('GET', `/servicios/${randomUUID()}`, authA);
  prueba('11b. 404 (servicio inexistente): claves exactas message y statusCode', r.status === 404 && claves(r.body) === 'message,statusCode', `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  r = await http('GET', '/servicios');
  prueba('11c. 401 (sin sesión): claves exactas message y statusCode', r.status === 401 && claves(r.body) === 'message,statusCode', `HTTP ${r.status}, ${JSON.stringify(r.body)}`);

  // ------------------------------------------------------------------------------ modo con cambio de versión
  if (CON_CAMBIO) {
    titulo('Modo --con-cambio-de-version');
    if (!process.stdin.isTTY) {
      nota('No hay una terminal interactiva para pedir la confirmación: NO se cambia nada. Ejecútalo desde una terminal.');
    } else if (vigente !== '1.0') {
      nota(`Se esperaba la versión vigente 1.0 y es ${vigente}: NO se cambia nada.`);
    } else {
      console.log('\n⚠⚠ ADVERTENCIA: se va a CAMBIAR la política de servicio vigente en la base COMPARTIDA, durante unos segundos.');
      console.log('   · Mientras dure esa ventana NINGÚN cliente podrá solicitar servicios (recibirán el 403 hasta aceptar la versión de prueba).');
      console.log('   · NADIE debe correr `legal:sync` mientras tanto. Avisa al equipo antes de continuar.');
      console.log('   · El script la REVIERTE siempre (al terminar, en un error, y con Ctrl+C o SIGTERM) y verifica que la 1.0 vuelve a estar activa.');
      console.log('   · Limitación: el cliente de Supabase no tiene transacciones; los pasos son los de los SQL 02 y 03, uno por uno. Si el proceso se mata a la fuerza\n     (kill -9, corte de luz), corre sql/03-revertir-1.1-prueba.sql y luego sql/01-verificar-antes.sql.');
      const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
      const respuesta = (await rl.question('\nEscribe SI (en mayúsculas) para continuar, cualquier otra cosa cancela: ')).trim();
      rl.close();
      if (respuesta !== 'SI') {
        nota('Cancelado: no se cambió nada.');
      } else {
        // Preparación FUERA de la ventana (para que sea lo más corta posible): cuentas y aceptaciones previas.
        const cuentaX = await crearCuenta('x', { cliente: true, politicasGenerales: true }); // escenario B: aceptó la 1.0
        const cuentaY = await crearCuenta('y', { cliente: true, politicasGenerales: true }); // escenario A: nunca aceptó, «lee» la 1.0
        r = await http('POST', '/aceptaciones', { token: cuentaX.token, cuerpo: { tipo: TIPO, version: vigente } });
        prueba('B-0. la cuenta X acepta la 1.0 antes del cambio', (r.status === 201 || r.status === 200) && r.body?.version === '1.0', `HTTP ${r.status}`);
        r = await http('GET', '/aceptaciones/estado?tipo=servicio', { token: cuentaY.token });
        const versionQueLee = r.body?.versionVigente;
        prueba('A-0. la cuenta Y «lee» la versión vigente 1.0 (todavía sin aceptar)', r.body?.aceptada === false && versionQueLee === '1.0', `versión ${versionQueLee ?? '—'}`);
        const idB = randomUUID();
        const cuerpoB = { ...cuerpoServicio({ id: idB }), vehiculoId: cuentaX.vehiculoId };

        // ---- VENTANA: se abre, se prueba con pocas llamadas, y se cierra enseguida ----
        ventana.original = vigente;
        ventana.vigenteDesdeOriginal = activas[0].vigente_desde;
        try {
          const { data: copia } = await admin.from('documentos_legales').select('version').eq('tipo', TIPO).eq('version', ventana.versionPrueba);
          if (copia?.length) throw new Error(`Ya existe la versión ${ventana.versionPrueba}: revísala antes de continuar (no se cambió nada)`);
          const { data: original, error: eOrig } = await admin.from('documentos_legales').select('titulo, slug, contenido_md').eq('tipo', TIPO).eq('version', vigente).eq('activo', true).single();
          if (eOrig) throw eOrig;
          // 1) copia temporal (inactiva)
          const { error: eCopia } = await admin.from('documentos_legales').insert({
            tipo: TIPO,
            version: ventana.versionPrueba,
            slug: original.slug,
            titulo: original.titulo,
            contenido_md: `${original.contenido_md}\n\n> **Versión de prueba 1.1 (HU28).** Se desactiva al terminar las pruebas.`,
            vigente_desde: new Date().toISOString(),
            activo: false,
          });
          if (eCopia) throw eCopia;
          ventana.copiaCreada = true;
          // 2) un solo activo por tipo: primero se desactiva la vigente y después se activa la copia
          ventana.abierta = true; // desde aquí, SIEMPRE se restaura
          const { error: eDes } = await admin.from('documentos_legales').update({ activo: false }).eq('tipo', TIPO).eq('version', vigente);
          if (eDes) throw eDes;
          const { error: eAct } = await admin.from('documentos_legales').update({ activo: true, vigente_desde: new Date().toISOString() }).eq('tipo', TIPO).eq('version', ventana.versionPrueba);
          if (eAct) throw eAct;

          // Escenario B: la cuenta que aceptó la 1.0 recibe el 403, acepta la nueva y se crea UN solo servicio.
          r = await http('POST', '/servicios', { token: cuentaX.token, cuerpo: cuerpoB });
          const b1 = { status: r.status, body: r.body };
          r = await http('GET', '/aceptaciones/estado?tipo=servicio', { token: cuentaX.token });
          const b2 = r.body;
          r = await http('POST', '/aceptaciones', { token: cuentaX.token, cuerpo: { tipo: TIPO, version: ventana.versionPrueba } });
          const b3 = { status: r.status, body: r.body };
          r = await http('POST', '/servicios', { token: cuentaX.token, cuerpo: cuerpoB });
          const b4 = { status: r.status, body: r.body };
          // Escenario A: la versión cambió mientras la cuenta Y leía la 1.0.
          r = await http('POST', '/aceptaciones', { token: cuentaY.token, cuerpo: { tipo: TIPO, version: versionQueLee } });
          const a1 = { status: r.status, body: r.body };
          r = await http('GET', '/aceptaciones/estado?tipo=servicio', { token: cuentaY.token });
          const a2 = r.body;

          // ---- se cierra la ventana ----
          const restaurada = await restaurarPolitica();
          prueba('Ventana cerrada: la versión original (1.0) vuelve a estar activa, con su fecha de vigencia original', restaurada, restaurada ? 'verificado' : '⚠ NO se pudo verificar: corre sql/03-revertir-1.1-prueba.sql y luego sql/01-verificar-antes.sql');

          prueba('B-1. con la política cambiada, POST /servicios de quien aceptó la 1.0: 403 con code POLITICA_SERVICIO_PENDIENTE', b1.status === 403 && JSON.stringify(b1.body) === JSON.stringify(cuerpoEsperado), `HTTP ${b1.status}`);
          prueba('B-2. su estado: aceptada = false, versión vigente de prueba, versión aceptada 1.0', b2?.aceptada === false && b2?.versionVigente === ventana.versionPrueba && b2?.versionAceptada === '1.0', JSON.stringify(b2));
          prueba('B-3. acepta la versión de prueba: se registra', (b3.status === 201 || b3.status === 200) && b3.body?.version === ventana.versionPrueba, `HTTP ${b3.status}`);
          prueba('B-4. reenvía con el MISMO id: 201 y se crea UN solo servicio', b4.status === 201 && b4.body?.id === idB && (await contarServicios(cuentaX.clienteId)) === 1, `HTTP ${b4.status}, servicios ${await contarServicios(cuentaX.clienteId)}`);
          prueba('A-1. aceptar la 1.0 cuando ya cambió la versión: 409 VERSION_NO_VIGENTE', a1.status === 409 && a1.body?.code === 'VERSION_NO_VIGENTE', `HTTP ${a1.status}, ${JSON.stringify(a1.body)}`);
          prueba('A-2. no se registró nada de la 1.0 y el estado muestra la versión nueva', (await filasAceptacion(cuentaY.id)).length === 0 && a2?.versionVigente === ventana.versionPrueba && a2?.aceptada === false, JSON.stringify(a2));
        } catch (e) {
          const restaurada = await restaurarPolitica();
          prueba('Modo con cambio de versión: la política original quedó activa tras un error', restaurada, restaurada ? 'verificado' : '⚠ NO se pudo verificar: corre sql/03-revertir-1.1-prueba.sql y luego sql/01-verificar-antes.sql');
          throw e;
        }
      }
    }
  }
} catch (e) {
  prueba(abortar ? 'El backend responde' : 'El script terminó sin errores inesperados', false, e.message);
} finally {
  const { politicaRestaurada, copiaBorrada } = await limpiar().catch((e) => ({ politicaRestaurada: false, copiaBorrada: false, error: e }));
  titulo('Limpieza');
  if (restos) {
    console.log(`Quedó sin limpiar → servicios ${restos.servicios}, vehículos ${restos.vehiculos}, clientes ${restos.clientes}, aceptaciones ${restos.aceptaciones}, cuentas de Auth ${restos.cuentasAuth}`);
    prueba('limpieza completa: no queda ninguna fila ni cuenta temporal (todo en 0)', Object.values(restos).every((n) => n === 0));
  }
  if (CON_CAMBIO && ventana.copiaCreada) {
    if (copiaBorrada) nota('La copia de la política de prueba (1.1-prueba) se borró.');
    else nota('⚠ La copia inactiva de la política de prueba (1.1-prueba) no se pudo borrar (puede tener aceptaciones de otras personas): es inofensiva; se puede borrar con sql/04-limpieza-opcional.sql.');
  }
  if (!politicaRestaurada) prueba('la política original quedó activa', false, '⚠ corre sql/03-revertir-1.1-prueba.sql y luego sql/01-verificar-antes.sql');
}
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${fallos === 0 ? 'PASS' : 'FAIL'}: ${resultados.length - fallos}/${resultados.length} comprobaciones correctas`);
process.exit(fallos ? 1 : 0);
