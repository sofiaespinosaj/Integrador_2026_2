// HU44: comprueba contra Supabase real que la tabla fotos_perfil y el bucket perfiles-fotos NO son accesibles para usuarios de la app:
//  1. fotos_perfil: ni un anónimo ni un usuario con sesión pueden leer, insertar, actualizar ni borrar filas (RLS activa, sin políticas, sin permisos).
//  2. El CHECK de la tabla rechaza una ruta ajena, una ruta con formato inválido y un rol inválido (incluso con la llave de servicio).
//  3. Storage perfiles-fotos: nadie con sesión (ni anónimo) puede subir, listar, descargar ni firmar; solo la llave de servicio.
//  4. Configuración del bucket: privado, 2 MB, solo image/jpeg.
//  5. Al borrar la cuenta de Auth, su fila de fotos_perfil cae en cascada.
//
// Uso (desde backend/): npm run test:rls:hu44 -- --confirmo — requiere backend/.env con SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y
// SUPABASE_PUBLISHABLE_KEY (no se imprimen). Las migraciones A y B de HU44 deben estar ejecutadas. NO llama a ningún servicio externo.
//
// Misma regla de seguridad que test:hu44: solo conoce las cuentas que ÉL crea (hu44-<corrida>-<n>@example.com + marca hu44_prueba), no recibe
// correos, ids ni tokens, y relee el usuario antes de borrarlo. Escribe en la base compartida (cuentas y filas de prueba que luego borra).
import { randomUUID } from 'node:crypto';
import { ErrorSeguridad, correoDe, esRestoPropio, evaluarCuentaDePrueba, jpegDePrueba } from './hu44-pruebas.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');

const desconocidos = process.argv.slice(2).filter((a) => a !== '--confirmo');
if (desconocidos.length > 0) {
  console.error('Argumento no permitido. Solo se admite --confirmo: el script no recibe correos, ids ni tokens.');
  process.exit(2);
}
if (!process.argv.includes('--confirmo')) {
  console.error('Este script ESCRIBE en la base compartida (cuentas y filas de prueba que luego borra). Ejecútalo con --confirmo cuando lo hayas decidido.');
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
const codigo = (e) => (e ? `${e.code ?? e.statusCode ?? e.message ?? '?'}` : 'sin error');

const creadas = new Set();
const cuentas = [];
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
async function crearCuenta(rol, n) {
  const email = correoDe(CORRIDA, n);
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, app_metadata: { hu44_prueba: CORRIDA, role: rol } });
  if (error) throw error;
  const cuenta = { id: data.user.id, email };
  creadas.add(cuenta.id);
  cuentas.push(cuenta);
  const cliente = publico();
  const { error: eS } = await cliente.auth.signInWithPassword({ email, password: PASSWORD });
  if (eS) throw eS;
  cuenta.cliente = cliente;
  return cuenta;
}
const ruta = (id) => `${id}/${randomUUID()}.jpg`;

async function limpiar() {
  for (const c of cuentas) {
    await guardia(c.id);
    const { data } = await admin.storage.from(BUCKET).list(c.id, { limit: 100 });
    if (data?.length) await admin.storage.from(BUCKET).remove(data.map((o) => `${c.id}/${o.name}`));
    await admin.from('fotos_perfil').delete().eq('user_id', c.id);
    await admin.from('estado_cuenta').delete().eq('user_id', c.id);
  }
  for (const c of cuentas) {
    if (await guardia(c.id)) await admin.auth.admin.deleteUser(c.id);
  }
  const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
  for (const u of data?.users ?? []) {
    if (!esRestoPropio(u) || creadas.has(u.id)) continue;
    const { data: objs } = await admin.storage.from(BUCKET).list(u.id, { limit: 100 });
    if (objs?.length) await admin.storage.from(BUCKET).remove(objs.map((o) => `${u.id}/${o.name}`));
    await admin.from('estado_cuenta').delete().eq('user_id', u.id);
    await admin.auth.admin.deleteUser(u.id);
  }
}
for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    console.log(`\n⚠ Señal ${senal}: se limpia lo creado en esta corrida antes de salir…`);
    await limpiar().catch((e) => console.log(`   ⚠ La limpieza falló: ${e.message}`));
    process.exit(senal === 'SIGINT' ? 130 : 143);
  });
}

let fallo = null;
try {
  console.log(`--- HU44 · RLS de fotos_perfil y bucket perfiles-fotos · corrida ${CORRIDA} ---`);
  const A = await crearCuenta('cliente', 1);
  const B = await crearCuenta('conductor', 2);
  const anonimo = publico();

  // Fila de A y de B sembradas con la llave de servicio (sí está permitido) y un objeto de B en el bucket.
  const rutaA = ruta(A.id);
  const rutaB = ruta(B.id);
  const sembrar = await admin.from('fotos_perfil').insert([
    { user_id: A.id, rol: 'cliente', ruta: rutaA },
    { user_id: B.id, rol: 'conductor', ruta: rutaB },
  ]);
  prueba('la llave de servicio SÍ puede insertar filas válidas', sembrar.error === null, codigo(sembrar.error));
  const subidaB = await admin.storage.from(BUCKET).upload(rutaB, jpegDePrueba(), { contentType: 'image/jpeg', upsert: false });
  prueba('la llave de servicio SÍ puede subir al bucket', subidaB.error === null, codigo(subidaB.error));

  // 1. Tabla fotos_perfil
  console.log('\n── 1 · fotos_perfil');
  const leeAnon = await anonimo.from('fotos_perfil').select('*');
  prueba('anónimo: lectura bloqueada o vacía', leeAnon.error !== null || (leeAnon.data?.length ?? 0) === 0, codigo(leeAnon.error));
  const leeA = await A.cliente.from('fotos_perfil').select('*');
  prueba('A (con sesión): lectura bloqueada o vacía (ni su propia fila ni la de B)', leeA.error !== null || (leeA.data?.length ?? 0) === 0, codigo(leeA.error));
  const leeAdeB = await A.cliente.from('fotos_perfil').select('*').eq('user_id', B.id);
  prueba('A no puede leer la fila de B', leeAdeB.error !== null || (leeAdeB.data?.length ?? 0) === 0);

  const insA = await A.cliente.from('fotos_perfil').insert({ user_id: A.id, rol: 'cliente', ruta: ruta(A.id) });
  prueba('A no puede insertar ni siquiera una fila propia válida', insA.error !== null, codigo(insA.error));
  const insAcomoB = await A.cliente.from('fotos_perfil').insert({ user_id: B.id, rol: 'conductor', ruta: ruta(B.id) });
  prueba('A no puede insertar una fila a nombre de B', insAcomoB.error !== null, codigo(insAcomoB.error));
  const insAnon = await anonimo.from('fotos_perfil').insert({ user_id: A.id, rol: 'cliente', ruta: ruta(A.id) });
  prueba('anónimo no puede insertar', insAnon.error !== null, codigo(insAnon.error));

  const robo = await A.cliente.from('fotos_perfil').update({ ruta: rutaB }).eq('user_id', A.id).select();
  const trasRobo = await admin.from('fotos_perfil').select('ruta').eq('user_id', A.id).single();
  prueba('A no puede apuntar su foto a la ruta de B (la fila no cambió)', (robo.error !== null || (robo.data?.length ?? 0) === 0) && trasRobo.data?.ruta === rutaA, codigo(robo.error));
  const borraB = await A.cliente.from('fotos_perfil').delete().eq('user_id', B.id).select();
  const filaBsigue = await admin.from('fotos_perfil').select('ruta').eq('user_id', B.id).single();
  prueba('A no puede borrar la fila de B', (borraB.error !== null || (borraB.data?.length ?? 0) === 0) && filaBsigue.data?.ruta === rutaB, codigo(borraB.error));
  const borraA = await A.cliente.from('fotos_perfil').delete().eq('user_id', A.id).select();
  const filaAsigue = await admin.from('fotos_perfil').select('ruta').eq('user_id', A.id).single();
  prueba('A no puede borrar ni su propia fila (solo el backend)', (borraA.error !== null || (borraA.data?.length ?? 0) === 0) && filaAsigue.data?.ruta === rutaA, codigo(borraA.error));

  // 2. CHECK de la tabla (incluso con la llave de servicio)
  console.log('\n── 2 · CHECK de la ruta y del rol');
  const ajena = await admin.from('fotos_perfil').update({ ruta: rutaB }).eq('user_id', A.id);
  prueba('una ruta que empieza por OTRO user_id es rechazada (23514)', ajena.error?.code === '23514', codigo(ajena.error));
  for (const [nombre, mala] of [
    ['con nombre', `${A.id}/juan-perez.jpg`],
    ['con ../', `${A.id}/../${randomUUID()}.jpg`],
    ['con URL', `https://x.test/${A.id}/${randomUUID()}.jpg`],
    ['otra extensión', `${A.id}/${randomUUID()}.png`],
    ['en mayúsculas', `${A.id}/${randomUUID().toUpperCase()}.jpg`],
  ]) {
    const r = await admin.from('fotos_perfil').update({ ruta: mala }).eq('user_id', A.id);
    prueba(`una ruta ${nombre} es rechazada (23514)`, r.error?.code === '23514', codigo(r.error));
  }
  const rolMalo = await admin.from('fotos_perfil').update({ rol: 'admin' }).eq('user_id', A.id);
  prueba('un rol distinto de cliente/conductor es rechazado (23514)', rolMalo.error?.code === '23514', codigo(rolMalo.error));
  const intactaA = await admin.from('fotos_perfil').select('ruta, rol').eq('user_id', A.id).single();
  prueba('tras los rechazos la fila de A quedó igual', intactaA.data?.ruta === rutaA && intactaA.data?.rol === 'cliente');

  // 3. Storage
  console.log('\n── 3 · Storage perfiles-fotos');
  const subeA = await A.cliente.storage.from(BUCKET).upload(ruta(A.id), jpegDePrueba(), { contentType: 'image/jpeg' });
  prueba('A (con sesión) no puede subir a su propia carpeta', subeA.error !== null, codigo(subeA.error));
  const subeAnon = await anonimo.storage.from(BUCKET).upload(ruta(A.id), jpegDePrueba(), { contentType: 'image/jpeg' });
  prueba('anónimo no puede subir', subeAnon.error !== null, codigo(subeAnon.error));
  const listaB = await A.cliente.storage.from(BUCKET).list(B.id);
  prueba('A no puede listar la carpeta de B (vacía o error)', listaB.error !== null || (listaB.data?.length ?? 0) === 0, codigo(listaB.error));
  const listaAnon = await anonimo.storage.from(BUCKET).list(B.id);
  prueba('anónimo no puede listar', listaAnon.error !== null || (listaAnon.data?.length ?? 0) === 0, codigo(listaAnon.error));
  const bajaB = await A.cliente.storage.from(BUCKET).download(rutaB);
  prueba('A no puede descargar la foto de B', bajaB.error !== null && !bajaB.data, codigo(bajaB.error));
  const firmaB = await A.cliente.storage.from(BUCKET).createSignedUrl(rutaB, 60);
  prueba('A no puede firmar una URL para la foto de B', firmaB.error !== null || !firmaB.data?.signedUrl, codigo(firmaB.error));
  const borraObj = await A.cliente.storage.from(BUCKET).remove([rutaB]);
  const sigueB = await admin.storage.from(BUCKET).download(rutaB);
  prueba('A no puede borrar la foto de B (el archivo sigue)', sigueB.error === null && Boolean(sigueB.data), codigo(borraObj.error));
  const movido = await A.cliente.storage.from(BUCKET).move(rutaB, ruta(A.id));
  prueba('A no puede mover la foto de B a su carpeta', movido.error !== null, codigo(movido.error));
  const pubUrl = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${rutaB}`, { signal: AbortSignal.timeout(30_000) });
  prueba('la URL pública del bucket no entrega la imagen (es privado)', pubUrl.status !== 200, `estado ${pubUrl.status}`);
  const firmaServicio = await admin.storage.from(BUCKET).createSignedUrl(rutaB, 60);
  const conFirma = firmaServicio.data?.signedUrl ? await fetch(firmaServicio.data.signedUrl, { signal: AbortSignal.timeout(30_000) }) : { status: 0 };
  prueba('la llave de servicio SÍ firma y la URL firmada SÍ entrega la imagen', conFirma.status === 200, `estado ${conFirma.status}`);

  // 4. Configuración del bucket
  console.log('\n── 4 · Configuración del bucket');
  const { data: buckets, error: eB } = await admin.storage.listBuckets();
  const bucket = buckets?.find((b) => b.id === BUCKET);
  prueba('el bucket existe y es PRIVADO', !eB && bucket?.public === false, codigo(eB));
  prueba('límite de 2 MB', bucket?.file_size_limit === 2 * 1024 * 1024, String(bucket?.file_size_limit));
  prueba('solo image/jpeg', JSON.stringify(bucket?.allowed_mime_types) === JSON.stringify(['image/jpeg']), JSON.stringify(bucket?.allowed_mime_types));
  const png = await admin.storage.from(BUCKET).upload(ruta(A.id), Buffer.from([0x89, 0x50, 0x4e, 0x47]), { contentType: 'image/png' });
  prueba('el bucket rechaza un archivo que no es image/jpeg', png.error !== null, codigo(png.error));

  // 5. Cascada al borrar la cuenta
  console.log('\n── 5 · Cascada al borrar la cuenta de Auth');
  await guardia(A.id);
  const borrado = await admin.auth.admin.deleteUser(A.id);
  const trasBorrar = await admin.from('fotos_perfil').select('user_id').eq('user_id', A.id);
  prueba('al borrar la cuenta de A, su fila de fotos_perfil cae en cascada', borrado.error === null && (trasBorrar.data?.length ?? 0) === 0, codigo(borrado.error));
  const sigueFilaB = await admin.from('fotos_perfil').select('user_id').eq('user_id', B.id);
  prueba('la fila de B no se tocó', (sigueFilaB.data?.length ?? 0) === 1);
} catch (e) {
  fallo = e;
  console.error(`\n✘ La corrida se interrumpió: ${e.message ?? e}`);
} finally {
  console.log('\n── Limpieza');
  try {
    await limpiar();
    let restos = 0;
    for (const c of cuentas) {
      const { data: u } = await admin.auth.admin.getUserById(c.id);
      if (u?.user) restos += 1;
      const { data: f } = await admin.from('fotos_perfil').select('user_id').eq('user_id', c.id);
      restos += f?.length ?? 0;
      const { data: o } = await admin.storage.from(BUCKET).list(c.id, { limit: 100 });
      restos += o?.length ?? 0;
    }
    prueba('limpieza en 0: sin cuentas, filas ni archivos de la corrida', restos === 0, `restos ${restos}`);
  } catch (e) {
    console.error(`⚠ La limpieza falló: ${e.message}`);
    resultados.push(false);
  }
}

const ok = resultados.filter(Boolean).length;
console.log(`\n=== ${ok}/${resultados.length} pruebas en verde${fallo ? ' (la corrida se interrumpió)' : ''} ===`);
process.exit(fallo || ok !== resultados.length ? 1 : 0);
