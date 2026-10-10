// HU29: prueba de punta a punta, por HTTP contra el backend y contra la base, de la cotización y la cancelación del cliente
// (GET /servicios/:id/cancelacion, POST /servicios/:id/cancelar y las funciones cotizar_cancelacion_servicio y
// cancelar_servicio_cliente), de su historial y del cierre de la RPC vieja.
//
// Uso (desde backend/, con un backend de PRUEBA arriba, de preferencia en el puerto 3100 y sin tocar el 3000):
//   HU29_API_URL=http://localhost:3100 npm run test:hu29 -- --confirmo                    → sección por defecto (--e1)
//   HU29_API_URL=http://localhost:3100 npm run test:hu29 -- --despues-de-m3 --confirmo    → después de ejecutar M3 (RPC vieja cerrada)
//   HU29_API_URL=http://localhost:3100 npm run test:hu29 -- --conductor --confirmo         → el panel del conductor (Realtime con token real) y el GPS
//   HU29_API_URL=http://localhost:3100 npm run test:hu29 -- --manual --confirmo            → prueba en el celular (terminal interactiva)
//   npm run test:hu29 -- --limpiar --confirmo   → borra lo que una corrida anterior (que murió sin limpiar) dejó sembrado
//   npm run test:hu29 -- --prueba-en-seco       → NO crea ni borra nada: valida las variables de entorno, las tablas y columnas del
//                                                 sembrado y que las funciones nuevas existan. Córrelo antes de la primera corrida real.
//
// Requisitos: migraciones M1 y M2 ejecutadas y verificadas y el backend de la HU29 desplegado. `--despues-de-m3` exige además M3.
//
// SEGURIDAD (ver hu29-seguridad.mjs y su prueba):
//  - Solo conoce las cuentas que ÉL crea (correo hu29-<corrida>-<n>@example.com, app_metadata.hu29_prueba = <corrida>, contraseña
//    aleatoria). No recibe correos, ids ni tokens de fuera: los únicos argumentos permitidos son los de arriba.
//  - REGISTRO persistente en el directorio temporal: anota el correo ANTES de crear la cuenta. Si una corrida muere sin pasar por
//    el finally (kill, corte de red), la siguiente (o --limpiar) barre sus huérfanos solo si prefijo + dominio + marca + registro coinciden.
//  - El administrador desechable (tiene poder real en la base) se crea justo antes de la sección que lo usa y se borra apenas
//    termina esa sección (conAdmin). Al final imprime «admins desechables restantes: N» y falla si N > 0.
//  - Solo en --manual se imprimen credenciales, y solo las del cliente. Las del conductor y las del admin no se imprimen nunca;
//    las contraseñas son aleatorias, viven en memoria y no se escriben en archivos ni en logs.
//  - NUNCA escribe en parametros_cancelacion: service_role solo tiene SELECT sobre esa tabla y no se amplía ese permiso por una
//    prueba. El 409 por cambio de MONTO se prueba por SQL (M2-prueba-bordes.sql, escenarios C06 y C07).
//  - No crea filas en `pagos`: la HU29 no cobra; comprueba que siga sin haberlas.
//
// ESCRIBE en la base compartida (cuentas, perfiles, servicios de prueba que luego borra): lo ejecuta Sofía, con su confirmación
// (--confirmo cuando la dio por escrito, o escribir SI en una terminal). Si el backend no responde o falta una migración, aborta sin tocar nada.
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
} from './hu29-seguridad.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');

const MODOS = ['--e1', '--despues-de-m3', '--conductor', '--manual', '--limpiar', '--prueba-en-seco'];
const argumentos = process.argv.slice(2);
const CONFIRMADO = argumentos.includes('--confirmo');
const modos = argumentos.filter((a) => MODOS.includes(a));
const desconocidos = argumentos.filter((a) => a !== '--confirmo' && !MODOS.includes(a));
if (desconocidos.length > 0 || modos.length > 1) {
  console.error('Argumento no permitido. Solo se admiten --confirmo y UNO de: ' + MODOS.join(', ') + '. El script no recibe correos, ids ni tokens.');
  process.exit(2);
}
const MODO = modos[0] ?? '--e1';
const MANUAL = MODO === '--manual';
const SECO = MODO === '--prueba-en-seco';
const API = (process.env.HU29_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const guardia = crearGuardia({ admin, corrida: CORRIDA });
const RUTA_REGISTRO = join(tmpdir(), 'flashwash-hu29-registro.jsonl');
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
const nuevaLicencia = () => `HU29L${CORRIDA}${randomInt(1_000_000)}`;
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const DIRECCION = `Calle HU29 ${CORRIDA} # 1-23 (prueba)`;
const MOTIVO = 'Cancelación de prueba de test:hu29';

// Lo que crea el script, para limpiarlo y contarlo.
const rastro = { users: [], clientes: [], conductores: [], vehiculos: [], servicios: [] };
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
  // Primero los administradores: son lo único de estas cuentas con poder real.
  await borrar('administradores', 'user_id', c.users ?? []);
  // Posiciones GPS que el endpoint guardó para los conductores de prueba (--conductor): solo por sus ids.
  await borrar('ubicaciones_conductor', 'servicio_id', [...servicios]);
  await borrar('ubicaciones_conductor', 'conductor_id', c.conductores ?? []);
  await borrar('servicios', 'id', [...servicios]); // el historial cae en cascada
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
    ubicaciones: await cuenta('ubicaciones_conductor', 'conductor_id', conjunto.conductores),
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
    nombre: 'PruebaHU29',
    apellido: `Apellido${contadorCuentas}`,
    cedula: nuevaCedula(),
    fecha_nacimiento: '10-MAY-1995',
    fecha_expedicion: '02-DIC-2015',
    lugar_expedicion: 'BOGOTA D.C.',
    tipo_sangre: 'O+',
    sexo: 'F',
    foto_perfil_url: 'https://hu29.invalid/perfil.jpg',
    foto_cedula_url: 'https://hu29.invalid/cedula.jpg',
    reconocimiento_facial_url: 'https://hu29.invalid/rostro.jpg',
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
      foto_licencia_url: 'https://hu29.invalid/licencia.jpg',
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
    propietario_nombres: 'PROPIETARIO HU29',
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
    fila[m[1]] = /correo|email/.test(m[1]) ? cuenta.email : 'PruebaHU29';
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
const servicioDe = async (id) =>
  (await admin.from('servicios').select('estado, conductor_id, cancelado_at, cancelado_por, cobro_desplazamiento, monto_cobro_desplazamiento').eq('id', id).maybeSingle()).data;
const transicion = (token, servicioId, cuerpo) => http_('POST', `/servicios/${servicioId}/transicion`, { token, cuerpo });
const cotizar = (token, servicioId) => http_('GET', `/servicios/${servicioId}/cancelacion`, { token });
const cancelar = (token, servicioId, cuerpo) => http_('POST', `/servicios/${servicioId}/cancelar`, { token, cuerpo });
// Solo LECTURA de la configuración (service_role solo tiene SELECT sobre parametros_cancelacion): el script nunca la cambia.
async function leerParametros() {
  const { data, error } = await admin.from('parametros_cancelacion').select('umbral_minutos, tarifa_desplazamiento').maybeSingle();
  if (error || !data) throw new Abortar(`No se pudo leer parametros_cancelacion (${error?.code ?? 'sin filas'}): ¿se ejecutó la migración 1?`);
  return data;
}
// Asigna el conductor a un servicio como lo hará la HU08: el admin por el motor de la HU09 (el conductor no se asigna a sí mismo).
async function asignarPorMotor(tokenAdmin, servicioId, conductor) {
  const r = await transicion(tokenAdmin, servicioId, { estadoEsperado: 'solicitado', estadoDestino: 'conductor_asignado', conductorId: conductor.conductorId });
  if (r.status !== 200) throw new Abortar(`No se pudo asignar el conductor por el motor (HTTP ${r.status}).`);
}

async function equipoBase() {
  const C = await crearCuenta('cliente', { rol: 'cliente' });
  await aceptarPoliticas(C);
  const vehiculoId = await sembrarVehiculo(C);
  const D = await crearCuenta('conductor', { rol: 'conductor' });
  await aceptarPoliticas(D);
  return { C, D, vehiculoId };
}

// =============================================================================================== ESCENARIOS
// Los bordes EXACTOS (119:59, 120:00, 120:01) no se prueban por HTTP (el reloj avanza entre llamadas): los cubre
// M2-prueba-bordes.sql. Y el 409 por cambio de MONTO tampoco: el script no puede cambiar la tarifa (service_role solo tiene
// SELECT sobre parametros_cancelacion); lo cubren los escenarios C06 y C07 de ese mismo SQL. Aquí se prueban los márgenes de
// la regla, el registro, el 409 por cambio de ventana (con una espera real), la carrera con el motor y las guardas.
const CAMPOS_COTIZACION = ['ahora', 'aplicaCobro', 'conductorAsignado', 'estadoPermiteCancelar', 'horaVencida', 'limiteSinCobro', 'minutosRestantes', 'monto'];
const cancelados = async (servicioId) => (await historialDe(servicioId)).filter((h) => h.estado === 'cancelado');

async function escenarioE1() {
  titulo('E1 · Cotizar y cancelar: regla, registro, 409 por cambio de ventana, idempotencia, carrera y guardas');
  const { C, D, vehiculoId } = await equipoBase();
  const C2 = await crearCuenta('cliente-ajeno', { rol: 'cliente' });
  await aceptarPoliticas(C2);
  const { umbral_minutos: UMBRAL, tarifa_desplazamiento: TARIFA } = await leerParametros();
  const ALTO = UMBRAL + 30; // minutos hasta la recogida: claramente por encima del umbral
  const BAJO = Math.max(5, UMBRAL - 30); // claramente por debajo
  nota(`Umbral ${UMBRAL} min (servicios «altos» a ${ALTO} min, «bajos» a ${BAJO} min) · tarifa ${TARIFA === null ? 'sin definir: el monto esperado es null' : 'definida'}`);

  // Servicios sin conductor
  const sLibre = await sembrarServicio(C, vehiculoId, ALTO, 'libre');
  const sPoco = await sembrarServicio(C, vehiculoId, BAJO, 'poco');
  const sDoble = await sembrarServicio(C, vehiculoId, ALTO, 'doble');
  const sVencidoSin = await sembrarServicio(C, vehiculoId, -10, 'vencido sin conductor');
  // Servicios con conductor (el admin desechable los asigna por el motor, como lo hará la HU08)
  const sAsig = await sembrarServicio(C, vehiculoId, ALTO, 'asignado lejos');
  const sCobro = await sembrarServicio(C, vehiculoId, BAJO, 'con cobro');
  const sAvanza = await sembrarServicio(C, vehiculoId, ALTO, 'avanza');
  const sCarrera = await sembrarServicio(C, vehiculoId, BAJO, 'carrera');
  const sAdmin = await sembrarServicio(C, vehiculoId, BAJO, 'admin cancela');
  const sVencidoCon = await sembrarServicio(C, vehiculoId, -10, 'vencido con conductor');
  await conAdmin('asignar-e1', async (A) => {
    for (const s of [sAsig, sCobro, sAvanza, sCarrera, sAdmin, sVencidoCon]) await asignarPorMotor(A.token, s, D);
  });

  // ---- Sin conductor: nunca hay cobro
  let r = await cotizar(C.token, sLibre);
  prueba('E1 · cotizar: 200 con exactamente los campos de la cotización (sin bajoUmbral ni umbralMinutos)', r.status === 200 && JSON.stringify(Object.keys(r.body ?? {}).sort()) === JSON.stringify(CAMPOS_COTIZACION), `HTTP ${r.status} ${Object.keys(r.body ?? {}).join(',')}`);
  prueba('E1 · sin conductor y con tiempo de sobra: sin cobro, monto null, minutos ≥ umbral', r.body?.aplicaCobro === false && r.body?.monto === null && r.body?.conductorAsignado === false && r.body?.minutosRestantes >= UMBRAL);
  const antes = { s: await servicioDe(sLibre), h: (await historialDe(sLibre)).length };
  await cotizar(C.token, sLibre);
  const despues = { s: await servicioDe(sLibre), h: (await historialDe(sLibre)).length };
  prueba('E1 · cotizar no escribe nada (ni el servicio ni el historial)', JSON.stringify(antes) === JSON.stringify(despues));

  r = await cancelar(C.token, sLibre, { cotizacion: { aplicaCobro: false, monto: null } });
  prueba('E1 · cancelar con lo cotizado: 200, estado cancelado, cancelacion { aplicoCobro: false, monto: null } y sin clienteId', r.status === 200 && r.body?.estado === 'cancelado' && r.body?.cancelacion?.aplicoCobro === false && r.body?.cancelacion?.monto === null && !('clienteId' in (r.body ?? {})), `HTTP ${r.status}`);
  let s = await servicioDe(sLibre);
  prueba('E1 · registro: cancelado_por es el cliente, hay cancelado_at, cobro_desplazamiento false y monto_cobro_desplazamiento null', s?.estado === 'cancelado' && s.cancelado_por === C.id && Boolean(s.cancelado_at) && s.cobro_desplazamiento === false && s.monto_cobro_desplazamiento === null);
  let h = await cancelados(sLibre);
  prueba('E1 · historial: UNA fila cancelado con rol cliente, actor y motivo sin_cobro:sobre_umbral con el umbral de la configuración', h.length === 1 && h[0].rol === 'cliente' && h[0].actor === C.id && h[0].motivo?.startsWith('sin_cobro:sobre_umbral;') && h[0].motivo.endsWith(`umbral=${UMBRAL}`), h[0]?.motivo ?? 'sin fila');
  const canceladoAt = s?.cancelado_at;
  r = await cancelar(C.token, sLibre, { cotizacion: { aplicaCobro: true, monto: null } });
  s = await servicioDe(sLibre);
  prueba('E1 · idempotente: cancelar otra vez da 200 con lo guardado (aunque la cotización enviada sea otra), sin cambiar cancelado_at ni duplicar el historial', r.status === 200 && r.body?.cancelacion?.aplicoCobro === false && s?.cancelado_at === canceladoAt && (await cancelados(sLibre)).length === 1, `HTTP ${r.status}`);

  r = await cotizar(C.token, sPoco);
  prueba('E1 · sin conductor y con poco tiempo: SIN cobro (no hay conductor que desplazar)', r.status === 200 && r.body?.aplicaCobro === false && r.body?.conductorAsignado === false && r.body?.minutosRestantes <= BAJO, `HTTP ${r.status}`);
  r = await cancelar(C.token, sPoco);
  s = await servicioDe(sPoco);
  h = await cancelados(sPoco);
  prueba('E1 · sin cuerpo y sin cobro: cancela (compatibilidad con la app anterior); motivo sin_cobro:sin_conductor', r.status === 200 && s?.cobro_desplazamiento === false && h.length === 1 && h[0].motivo?.startsWith('sin_cobro:sin_conductor;'), `HTTP ${r.status} ${h[0]?.motivo ?? ''}`);

  r = await cotizar(C.token, sVencidoSin);
  prueba('E1 · hora vencida sin conductor: horaVencida true, minutosRestantes 0 y SIN cobro', r.status === 200 && r.body?.horaVencida === true && r.body?.minutosRestantes === 0 && r.body?.aplicaCobro === false, `HTTP ${r.status}`);
  r = await cancelar(C.token, sVencidoSin);
  prueba('E1 · hora vencida sin conductor: se cancela sin cobro', r.status === 200 && (await servicioDe(sVencidoSin))?.cobro_desplazamiento === false, `HTTP ${r.status}`);

  r = await Promise.all([cancelar(C.token, sDoble, { cotizacion: { aplicaCobro: false, monto: null } }), cancelar(C.token, sDoble, { cotizacion: { aplicaCobro: false, monto: null } })]);
  prueba('E1 · doble toque (dos cancelaciones a la vez): las dos 200 y UNA sola fila cancelado en el historial', r.every((x) => x.status === 200) && (await cancelados(sDoble)).length === 1, r.map((x) => x.status).join('/'));

  // ---- Con conductor y tiempo de sobra: sin cobro
  r = await cotizar(C.token, sAsig);
  prueba('E1 · con conductor y tiempo de sobra: sin cobro, con conductorAsignado y la hora límite sin cobro', r.status === 200 && r.body?.aplicaCobro === false && r.body?.conductorAsignado === true && typeof r.body?.limiteSinCobro === 'string', `HTTP ${r.status}`);

  // ---- Guardas: ajeno, rol conductor, funciones cerradas y el monto no se escribe por la API
  const inexistente = randomUUID();
  const ajenoC = await cotizar(C2.token, sAsig);
  const ajenoX = await cancelar(C2.token, sAsig);
  const noExiste = await cotizar(C2.token, inexistente);
  prueba('E1 · un servicio ajeno da 404 al cotizar y al cancelar, con el MISMO cuerpo que uno inexistente (nunca 403)', ajenoC.status === 404 && ajenoX.status === 404 && noExiste.status === 404 && JSON.stringify(ajenoC.body) === JSON.stringify(noExiste.body), `${ajenoC.status}/${ajenoX.status}/${noExiste.status}`);
  prueba('E1 · el servicio ajeno no cambió', (await servicioDe(sAsig))?.estado === 'conductor_asignado');
  const rolD = await cancelar(D.token, sAsig);
  const rolDC = await cotizar(D.token, sAsig);
  prueba('E1 · el conductor no cancela ni cotiza por la ruta del cliente (403)', rolD.status === 403 && rolDC.status === 403, `${rolD.status}/${rolDC.status}`);
  const f1 = await C.cliente.rpc('cancelar_servicio_cliente', { p_servicio_id: sAsig, p_user_id: C.id, p_cotizo: false, p_aplica_visto: null, p_monto_visto: null });
  const f2 = await C.cliente.rpc('cotizar_cancelacion_servicio', { p_servicio_id: sAsig, p_user_id: C.id });
  const f3 = await publico().rpc('cancelar_servicio_cliente', { p_servicio_id: sAsig, p_user_id: C.id, p_cotizo: false, p_aplica_visto: null, p_monto_visto: null });
  prueba('E1 · las funciones nuevas NO se pueden llamar con un token de usuario ni anónimo (permiso denegado 42501)', f1.error?.code === '42501' && f2.error?.code === '42501' && f3.error?.code === '42501', `${f1.error?.code}/${f2.error?.code}/${f3.error?.code}`);
  prueba('E1 · y el servicio sigue intacto', (await servicioDe(sAsig))?.estado === 'conductor_asignado');
  const escrituraD = await D.cliente.from('servicios').update({ monto_cobro_desplazamiento: 1 }).eq('id', sAsig);
  prueba('E1 · el conductor NO puede escribir el monto del cobro por la API (el cobro lo fija el sistema)', Boolean(escrituraD.error) && /el cobro lo fija el sistema/.test(escrituraD.error.message ?? '') && (await servicioDe(sAsig))?.monto_cobro_desplazamiento === null, escrituraD.error?.message ?? 'no dio error');
  r = await cancelar(C.token, sAsig, { cotizacion: { aplicaCobro: false, monto: null } });
  h = await cancelados(sAsig);
  prueba('E1 · con conductor y tiempo de sobra: cancela sin cobro; el conductor asignado queda registrado y el motivo es sobre_umbral', r.status === 200 && (await servicioDe(sAsig))?.conductor_id === D.conductorId && h[0]?.motivo?.startsWith('sin_cobro:sobre_umbral;'), `HTTP ${r.status}`);

  // ---- Con conductor y poco tiempo: cobro. Lo cobrado = lo mostrado.
  r = await cotizar(C.token, sCobro);
  const cot = r.body;
  prueba('E1 · con conductor y poco tiempo: con cobro y monto igual a la tarifa vigente (null si no está definida; nunca 0)', r.status === 200 && cot?.aplicaCobro === true && cot?.monto === TARIFA && cot?.conductorAsignado === true && cot?.minutosRestantes <= BAJO, `HTTP ${r.status} monto ${JSON.stringify(cot?.monto)}`);
  r = await cancelar(C.token, sCobro);
  prueba('E1 · sin cotización y con cobro: 409 CANCELACION_CAMBIO con la cotización nueva y NO cancela', r.status === 409 && r.body?.code === 'CANCELACION_CAMBIO' && r.body?.cotizacion?.aplicaCobro === true && (await servicioDe(sCobro))?.estado === 'conductor_asignado', `HTTP ${r.status} ${r.body?.code ?? ''}`);
  r = await cancelar(C.token, sCobro, { cotizacion: { aplicaCobro: false, monto: null } });
  prueba('E1 · cotizó «sin cobro» pero ahora hay cobro: 409 CANCELACION_CAMBIO y NO cancela', r.status === 409 && r.body?.code === 'CANCELACION_CAMBIO' && (await servicioDe(sCobro))?.estado === 'conductor_asignado', `HTTP ${r.status}`);
  r = await cancelar(C.token, sCobro, { cotizacion: { aplicaCobro: true, monto: TARIFA } });
  s = await servicioDe(sCobro);
  h = await cancelados(sCobro);
  prueba('E1 · confirmando lo que vio (con cobro): 200 y cancelacion { aplicoCobro: true, monto } igual a la tarifa', r.status === 200 && r.body?.cancelacion?.aplicoCobro === true && r.body?.cancelacion?.monto === TARIFA, `HTTP ${r.status}`);
  prueba('E1 · registro del cobro: cobro_desplazamiento true, monto_cobro_desplazamiento igual a la tarifa y el conductor sigue en la fila', s?.cobro_desplazamiento === true && (s.monto_cobro_desplazamiento === null ? TARIFA === null : Number(s.monto_cobro_desplazamiento) === Number(TARIFA)) && s.conductor_id === D.conductorId && s.cancelado_por === C.id);
  prueba('E1 · historial del cobro: rol cliente, actor y motivo cobro:bajo_umbral', h.length === 1 && h[0].rol === 'cliente' && h[0].actor === C.id && h[0].motivo?.startsWith('cobro:bajo_umbral;') && h[0].motivo.endsWith(`umbral=${UMBRAL}`), h[0]?.motivo ?? 'sin fila');

  // ---- 409 por cambio de ventana: la cotización dice «sin cobro» y, mientras el cliente decide, cruza el umbral
  let sVentana = null;
  await conAdmin('ventana', async (A) => {
    sVentana = await sembrarServicio(C, vehiculoId, UMBRAL + 0.25, 'ventana'); // 15 s por encima del umbral, con la hora de la base
    await asignarPorMotor(A.token, sVentana, D);
  });
  r = await cotizar(C.token, sVentana);
  if (r.status === 200 && r.body?.aplicaCobro === false) {
    nota('Cotizó SIN cobro con el umbral a unos segundos: se espera 25 s a que lo cruce (hora de la base)…');
    await pausa(25_000);
    r = await cancelar(C.token, sVentana, { cotizacion: { aplicaCobro: false, monto: null } });
    prueba('E1 · cambió la ventana entre cotizar y confirmar: 409 CANCELACION_CAMBIO con la cotización nueva (ahora con cobro) y NO cancela', r.status === 409 && r.body?.code === 'CANCELACION_CAMBIO' && r.body?.cotizacion?.aplicaCobro === true && (await servicioDe(sVentana))?.estado === 'conductor_asignado', `HTTP ${r.status} ${r.body?.code ?? ''}`);
    r = await cancelar(C.token, sVentana, { cotizacion: { aplicaCobro: true, monto: r.body?.cotizacion?.monto ?? null } });
    prueba('E1 · confirmando de nuevo con la cotización nueva SÍ cancela, con cobro', r.status === 200 && r.body?.cancelacion?.aplicoCobro === true, `HTTP ${r.status}`);
  } else {
    prueba('E1 · la cotización de la ventana salió sin cobro (el reloj de la base y el del script se desfasaron demasiado)', false, `HTTP ${r.status} aplicaCobro ${r.body?.aplicaCobro}`);
  }

  // ---- Hora vencida con conductor: cobra
  r = await cotizar(C.token, sVencidoCon);
  prueba('E1 · hora vencida con conductor: horaVencida true y CON cobro', r.status === 200 && r.body?.horaVencida === true && r.body?.aplicaCobro === true, `HTTP ${r.status}`);

  // ---- El servicio ya avanzó
  for (const [de, a] of [['conductor_asignado', 'en_camino_recogida'], ['en_camino_recogida', 'inspeccion_inicial']]) {
    const t = await transicion(D.token, sAvanza, { estadoEsperado: de, estadoDestino: a });
    if (t.status !== 200) throw new Abortar(`El conductor no pudo avanzar ${de} → ${a} (HTTP ${t.status}).`);
  }
  r = await cotizar(C.token, sAvanza);
  prueba('E1 · después de iniciar la inspección, la cotización dice que no se puede cancelar', r.status === 200 && r.body?.estadoPermiteCancelar === false, `HTTP ${r.status}`);
  r = await cancelar(C.token, sAvanza, { cotizacion: { aplicaCobro: false, monto: null } });
  prueba('E1 · cancelar un servicio que ya avanzó: 409 SERVICIO_YA_AVANZO (código distinto del de cambio de costo) y no cambia', r.status === 409 && r.body?.code === 'SERVICIO_YA_AVANZO' && (await servicioDe(sAvanza))?.estado === 'inspeccion_inicial', `HTTP ${r.status} ${r.body?.code ?? ''}`);

  // ---- Carrera: cancelar contra avanzar (en_camino_recogida → inspeccion_inicial). Un solo ganador.
  const t0 = await transicion(D.token, sCarrera, { estadoEsperado: 'conductor_asignado', estadoDestino: 'en_camino_recogida' });
  if (t0.status !== 200) throw new Abortar(`El conductor no pudo avanzar a en_camino_recogida (HTTP ${t0.status}).`);
  const [rCancelar, rAvanzar] = await Promise.all([
    cancelar(C.token, sCarrera, { cotizacion: { aplicaCobro: true, monto: TARIFA } }),
    transicion(D.token, sCarrera, { estadoEsperado: 'en_camino_recogida', estadoDestino: 'inspeccion_inicial' }),
  ]);
  const estadoFinal = (await servicioDe(sCarrera))?.estado;
  const historialCarrera = (await historialDe(sCarrera)).map((x) => x.estado);
  const ganoCancelar = rCancelar.status === 200 && rAvanzar.status === 409 && estadoFinal === 'cancelado' && !historialCarrera.includes('inspeccion_inicial');
  const ganoAvanzar = rAvanzar.status === 200 && rCancelar.status === 409 && rCancelar.body?.code === 'SERVICIO_YA_AVANZO' && estadoFinal === 'inspeccion_inicial' && !historialCarrera.includes('cancelado');
  prueba('E1 · carrera cancelar contra avanzar: UN solo ganador y el otro recibe 409; el historial no mezcla los dos desenlaces', ganoCancelar || ganoAvanzar, `cancelar ${rCancelar.status}, avanzar ${rAvanzar.status}, final ${estadoFinal}`);
  nota(`Ganó ${ganoCancelar ? 'la cancelación' : ganoAvanzar ? 'el avance del conductor' : '(ninguno de los dos desenlaces válidos)'}.`);

  // ---- El admin cancela por el motor, con motivo y SIN cobro (aunque el cliente habría pagado la tarifa)
  await conAdmin('admin-cancela', async (A) => {
    const noCliente = await cancelar(A.token, sAdmin);
    prueba('E1 · el admin no cancela por la ruta del cliente (403)', noCliente.status === 403, `HTTP ${noCliente.status}`);
    const escrituraA = await A.cliente.from('servicios').update({ monto_cobro_desplazamiento: 1 }).eq('id', sAdmin);
    prueba('E1 · ni el admin puede escribir el monto del cobro por la API (el cobro lo fija el sistema)', Boolean(escrituraA.error) && /el cobro lo fija el sistema/.test(escrituraA.error.message ?? ''), escrituraA.error?.message ?? 'no dio error');
    const t = await transicion(A.token, sAdmin, { estadoEsperado: 'conductor_asignado', estadoDestino: 'cancelado', motivo: MOTIVO });
    const sa = await servicioDe(sAdmin);
    const ha = await cancelados(sAdmin);
    prueba('E1 · el admin cancela por el motor con motivo: 200, SIN cobro, cancelado_por es el admin y el historial lleva rol admin y su motivo', t.status === 200 && sa?.cobro_desplazamiento === false && sa.monto_cobro_desplazamiento === null && sa.cancelado_por === A.id && ha.length === 1 && ha[0].rol === 'admin' && ha[0].motivo === MOTIVO, `HTTP ${t.status}`);
  });

  // ---- La HU29 no cobra: no crea filas en pagos
  const { count: pagos } = await admin.from('pagos').select('*', { count: 'exact', head: true }).in('servicio_id', rastro.servicios);
  prueba('E1 · la cancelación NO crea filas en pagos (la HU21 las generará desde el monto registrado)', pagos === 0, `${pagos}`);
}

async function escenarioDespuesDeM3() {
  titulo('M3 · La RPC vieja cancelar_servicio ya no se puede llamar con un token de usuario');
  const { C, D, vehiculoId } = await equipoBase();
  const S = await sembrarServicio(C, vehiculoId, 24 * 60, 'm3');
  const delCliente = await C.cliente.rpc('cancelar_servicio', { p_servicio_id: S });
  prueba('M3 · cancelar_servicio con el token del CLIENTE → permiso denegado (42501)', delCliente.error?.code === '42501', delCliente.error?.code ?? 'no dio error');
  const delConductor = await D.cliente.rpc('cancelar_servicio', { p_servicio_id: S });
  prueba('M3 · cancelar_servicio con el token del CONDUCTOR → permiso denegado (42501)', delConductor.error?.code === '42501', delConductor.error?.code ?? 'no dio error');
  const anonima = await publico().rpc('cancelar_servicio', { p_servicio_id: S });
  prueba('M3 · cancelar_servicio sin sesión → permiso denegado', Boolean(anonima.error), anonima.error?.code ?? 'no dio error');
  prueba('M3 · el servicio sigue solicitado', (await servicioDe(S))?.estado === 'solicitado');
  const r = await cancelar(C.token, S, { cotizacion: { aplicaCobro: false, monto: null } });
  prueba('M3 · el cliente sigue cancelando por el backend (200, sin cobro)', r.status === 200 && r.body?.cancelacion?.aplicoCobro === false, `HTTP ${r.status}`);
  const S2 = await sembrarServicio(C, vehiculoId, 24 * 60, 'm3 admin');
  await conAdmin('m3', async (A) => {
    const t = await transicion(A.token, S2, { estadoEsperado: 'solicitado', estadoDestino: 'cancelado', motivo: MOTIVO });
    prueba('M3 · el admin sigue cancelando por el motor (200)', t.status === 200 && (await servicioDe(S2))?.estado === 'cancelado', `HTTP ${t.status}`);
  });
}

// ------------------------------------------------------------------------------------------- sección --conductor
// El panel del conductor (T22): se entera de la cancelación del cliente por Realtime (con el TOKEN del conductor, como la app) y el
// GPS deja de ligarse al servicio cancelado. Lo que NO prueba: la pantalla (eso es Expo Go).
async function esperarHasta(condicion, plazoMs) {
  const inicio = Date.now();
  while (Date.now() - inicio < plazoMs) {
    if (condicion()) return Date.now() - inicio;
    await pausa(100);
  }
  return condicion() ? Date.now() - inicio : null;
}
// Suscribe a los cambios de `servicios` con el token de la cuenta y anota SOLO los ids que llegan: el evento trae la fila (con la
// dirección) y ni se lee ni se imprime.
async function suscribirServicios(cuenta, nombre, filtro) {
  const vistos = [];
  const estados = [];
  await cuenta.cliente.realtime.setAuth(cuenta.token);
  const canal = cuenta.cliente
    .channel(`hu29-${CORRIDA}-${nombre}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'servicios', filter: filtro }, (carga) => vistos.push(carga?.new?.id ?? carga?.old?.id))
    .subscribe((estado) => estados.push(estado));
  const espera = await esperarHasta(() => estados.includes('SUBSCRIBED') || estados.includes('CHANNEL_ERROR') || estados.includes('TIMED_OUT'), 15_000);
  return { cuenta, canal, vistos, estados, suscrito: espera !== null && estados.includes('SUBSCRIBED') };
}
const servicioActivoDe = (token) => http_('GET', '/didit/licencia/servicio-activo', { token });
const registrarPosicion = (token, servicioId) =>
  http_('POST', '/didit/licencia/ubicacion', { token, cuerpo: { latitud: 5.0703, longitud: -75.5138, ...(servicioId ? { servicio_id: servicioId } : {}) } });
const posicionesDe = async (conductorId) =>
  (await admin.from('ubicaciones_conductor').select('servicio_id').eq('conductor_id', conductorId)).data ?? [];

async function escenarioConductor() {
  titulo('CONDUCTOR · el panel se entera de la cancelación (Realtime con el token del conductor) y el GPS deja de ligarse al servicio');
  const { C, D, vehiculoId } = await equipoBase();
  const OTRO = await crearCuenta('conductor-ajeno', { rol: 'conductor' });
  await aceptarPoliticas(OTRO);
  // A ~100 min de la recogida y con conductor: la cancelación COBRA (la regla ya está probada en --e1; aquí importa el panel).
  const S = await sembrarServicio(C, vehiculoId, 100, 'conductor');
  await conAdmin('conductor', (A) => asignarPorMotor(A.token, S, D));

  const antes = await servicioActivoDe(D.token);
  prueba('ANTES · el servicio activo del conductor es el asignado y trae su conductor_id', antes.status === 200 && antes.body?.servicio?.id === S && antes.body?.conductor_id === D.conductorId, `HTTP ${antes.status}`);

  const filtro = `conductor_id=eq.${D.conductorId}`;
  const propio = await suscribirServicios(D, 'propio', filtro);
  const ajeno = await suscribirServicios(OTRO, 'ajeno', filtro);
  const canales = [propio, ajeno];
  try {
    prueba('REALTIME · los canales del conductor y del conductor ajeno quedan SUBSCRIBED con su token', canales.every((c) => c.suscrito), canales.map((c) => c.estados.join('>')).join(' | '));
    if (!canales.every((c) => c.suscrito)) {
      nota('Sin canal no hay nada que probar. Revisa que `servicios` esté en la publicación supabase_realtime y que la clave publicable sea válida.');
      return;
    }
    const disponibilidadAntes = (await admin.from('conductores').select('estado_disponibilidad').eq('id', D.conductorId).maybeSingle()).data?.estado_disponibilidad;

    const gps1 = await registrarPosicion(D.token, S);
    const filas1 = await posicionesDe(D.conductorId);
    prueba('GPS · con el servicio en curso la posición se liga a él', gps1.status === 200 && filas1.length === 1 && filas1[0].servicio_id === S, `HTTP ${gps1.status}, ${filas1.length} fila(s)`);

    const cot = await cotizar(C.token, S);
    const cancelacion = await cancelar(C.token, S, { cotizacion: { aplicaCobro: cot.body?.aplicaCobro, monto: cot.body?.monto ?? null } });
    prueba('el cliente cancela confirmando lo que vio (200)', cot.status === 200 && cancelacion.status === 200, `cotizar ${cot.status}, cancelar ${cancelacion.status}`);
    const t0 = Date.now();

    const llego = await esperarHasta(() => propio.vistos.includes(S), 8_000);
    prueba('REALTIME · el conductor recibe el evento de la cancelación de SU servicio (filtro por conductor_id)', llego !== null, llego !== null ? `llegó a los ${Date.now() - t0} ms de la respuesta de la API` : 'no llegó en 8 s');
    if (llego === null) nota('Si no llega: ¿`servicios` está en la publicación supabase_realtime? ¿Hay una política que deje al conductor LEER sus servicios? (Realtime aplica la RLS.)');
    await pausa(1_500);
    prueba('REALTIME · un conductor ajeno NO recibe el evento (la RLS aplica en Realtime)', !ajeno.vistos.includes(S), `${ajeno.vistos.length} evento(s)`);

    const despues = await servicioActivoDe(D.token);
    prueba('DESPUÉS · al releer, el servicio activo es null (el panel muestra «Sin servicios en cola»)', despues.status === 200 && despues.body?.servicio === null, `HTTP ${despues.status}`);
    const disponibilidadDespues = (await admin.from('conductores').select('estado_disponibilidad').eq('id', D.conductorId).maybeSingle()).data?.estado_disponibilidad;
    prueba('el conductor sigue disponible (no se le cambia el estado)', disponibilidadAntes !== undefined && disponibilidadDespues === disponibilidadAntes, `${disponibilidadAntes} → ${disponibilidadDespues}`);

    await pausa(2_500); // el endpoint limita la telemetría a una posición cada 2 s por conductor
    const gps2 = await registrarPosicion(D.token, S);
    const filas2 = await posicionesDe(D.conductorId);
    prueba('GPS · la posición enviada con el servicio cancelado se acepta (200) y se guarda SIN servicio', gps2.status === 200 && filas2.length === 2 && filas2.filter((f) => f.servicio_id === null).length === 1, `HTTP ${gps2.status}, ${filas2.length} fila(s)`);
    prueba('GPS · ninguna posición nueva quedó ligada al servicio cancelado', filas2.filter((f) => f.servicio_id === S).length === 1);
  } finally {
    for (const c of canales) await c.cuenta.cliente.removeChannel(c.canal).catch(() => undefined);
  }
}

// ---------------------------------------------------------------------------------------------- sección --manual
// Interactiva: siembra servicios para probar en Expo Go y los borra todos al terminar. Imprime SOLO las credenciales del cliente
// desechable (contraseña aleatoria, solo por terminal). Las del conductor y las del admin no se imprimen nunca.
async function escenarioManual() {
  if (!process.stdin.isTTY) throw new Abortar('--manual necesita una terminal interactiva.');
  titulo('MANUAL · prueba en el celular (Expo Go)');
  const { umbral_minutos: UMBRAL, tarifa_desplazamiento: TARIFA } = await leerParametros();
  const { C, D, vehiculoId } = await equipoBase();
  const horas = (minutos) => `${Math.floor(minutos / 60)} h ${minutos % 60} min`;
  const alto = UMBRAL + 90;
  const bajo = Math.max(5, UMBRAL - 45);
  const plan = [
    ['A', `más de ${horas(UMBRAL)}, sin conductor → cancelar es gratis`, alto, false],
    ['B', `más de ${horas(UMBRAL)}, con conductor → cancelar es gratis (muestra «sin costo hasta…»)`, alto, true],
    ['C', `menos de ${horas(UMBRAL)}, sin conductor → cancelar es gratis (no hay conductor que desplazar)`, bajo, false],
    ['D', `menos de ${horas(UMBRAL)}, con conductor → cancelar CUESTA la tarifa${TARIFA === null ? ' («valor por definir»: la tarifa aún no existe)' : ''}`, bajo, true],
    ['E', 'cerca del borde: con conductor, a ~3 min de cruzar el umbral → abre la hoja y espera a que cruce para ver el aviso «el costo cambió»', UMBRAL + 3, true],
    ['F', 'hora ya vencida, con conductor → cancelar cuesta la tarifa', -15, true],
  ];
  const sembrados = [];
  for (const [etiqueta, descripcion, minutos, conConductor] of plan) {
    sembrados.push({ etiqueta, descripcion, conConductor, id: await sembrarServicio(C, vehiculoId, minutos, `manual ${etiqueta}`) });
  }
  await conAdmin('manual-asignar', async (A) => {
    for (const x of sembrados.filter((y) => y.conConductor)) await asignarPorMotor(A.token, x.id, D);
  });
  console.log('\nInicia sesión en la app con ESTA cuenta de CLIENTE (es desechable y se borra al terminar):');
  console.log(`   correo:      ${C.email}`);
  console.log(`   contraseña:  ${C.password}`);
  console.log('\nServicios sembrados (en «Mis servicios» la dirección termina con la letra):');
  for (const x of sembrados) console.log(`   ${x.etiqueta} · ${x.descripcion}`);
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try {
    await rl.question('\nFin de la prueba. Enter para borrar las cuentas y los servicios de prueba… ');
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
  console.log(`\nVa a correr test:hu29 (${MODO}).`);
  console.log(`   Backend:   ${API}`);
  console.log(`   Base:      ${host} (COMPARTIDA con todo el equipo)`);
  if (MODO === '--limpiar') {
    console.log('   Borra SOLO lo que una corrida anterior de este script dejó sembrado: cuentas con prefijo hu29-, dominio de prueba, marca y registro.');
  } else {
    console.log(`   Crea cuentas temporales (hu29-${CORRIDA}-N@example.com, contraseñas aleatorias) y servicios de prueba, y los borra al final.`);
    console.log('   Crea un ADMINISTRADOR desechable (poder real) solo mientras dura cada sección y lo borra apenas termina.');
  }
  console.log('   NO escribe en parametros_cancelacion ni crea filas en pagos.');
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
  const sinToken = await http_('GET', `/servicios/${randomUUID()}/cancelacion`);
  if (sinToken.status !== 401) throw new Abortar(`GET /servicios/:id/cancelacion sin sesión respondió ${sinToken.status} en vez de 401: el backend no tiene la HU29 desplegada.`);
  const parametros = await leerParametros();
  nota(`Umbral de cancelación: ${parametros.umbral_minutos} min · tarifa de desplazamiento: ${parametros.tarifa_desplazamiento === null ? 'sin definir (NULL)' : 'definida'}`);
  const { error: eMonto } = await admin.from('servicios').select('monto_cobro_desplazamiento', { head: true, count: 'exact' });
  if (eMonto) throw new Abortar(`servicios no tiene monto_cobro_desplazamiento (${eMonto.code}): ¿se ejecutó la migración 1?`);
  const { error: eCotizar } = await admin.rpc('cotizar_cancelacion_servicio', { p_servicio_id: randomUUID(), p_user_id: randomUUID() });
  if (eCotizar?.code !== 'ES404') throw new Abortar(`cotizar_cancelacion_servicio no respondió ES404 (${eCotizar?.code ?? 'sin error'}): ¿se ejecutó la migración 2?`);
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new Abortar('No hay ningún tipo de lavado activo para sembrar servicios.');
  tipoLavadoId = tipo.id;
  await calibrarReloj();
  prueba('Comprobaciones previas: backend con la HU29, migraciones 1 y 2 ejecutadas, datos base disponibles', true);
}

// ---------------------------------------------------------------------------------------- --limpiar
// Borra lo que una corrida anterior dejó sembrado (murió sin pasar por el finally). Solo cuentas con prefijo hu29-, dominio de
// prueba, marca Y registro (evaluarHuerfano); no crea nada. Lo que no figure en el registro NO se toca: solo se reporta.
async function modoLimpiar() {
  titulo('Limpieza de lo sembrado por corridas anteriores');
  const borrados = await barrerHuerfanos();
  nota(`Cuentas de prueba borradas (con todo lo que sembraron): ${borrados}`);
  const vivas = await cuentasDesechablesRestantes({ admin });
  console.log(`cuentas desechables restantes: ${vivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu29- y marca) en Auth',
    vivas.length === 0,
    vivas.length > 0 ? `no figuran en el registro de este equipo y NO se tocan; revísalas a mano → ${vivas.map((c) => c.id).join(', ')}` : '',
  );
}

// ---------------------------------------------------------------------------------------- --prueba-en-seco
// SOLO LEE: selects de 0 filas, una lectura de la configuración y de Auth, y llamadas a las funciones con argumentos que se
// rechazan antes de tocar nada. No crea, actualiza ni borra, no escribe el registro ni barre huérfanos, y no pide confirmación.
const COLUMNAS_BASE_PERFIL = 'nombre, apellido, cedula, fecha_nacimiento, fecha_expedicion, lugar_expedicion, tipo_sangre, sexo, foto_perfil_url, foto_cedula_url, reconocimiento_facial_url, rostro_verificado, rostro_verificado_at';
const TABLAS_DEL_SEMBRADO = [
  ['clientes', `user_id, correo, telefono, ${COLUMNAS_BASE_PERFIL}`],
  ['conductores', `user_id, licencia_conduccion, vencimiento_licencia, foto_licencia_url, estado_verificacion, estado_disponibilidad, ${COLUMNAS_BASE_PERFIL}`],
  ['vehiculos', 'cliente_id, placa, marca, linea, color, numero_motor, chasis, licencia_transito, propietario_nombres, cedula_propietario'],
  ['servicios', 'id, cliente_id, vehiculo_id, conductor_id, tipo_lavado_id, estado, fecha_hora_recogida, direccion_recogida, latitud_recogida, longitud_recogida, direccion_entrega, latitud_entrega, longitud_entrega, cancelado_at, cancelado_por, cobro_desplazamiento, monto_cobro_desplazamiento'],
  ['historial_estados', 'id, servicio_id, estado, created_at, actor, rol, motivo'],
  ['ubicaciones_conductor', 'conductor_id, servicio_id, latitud, longitud'],
  ['parametros_cancelacion', 'id, umbral_minutos, tarifa_desplazamiento, updated_at'],
  ['pagos', 'id, servicio_id, concepto, estado'],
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
  nota(`Base: ${new URL(process.env.SUPABASE_URL).host} · HU29_API_URL ${process.env.HU29_API_URL ? 'definida' : 'sin definir (se usaría http://localhost:3000)'}`);
  prueba('la URL del backend es válida', Boolean(new URL(API).host));

  for (const [tabla, columnas] of TABLAS_DEL_SEMBRADO) {
    const { error } = await admin.from(tabla).select(columnas).limit(0);
    prueba(`la tabla ${tabla} responde con todas las columnas que usa el script`, !error, error ? `${error.code}: ${error.message}` : '');
  }
  // Solo se LEE la configuración: el script no la escribe nunca (service_role solo tiene SELECT).
  const { data: parametros, error: eParametros } = await admin.from('parametros_cancelacion').select('umbral_minutos, tarifa_desplazamiento');
  prueba('parametros_cancelacion tiene exactamente UNA fila con un umbral positivo', !eParametros && parametros?.length === 1 && parametros[0].umbral_minutos > 0, eParametros ? eParametros.code : `${parametros?.length ?? 0} fila(s)`);
  if (parametros?.[0]) nota(`Umbral: ${parametros[0].umbral_minutos} min · tarifa: ${parametros[0].tarifa_desplazamiento === null ? 'sin definir (NULL)' : 'definida'}`);

  // Los documentos que el sembrado hace aceptar a cliente y conductor deben tener una versión activa; si falta uno, el guard de
  // políticas respondería 403 a las cuentas de prueba.
  const { data: documentos, error: eDocumentos } = await admin.from('documentos_legales').select('tipo').eq('activo', true);
  const activos = new Set((documentos ?? []).map((d) => d.tipo));
  const sinDocumento = POLITICAS_OBLIGATORIAS.filter((t) => !activos.has(t));
  prueba('hay un documento legal activo para cada política que acepta el sembrado (cliente y conductor)', !eDocumentos && sinDocumento.length === 0, eDocumentos ? eDocumentos.code : sinDocumento.length ? `faltan: ${sinDocumento.join(', ')}` : '');
  const { error: eAuth } = await admin.auth.admin.listUsers({ page: 1, perPage: 1 });
  prueba('la llave de servicio puede consultar Auth (listUsers)', !eAuth, eAuth?.message ?? '');

  // La cotización de un servicio inexistente se rechaza (ES404) sin escribir nada; la cancelación sin servicio se rechaza
  // al principio de la función (ES400), antes de leer o escribir.
  const { error: eCotizar } = await admin.rpc('cotizar_cancelacion_servicio', { p_servicio_id: randomUUID(), p_user_id: randomUUID() });
  prueba('la función cotizar_cancelacion_servicio existe y rechaza un servicio inexistente (ES404)', eCotizar?.code === 'ES404', eCotizar ? `${eCotizar.code}` : 'respondió sin error');
  const { error: eCancelar } = await admin.rpc('cancelar_servicio_cliente', { p_servicio_id: null, p_user_id: null, p_cotizo: false, p_aplica_visto: null, p_monto_visto: null });
  prueba('la función cancelar_servicio_cliente existe y rechaza datos incompletos sin tocar nada (ES400)', eCancelar?.code === 'ES400', eCancelar ? `${eCancelar.code}` : 'respondió sin error');

  const legal = await http_('GET', '/legal').catch(() => null);
  prueba('el backend responde (GET /legal)', legal?.status === 200, legal ? `HTTP ${legal.status}` : 'sin respuesta');
  const sinToken = await http_('GET', `/servicios/${randomUUID()}/cancelacion`).catch(() => null);
  prueba('el backend tiene la HU29 desplegada (cotizar sin sesión responde 401)', sinToken?.status === 401, sinToken ? `HTTP ${sinToken.status}` : 'sin respuesta');

  const { count: pagos } = await admin.from('pagos').select('*', { count: 'exact', head: true }).eq('concepto', 'tarifa_desplazamiento');
  nota(`Filas de pagos con concepto tarifa_desplazamiento: ${pagos ?? 'desconocido'} (la HU29 no las crea)`);
  const cuentas = await cuentasDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  const admins = await adminsDesechablesRestantes({ admin }).catch((e) => ({ error: e }));
  prueba('no hay cuentas desechables (prefijo hu29- y marca) de corridas anteriores', Array.isArray(cuentas) && cuentas.length === 0, Array.isArray(cuentas) ? `${cuentas.length}` : cuentas.error.message);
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
    if (previas.length > 0) nota(`⚠ Hay ${previas.length} cuenta(s) con prefijo hu29- y marca que NO se pudieron barrer (no figuran en el registro de este equipo). No se tocan; se reportarán al final como restantes y la corrida fallará hasta que las revises a mano.`);

    if (MANUAL) {
      await escenarioManual();
    } else if (MODO === '--despues-de-m3') {
      await escenarioDespuesDeM3();
    } else if (MODO === '--conductor') {
      await escenarioConductor();
    } else {
      await escenarioE1();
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
  // Conteo final DIRECTO en la base (prefijo hu29- + marca en app_metadata, de cualquier corrida), no por el registro.
  const cuentasVivas = await cuentasDesechablesRestantes({ admin }).catch((e) => [{ id: `no se pudo contar: ${e.message}`, email: '' }]);
  console.log(`cuentas desechables restantes: ${cuentasVivas.length}`);
  prueba(
    'no queda ninguna cuenta desechable (prefijo hu29- y marca) en Auth',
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
