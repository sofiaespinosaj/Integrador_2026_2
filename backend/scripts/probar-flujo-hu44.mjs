// HU44: prueba de punta a punta, por HTTP contra el backend, de la foto de perfil propia (GET / PUT / DELETE /perfil/foto), de lo que
// deja en Storage y en la base (archivo único por usuario, EXIF quitado, rechazos, aislamiento, ritmo, roles, limpieza) y del conductor
// asignado visible para el cliente (GET /servicios/:id/conductor: pertenencia, estados, cambio de conductor, 404 genérico).
//
// Uso (desde backend/, con un backend de PRUEBA arriba que ya tenga el build de HU44; de preferencia en el puerto 3100):
//   HU44_API_URL=http://localhost:3100 npm run test:hu44 -- --confirmo
//
// Requiere backend/.env con SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y SUPABASE_PUBLISHABLE_KEY (no se imprimen). Las migraciones A y B de HU44
// deben estar ejecutadas. NO llama a ningún servicio externo.
//
// REGLA de seguridad (como HU33): el script solo conoce las cuentas que ÉL crea en esta corrida (correo hu44-<corrida>-<n>@example.com y
// app_metadata.hu44_prueba). No recibe correos, ids ni tokens de fuera. Antes de cualquier borrado de una cuenta, relee el usuario y exige
// id + prefijo + marca. Limpia al terminar (también con SIGINT/SIGTERM) y verifica «limpieza en 0».
//
// ESCRIBE en la base compartida (cuentas, perfiles y fotos de prueba que luego borra): lo ejecuta Sofía, con --confirmo.
import { randomUUID } from 'node:crypto';
import { DOS_MB, ErrorSeguridad, correoDe, esRestoPropio, evaluarCuentaDePrueba, jpegDePrueba, pngFalso } from './hu44-pruebas.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');

const desconocidos = process.argv.slice(2).filter((a) => a !== '--confirmo');
if (desconocidos.length > 0) {
  console.error('Argumento no permitido. Solo se admite --confirmo: el script no recibe correos, ids ni tokens.');
  process.exit(2);
}
if (!process.argv.includes('--confirmo')) {
  console.error('Este script ESCRIBE en la base compartida (cuentas y fotos de prueba que luego borra). Ejecútalo con --confirmo cuando lo hayas decidido.');
  process.exit(2);
}
const API = (process.env.HU44_API_URL ?? '').replace(/\/$/, '');
if (!API) {
  console.error('Falta HU44_API_URL (un backend de prueba, de preferencia http://localhost:3100).');
  process.exit(2);
}

const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });
const BUCKET = 'perfiles-fotos';
const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);
const PASSWORD = 'Lavado2026';

const resultados = [];
const prueba = (nombre, ok, detalle = '') => {
  resultados.push(Boolean(ok));
  console.log(`${ok ? '✔ PASS' : '✘ FAIL'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
};
const titulo = (t) => console.log(`\n── ${t}`);

// ---------------------------------------------------------------------------------------------- HTTP
async function pedir(metodo, ruta, { token, cuerpo } = {}) {
  const res = await fetch(API + ruta, {
    method: metodo,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    ...(cuerpo ? { body: cuerpo } : {}),
    signal: AbortSignal.timeout(60_000),
  });
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body, retryAfter: res.headers.get('retry-after') };
}
function formulario(bytes, { campo = 'file', extra = {}, nombre = 'perfil.jpg', tipo = 'image/jpeg' } = {}) {
  const f = new FormData();
  if (bytes) f.append(campo, new Blob([bytes], { type: tipo }), nombre);
  for (const [k, v] of Object.entries(extra)) f.append(k, v);
  return f;
}
const subir = (token, bytes, opciones) => pedir('PUT', '/perfil/foto', { token, cuerpo: formulario(bytes, opciones) });
const ver = (token) => pedir('GET', '/perfil/foto', { token });
const quitar = (token) => pedir('DELETE', '/perfil/foto', { token });

// ------------------------------------------------------------------------------------- cuentas de prueba
const rastro = { cuentas: [], clientes: [], conductores: [], vehiculos: [], servicios: [] };
const creadas = new Set();
let n = 0;

// true = la cuenta existe y es de ESTA corrida (se puede borrar). false = ya no existe (p. ej. la propia prueba la borró) y es un id que la
// corrida creó: no hay nada que borrar de Auth, pero sí se limpian sus archivos y filas. Cualquier otra cosa lanza ErrorSeguridad.
async function guardia(id) {
  const { data, error } = await admin.auth.admin.getUserById(id);
  if (!error && data?.user) {
    evaluarCuentaDePrueba({ id, usuario: data.user, creadas, corrida: CORRIDA });
    return true;
  }
  if (creadas.has(id) && (error?.code === 'user_not_found' || (!error && !data?.user))) return false;
  throw new ErrorSeguridad('no se pudo leer el usuario para comprobarlo');
}

async function ins(tabla, fila) {
  const { data, error } = await admin.from(tabla).insert(fila).select('id').single();
  if (error) throw new Error(`No se pudo sembrar ${tabla}: ${error.code} ${error.message}`);
  return data.id;
}

// rol: 'cliente' | 'conductor' | 'lavadero' | null (sin rol). perfil: true = fila de clientes/conductores.
async function crearCuenta(rol, { perfil = true } = {}) {
  n += 1;
  const email = correoDe(CORRIDA, n);
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    app_metadata: { hu44_prueba: CORRIDA, ...(rol ? { role: rol } : {}) },
  });
  if (error) throw error;
  const cuenta = { id: data.user.id, email, rol, token: '' };
  creadas.add(cuenta.id);
  rastro.cuentas.push(cuenta);

  const propio = publico();
  const { data: sesion, error: eSesion } = await propio.auth.signInWithPassword({ email, password: PASSWORD });
  if (eSesion) throw eSesion;
  cuenta.token = sesion.session.access_token;
  cuenta.cliente = propio;

  const base = { nombre: 'PruebaHU44', apellido: `Apellido${n}`, cedula: String(9_100_000_000 + n * 7 + Math.floor(Math.random() * 100_000)), rostro_verificado: true, rostro_verificado_at: new Date().toISOString() };
  if (perfil && rol === 'cliente') {
    const id = await ins('clientes', { user_id: cuenta.id, correo: email, telefono: `3${String(100_000_000 + n)}`, ...base });
    rastro.clientes.push(id);
    cuenta.clienteId = id;
  }
  if (perfil && rol === 'conductor') {
    const id = await ins('conductores', {
      user_id: cuenta.id,
      licencia_conduccion: `HU44L${CORRIDA}${n}`,
      vencimiento_licencia: '2030-01-01',
      estado_verificacion: 'verificado',
      estado_disponibilidad: 'inactivo',
      ...base,
    });
    rastro.conductores.push(id);
    cuenta.conductorId = id;
    cuenta.nombreCompleto = `${base.nombre} ${base.apellido}`;
  }
  if (rol === 'cliente' || rol === 'conductor') {
    // Lo que el guard de políticas exige al registrarse según el rol (DOCUMENTOS_REGISTRO): sin esto el conductor recibe 403.
    const tipos = rol === 'conductor' ? ['terminos_conductor', 'privacidad', 'antecedentes'] : ['terminos', 'privacidad'];
    for (const tipo of tipos) {
      const { data: doc } = await admin.from('documentos_legales').select('version').eq('tipo', tipo).eq('activo', true).single();
      const { error: eA } = await cuenta.cliente.from('aceptaciones_politica').insert({ user_id: cuenta.id, tipo, version: doc.version });
      if (eA) throw eA;
    }
  }
  return cuenta;
}

// ---------------------------------------------------------------------------------------------- Storage y base
async function objetosDe(id) {
  const { data, error } = await admin.storage.from(BUCKET).list(id, { limit: 100 });
  if (error) throw error;
  return (data ?? []).map((o) => o.name);
}
async function filaDe(id) {
  const { data, error } = await admin.from('fotos_perfil').select('ruta, rol').eq('user_id', id).maybeSingle();
  if (error) throw error;
  return data;
}
async function descargar(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  return { status: res.status, bytes: res.status === 200 ? Buffer.from(await res.arrayBuffer()) : null, tipo: res.headers.get('content-type') };
}

// ---------------------------------------------------------------------------------------------- servicios de prueba
let tipoLavadoId = null;
let vehiculoDe = null;
const aleatorio = (n) => Math.floor(Math.random() * n);
async function sembrarServicio(cliente, { estado = 'solicitado', conductor = null } = {}) {
  if (!tipoLavadoId) {
    const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
    tipoLavadoId = tipo.id;
  }
  if (!vehiculoDe) {
    const letra = () => String.fromCharCode(65 + aleatorio(26));
    const idV = await ins('vehiculos', {
      cliente_id: cliente.clienteId,
      placa: `H${letra()}${letra()}${String(100 + aleatorio(899))}`,
      marca: 'RENAULT',
      linea: 'LOGAN',
      color: 'BLANCO',
      numero_motor: `MOT${aleatorio(1_000_000)}`,
      chasis: `CHA${aleatorio(1_000_000)}`,
      licencia_transito: `LT${aleatorio(1_000_000)}`,
      propietario_nombres: 'PROPIETARIO HU44',
      cedula_propietario: String(9_200_000_000 + aleatorio(99_999_999)).slice(0, 12),
    });
    rastro.vehiculos.push(idV);
    vehiculoDe = idV;
  }
  const id = await ins('servicios', {
    cliente_id: cliente.clienteId,
    vehiculo_id: vehiculoDe,
    tipo_lavado_id: tipoLavadoId,
    fecha_hora_recogida: '2030-01-01T15:00:00Z',
    direccion_recogida: `Calle HU44 ${CORRIDA} # 1-23 (prueba)`,
    latitud_recogida: 5.0703,
    longitud_recogida: -75.5138,
    direccion_entrega: `Calle HU44 ${CORRIDA} # 1-23 (prueba)`,
    latitud_entrega: 5.0703,
    longitud_entrega: -75.5138,
    indicaciones_acceso: 'Portería torre 2 (HU44)',
  });
  rastro.servicios.push(id);
  if (estado !== 'solicitado' || conductor) await cambiarServicio(id, { estado, conductor, cliente });
  return id;
}
async function cambiarServicio(id, { estado, conductor = null, cliente = null }) {
  const cambios = { estado };
  if (conductor) cambios.conductor_id = conductor.conductorId;
  if (estado === 'cancelado') {
    cambios.cancelado_at = new Date().toISOString();
    if (cliente) cambios.cancelado_por = cliente.id;
  }
  const { error } = await admin.from('servicios').update(cambios).eq('id', id);
  if (error) throw new Error(`No se pudo llevar el servicio a «${estado}»: ${error.code} ${error.message}`);
}
const verConductor = (token, servicioId) => pedir('GET', `/servicios/${servicioId}/conductor`, { token });

// ---------------------------------------------------------------------------------------------- limpieza
async function limpiar() {
  // Primero lo que cuelga de los servicios de ESTA corrida (ids que creó el script).
  if (rastro.servicios.length) {
    await admin.from('pagos').delete().in('servicio_id', rastro.servicios);
    await admin.from('ubicaciones_conductor').delete().in('servicio_id', rastro.servicios);
    await admin.from('servicios').delete().in('id', rastro.servicios);
  }
  if (rastro.vehiculos.length) await admin.from('vehiculos').delete().in('id', rastro.vehiculos);
  for (const c of rastro.cuentas) {
    await guardia(c.id); // lanza ErrorSeguridad si algo no cuadra: se aborta sin borrar más
    const nombres = await objetosDe(c.id).catch(() => []);
    if (nombres.length > 0) await admin.storage.from(BUCKET).remove(nombres.map((x) => `${c.id}/${x}`));
    await admin.from('fotos_perfil').delete().eq('user_id', c.id);
    await admin.from('aceptaciones_politica').delete().eq('user_id', c.id);
    await admin.from('estado_cuenta').delete().eq('user_id', c.id);
  }
  if (rastro.clientes.length) await admin.from('clientes').delete().in('id', rastro.clientes);
  if (rastro.conductores.length) await admin.from('conductores').delete().in('id', rastro.conductores);
  for (const c of rastro.cuentas) {
    if (await guardia(c.id)) await admin.auth.admin.deleteUser(c.id);
  }
  // Barrido de restos de una corrida anterior caída: solo prefijo hu44- + dominio de prueba + marca.
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  for (const u of data?.users ?? []) {
    if (!esRestoPropio(u) || creadas.has(u.id)) continue;
    const nombres = await objetosDe(u.id).catch(() => []);
    if (nombres.length > 0) await admin.storage.from(BUCKET).remove(nombres.map((x) => `${u.id}/${x}`));
    await admin.from('aceptaciones_politica').delete().eq('user_id', u.id);
    await admin.from('estado_cuenta').delete().eq('user_id', u.id);
    await admin.from('clientes').delete().eq('user_id', u.id);
    await admin.from('conductores').delete().eq('user_id', u.id);
    await admin.auth.admin.deleteUser(u.id);
  }
}
async function verificarLimpieza() {
  let objetos = 0;
  let filas = 0;
  let cuentas = 0;
  for (const c of rastro.cuentas) {
    objetos += (await objetosDe(c.id).catch(() => [])).length;
    const { count } = await admin.from('fotos_perfil').select('user_id', { count: 'exact', head: true }).eq('user_id', c.id);
    filas += count ?? 0;
    const { data } = await admin.auth.admin.getUserById(c.id);
    if (data?.user) cuentas += 1;
  }
  const { count: cl } = await admin.from('clientes').select('id', { count: 'exact', head: true }).in('id', rastro.clientes.length ? rastro.clientes : ['00000000-0000-0000-0000-000000000000']);
  const { count: co } = await admin.from('conductores').select('id', { count: 'exact', head: true }).in('id', rastro.conductores.length ? rastro.conductores : ['00000000-0000-0000-0000-000000000000']);
  const { count: sv } = await admin.from('servicios').select('id', { count: 'exact', head: true }).in('id', rastro.servicios.length ? rastro.servicios : ['00000000-0000-0000-0000-000000000000']);
  const { count: ve } = await admin.from('vehiculos').select('id', { count: 'exact', head: true }).in('id', rastro.vehiculos.length ? rastro.vehiculos : ['00000000-0000-0000-0000-000000000000']);
  prueba('limpieza en 0: sin archivos, sin filas de fotos_perfil, sin cuentas, perfiles, servicios ni vehículos de la corrida', objetos + filas + cuentas + (cl ?? 0) + (co ?? 0) + (sv ?? 0) + (ve ?? 0) === 0, `archivos ${objetos}, filas ${filas}, cuentas ${cuentas}, clientes ${cl ?? 0}, conductores ${co ?? 0}, servicios ${sv ?? 0}, vehículos ${ve ?? 0}`);
}
for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    console.log(`\n⚠ Señal ${senal}: se limpia lo creado en esta corrida antes de salir…`);
    await limpiar().catch((e) => console.log(`   ⚠ La limpieza falló: ${e.message}`));
    process.exit(senal === 'SIGINT' ? 130 : 143);
  });
}

// ---------------------------------------------------------------------------------------------- escenarios
let fallo = null;
try {
  console.log(`--- HU44 · foto de perfil · corrida ${CORRIDA} · API ${API} ---`);

  titulo('Preparación');
  const sinToken = await pedir('GET', '/perfil/foto');
  if (sinToken.status === 404) throw new Error('El backend no tiene la ruta /perfil/foto: falta compilar y reiniciar con el build de HU44 (T-08).');
  prueba('el backend de prueba responde y exige sesión (sin token → 401)', sinToken.status === 401, `estado ${sinToken.status}`);

  const A = await crearCuenta('cliente');
  const B = await crearCuenta('conductor');
  const C = await crearCuenta('cliente'); // cuenta para el límite de ritmo
  const D = await crearCuenta('cliente'); // cuenta para el ritmo compartido (subir + quitar)
  const L = await crearCuenta('lavadero', { perfil: false });
  const S = await crearCuenta('cliente', { perfil: false }); // rol cliente pero sin fila de perfil
  const R = await crearCuenta(null, { perfil: false }); // sin rol
  const E = await crearCuenta('conductor'); // segundo conductor, SIN foto (cambio de conductor)
  const K = await crearCuenta('cliente'); // otro cliente con perfil (no es dueño del servicio)

  titulo('S1 · Sin foto');
  for (const [etiqueta, cuenta] of [['cliente', A], ['conductor', B]]) {
    const r = await ver(cuenta.token);
    prueba(`GET del ${etiqueta} sin foto → { tieneFoto:false, url:null }`, r.status === 200 && r.body?.tieneFoto === false && r.body?.url === null, `estado ${r.status}`);
  }

  titulo('S2 · Subir una foto (con EXIF/GPS y datos pegados al final)');
  const sucia = jpegDePrueba({ ancho: 400, alto: 400, gps: true, orientacion: 1, cola: 'ubicacion 4.6,-74.0 placa ABC123' });
  const r1 = await subir(A.token, sucia);
  prueba('PUT válido → 200 con URL firmada de 300 s', r1.status === 200 && r1.body?.tieneFoto === true && typeof r1.body?.url === 'string' && r1.body?.expiraEnSegundos === 300, `estado ${r1.status}`);
  const nombres1 = await objetosDe(A.id);
  prueba('queda UN archivo en <user_id>/<uuid>.jpg', nombres1.length === 1 && /^[0-9a-f-]{36}[.]jpg$/.test(nombres1[0]), nombres1.join(','));
  const fila1 = await filaDe(A.id);
  prueba('la fila de fotos_perfil guarda la RUTA (no una URL) y el rol cliente', fila1?.rol === 'cliente' && fila1?.ruta === `${A.id}/${nombres1[0]}` && !/^https?:/.test(fila1?.ruta ?? ''));
  const d1 = r1.body?.url ? await descargar(r1.body.url) : { status: 0, bytes: null };
  prueba('la URL firmada entrega un image/jpeg', d1.status === 200 && /image\/jpeg/.test(d1.tipo ?? ''), `estado ${d1.status}`);
  prueba('el archivo guardado NO conserva EXIF, GPS ni lo pegado tras el fin de imagen', d1.bytes !== null && !d1.bytes.includes(Buffer.from('Exif')) && !d1.bytes.includes(Buffer.from('ABC123')) && d1.bytes.length < sucia.length);
  const anonimo = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${A.id}/${nombres1[0]}`, { signal: AbortSignal.timeout(30_000) });
  prueba('el bucket es privado: la ruta pública responde error, no la imagen', anonimo.status !== 200, `estado ${anonimo.status}`);

  titulo('S3 · Reemplazar la foto');
  const r2 = await subir(A.token, jpegDePrueba({ ancho: 640, alto: 640 }));
  const nombres2 = await objetosDe(A.id);
  prueba('el segundo PUT → 200 y queda UN solo archivo (el anterior se borró)', r2.status === 200 && nombres2.length === 1 && nombres2[0] !== nombres1[0], `archivos ${nombres2.length}`);
  prueba('la fila apunta al archivo nuevo', (await filaDe(A.id))?.ruta === `${A.id}/${nombres2[0]}`);
  const g = await ver(A.token);
  prueba('GET → tieneFoto con URL que descarga el archivo nuevo', g.status === 200 && g.body?.tieneFoto === true && (await descargar(g.body.url)).status === 200);

  titulo('S4 · Rechazos (no cambian nada)');
  const rechazos = [
    ['PNG con nombre .jpg → 400 FOTO_NO_ES_JPEG', pngFalso(), 400, 'FOTO_NO_ES_JPEG'],
    ['texto con tipo image/jpeg → 400 FOTO_NO_ES_JPEG', Buffer.from('esto no es una imagen'), 400, 'FOTO_NO_ES_JPEG'],
    ['JPEG girado por EXIF → 422 FOTO_GIRADA', jpegDePrueba({ orientacion: 6 }), 422, 'FOTO_GIRADA'],
    ['JPEG de 199 px → 422 FOTO_FUERA_DE_LIMITES', jpegDePrueba({ ancho: 199, alto: 400 }), 422, 'FOTO_FUERA_DE_LIMITES'],
    ['JPEG de 4097 px → 422 FOTO_FUERA_DE_LIMITES', jpegDePrueba({ ancho: 4097, alto: 400 }), 422, 'FOTO_FUERA_DE_LIMITES'],
    ['JPEG de más de 2 MB → 413 FOTO_MUY_GRANDE', jpegDePrueba({ pesoMinimo: DOS_MB + 4096 }), 413, 'FOTO_MUY_GRANDE'],
  ];
  const antes = (await filaDe(A.id))?.ruta;
  for (const [nombre, bytes, estado, codigo] of rechazos) {
    const r = await subir(A.token, bytes);
    prueba(nombre, r.status === estado && r.body?.code === codigo, `estado ${r.status} ${r.body?.code ?? ''}`);
  }
  const sinArchivo = await subir(A.token, null);
  prueba('PUT sin archivo → 400 FALTA_ARCHIVO', sinArchivo.status === 400 && sinArchivo.body?.code === 'FALTA_ARCHIVO', `estado ${sinArchivo.status}`);
  const campoExtra = await subir(A.token, jpegDePrueba(), { extra: { userId: B.id } });
  prueba('PUT con un campo extra (userId) → rechazado (no hay forma de indicar el usuario)', campoExtra.status >= 400 && campoExtra.status < 500, `estado ${campoExtra.status}`);
  const otroCampo = await subir(A.token, jpegDePrueba(), { campo: 'foto' });
  prueba('PUT con el archivo en otro campo → rechazado', otroCampo.status >= 400 && otroCampo.status < 500, `estado ${otroCampo.status}`);
  prueba('tras los rechazos nada cambió: sigue la misma fila y un solo archivo', (await filaDe(A.id))?.ruta === antes && (await objetosDe(A.id)).length === 1);

  titulo('S5 · Aislamiento entre usuarios');
  const rb = await subir(B.token, jpegDePrueba({ ancho: 500, alto: 500 }));
  const objetosB = await objetosDe(B.id);
  const filaB = await filaDe(B.id);
  prueba('el conductor sube su foto: su carpeta y su fila (rol conductor) son suyas', rb.status === 200 && objetosB.length === 1 && filaB?.rol === 'conductor' && filaB?.ruta === `${B.id}/${objetosB[0]}`);
  prueba('la foto de A sigue siendo de A (carpeta, fila y archivo)', (await objetosDe(A.id)).length === 1 && (await filaDe(A.id))?.ruta.startsWith(`${A.id}/`));
  const verB = await ver(B.token);
  const verA = await ver(A.token);
  prueba('cada uno recibe una URL distinta (no se cruzan)', verA.body?.url && verB.body?.url && verA.body.url !== verB.body.url);

  titulo('S6 · Roles y cuentas sin perfil');
  for (const [etiqueta, cuenta] of [['lavadero', L], ['cliente sin fila de perfil', S], ['cuenta sin rol', R]]) {
    const g1 = await ver(cuenta.token);
    const p1 = await subir(cuenta.token, jpegDePrueba());
    const d2 = await quitar(cuenta.token);
    prueba(`${etiqueta}: GET, PUT y DELETE → 403`, g1.status === 403 && p1.status === 403 && d2.status === 403, `${g1.status}/${p1.status}/${d2.status}`);
  }
  prueba('esas cuentas no dejaron archivos ni filas', (await objetosDe(L.id)).length + (await objetosDe(S.id)).length + (await objetosDe(R.id)).length === 0 && !(await filaDe(S.id)));

  titulo('S7 · Ritmo: 10 por hora por usuario, compartido entre subir y quitar');
  let ultimo = null;
  for (let i = 0; i < 10; i += 1) ultimo = await quitar(C.token);
  prueba('10 DELETE seguidos → 200 (idempotentes, sin foto)', ultimo?.status === 200 && ultimo?.body?.tieneFoto === false);
  const once = await quitar(C.token);
  prueba('el 11.º → 429 con Retry-After', once.status === 429 && once.body?.code === 'DEMASIADAS_OPERACIONES' && Number(once.retryAfter) > 0, `estado ${once.status} espera ${once.retryAfter}`);
  const subeTras = await subir(C.token, jpegDePrueba());
  prueba('y subir también está bloqueado (mismo contador) y no guarda nada', subeTras.status === 429 && (await objetosDe(C.id)).length === 0 && !(await filaDe(C.id)));
  for (let i = 0; i < 5; i += 1) await subir(D.token, jpegDePrueba({ ancho: 300 + i, alto: 300 }));
  for (let i = 0; i < 5; i += 1) await quitar(D.token);
  const dOnce = await quitar(D.token);
  prueba('5 subir + 5 quitar agotan el cupo: la 11.ª operación → 429', dOnce.status === 429, `estado ${dOnce.status}`);
  prueba('el ritmo de un usuario no afecta al de otro (A sigue pudiendo ver)', (await ver(A.token)).status === 200);

  titulo('S9 · El cliente ve a SU conductor asignado (E2)');
  const servicio = await sembrarServicio(A, { estado: 'en_camino_lavadero', conductor: B });
  const vc = await verConductor(A.token, servicio);
  prueba('el cliente dueño recibe el nombre completo de su conductor', vc.status === 200 && vc.body?.conductor?.nombreCompleto === B.nombreCompleto, `estado ${vc.status}`);
  const fotoC = vc.body?.conductor?.fotoUrl ? await descargar(vc.body.conductor.fotoUrl) : { status: 0 };
  prueba('y la foto del conductor: URL firmada que entrega un image/jpeg', fotoC.status === 200 && /image\/jpeg/.test(fotoC.tipo ?? ''), `estado ${fotoC.status}`);
  prueba('el conductor trae solo nombre, apellido, nombreCompleto y fotoUrl (sin ids, teléfono ni datos de verificación)', Object.keys(vc.body?.conductor ?? {}).sort().join(',') === 'apellido,fotoUrl,nombre,nombreCompleto');
  // El resumen es REAL (sale de verificaciones_conductor) y depende del interruptor RESUMEN_REGULATORIO_ACTIVO del backend de prueba. El conductor de
  // la prueba no tiene consultas guardadas, así que con el interruptor apagado O encendido el resultado esperado es null (verificación incompleta). Si
  // alguna vez llega un resumen, debe tener la forma correcta y no estar marcado como simulado.
  const rr = vc.body?.resumenRegulatorio;
  const resumenOk = rr === null || (Array.isArray(rr?.items) && rr.items.length === 3 && typeof rr.pie === 'string' && (rr.verificadoAl === null || typeof rr.verificadoAl === 'string') && rr.simulado === false && Object.keys(rr).sort().join(',') === 'items,pie,simulado,verificadoAl');
  prueba(`resumenRegulatorio: ${rr === null ? 'null (sin verificación completa o interruptor apagado)' : 'presente, con la forma esperada y simulado: false'}`, resumenOk);
  const inexistente = await verConductor(A.token, randomUUID());
  const ajeno = await verConductor(K.token, servicio);
  prueba('otro cliente → 404 NO_ENCONTRADO, idéntico al de un servicio que no existe', ajeno.status === 404 && ajeno.body?.code === 'NO_ENCONTRADO' && JSON.stringify(ajeno.body) === JSON.stringify(inexistente.body), `estado ${ajeno.status}`);
  const comoConductor = await verConductor(B.token, servicio);
  const comoLavadero = await verConductor(L.token, servicio);
  const sinTokenC = await pedir('GET', `/servicios/${servicio}/conductor`);
  prueba('el propio conductor, un lavadero y quien no tiene sesión no pueden usar esta ruta (403 / 403 / 401)', comoConductor.status === 403 && comoLavadero.status === 403 && sinTokenC.status === 401, `${comoConductor.status}/${comoLavadero.status}/${sinTokenC.status}`);
  const sinPerfilC = await verConductor(S.token, servicio);
  prueba('un cliente sin fila de perfil → 403', sinPerfilC.status === 403, `estado ${sinPerfilC.status}`);
  const malId = await verConductor(A.token, 'no-es-un-uuid');
  prueba('un id que no es UUID → 400', malId.status === 400, `estado ${malId.status}`);

  const servicioEntregado = await sembrarServicio(A, { estado: 'vehiculo_entregado', conductor: B });
  const trasEntrega = await verConductor(A.token, servicioEntregado);
  prueba('tras la entrega (fuera de los estados con conductor visible) → 404: no hay foto', trasEntrega.status === 404 && trasEntrega.body?.code === 'NO_ENCONTRADO', `estado ${trasEntrega.status}`);
  const servicioCancelado = await sembrarServicio(A, { estado: 'cancelado', conductor: B });
  const trasCancelar = await verConductor(A.token, servicioCancelado);
  prueba('un servicio cancelado → 404', trasCancelar.status === 404, `estado ${trasCancelar.status}`);
  const sinConductor = await sembrarServicio(A);
  const vSin = await verConductor(A.token, sinConductor);
  prueba('un servicio sin conductor (solicitado) → 404', vSin.status === 404, `estado ${vSin.status}`);

  await cambiarServicio(servicio, { estado: 'en_camino_recogida', conductor: E });
  const trasCambio = await verConductor(A.token, servicio);
  prueba('cambio de conductor: aparece el NUEVO (sin foto) y jamás la foto del anterior', trasCambio.status === 200 && trasCambio.body?.conductor?.nombreCompleto === E.nombreCompleto && trasCambio.body?.conductor?.fotoUrl === null, `estado ${trasCambio.status}`);
  await cambiarServicio(servicio, { estado: 'en_lavadero', conductor: B });
  const deVuelta = await verConductor(A.token, servicio);
  prueba('de vuelta con el conductor que tiene foto: la foto reaparece', deVuelta.status === 200 && typeof deVuelta.body?.conductor?.fotoUrl === 'string', `estado ${deVuelta.status}`);

  titulo('S8 · Quitar foto');
  const urlAntes = (await ver(A.token)).body?.url;
  const q = await quitar(A.token);
  prueba('DELETE con foto → 200 { tieneFoto:false }', q.status === 200 && q.body?.tieneFoto === false && q.body?.url === null, `estado ${q.status}`);
  prueba('el archivo y la fila de A desaparecieron', (await objetosDe(A.id)).length === 0 && !(await filaDe(A.id)));
  const verTras = await ver(A.token);
  prueba('GET después → sin foto', verTras.status === 200 && verTras.body?.tieneFoto === false);
  const vieja = urlAntes ? await descargar(urlAntes) : { status: 0 };
  prueba('la URL firmada anterior ya no entrega la imagen', vieja.status !== 200, `estado ${vieja.status}`);
  const q2 = await quitar(A.token);
  prueba('quitar otra vez → 200 sin error (idempotente)', q2.status === 200 && q2.body?.tieneFoto === false);
  prueba('la foto del conductor B quedó intacta', (await objetosDe(B.id)).length === 1 && Boolean(await filaDe(B.id)));
  // RF-15: el conductor NO puede quitar su foto (403) y no pasa nada con ella.
  const qB = await quitar(B.token);
  prueba('el conductor NO puede quitar su foto → 403 CONDUCTOR_NO_PUEDE_QUITAR y la foto sigue', qB.status === 403 && qB.body?.code === 'CONDUCTOR_NO_PUEDE_QUITAR' && (await objetosDe(B.id)).length === 1 && Boolean(await filaDe(B.id)), `estado ${qB.status}`);
  // Para comprobar RF-13.7 se simula el retiro por soporte (la misma operación que `npm run soporte:foto-hu44`): archivos y fila.
  const { data: restos } = await admin.storage.from(BUCKET).list(B.id, { limit: 100 });
  if ((restos ?? []).length > 0) await admin.storage.from(BUCKET).remove(restos.map((o) => `${B.id}/${o.name}`));
  await admin.from('fotos_perfil').delete().eq('user_id', B.id);
  prueba('retirada por soporte: la foto de B ya no existe', (await objetosDe(B.id)).length === 0 && !(await filaDe(B.id)));
  const sinFotoC = await verConductor(A.token, rastro.servicios[0]);
  prueba('tras quitar su foto, el cliente sigue viendo su nombre y la foto desaparece (RF-13.7)', sinFotoC.status === 200 && sinFotoC.body?.conductor?.fotoUrl === null && sinFotoC.body?.conductor?.nombreCompleto === B.nombreCompleto, `estado ${sinFotoC.status}`);
} catch (e) {
  fallo = e;
  console.error(`\n✘ La corrida se interrumpió: ${e instanceof ErrorSeguridad ? e.message : e.message ?? e}`);
} finally {
  titulo('Limpieza');
  try {
    await limpiar();
    await verificarLimpieza();
  } catch (e) {
    console.error(`⚠ La limpieza falló: ${e.message}`);
    resultados.push(false);
  }
}

const ok = resultados.filter(Boolean).length;
console.log(`\n=== ${ok}/${resultados.length} pruebas en verde${fallo ? ' (la corrida se interrumpió)' : ''} ===`);
process.exit(fallo || ok !== resultados.length ? 1 : 0);
