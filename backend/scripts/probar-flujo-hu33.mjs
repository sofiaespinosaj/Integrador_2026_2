// HU33: prueba de punta a punta, por HTTP contra el backend, de la eliminación de cuenta (DELETE /cuenta) y de lo que deja
// en la base: anonimización, bloqueos, tokens previos, volver a registrarse, concurrencia, bloqueo tardío y RLS.
//
// Uso (desde backend/, con un backend de PRUEBA arriba, de preferencia en el puerto 3100):
//   HU33_API_URL=http://localhost:3100 npm run test:hu33
//   HU33_API_URL=http://localhost:3100 npm run test:hu33 -- --didit-simulado   → solo los escenarios de Didit, con un Didit falso
//
// El backend de prueba debe arrancarse con CUENTA_ELIMINAR_LIMITE=100 (el límite normal es de 5 intentos cada 15 minutos
// por IP y este script hace más). En el modo --didit-simulado, además, con DIDIT_API_URL=http://localhost:4010.
//
// REGLA RNF-04 (ver hu33-seguridad.mjs y su prueba): NINGÚN camino de este script puede borrar una cuenta real.
//  - Solo conoce las cuentas que ÉL crea en esta corrida (correo hu33-<corrida>-<n>@example.com y app_metadata.hu33_prueba).
//  - No recibe correos, ids ni tokens de fuera: el único argumento permitido es --didit-simulado.
//  - Antes de cualquier borrado y de cualquier llamada a DELETE /cuenta, la guardia relee el usuario y exige: id creado en esta
//    corrida + prefijo + marca (y, para DELETE, que el token sea el de esa cuenta). Si falla, la corrida entera se aborta.
//  - El barrido de restos de una corrida anterior caída solo toca cuentas con prefijo Y marca.
//  - Limpieza en `finally` y con SIGINT/SIGTERM; verifica «limpieza en 0».
//
// Cubre también la entrega 2 (S9: revocar, cuenta desactivada, reaceptar, verificar y reactivar; S10: una cuenta desactivada se elimina).
// ESCRIBE en la base compartida (cuentas, perfiles y filas de prueba que luego borra): lo ejecuta Sofía, con su confirmación
// (hay que escribir SI). Si el backend no responde o no está listo, aborta sin tocar nada.
import { randomInt, randomUUID } from 'node:crypto';
import http from 'node:http';
import readline from 'node:readline/promises';
import { ErrorSeguridad, correoDe, crearGuardia, esRestoPropio } from './hu33-seguridad.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');

const DIDIT_SIMULADO = process.argv.includes('--didit-simulado');
// --confirmo: la persona responsable ya confirmó POR ESCRITO en la conversación (sin terminal interactiva no se puede teclear SI).
const CONFIRMADO = process.argv.includes('--confirmo');
const desconocidos = process.argv.slice(2).filter((a) => a !== '--didit-simulado' && a !== '--confirmo');
if (desconocidos.length > 0) {
  console.error('Argumento no permitido. Solo se admiten --didit-simulado y --confirmo: el script no recibe correos, ids ni tokens.');
  process.exit(2);
}
const API = (process.env.HU33_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
if (DIDIT_SIMULADO && !process.env.HU33_API_URL) {
  console.error('El modo --didit-simulado exige HU33_API_URL explícito (un backend de prueba iniciado con DIDIT_API_URL=http://localhost:4010).');
  process.exit(2);
}
const PUERTO_DIDIT_FALSO = 4010;

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const guardia = crearGuardia({ admin, corrida: CORRIDA });
const INICIO = new Date().toISOString();
const PASSWORD = 'Lavado2026';
const MENSAJE_BORRADO = 'Mensaje eliminado';
const TEXTO_NEUTRO = 'Contenido eliminado';
const DIRECCION_NEUTRA = 'Dirección eliminada';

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
const nuevaLicencia = () => `HU33L${CORRIDA}${randomInt(1_000_000)}`;
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const DIRECCION = `Calle HU33 ${CORRIDA} # 1-23 (prueba)`;

// Lo que crea el script, para limpiarlo y contarlo.
const rastro = { users: [], clientes: [], conductores: [], vehiculos: [], servicios: [], pqrs: [], pagos: [], admins: [] };
let contadorCuentas = 0;

// ------------------------------------------------------------------------------------------ Didit falso (opcional)
const diditFalso = { servidor: null, recibidas: [], comportamiento: new Map() };
function iniciarDiditFalso() {
  return new Promise((resolver, rechazar) => {
    diditFalso.servidor = http.createServer((req, res) => {
      const m = /^\/v3\/session\/([^/]+)\/delete\/?$/.exec(req.url ?? '');
      if (req.method !== 'DELETE' || !m) {
        res.writeHead(404).end('{}');
        return;
      }
      const sesion = decodeURIComponent(m[1]);
      const cola = diditFalso.comportamiento.get(sesion) ?? [];
      const codigo = cola.length > 0 ? cola.shift() : 200;
      diditFalso.recibidas.push({ sesion, codigo });
      res.writeHead(codigo).end('{}');
    });
    diditFalso.servidor.once('error', rechazar);
    diditFalso.servidor.listen(PUERTO_DIDIT_FALSO, '127.0.0.1', resolver);
  });
}
const pararDiditFalso = () => new Promise((r) => (diditFalso.servidor ? diditFalso.servidor.close(() => r()) : r()));

// ---------------------------------------------------------------------------------------------- limpieza
async function borrar(tabla, columna, valores) {
  const lista = [...new Set(valores.filter(Boolean))];
  if (lista.length === 0) return;
  const { error } = await admin.from(tabla).delete().in(columna, lista);
  if (error) nota(`⚠ no se pudo borrar de ${tabla}.${columna}: ${error.code}`);
}

// HU44: borra la carpeta `<user_id>/` del bucket privado perfiles-fotos y la fila de fotos_perfil de ids de PRUEBA. Solo ids que la corrida creó.
const BUCKET_PERFILES = 'perfiles-fotos';
async function archivosDePerfil(userId) {
  const { data } = await admin.storage.from(BUCKET_PERFILES).list(userId, { limit: 100 });
  return (data ?? []).map((o) => o.name);
}
async function borrarFotosPerfil(users) {
  for (const id of new Set(users.filter(Boolean))) {
    const nombres = await archivosDePerfil(id).catch(() => []);
    if (nombres.length > 0) await admin.storage.from(BUCKET_PERFILES).remove(nombres.map((n) => `${id}/${n}`));
  }
  await borrar('fotos_perfil', 'user_id', users);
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
  const listaServicios = [...servicios];
  await borrar('pagos', 'servicio_id', listaServicios);
  await borrar('ubicaciones_conductor', 'servicio_id', listaServicios);
  await borrar('ubicaciones_conductor', 'conductor_id', c.conductores ?? []);
  await borrar('servicios', 'id', listaServicios); // el historial, mensajes, evidencias e inspecciones caen en cascada
  await borrar('pqrs', 'id', c.pqrs ?? []);
  await borrar('pqrs', 'usuario_id', c.users ?? []);
  await borrar('vehiculos', 'id', c.vehiculos ?? []);
  await borrar('vehiculos', 'cliente_id', c.clientes ?? []);
  await borrar('conductores', 'id', c.conductores ?? []); // licencias, categorías y verificaciones caen en cascada
  await borrar('clientes', 'id', c.clientes ?? []);
  await borrar('verificaciones_rostro', 'user_id', c.users ?? []);
  await borrarFotosPerfil(c.users ?? []); // HU44: archivos del bucket perfiles-fotos y filas de fotos_perfil
  await borrar('aceptaciones_politica', 'user_id', c.users ?? []);
  await borrar('estado_cuenta', 'user_id', c.users ?? []);
  await borrar('solicitudes_eliminacion', 'user_id', c.users ?? []);
  await borrar('administradores', 'user_id', c.users ?? []);
}

// Cuenta de Auth de ESTA corrida: pasa por la guardia. Si ya no existe (la eliminó la propia prueba), no hay nada que borrar.
async function borrarCuentaDeAuth(id) {
  const { data } = await admin.auth.admin.getUserById(id);
  if (!data?.user) return 'ya no existe';
  await guardia.cuentaDePrueba(id);
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error && error.code !== 'user_not_found') throw error;
  return 'borrada';
}

// Resto de una corrida anterior: solo con prefijo hu33- Y marca (esRestoPropio).
async function borrarRestoPropio(usuario) {
  if (!esRestoPropio(usuario)) throw new ErrorSeguridad('el usuario no es un resto propio de test:hu33');
  const conjunto = { users: [usuario.id], clientes: [], conductores: [], vehiculos: [], servicios: [], pqrs: [] };
  const { data: cl } = await admin.from('clientes').select('id').eq('user_id', usuario.id);
  conjunto.clientes = ids(cl ?? []);
  const { data: co } = await admin.from('conductores').select('id').eq('user_id', usuario.id);
  conjunto.conductores = ids(co ?? []);
  await limpiarConjunto(conjunto);
  const { error } = await admin.auth.admin.deleteUser(usuario.id);
  if (error && error.code !== 'user_not_found') throw error;
}

async function barrerRestosPropios() {
  let borrados = 0;
  for (let pagina = 1; pagina <= 10; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw error;
    for (const u of data.users) {
      if (guardia.creadas.has(u.id)) continue;
      if (esRestoPropio(u)) {
        await borrarRestoPropio(u);
        borrados++;
      }
    }
    if (data.users.length < 200) break;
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
    pqrs: rastro.pqrs,
  };
  await limpiarConjunto(conjunto);
  const sinBorrar = [];
  for (const id of conjunto.users) {
    try {
      await borrarCuentaDeAuth(id);
    } catch (e) {
      sinBorrar.push(`${id} (${e.message})`);
    }
  }
  const cuenta = async (tabla, col, valores) => (valores.length ? (await admin.from(tabla).select('*', { count: 'exact', head: true }).in(col, valores)).count : 0);
  let cuentasAuth = 0;
  for (const id of conjunto.users) if ((await admin.auth.admin.getUserById(id)).data?.user) cuentasAuth++;
  restos = {
    serviciosPorCliente: await cuenta('servicios', 'cliente_id', conjunto.clientes),
    serviciosPorConductor: await cuenta('servicios', 'conductor_id', conjunto.conductores),
    vehiculos: await cuenta('vehiculos', 'cliente_id', conjunto.clientes),
    clientes: await cuenta('clientes', 'id', conjunto.clientes),
    conductores: await cuenta('conductores', 'id', conjunto.conductores),
    estadoCuenta: await cuenta('estado_cuenta', 'user_id', conjunto.users),
    aceptaciones: await cuenta('aceptaciones_politica', 'user_id', conjunto.users),
    fotosPerfil: await cuenta('fotos_perfil', 'user_id', conjunto.users),
    archivosFotoPerfil: (await Promise.all(conjunto.users.map((u) => archivosDePerfil(u).catch(() => [])))).reduce((n, l) => n + l.length, 0),
    administradores: await cuenta('administradores', 'user_id', conjunto.users),
    cuentasAuth,
  };
  return { sinBorrar };
}

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    console.log(`\n⚠ Señal ${senal}: se limpia lo creado en esta corrida antes de salir…`);
    await pararDiditFalso();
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
async function insSinId(tabla, fila) {
  const { error } = await admin.from(tabla).insert(fila);
  if (error) throw new Error(`No se pudo sembrar ${tabla}: ${error.code} ${error.message}`);
}

// Cuenta de Auth de prueba (correo verificado, con la marca) con sesión. rol null = sin rol.
// perfil: 'ninguno' (solo la cuenta de Auth) | 'completo' (fila de clientes o conductores con identidad verificada).
async function crearCuenta(etiqueta, { rol = 'cliente', perfil = 'completo' } = {}) {
  contadorCuentas += 1;
  const email = correoDe(CORRIDA, contadorCuentas);
  const app_metadata = { hu33_prueba: CORRIDA, ...(rol ? { role: rol } : {}) };
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, app_metadata });
  if (error) throw error;
  const cuenta = { id: data.user.id, email, etiqueta, rol, perfil, clienteId: null, conductorId: null, originales: {} };
  guardia.registrar(cuenta.id);
  rastro.users.push(cuenta);

  const propio = publico();
  const { data: sesion, error: eSesion } = await propio.auth.signInWithPassword({ email, password: PASSWORD });
  if (eSesion) throw eSesion;
  cuenta.token = sesion.session.access_token;
  cuenta.refreshToken = sesion.session.refresh_token;
  cuenta.cliente = propio;

  const ahora = new Date().toISOString();
  const base = {
    nombre: 'PruebaHU33',
    apellido: `Apellido${contadorCuentas}`,
    cedula: nuevaCedula(),
    fecha_nacimiento: '10-MAY-1995',
    fecha_expedicion: '02-DIC-2015',
    lugar_expedicion: 'BOGOTA D.C.',
    tipo_sangre: 'O+',
    sexo: 'F',
    foto_perfil_url: 'https://hu33.invalid/perfil.jpg',
    foto_cedula_url: 'https://hu33.invalid/cedula.jpg',
    reconocimiento_facial_url: 'https://hu33.invalid/rostro.jpg',
    rostro_verificado: true,
    rostro_verificado_at: ahora,
  };
  if (perfil === 'completo' && rol === 'cliente') {
    const telefono = nuevoTelefono();
    const id = await ins('clientes', { user_id: cuenta.id, correo: email, telefono, ...base });
    cuenta.clienteId = id;
    rastro.clientes.push(id);
    cuenta.originales = { cedula: base.cedula, correo: email, telefono, nombre: base.nombre };
  }
  if (perfil === 'completo' && rol === 'conductor') {
    const licencia = nuevaLicencia();
    const id = await ins('conductores', {
      user_id: cuenta.id,
      licencia_conduccion: licencia,
      vencimiento_licencia: '2030-01-01',
      foto_licencia_url: 'https://hu33.invalid/licencia.jpg',
      estado_verificacion: 'verificado',
      estado_disponibilidad: 'disponible',
      ...base,
    });
    cuenta.conductorId = id;
    rastro.conductores.push(id);
    cuenta.originales = { cedula: base.cedula, licencia, nombre: base.nombre };
  }
  return cuenta;
}

async function sembrarVehiculo(cuenta, extra = {}) {
  const placa = nuevaPlaca();
  const id = await ins('vehiculos', {
    cliente_id: cuenta.clienteId,
    placa,
    marca: 'RENAULT',
    linea: 'LOGAN',
    color: 'BLANCO',
    numero_motor: `MOT${randomInt(1_000_000)}`,
    chasis: `CHA${randomInt(1_000_000)}`,
    licencia_transito: `LT${randomInt(1_000_000)}`,
    propietario_nombres: 'PROPIETARIO HU33',
    cedula_propietario: nuevaCedula().slice(0, 12),
    ...extra,
  });
  rastro.vehiculos.push(id);
  return { id, placa };
}

let tipoLavadoId = null;
let categoriaLicenciaId = null;

// Sembrar un servicio en cualquier estado: se crea «solicitado» (el trigger fija el precio) y se lleva al estado pedido.
async function sembrarServicio(cuenta, vehiculoId, { estado = 'solicitado', conductor = null } = {}) {
  const id = await ins('servicios', {
    cliente_id: cuenta.clienteId,
    vehiculo_id: vehiculoId,
    tipo_lavado_id: tipoLavadoId,
    fecha_hora_recogida: '2030-01-01T15:00:00Z',
    direccion_recogida: DIRECCION,
    latitud_recogida: 5.0703,
    longitud_recogida: -75.5138,
    direccion_entrega: DIRECCION,
    latitud_entrega: 5.0703,
    longitud_entrega: -75.5138,
    indicaciones_acceso: 'Portería torre 2 (HU33)',
  });
  rastro.servicios.push(id);
  if (estado !== 'solicitado' || conductor) await cambiarServicio(id, { estado, conductor, cuenta });
  return id;
}
async function cambiarServicio(id, { estado, conductor = null, cuenta = null }) {
  const cambios = { estado };
  if (conductor) cambios.conductor_id = conductor.conductorId;
  if (estado === 'cancelado') {
    cambios.cancelado_at = new Date().toISOString();
    if (cuenta) cambios.cancelado_por = cuenta.id;
  }
  const { error } = await admin.from('servicios').update(cambios).eq('id', id);
  if (error) throw new Error(`No se pudo llevar el servicio a «${estado}»: ${error.code} ${error.message}`);
}

// Deja al día términos y privacidad con el propio token de la cuenta (por RLS), como hace la app: sin eso el guard de re-aceptación
// responde 403 en las rutas normales.
async function aceptarPoliticas(cuenta) {
  for (const tipo of ['terminos', 'privacidad']) {
    const { data: doc } = await admin.from('documentos_legales').select('version').eq('tipo', tipo).eq('activo', true).single();
    const { error } = await cuenta.cliente.from('aceptaciones_politica').insert({ user_id: cuenta.id, tipo, version: doc.version });
    if (error) throw error;
  }
}

// Autorización biométrica vigente aceptada con el propio token de la cuenta (RLS). Devuelve la versión vigente (null si no hay).
async function aceptarBiometria(cuenta) {
  const { data: doc } = await admin.from('documentos_legales').select('version').eq('tipo', 'biometria').eq('activo', true).maybeSingle();
  if (!doc) return null;
  const { error } = await cuenta.cliente.from('aceptaciones_politica').insert({ user_id: cuenta.id, tipo: 'biometria', version: doc.version });
  if (error) throw error;
  return doc.version;
}

// Fila de administrador de prueba: si la tabla exige más columnas (23502), las va agregando por su nombre.
async function sembrarAdministrador(cuenta) {
  const fila = { user_id: cuenta.id, rol: 'soporte' };
  for (let i = 0; i < 6; i++) {
    const { error } = await admin.from('administradores').insert(fila);
    if (!error) return null;
    const m = error.code === '23502' ? /column "([a-z_]+)"/.exec(error.message ?? '') : null;
    if (!m || m[1] in fila) return error;
    fila[m[1]] = /correo|email/.test(m[1]) ? cuenta.email : 'PruebaHU33';
  }
  return { code: 'demasiadas columnas' };
}

const precioDe = async (servicioId) => (await admin.from('servicios').select('precio, estado, tipo_lavado_id, fecha_hora_recogida').eq('id', servicioId).single()).data;
const una = async (tabla, col, valor, columnas = '*') => (await admin.from(tabla).select(columnas).eq(col, valor).maybeSingle()).data;
const total = async (tabla, col, valor) => (await admin.from(tabla).select('*', { count: 'exact', head: true }).eq(col, valor)).count;
const totalIn = async (tabla, col, valores) => (valores.length ? (await admin.from(tabla).select('*', { count: 'exact', head: true }).in(col, valores)).count : 0);
const existeEnAuth = async (id) => Boolean((await admin.auth.admin.getUserById(id)).data?.user);

// ÚNICO lugar que llama a DELETE /cuenta: antes, la guardia comprueba que la cuenta es de esta corrida y que el token es el suyo.
// `veces` > 1 lanza llamadas simultáneas (la comprobación se hace una sola vez, antes, mientras la cuenta aún existe).
const llamarEliminar = (token) => http_('DELETE', '/cuenta', { token });
let huboLimite = false;
async function eliminarCuentaDePrueba(cuenta, veces = 1) {
  await guardia.tokenDeCuentaDePrueba(cuenta.id, cuenta.token);
  const resultadosHttp = await Promise.all(Array.from({ length: veces }, () => llamarEliminar(cuenta.token)));
  if (resultadosHttp.some((r) => r.status === 429)) {
    huboLimite = true;
    throw new Abortar('El backend respondió 429 (demasiados intentos). Arráncalo con CUENTA_ELIMINAR_LIMITE=100 y repite.');
  }
  return veces === 1 ? resultadosHttp[0] : resultadosHttp;
}

const esperarBloqueo = (r, codigo) => r.status === 409 && r.body?.code === codigo && typeof r.body?.message === 'string' && Object.keys(r.body).sort().join() === 'code,message,statusCode';

// ------------------------------------------------------------------------------------------------ escenarios
async function escenarioS1() {
  titulo('S1 · Cliente completo elimina su cuenta (qué desaparece y qué se conserva)');
  const A = await crearCuenta('A', { rol: 'cliente' });
  const C = await crearCuenta('C', { rol: 'conductor' }); // la OTRA parte del servicio
  const V1 = await sembrarVehiculo(A); // con servicios: se anonimiza
  const V2 = await sembrarVehiculo(A); // sin servicios: se borra
  const sFin = await sembrarServicio(A, V1.id, { estado: 'servicio_finalizado', conductor: C });
  const sCan = await sembrarServicio(A, V1.id, { estado: 'cancelado' });
  await cambiarServicio(sCan, { estado: 'cancelado', cuenta: A });
  const antes = { fin: await precioDe(sFin), can: await precioDe(sCan) };

  const msgA = await ins('mensajes', { servicio_id: sFin, remitente_id: A.id, contenido: `Vivo en ${DIRECCION}, mi teléfono es ${A.originales.telefono}` });
  const msgC = await ins('mensajes', { servicio_id: sFin, remitente_id: C.id, contenido: 'Ya voy para allá, llego en 10 minutos' });
  const evA = await ins('evidencias_lavado', { servicio_id: sFin, tipo: 'foto', archivo_url: 'https://hu33.invalid/ev-a.jpg', nota: `Nota de ${A.originales.nombre}`, publicado: false, subido_por: A.id });
  const evC = await ins('evidencias_lavado', { servicio_id: sFin, tipo: 'foto', archivo_url: 'https://hu33.invalid/ev-c.jpg', nota: 'Nota del conductor', publicado: false, subido_por: C.id });
  const insp = await ins('inspecciones', { servicio_id: sFin, tipo: 'inicial', reporte_ia: { rayones: 0 }, observaciones_conductor: 'Observación del conductor C', correcciones_cliente: `Corrección de ${A.originales.nombre}` });
  await insSinId('inspeccion_fotos', { inspeccion_id: insp, angulo: 'frontal', foto_url: 'https://hu33.invalid/insp.jpg' });
  const pqCerrada = await ins('pqrs', { usuario_id: A.id, tipo: 'queja', estado: 'cerrado', asunto: `Asunto de ${A.originales.nombre}`, descripcion: `Descripción con ${A.originales.telefono}`, respuesta_admin: `Respuesta que cita a ${A.originales.nombre}` });
  const pqAbierta = await ins('pqrs', { usuario_id: A.id, tipo: 'peticion', estado: 'abierto', asunto: 'Abierta intacta', descripcion: 'Descripción abierta intacta' });
  rastro.pqrs.push(pqCerrada, pqAbierta);
  const pago = await ins('pagos', { servicio_id: sFin, concepto: 'servicio', monto: 50000, estado: 'aprobado', pasarela: 'hu33', referencia_pasarela: `REF-${CORRIDA}`, requiere_factura: false });
  rastro.pagos.push(pago);
  await insSinId('ubicaciones_conductor', { servicio_id: sFin, conductor_id: C.conductorId, latitud: 5.07, longitud: -75.51 });
  await insSinId('verificaciones_rostro', { user_id: A.id, intento: 1, coincidencia: 99, prueba_vida: true, resultado: 'aprobado', foto_path: 'hu33/prueba.jpg' });
  await aceptarPoliticas(A);
  // HU44 · S1: la cuenta tiene foto de perfil (archivo + fila en fotos_perfil) y además un archivo huérfano de un fallo viejo en su carpeta.
  const rutaFoto = `${A.id}/${randomUUID()}.jpg`;
  const rutaHuerfana = `${A.id}/${randomUUID()}.jpg`;
  const bytesFoto = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  for (const ruta of [rutaFoto, rutaHuerfana]) {
    const { error: eSube } = await admin.storage.from(BUCKET_PERFILES).upload(ruta, bytesFoto, { contentType: 'image/jpeg', upsert: false });
    if (eSube) throw new Error(`No se pudo sembrar la foto de perfil de prueba (¿migraciones A y B de HU44 ejecutadas?): ${eSube.message}`);
  }
  await insSinId('fotos_perfil', { user_id: A.id, rol: 'cliente', ruta: rutaFoto });
  const archivosAntes = (await archivosDePerfil(A.id)).length;
  // Sembrar servicios ya crea filas de historial (servicios_historial es AFTER INSERT OR UPDATE OF estado): el conteo «antes» se
  // toma DESPUÉS de sembrar, y lo que se comprueba es que anonimizar_cuenta no lo cambia (S8).
  const historialAntes = await totalIn('historial_estados', 'servicio_id', [sFin, sCan]);

  const r = await eliminarCuentaDePrueba(A);
  prueba('S1 · responde 200 { estado: completada, diditPendiente: false }', r.status === 200 && r.body?.estado === 'completada' && r.body?.diditPendiente === false, `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  prueba('S1 · el usuario de Auth ya no existe', !(await existeEnAuth(A.id)));
  prueba('S1 (HU44) · la foto de perfil se borró: sin archivos en <user_id>/ (ni el vigente ni el huérfano) y sin fila en fotos_perfil', archivosAntes === 2 && (await archivosDePerfil(A.id)).length === 0 && (await total('fotos_perfil', 'user_id', A.id)) === 0, `archivos antes ${archivosAntes}, después ${(await archivosDePerfil(A.id)).length}`);

  const cli = await una('clientes', 'id', A.clienteId);
  prueba('S1 · el perfil queda anonimizado (nombre, apellido, cédula y correo neutros; sin teléfono, fechas ni fotos)',
    cli && cli.nombre === 'Cuenta' && cli.apellido === 'eliminada' && /^E-[0-9a-f]{12}$/.test(cli.cedula) && /^e-[0-9a-f]{12}@eliminada\.invalid$/.test(cli.correo) &&
      cli.telefono === null && cli.fecha_nacimiento === null && cli.tipo_sangre === null && cli.sexo === null && cli.foto_perfil_url === null &&
      cli.foto_cedula_url === null && cli.reconocimiento_facial_url === null && cli.rostro_verificado === false && cli.rostro_verificado_at === null,
    cli ? `nombre ${cli.nombre}, cédula ${cli.cedula}` : 'la fila no existe');
  prueba('S1 · no queda ni la cédula, ni el correo, ni el teléfono ORIGINALES en clientes',
    (await total('clientes', 'cedula', A.originales.cedula)) === 0 && (await total('clientes', 'correo', A.originales.correo)) === 0 && (await total('clientes', 'telefono', A.originales.telefono)) === 0);

  const despues = { fin: await precioDe(sFin), can: await precioDe(sCan) };
  prueba('S1 · los servicios se conservan con precio, tipo, estado y fecha intactos', JSON.stringify(antes) === JSON.stringify(despues));
  const svc = await una('servicios', 'id', sFin, 'direccion_recogida, latitud_recogida, longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega, indicaciones_acceso');
  prueba('S1 · dirección, coordenadas e indicaciones quedan neutras', svc && svc.direccion_recogida === DIRECCION_NEUTRA && svc.direccion_entrega === DIRECCION_NEUTRA && svc.latitud_recogida === 0 && svc.longitud_recogida === 0 && svc.latitud_entrega === 0 && svc.longitud_entrega === 0 && svc.indicaciones_acceso === null);
  prueba('S1 · no queda la dirección original en ningún servicio de la persona', ((await admin.from('servicios').select('id').eq('direccion_recogida', DIRECCION).in('id', [sFin, sCan])).data ?? []).length === 0);

  const v1 = await una('vehiculos', 'id', V1.id);
  prueba('S1 · el vehículo CON servicios queda anonimizado (placa neutra, sin propietario, VIN, chasis ni motor; conserva marca y color)',
    v1 && /^X\d{6}$/.test(v1.placa) && v1.propietario_nombres === null && v1.cedula_propietario === null && v1.numero_motor === null && v1.chasis === null && v1.licencia_transito === null && v1.marca === 'RENAULT' && v1.color === 'BLANCO');
  prueba('S1 · el vehículo SIN servicios se borró', (await una('vehiculos', 'id', V2.id)) === null);
  A.originales.placaV1 = V1.placa;

  prueba('S1 · el mensaje de la persona queda neutro y el de la otra parte no cambia',
    (await una('mensajes', 'id', msgA, 'contenido'))?.contenido === MENSAJE_BORRADO && (await una('mensajes', 'id', msgC, 'contenido'))?.contenido === 'Ya voy para allá, llego en 10 minutos');
  const eA = await una('evidencias_lavado', 'id', evA, 'nota, archivo_url');
  const eC = await una('evidencias_lavado', 'id', evC, 'nota, archivo_url');
  prueba('S1 · la nota de la persona se borra, la de la otra parte y los archivos se conservan', eA?.nota === null && eA?.archivo_url === 'https://hu33.invalid/ev-a.jpg' && eC?.nota === 'Nota del conductor');
  const ins1 = await una('inspecciones', 'id', insp, 'correcciones_cliente, observaciones_conductor, reporte_ia');
  prueba('S1 · de la inspección se borra el texto del cliente; el del conductor, el reporte y las fotos se conservan', ins1?.correcciones_cliente === null && ins1?.observaciones_conductor === 'Observación del conductor C' && ins1?.reporte_ia?.rayones === 0 && (await total('inspeccion_fotos', 'inspeccion_id', insp)) === 1);
  const pc = await una('pqrs', 'id', pqCerrada, 'asunto, descripcion, respuesta_admin');
  prueba('S1 · la PQRS CERRADA se conserva con el texto neutralizado', pc?.asunto === TEXTO_NEUTRO && pc?.descripcion === TEXTO_NEUTRO && pc?.respuesta_admin === TEXTO_NEUTRO);
  const pa = await una('pqrs', 'id', pqAbierta, 'asunto, descripcion, usuario_id');
  prueba('S1 · la PQRS ABIERTA queda intacta (con su usuario_id huérfano)', pa?.asunto === 'Abierta intacta' && pa?.descripcion === 'Descripción abierta intacta' && pa?.usuario_id === A.id);
  prueba('S1 · el pago se conserva', (await una('pagos', 'id', pago, 'monto, referencia_pasarela'))?.referencia_pasarela === `REF-${CORRIDA}`);
  prueba('S1 · el GPS de los servicios del cliente se borró', (await total('ubicaciones_conductor', 'servicio_id', sFin)) === 0);
  prueba('S1 · las verificaciones faciales de la persona se borraron', (await total('verificaciones_rostro', 'user_id', A.id)) === 0);
  const aceptacionesRestantes = await total('aceptaciones_politica', 'user_id', A.id);
  nota(`INFO · aceptaciones de la persona tras eliminar: ${aceptacionesRestantes} (${aceptacionesRestantes === 0 ? 'se borraron con el usuario: opción A' : 'se conservan sin vínculo con Auth: opción B, migración 3'}). Cualquiera de las dos es válida; es decisión de legal.`);

  // S8 · triggers reales
  const historialDespues = await totalIn('historial_estados', 'servicio_id', [sFin, sCan]);
  prueba('S8 · anonimizar_cuenta no falla por los triggers reales ni crea filas en historial_estados', historialDespues === historialAntes, `antes ${historialAntes}, después ${historialDespues}`);

  const estado = await una('estado_cuenta', 'user_id', A.id, 'estado');
  prueba('S1 · queda la marca mínima de «eliminada» (solo UUID y fecha)', estado?.estado === 'eliminada');
  const { data: sol } = await admin.from('solicitudes_eliminacion').select('id, user_id').eq('user_id', A.id);
  prueba('S1 · ninguna solicitud conserva el UUID de la persona', (sol ?? []).length === 0);
  const { data: completadas } = await admin.from('solicitudes_eliminacion').select('id, estado, canal, rol, user_id, atendida_at').eq('tipo', 'eliminacion').eq('estado', 'completada').gte('atendida_at', INICIO);
  prueba('S1 · hay al menos una solicitud de eliminación completada, por la app, sin UUID', (completadas ?? []).some((x) => x.canal === 'app' && x.user_id === null));

  // S5 · tokens previos
  titulo('S5 · Tokens previos y credenciales de la cuenta eliminada');
  const me = await http_('GET', '/me', { token: A.token });
  prueba('S5 · el token anterior recibe 401 «Tu sesión expiró» en /me', me.status === 401 && me.body?.message === 'Tu sesión expiró. Inicia sesión de nuevo', `estado ${me.status}`);
  const srv = await http_('GET', '/servicios', { token: A.token });
  prueba('S5 · y también en /servicios', srv.status === 401);
  const login = await http_('POST', '/auth/login', { cuerpo: { email: A.email, password: PASSWORD } });
  prueba('S5 · iniciar sesión con el mismo correo falla con «Correo o contraseña incorrectos»', login.status === 401 && login.body?.message === 'Correo o contraseña incorrectos', `estado ${login.status}`);
  const { error: eSup } = await publico().auth.signInWithPassword({ email: A.email, password: PASSWORD });
  prueba('S5 · Supabase tampoco deja iniciar sesión', Boolean(eSup));
  const { error: eRef } = await publico().auth.refreshSession({ refresh_token: A.refreshToken });
  prueba('S5 · el refresh token ya no sirve', Boolean(eRef));

  // S6 · volver a registrarse
  titulo('S6 · Volver a registrarse con el mismo correo, cédula y placa');
  const reg = await http_('POST', '/auth/register', { cuerpo: { email: A.email, password: PASSWORD, rol: 'cliente', aceptaciones: ['terminos', 'privacidad'] } });
  prueba('S6 · el mismo correo se puede registrar de nuevo (201)', reg.status === 201, `estado ${reg.status}`);
  if (reg.status === 201) {
    const nuevoId = reg.body.user.id;
    // Se marca en seguida: sin la marca, la guardia no permitiría borrar esta cuenta al final.
    const { error: eMarca } = await admin.auth.admin.updateUserById(nuevoId, { app_metadata: { hu33_prueba: CORRIDA } });
    guardia.registrar(nuevoId);
    rastro.users.push({ id: nuevoId });
    if (eMarca) throw new Abortar(`No se pudo marcar la cuenta re-registrada (${nuevoId}); bórrala a mano: es de prueba (correo ${A.email}).`);
    prueba('S6 · es una cuenta NUEVA, con otro UUID (no recupera la anterior)', nuevoId !== A.id);
    try {
      const nuevoCliente = await ins('clientes', { user_id: nuevoId, nombre: 'PruebaHU33', apellido: 'Reregistro', cedula: A.originales.cedula, correo: A.originales.correo, telefono: A.originales.telefono });
      rastro.clientes.push(nuevoCliente);
      prueba('S6 · la misma cédula, el mismo correo y el mismo teléfono se pueden volver a usar en clientes', true);
      const vehNuevo = await ins('vehiculos', { cliente_id: nuevoCliente, placa: V1.placa });
      rastro.vehiculos.push(vehNuevo);
      prueba('S6 · la misma placa del vehículo anonimizado queda libre', true);
    } catch (e) {
      prueba('S6 · la misma cédula, correo, teléfono y placa quedan libres', false, e.message);
    }
  }
  nota('MANUAL · volver a entrar con Google y el mismo correo crea otra cuenta nueva: se comprueba en el celular (no se puede automatizar aquí).');
  return { A, C };
}

async function escenarioS2() {
  titulo('S2 · Bloqueos: servicio en curso, servicios solicitados, pago pendiente (y la PQRS abierta NO bloquea)');
  const B = await crearCuenta('B', { rol: 'cliente' });
  const C2 = await crearCuenta('C2', { rol: 'conductor' });
  const V = await sembrarVehiculo(B);
  const sA = await sembrarServicio(B, V.id, { estado: 'en_lavadero', conductor: C2 });
  const pq = await ins('pqrs', { usuario_id: B.id, tipo: 'reclamo', estado: 'abierto', asunto: 'Abierta de B', descripcion: 'No debe bloquear ni cambiar' });
  rastro.pqrs.push(pq);

  const intacta = async (detalle) => {
    const c = await una('clientes', 'id', B.clienteId, 'nombre, cedula');
    const e = await una('estado_cuenta', 'user_id', B.id, 'estado');
    return c?.nombre === 'PruebaHU33' && c?.cedula === B.originales.cedula && (await existeEnAuth(B.id)) && (e === null || e.estado === 'activa') ? true : detalle;
  };

  let r = await eliminarCuentaDePrueba(B);
  prueba('S2 · servicio en «en_lavadero» → 409 SERVICIO_EN_CURSO, con cuerpo exacto y sin cambios', esperarBloqueo(r, 'SERVICIO_EN_CURSO') && (await intacta(false)) === true, `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  await cambiarServicio(sA, { estado: 'vehiculo_entregado' });
  r = await eliminarCuentaDePrueba(B);
  prueba('S2 · «vehiculo_entregado» (espera pago y finalización) también es SERVICIO_EN_CURSO', esperarBloqueo(r, 'SERVICIO_EN_CURSO'));
  await cambiarServicio(sA, { estado: 'servicio_finalizado' });
  const sB = await sembrarServicio(B, V.id, { estado: 'solicitado' });
  r = await eliminarCuentaDePrueba(B);
  prueba('S2 · servicio «solicitado» → 409 SERVICIOS_SOLICITADOS (pide cancelarlo: HU29)', esperarBloqueo(r, 'SERVICIOS_SOLICITADOS') && r.body.message === 'Cancela tus servicios solicitados antes de continuar' && (await intacta(false)) === true);
  await cambiarServicio(sB, { estado: 'cancelado', cuenta: B });
  const pago = await ins('pagos', { servicio_id: sA, concepto: 'tarifa_desplazamiento', monto: 8000, estado: 'pendiente', pasarela: 'hu33', requiere_factura: false });
  rastro.pagos.push(pago);
  r = await eliminarCuentaDePrueba(B);
  prueba('S2 · pago «pendiente» del cliente → 409 PAGO_PENDIENTE', esperarBloqueo(r, 'PAGO_PENDIENTE') && (await intacta(false)) === true);
  const { data: rechazadas } = await admin.from('solicitudes_eliminacion').select('codigo_rechazo, user_id').eq('estado', 'rechazada').gte('atendida_at', INICIO);
  prueba('S2 · los rechazos quedan registrados con su código y sin UUID', ['SERVICIO_EN_CURSO', 'SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE'].every((c) => (rechazadas ?? []).some((x) => x.codigo_rechazo === c && x.user_id === null)));

  await admin.from('pagos').update({ estado: 'aprobado' }).eq('id', pago);
  r = await eliminarCuentaDePrueba(B);
  prueba('S2 · con todo cerrado, elimina (200) aunque tenga una PQRS ABIERTA', r.status === 200, `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  const abierta = await una('pqrs', 'id', pq, 'asunto, descripcion, usuario_id');
  prueba('S2 · la PQRS abierta quedó intacta, con su usuario_id huérfano', abierta?.asunto === 'Abierta de B' && abierta?.descripcion === 'No debe bloquear ni cambiar' && abierta?.usuario_id === B.id);
  return { B, C2 };
}

async function escenarioS3() {
  titulo('S3 · Cuentas sin perfil y sin rol (caso frecuente)');
  const F = await crearCuenta('F', { rol: 'cliente', perfil: 'ninguno' });
  let r = await eliminarCuentaDePrueba(F);
  prueba('S3 · cuenta con rol y SIN perfil: 200 y el usuario desaparece', r.status === 200 && !(await existeEnAuth(F.id)), `estado ${r.status}`);
  prueba('S3 · no queda ninguna fila de clientes ni conductores con ese user_id', (await total('clientes', 'user_id', F.id)) === 0 && (await total('conductores', 'user_id', F.id)) === 0);
  const G = await crearCuenta('G', { rol: null, perfil: 'ninguno' });
  r = await eliminarCuentaDePrueba(G);
  prueba('S3 · cuenta SIN ROL (token sin role): 200 y el usuario desaparece', r.status === 200 && !(await existeEnAuth(G.id)), `estado ${r.status}`);
  prueba('S3 · queda la marca de «eliminada» de ambas', (await una('estado_cuenta', 'user_id', F.id, 'estado'))?.estado === 'eliminada' && (await una('estado_cuenta', 'user_id', G.id, 'estado'))?.estado === 'eliminada');
}

async function escenarioS4() {
  titulo('S4 · Conductor: licencia, categorías, GPS y verificaciones (el pago pendiente NO lo bloquea)');
  const E = await crearCuenta('E', { rol: 'cliente' }); // el cliente de los servicios del conductor
  const D = await crearCuenta('D', { rol: 'conductor' });
  const VE = await sembrarVehiculo(E);
  const lic = await ins('licencias_conduccion', { conductor_id: D.conductorId, numero_licencia: D.originales.licencia, fecha_vencimiento: '2030-01-01', estado: 'pendiente', foto_frontal_url: 'https://hu33.invalid/lic-f.jpg' });
  await insSinId('licencia_categorias_autorizadas', { licencia_id: lic, categoria_id: categoriaLicenciaId });
  await insSinId('verificaciones_conductor', { conductor_id: D.conductorId, fuente: 'runt', resultado: 'aprobado', detalle: { prueba: true }, consultado_at: new Date().toISOString() });
  const sEnCurso = await sembrarServicio(E, VE.id, { estado: 'en_camino_recogida', conductor: D });
  const msgD = await ins('mensajes', { servicio_id: sEnCurso, remitente_id: D.id, contenido: `Mensaje del conductor ${D.originales.nombre}` });
  const msgE = await ins('mensajes', { servicio_id: sEnCurso, remitente_id: E.id, contenido: 'Mensaje del cliente E' });
  const evD = await ins('evidencias_lavado', { servicio_id: sEnCurso, tipo: 'foto', archivo_url: 'https://hu33.invalid/ev-d.jpg', nota: 'Nota del conductor D', publicado: false, subido_por: D.id });
  const insp = await ins('inspecciones', { servicio_id: sEnCurso, tipo: 'inicial', observaciones_conductor: 'Observación de D', correcciones_cliente: 'Corrección del cliente E' });
  await insSinId('ubicaciones_conductor', { servicio_id: sEnCurso, conductor_id: D.conductorId, latitud: 5.07, longitud: -75.51 });

  let r = await eliminarCuentaDePrueba(D);
  prueba('S4 · conductor con un servicio en curso → 409 SERVICIO_EN_CURSO', esperarBloqueo(r, 'SERVICIO_EN_CURSO') && (await existeEnAuth(D.id)), `estado ${r.status}`);

  await cambiarServicio(sEnCurso, { estado: 'servicio_finalizado' });
  const pago = await ins('pagos', { servicio_id: sEnCurso, concepto: 'servicio', monto: 50000, estado: 'pendiente', pasarela: 'hu33', requiere_factura: false });
  rastro.pagos.push(pago);
  const direccionE = (await una('servicios', 'id', sEnCurso, 'direccion_recogida')).direccion_recogida;

  r = await eliminarCuentaDePrueba(D);
  prueba('S4 · con el servicio terminado, el conductor elimina (200) aunque el pago del CLIENTE esté pendiente', r.status === 200, `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  prueba('S4 · el usuario de Auth ya no existe', !(await existeEnAuth(D.id)));

  const co = await una('conductores', 'id', D.conductorId);
  prueba('S4 · la fila de conductores queda anonimizada: cédula y licencia neutras y únicas, sin fotos y «inactivo»',
    co && co.nombre === 'Cuenta' && /^E-[0-9a-f]{12}$/.test(co.cedula) && /^E-[0-9a-f]{12}$/.test(co.licencia_conduccion) && co.vencimiento_licencia === null && co.foto_licencia_url === null && co.foto_cedula_url === null && co.reconocimiento_facial_url === null && co.rostro_verificado === false && co.estado_disponibilidad === 'inactivo',
    co ? `disponibilidad ${co.estado_disponibilidad}` : 'la fila no existe');
  prueba('S4 · no quedan la cédula ni la licencia ORIGINALES', (await total('conductores', 'cedula', D.originales.cedula)) === 0 && (await total('conductores', 'licencia_conduccion', D.originales.licencia)) === 0 && (await total('licencias_conduccion', 'numero_licencia', D.originales.licencia)) === 0);
  prueba('S4 · la licencia, sus categorías, las verificaciones y el GPS del conductor se borraron',
    (await total('licencias_conduccion', 'conductor_id', D.conductorId)) === 0 && (await total('licencia_categorias_autorizadas', 'licencia_id', lic)) === 0 && (await total('verificaciones_conductor', 'conductor_id', D.conductorId)) === 0 && (await total('ubicaciones_conductor', 'conductor_id', D.conductorId)) === 0);
  prueba('S4 · el servicio que atendió conserva los datos del CLIENTE intactos', (await una('servicios', 'id', sEnCurso, 'direccion_recogida')).direccion_recogida === direccionE && direccionE === DIRECCION);
  prueba('S4 · su mensaje queda neutro y el del cliente no cambia', (await una('mensajes', 'id', msgD, 'contenido'))?.contenido === MENSAJE_BORRADO && (await una('mensajes', 'id', msgE, 'contenido'))?.contenido === 'Mensaje del cliente E');
  prueba('S4 · su nota de evidencia se borra y su observación de inspección también (la corrección del cliente se conserva)',
    (await una('evidencias_lavado', 'id', evD, 'nota'))?.nota === null && (await una('inspecciones', 'id', insp, 'observaciones_conductor, correcciones_cliente'))?.observaciones_conductor === null && (await una('inspecciones', 'id', insp, 'correcciones_cliente'))?.correcciones_cliente === 'Corrección del cliente E');
  // Volver a registrar al conductor con la misma cédula y licencia.
  try {
    const nuevo = await crearCuenta('D2', { rol: 'conductor', perfil: 'ninguno' });
    const idNuevo = await ins('conductores', { user_id: nuevo.id, nombre: 'PruebaHU33', apellido: 'Reregistro', cedula: D.originales.cedula, licencia_conduccion: D.originales.licencia, estado_verificacion: 'pendiente', estado_disponibilidad: 'disponible' });
    rastro.conductores.push(idNuevo);
    await insSinId('licencias_conduccion', { conductor_id: idNuevo, numero_licencia: D.originales.licencia, fecha_vencimiento: '2030-01-01', estado: 'pendiente' });
    prueba('S4 · la misma cédula, licencia y número de licencia quedan libres para volver a registrarse', true);
  } catch (e) {
    prueba('S4 · la misma cédula, licencia y número de licencia quedan libres para volver a registrarse', false, e.message);
  }
}

async function escenarioS7() {
  titulo('S7 · Dos eliminaciones simultáneas de la misma cuenta');
  const H = await crearCuenta('H', { rol: 'cliente' });
  const V = await sembrarVehiculo(H);
  await sembrarServicio(H, V.id, { estado: 'cancelado' });
  const respuestas = await eliminarCuentaDePrueba(H, 2);
  const estados = respuestas.map((x) => x.status).sort();
  nota(`INFO · respuestas de las dos llamadas simultáneas: ${estados.join(', ')}`);
  prueba('S7 · al menos una responde 200 y ninguna es un error de servidor sin reintento posible', respuestas.some((x) => x.status === 200) && respuestas.every((x) => [200, 401, 409].includes(x.status) || x.body?.code === 'ELIMINACION_FALLIDA'));
  prueba('S7 · el resultado final es el mismo: sin usuario, perfil anonimizado y marca de «eliminada»', !(await existeEnAuth(H.id)) && (await una('clientes', 'id', H.clienteId, 'nombre'))?.nombre === 'Cuenta' && (await una('estado_cuenta', 'user_id', H.id, 'estado'))?.estado === 'eliminada');
  if (!respuestas.every((x) => x.status === 200 || x.status === 401 || x.status === 409) && (await existeEnAuth(H.id))) {
    const otra = await eliminarCuentaDePrueba(H).catch(() => null);
    nota(`INFO · una de las llamadas dejó un error reintentable; el reintento respondió ${otra?.status ?? 'sin respuesta (la cuenta ya no existe)'}`);
  }
}

async function escenarioS7b() {
  titulo('S7b · Bloqueo tardío: la cuenta no queda atrapada en «eliminando»');
  const I = await crearCuenta('I', { rol: 'cliente' });
  const V = await sembrarVehiculo(I);
  // La cuenta de prueba queda «eliminando» (estado fijado por el propio script, sobre su propia cuenta) y aparece un servicio
  // solicitado directamente en la base: lo que haría una petición en vuelo que pasó el guard antes.
  await guardia.cuentaDePrueba(I.id);
  await aceptarPoliticas(I);
  const { error } = await admin.from('estado_cuenta').insert({ user_id: I.id, estado: 'eliminando' });
  if (error) throw new Error(`No se pudo fijar «eliminando»: ${error.code}`);
  await sembrarServicio(I, V.id, { estado: 'solicitado' });
  const r = await eliminarCuentaDePrueba(I);
  prueba('S7b · reintentar DELETE /cuenta → 409 SERVICIOS_SOLICITADOS', esperarBloqueo(r, 'SERVICIOS_SOLICITADOS'), `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  const estado = await una('estado_cuenta', 'user_id', I.id, 'estado');
  prueba('S7b · la cuenta vuelve a «activa» (no queda atrapada)', estado?.estado === 'activa', `estado ${estado?.estado}`);
  const cli = await una('clientes', 'id', I.clienteId, 'nombre, cedula');
  prueba('S7b · no se anonimizó nada (nombre y cédula intactos) y el usuario de Auth sigue', cli?.nombre === 'PruebaHU33' && cli?.cedula === I.originales.cedula && (await existeEnAuth(I.id)));
  const { data: rech } = await admin.from('solicitudes_eliminacion').select('id, codigo_rechazo, user_id').eq('estado', 'rechazada').eq('codigo_rechazo', 'SERVICIOS_SOLICITADOS').gte('atendida_at', INICIO);
  prueba('S7b · la solicitud queda «rechazada» con su código y sin UUID', (rech ?? []).some((x) => x.user_id === null));
  // Con la cuenta normal otra vez, /me responde con su estado y la persona puede seguir.
  const me = await http_('GET', '/me', { token: I.token });
  prueba('S7b · /me responde 200 con estadoCuenta «activa»', me.status === 200 && me.body?.estadoCuenta === 'activa', `estado ${me.status}`);
}

async function escenarioS12() {
  titulo('S12 · Las tablas nuevas y las funciones no se pueden usar con el token de una persona');
  const J = await crearCuenta('J', { rol: 'cliente' });
  const propio = J.cliente;
  const anonimo = publico();
  for (const [nombre, cliente] of [['una persona', propio], ['un anónimo', anonimo]]) {
    const sol = await cliente.from('solicitudes_eliminacion').select('*');
    prueba(`S12 · ${nombre} NO ve filas de solicitudes_eliminacion`, (sol.data ?? []).length === 0, sol.error ? `error ${sol.error.code}` : '0 filas');
    const est = await cliente.from('estado_cuenta').select('*');
    prueba(`S12 · ${nombre} NO ve filas de estado_cuenta`, (est.data ?? []).length === 0, est.error ? `error ${est.error.code}` : '0 filas');
    const insSol = await cliente.from('solicitudes_eliminacion').insert({ tipo: 'eliminacion', canal: 'app', estado: 'completada' });
    prueba(`S12 · ${nombre} NO puede escribir en solicitudes_eliminacion`, Boolean(insSol.error));
    const insEst = await cliente.from('estado_cuenta').insert({ user_id: J.id, estado: 'eliminada' });
    prueba(`S12 · ${nombre} NO puede escribir en estado_cuenta`, Boolean(insEst.error));
    const rpc = await cliente.rpc('anonimizar_cuenta', { p_user_id: J.id, p_solicitud_id: randomUUID() });
    prueba(`S12 · ${nombre} NO puede ejecutar anonimizar_cuenta (solo service_role)`, Boolean(rpc.error), rpc.error ? `error ${rpc.error.code}` : 'se ejecutó');
    const rpc2 = await cliente.rpc('bloqueo_cuenta', { p_user_id: J.id });
    prueba(`S12 · ${nombre} NO puede ejecutar bloqueo_cuenta`, Boolean(rpc2.error));
  }
  prueba('S12 · después de todos esos intentos, la cuenta J sigue intacta', (await una('clientes', 'id', J.clienteId, 'nombre'))?.nombre === 'PruebaHU33' && (await existeEnAuth(J.id)) && (await una('estado_cuenta', 'user_id', J.id, 'estado')) === null);

  // Lectura del administrador (RLS): solo si se puede sembrar una fila en administradores.
  const K = await crearCuenta('K', { rol: 'cliente', perfil: 'ninguno' });
  const eAdmin = await sembrarAdministrador(K);
  if (eAdmin) {
    saltada('S12 · un administrador SÍ lee solicitudes_eliminacion (RLS)', `no se pudo sembrar una fila en administradores (${eAdmin.code}); dime qué columnas obliga a llenar`);
  } else {
    rastro.admins.push(K.id);
    const { data: sesion } = await publico().auth.signInWithPassword({ email: K.email, password: PASSWORD });
    const comoAdmin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN, global: { headers: { Authorization: `Bearer ${sesion.session.access_token}` } } });
    const sol = await comoAdmin.from('solicitudes_eliminacion').select('id, user_id').limit(5);
    prueba('S12 · un administrador SÍ lee solicitudes_eliminacion', !sol.error && (sol.data ?? []).length > 0, sol.error ? `error ${sol.error.code}` : `${sol.data.length} filas`);
    prueba('S12 · pero el administrador tampoco ve estado_cuenta ni puede escribir', ((await comoAdmin.from('estado_cuenta').select('*')).data ?? []).length === 0 && Boolean((await comoAdmin.from('solicitudes_eliminacion').insert({ tipo: 'eliminacion', canal: 'app', estado: 'completada' })).error));
  }
}

// ------------------------------------------------------------------ S9 y S10 · entrega 2: revocar y reactivar
async function cuentaVerificada(etiqueta) {
  const c = await crearCuenta(etiqueta, { rol: 'cliente' });
  await aceptarPoliticas(c);
  const version = await aceptarBiometria(c);
  await insSinId('verificaciones_rostro', { user_id: c.id, intento: 1, coincidencia: 99, prueba_vida: true, resultado: 'aprobado', foto_path: 'hu33/prueba.jpg' });
  return { c, version };
}
const estadoDe = async (id) => una('estado_cuenta', 'user_id', id, 'estado, biometria_revocada_at, biometria_reaceptada_at, biometria_reaceptada_version');
// Lo que haría /didit/verify-status al aprobar una verificación: la propia cuenta de prueba, con la llave de servicio.
async function simularVerificacion(cuenta) {
  await guardia.cuentaDePrueba(cuenta.id);
  const { error } = await admin.from('clientes').update({ rostro_verificado: true, rostro_verificado_at: new Date().toISOString() }).eq('id', cuenta.clienteId);
  if (error) throw new Error(`No se pudo simular la verificación: ${error.code}`);
}

async function escenarioS9() {
  titulo('S9 · Revocar la autorización biométrica → cuenta desactivada → reaceptar → verificar → reactivar');
  const { c: R, version } = await cuentaVerificada('R');
  if (!version) {
    saltada('S9 · revocar y reactivar', 'no hay una versión activa del documento «biometria» en documentos_legales');
    return;
  }
  const T = R.token;

  // — Revocar.
  let r = await http_('POST', '/cuenta/biometria/revocar', { token: T });
  prueba('S9 · revocar responde 200 { estado: desactivada, diditPendiente: false }', r.status === 200 && r.body?.estado === 'desactivada' && r.body?.diditPendiente === false, `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  const cli = await una('clientes', 'id', R.clienteId, 'rostro_verificado, rostro_verificado_at, foto_cedula_url, reconocimiento_facial_url, nombre');
  prueba('S9 · los biométricos se borraron (rostro sin verificar, sin fotos, sin verificaciones faciales) y el perfil sigue (no se elimina)',
    cli?.rostro_verificado === false && cli?.rostro_verificado_at === null && cli?.foto_cedula_url === null && cli?.reconocimiento_facial_url === null && cli?.nombre === 'PruebaHU33' && (await total('verificaciones_rostro', 'user_id', R.id)) === 0);
  const est = await estadoDe(R.id);
  prueba('S9 · la cuenta queda «desactivada» con la fecha de la revocación', est?.estado === 'desactivada' && Boolean(est?.biometria_revocada_at) && est?.biometria_reaceptada_at === null);
  const { data: sol } = await admin.from('solicitudes_eliminacion').select('tipo, estado, canal, user_id').eq('user_id', R.id).eq('tipo', 'revocacion');
  prueba('S9 · queda registrada la solicitud de revocación (completada, por la app)', (sol ?? []).length === 1 && sol[0].estado === 'completada' && sol[0].canal === 'app');
  prueba('S9 · la aceptación de la autorización biométrica (evidencia) NO se modificó', (await total('aceptaciones_politica', 'user_id', R.id)) === 3);

  // — Desactivada: qué se puede y qué no.
  r = await http_('GET', '/me', { token: T });
  prueba('S9 · /me responde 200 con estadoCuenta «desactivada»', r.status === 200 && r.body?.estadoCuenta === 'desactivada', `estado ${r.status}`);
  for (const [metodo, ruta] of [['GET', '/servicios'], ['POST', '/servicios'], ['POST', '/didit/licencia/session']]) {
    r = await http_(metodo, ruta, { token: T, cuerpo: metodo === 'POST' ? {} : undefined });
    prueba(`S9 · ${metodo} ${ruta} con la cuenta desactivada → 403 CUENTA_DESACTIVADA`, r.status === 403 && r.body?.code === 'CUENTA_DESACTIVADA', `estado ${r.status}, code ${r.body?.code}`);
  }
  r = await http_('POST', '/didit/session', { token: T });
  prueba('S9 · verificar identidad ANTES de aceptar de nuevo → 403 REACEPTACION_BIOMETRICA_PENDIENTE', r.status === 403 && r.body?.code === 'REACEPTACION_BIOMETRICA_PENDIENTE', `estado ${r.status}, code ${r.body?.code}`);
  r = await http_('GET', '/aceptaciones/estado?tipo=biometria', { token: T });
  prueba('S9 · pero sí puede leer sus aceptaciones (las necesita para reactivarse)', r.status === 200);
  r = await http_('POST', '/cuenta/reactivar', { token: T });
  prueba('S9 · reactivar sin haber aceptado de nuevo → 403 REACEPTACION_BIOMETRICA_PENDIENTE', r.status === 403 && r.body?.code === 'REACEPTACION_BIOMETRICA_PENDIENTE');

  // — Reaceptar.
  r = await http_('POST', '/cuenta/biometria/reaceptar', { token: T, cuerpo: { version: '0.0.1' } });
  prueba('S9 · reaceptar una versión que ya no es la vigente → 409 VERSION_NO_VIGENTE y no se registra nada', r.status === 409 && r.body?.code === 'VERSION_NO_VIGENTE' && (await estadoDe(R.id))?.biometria_reaceptada_at === null);
  r = await http_('POST', '/cuenta/biometria/reaceptar', { token: T, cuerpo: { version } });
  prueba('S9 · reaceptar la versión vigente → 200', r.status === 200 && r.body?.ok === true, `estado ${r.status}`);
  const tras = await estadoDe(R.id);
  prueba('S9 · queda la fecha y la versión de la nueva aceptación', Boolean(tras?.biometria_reaceptada_at) && tras?.biometria_reaceptada_version === version);
  const { data: reac } = await admin.from('solicitudes_eliminacion').select('estado, version_documento').eq('user_id', R.id).eq('tipo', 'reactivacion');
  prueba('S9 · queda la solicitud de reactivación (en proceso) con la versión como evidencia', (reac ?? []).length === 1 && reac[0].estado === 'en_proceso' && reac[0].version_documento === version);
  prueba('S9 · aceptaciones_politica sigue SIN duplicar la misma versión (no se modificó la tabla de evidencia)', (await total('aceptaciones_politica', 'user_id', R.id)) === 3);

  // — Reactivar sin verificación posterior, y con ella.
  r = await http_('POST', '/cuenta/reactivar', { token: T });
  prueba('S9 · reactivar sin una verificación posterior a la aceptación → 409 REACTIVACION_INCOMPLETA', r.status === 409 && r.body?.code === 'REACTIVACION_INCOMPLETA' && (await estadoDe(R.id))?.estado === 'desactivada');
  await simularVerificacion(R);
  r = await http_('POST', '/cuenta/reactivar', { token: T });
  prueba('S9 · con la verificación posterior → 200 { estado: activa }', r.status === 200 && r.body?.estado === 'activa', `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  prueba('S9 · la cuenta vuelve a «activa» y la solicitud de reactivación queda completada', (await estadoDe(R.id))?.estado === 'activa' && ((await admin.from('solicitudes_eliminacion').select('estado').eq('user_id', R.id).eq('tipo', 'reactivacion')).data ?? [])[0]?.estado === 'completada');
  r = await http_('GET', '/me', { token: T });
  prueba('S9 · /me vuelve a decir «activa» y /servicios responde otra vez', r.status === 200 && r.body?.estadoCuenta === 'activa' && (await http_('GET', '/servicios', { token: T })).status === 200);

  // — Una verificación ANTERIOR a la nueva aceptación no cuenta.
  const { c: R2, version: v2 } = await cuentaVerificada('R2');
  await http_('POST', '/cuenta/biometria/revocar', { token: R2.token });
  await simularVerificacion(R2);
  await new Promise((ok) => setTimeout(ok, 1100));
  await http_('POST', '/cuenta/biometria/reaceptar', { token: R2.token, cuerpo: { version: v2 } });
  r = await http_('POST', '/cuenta/reactivar', { token: R2.token });
  prueba('S9 · una verificación hecha ANTES de aceptar de nuevo no basta: 409 REACTIVACION_INCOMPLETA', r.status === 409 && r.body?.code === 'REACTIVACION_INCOMPLETA');

  // — Repetir la revocación no cambia nada; los bloqueos son los de la eliminación (sin la PQRS).
  const { c: U } = await cuentaVerificada('U');
  const VU = await sembrarVehiculo(U);
  const sU = await sembrarServicio(U, VU.id, { estado: 'solicitado' });
  const pq = await ins('pqrs', { usuario_id: U.id, tipo: 'peticion', estado: 'abierto', asunto: 'Abierta de U', descripcion: 'No bloquea la revocación' });
  rastro.pqrs.push(pq);
  r = await http_('POST', '/cuenta/biometria/revocar', { token: U.token });
  prueba('S9 · con un servicio «solicitado», revocar → 409 SERVICIOS_SOLICITADOS y la cuenta sigue activa', r.status === 409 && r.body?.code === 'SERVICIOS_SOLICITADOS' && (await estadoDe(U.id)) === null);
  await cambiarServicio(sU, { estado: 'servicio_finalizado' });
  const pago = await ins('pagos', { servicio_id: sU, concepto: 'servicio', monto: 50000, estado: 'pendiente', pasarela: 'hu33', requiere_factura: false });
  rastro.pagos.push(pago);
  r = await http_('POST', '/cuenta/biometria/revocar', { token: U.token });
  prueba('S9 · con un pago pendiente, revocar → 409 PAGO_PENDIENTE', r.status === 409 && r.body?.code === 'PAGO_PENDIENTE');
  await admin.from('pagos').update({ estado: 'aprobado' }).eq('id', pago);
  r = await http_('POST', '/cuenta/biometria/revocar', { token: U.token });
  prueba('S9 · con todo cerrado y una PQRS ABIERTA, revocar funciona (200): la PQRS no bloquea', r.status === 200 && r.body?.estado === 'desactivada');
  r = await http_('POST', '/cuenta/biometria/revocar', { token: U.token });
  prueba('S9 · revocar otra vez con la cuenta ya desactivada es rechazado por el guard (403 CUENTA_DESACTIVADA), sin cambiar nada', r.status === 403 && r.body?.code === 'CUENTA_DESACTIVADA');
  const pqU = await una('pqrs', 'id', pq, 'descripcion');
  prueba('S9 · la PQRS abierta queda intacta', pqU?.descripcion === 'No bloquea la revocación');
}

async function escenarioS10() {
  titulo('S10 · Una cuenta desactivada puede eliminarse');
  const { c: D10 } = await cuentaVerificada('D10');
  let r = await http_('POST', '/cuenta/biometria/revocar', { token: D10.token });
  prueba('S10 · se revoca primero (200)', r.status === 200);
  r = await eliminarCuentaDePrueba(D10);
  prueba('S10 · desactivada, DELETE /cuenta responde 200', r.status === 200 && r.body?.estado === 'completada', `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  prueba('S10 · el usuario de Auth desaparece y el perfil queda anonimizado', !(await existeEnAuth(D10.id)) && (await una('clientes', 'id', D10.clienteId, 'nombre'))?.nombre === 'Cuenta');
  const { data: solicitudes } = await admin.from('solicitudes_eliminacion').select('id').eq('user_id', D10.id);
  prueba('S10 · las solicitudes de revocación de esa persona pierden el UUID (ninguna lo conserva)', (solicitudes ?? []).length === 0);
  prueba('S10 · queda la marca de «eliminada»', (await estadoDe(D10.id))?.estado === 'eliminada');
}

// --------------------------------------------------------------------------------------- S11 · Didit (modo simulado)
async function escenarioDidit() {
  titulo('S11 · Borrado en Didit (servidor Didit falso en el puerto ' + PUERTO_DIDIT_FALSO + ')');
  await iniciarDiditFalso();
  const sesionDe = (sufijo) => `hu33-${CORRIDA}-${sufijo}`;
  const cuentaConSesiones = async (etiqueta, sesiones) => {
    const X = await crearCuenta(etiqueta, { rol: 'cliente' });
    for (const [i, sesion] of sesiones.entries()) {
      await insSinId('verificaciones_rostro', { user_id: X.id, intento: i + 1, resultado: 'aprobado', foto_path: 'hu33/p.jpg', didit_session_id: sesion });
    }
    return X;
  };
  const solicitudCon = async (sesion) => {
    const { data } = await admin.from('solicitudes_eliminacion').select('*').or(`didit_sesiones_pendientes.cs.{${sesion}},didit_sesiones_confirmadas.cs.{${sesion}}`).limit(1);
    return data?.[0] ?? null;
  };

  // Canario: comprueba que el backend usa el Didit FALSO (si no, esta prueba mandaría ids de prueba al Didit real).
  const canario = sesionDe('canario');
  const X0 = await cuentaConSesiones('X0', [canario]);
  await eliminarCuentaDePrueba(X0);
  if (!diditFalso.recibidas.some((x) => x.sesion === canario)) {
    throw new Abortar('El backend NO está usando el Didit falso: arráncalo con DIDIT_API_URL=http://localhost:' + PUERTO_DIDIT_FALSO + ' (el id canario pudo llegar una vez al Didit real, que responde 404: es inofensivo).');
  }
  prueba('S11 · el backend de prueba usa el Didit falso (canario recibido)', true);

  const [s1, s2] = [sesionDe('a1'), sesionDe('a2')];
  diditFalso.comportamiento.set(s1, [200]);
  diditFalso.comportamiento.set(s2, [404]);
  const X1 = await cuentaConSesiones('X1', [s1, s2]);
  let r = await eliminarCuentaDePrueba(X1);
  let sol = await solicitudCon(s1);
  prueba('S11 · Didit responde 200 y 404 (404 = ya borrada): la eliminación termina con diditPendiente = false', r.status === 200 && r.body?.diditPendiente === false && sol?.didit_pendiente === false && (sol?.didit_sesiones_pendientes ?? []).length === 0 && sol?.didit_sesiones_confirmadas?.includes(s1) && sol?.didit_sesiones_confirmadas?.includes(s2), `estado ${r.status}, pendiente ${sol?.didit_pendiente}`);

  const [s3, s4] = [sesionDe('b1'), sesionDe('b2')];
  diditFalso.comportamiento.set(s3, [500]);
  diditFalso.comportamiento.set(s4, [200]);
  const X2 = await cuentaConSesiones('X2', [s3, s4]);
  r = await eliminarCuentaDePrueba(X2);
  sol = await solicitudCon(s3);
  prueba('S11 · Didit responde 500: la eliminación NO se bloquea (200) y avisa diditPendiente = true', r.status === 200 && r.body?.diditPendiente === true, `estado ${r.status}, cuerpo ${JSON.stringify(r.body)}`);
  prueba('S11 · la solicitud queda completada con didit_pendiente, la sesión que falló pendiente y la otra confirmada', sol?.estado === 'completada' && sol?.didit_pendiente === true && sol?.didit_sesiones_pendientes?.includes(s3) && sol?.didit_sesiones_confirmadas?.includes(s4) && sol?.didit_intentos >= 1 && typeof sol?.didit_ultimo_error === 'string', `intentos ${sol?.didit_intentos}, error ${sol?.didit_ultimo_error}`);
  prueba('S11 · la cuenta se eliminó igual (Auth y perfil)', !(await existeEnAuth(X2.id)) && (await una('clientes', 'id', X2.clienteId, 'nombre'))?.nombre === 'Cuenta');
  prueba('S11 · el registro de Didit en la solicitud no lleva datos personales', JSON.stringify(sol).indexOf(X2.email) === -1 && sol?.user_id === null);

  // El reintento programado solo corre al arrancar el backend y a las 3:30 a. m.: se comprueba reiniciándolo.
  diditFalso.comportamiento.set(s3, [200]);
  if (process.stdin.isTTY) {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    console.log('\nPara comprobar el REINTENTO programado: reinicia ahora el backend de prueba (el Didit falso ya responde 200 a esa sesión).');
    await rl.question('Cuando haya arrancado, presiona Enter (o Enter ya para saltarlo)… ');
    rl.close();
    let resuelta = false;
    for (let i = 0; i < 15 && !resuelta; i++) {
      await new Promise((ok) => setTimeout(ok, 1000));
      const s = await solicitudCon(s3);
      resuelta = s?.didit_pendiente === false && (s?.didit_sesiones_pendientes ?? []).length === 0;
    }
    if (resuelta) prueba('S11 · tras reiniciar, el reintento confirma el borrado: didit_pendiente = false', true);
    else saltada('S11 · el reintento programado confirma el borrado', 'no se vio el cambio en 15 s (¿se reinició el backend de prueba?)');
  } else {
    saltada('S11 · el reintento programado confirma el borrado', 'requiere reiniciar el backend a mano (terminal no interactiva)');
  }
}

// --------------------------------------------------------------------------------------------------- principal
async function confirmar() {
  if (!process.stdin.isTTY && !CONFIRMADO) {
    console.log('Esta prueba escribe en la base compartida y pide confirmación en una terminal interactiva: no se hizo nada.');
    return false;
  }
  const host = new URL(process.env.SUPABASE_URL).host;
  console.log(`\nVa a correr test:hu33 (${DIDIT_SIMULADO ? 'modo Didit simulado' : 'modo por defecto'}).`);
  console.log(`   Backend:   ${API}`);
  console.log(`   Base:      ${host} (COMPARTIDA con todo el equipo)`);
  console.log('   Crea cuentas temporales (hu33-' + CORRIDA + '-N@example.com) con datos de prueba en varias tablas, elimina esas cuentas con DELETE /cuenta y borra todo al final.');
  console.log('   NUNCA toca una cuenta que no haya creado esta corrida. Deja unas pocas solicitudes de eliminación sin datos personales.');
  if (CONFIRMADO) {
    console.log('   Confirmación dada con --confirmo (la persona responsable la dio por escrito antes de lanzar el script).');
    return true;
  }
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const respuesta = await rl.question('Escribe SI para continuar: ');
  rl.close();
  if (respuesta.trim() !== 'SI') return false;
  return true;
}

let abortado = false;
try {
  if (!(await confirmar())) process.exit(0);

  titulo('Comprobaciones previas (no escriben nada)');
  const legal = await http_('GET', '/legal').catch(() => null);
  if (!legal || legal.status !== 200) throw new Abortar(`El backend no responde en ${API} (GET /legal). Arráncalo y repite.`);
  const sinToken = await llamarEliminar(undefined);
  if (sinToken.status !== 401) throw new Abortar(`DELETE /cuenta sin sesión respondió ${sinToken.status} en vez de 401: el backend no tiene la HU33 compilada.`);
  const { data: fkPendientes, error: eFk } = await admin.rpc('fk_que_bloquean_auth');
  if (eFk) throw new Abortar(`No se pudo ejecutar fk_que_bloquean_auth (${eFk.code}): ¿está la migración 1?`);
  if (Array.isArray(fkPendientes) && fkPendientes.length > 0) throw new Abortar(`Quedan claves foráneas hacia auth.users (${fkPendientes.join(', ')}): falta la migración 2.`);
  const { error: eEstado } = await admin.from('estado_cuenta').select('user_id', { head: true, count: 'exact' });
  if (eEstado) throw new Abortar(`No se puede leer estado_cuenta (${eEstado.code}).`);
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new Abortar('No hay ningún tipo de lavado activo para sembrar servicios.');
  tipoLavadoId = tipo.id;
  const { data: cat } = await admin.from('categorias_licencia').select('id').limit(1).single();
  categoriaLicenciaId = cat?.id ?? null;
  prueba('Comprobaciones previas: backend con la HU33, migraciones 1 y 2 ejecutadas, datos base disponibles', true);

  const restosPrevios = await barrerRestosPropios();
  if (restosPrevios > 0) nota(`Se borraron ${restosPrevios} cuentas de prueba (y sus filas) de una corrida anterior caída.`);

  if (DIDIT_SIMULADO) {
    await escenarioDidit();
  } else {
    await escenarioS1();
    await escenarioS2();
    await escenarioS3();
    await escenarioS4();
    await escenarioS7();
    await escenarioS7b();
    await escenarioS12();
    await escenarioS9();
    await escenarioS10();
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
  await pararDiditFalso();
  titulo('Limpieza');
  const { sinBorrar } = await limpiar().catch((e) => ({ sinBorrar: [`error de limpieza: ${e.message}`] }));
  if (restos) {
    console.log(`Quedó sin limpiar → ${Object.entries(restos).map(([k, v]) => `${k} ${v}`).join(', ')}`);
    prueba('limpieza completa: no queda ninguna fila ni cuenta temporal (todo en 0)', Object.values(restos).every((n) => n === 0) && sinBorrar.length === 0);
  }
  if (sinBorrar.length > 0) console.log(`⚠ Cuentas que la guardia NO dejó borrar (revisar a mano): ${sinBorrar.join('; ')}`);
  const { count: solicitudesDePrueba } = await admin.from('solicitudes_eliminacion').select('*', { count: 'exact', head: true }).gte('solicitada_at', INICIO);
  nota(`INFO · solicitudes_eliminacion creadas desde el inicio de esta corrida: ${solicitudesDePrueba ?? '?'} (sin datos personales; no se borran porque no se pueden atribuir con certeza a las cuentas de prueba).`);
  nota('LIMITACIÓN · la eliminación no borra archivos de Storage: el bucket «identidad» está vacío por diseño (las fotos viven en Didit), así que no hay nada que verificar ahí.');
}
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${fallos === 0 && !abortado ? 'PASS' : 'FAIL'}: ${resultados.length - fallos}/${resultados.length} comprobaciones correctas${saltadas ? `, ${saltadas} saltadas (no cuentan como aprobadas)` : ''}${abortado ? ', corrida ABORTADA' : ''}`);
process.exit(fallos || abortado ? 1 : 0);
