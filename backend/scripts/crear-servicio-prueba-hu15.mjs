// HU15 — Crea un servicio de PRUEBA con FOTOS REALES de una carpeta (nombres = tomas de HU13) para probar el reporte de estado inicial desde la app SIN volver a tomar
// las fotos. Sigue el camino de test:hu15 (siembra por la base y por el motor, inspección abierta, confirmada y cerrada por la API de HU13) pero con TUS cuentas.
// Deja el servicio en «inspeccion_inicial», asignado a tu conductor, con la inspección CERRADA. NO genera el reporte y NO llama a la IA: eso lo haces tú desde la app.
//
// Uso (desde backend/, con el backend de pruebas en marcha y \`npm run build\` hecho):
//   node scripts/crear-servicio-prueba-hu15.mjs <carpeta-de-fotos>              → EN SECO (por defecto): valida entorno, cuentas, vehículo y fotos; no escribe nada
//   node scripts/crear-servicio-prueba-hu15.mjs <carpeta-de-fotos> --confirmo   → crea el servicio
// Entorno (backend/.env o la terminal; NUNCA por argumentos): HU15_CLIENTE_CORREO, HU15_CONDUCTOR_CORREO, HU15_PLACA, y opcional HU15_API_URL (solo local; por defecto
// http://localhost:3000; en este equipo, http://localhost:3100).
//
// SEGURIDAD:
//  - Solo conoce las DOS cuentas del entorno. Comprueba que existan (un enlace mágico podría crear una cuenta nueva) y NO crea ni modifica cuentas, perfiles ni vehículos:
//    el vehículo tiene que existir ya en la cuenta del cliente.
//  - Solo el conductor necesita sesión: se obtiene con un enlace mágico generado y canjeado EN MEMORIA, y se comprueba que la sesión sea de ESE correo antes de usarla. El
//    enlace y los tokens no se imprimen ni se guardan en ningún sitio.
//  - Las fotos salen de una carpeta FUERA del repo, se validan con las reglas de HU13 antes de crear nada y se suben limpias (sin EXIF). No se imprimen ni se guardan bytes.
//  - El servicio queda marcado con el prefijo «Servicio de prueba HU15» (limpiar-reportes-de-prueba.sql lo reconoce). Se niega a crear otro si ya hay uno marcado con este vehículo.
//  - Si algo falla después de crear algo, borra SOLO lo que esta corrida creó (los archivos del bucket y el servicio).
//
// ESCRIBE en la base y en Storage compartidos con --confirmo. Lo ejecuta Sofía con su autorización; NO lo ejecuta Claude.

import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rechazarCarpetaDelRepo } from './comparar-detectores-hu15.mjs';
import { ErrorServicioPrueba, PREFIJO_MARCA, correoCoincide, leerEntorno, marcaDeServicio, planearFotos } from './servicio-prueba-hu15.mjs';

const BUCKET = 'inspecciones-fotos';
const SIN = { persistSession: false, autoRefreshToken: false };

function leerArgumentos(argv) {
  let carpeta = null;
  let confirmo = false;
  for (const a of argv) {
    if (a === '--confirmo') confirmo = true;
    else if (!a.startsWith('--') && carpeta === null) carpeta = a;
    else throw new ErrorServicioPrueba('Argumento no permitido. Uso: <carpeta-de-fotos> [--confirmo]. Las cuentas, la placa y el backend van SOLO por variables de entorno.');
  }
  if (carpeta === null) throw new ErrorServicioPrueba('Falta la carpeta de fotos (fuera del repositorio).');
  return { carpeta, confirmo };
}

// Busca la cuenta por correo EXACTO recorriendo la lista de Auth (no crea nada). null si no existe.
async function buscarUsuarioPorCorreo(admin, correo) {
  for (let pagina = 1; pagina <= 50; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new ErrorServicioPrueba('No se pudo consultar la lista de cuentas.');
    const encontrado = data.users.find((u) => typeof u.email === 'string' && u.email.toLowerCase() === correo);
    if (encontrado) return encontrado;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function llamarApi(api, metodo, ruta, token, cuerpo) {
  const res = await fetch(api + ruta, {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(cuerpo !== undefined ? { body: JSON.stringify(cuerpo) } : {}),
    signal: AbortSignal.timeout(30_000),
  });
  return res.status;
}

// Borra SOLO lo que esta corrida creó: primero los archivos del bucket (por la API de Storage, que es la forma de borrarlos) y luego el servicio (la cascada limpia
// inspección y filas de fotos).
async function limpiarLoCreado(admin, creado) {
  if (creado.rutas.length > 0) {
    const { error } = await admin.storage.from(BUCKET).remove(creado.rutas);
    console.log(error ? '   ⚠ No se pudieron borrar los archivos subidos del bucket: revísalos a mano.' : `   Archivos subidos borrados (${creado.rutas.length}).`);
  }
  if (creado.servicioId) {
    const { error } = await admin.from('servicios').delete().eq('id', creado.servicioId);
    console.log(error ? '   ⚠ No se pudo borrar el servicio creado: bórralo con la parte B2 del SQL de limpieza.' : '   Servicio creado borrado.');
  }
}

async function principal() {
  const args = leerArgumentos(process.argv.slice(2));
  // Como los demás scripts: la configuración sale de backend/.env, desde donde se lanza. Sin .env se usa solo el entorno del proceso.
  try {
    process.loadEnvFile('.env');
  } catch {
    // sin archivo .env: no pasa nada
  }
  const entorno = leerEntorno(process.env);
  for (const nombre of ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_PUBLISHABLE_KEY']) {
    if (!process.env[nombre]) throw new ErrorServicioPrueba(`Falta la variable de entorno ${nombre}.`);
  }

  // Las fotos: carpeta fuera del repo, y las reglas de HU13 antes de crear nada.
  const raizRepo = resolve(import.meta.dirname, '..', '..');
  rechazarCarpetaDelRepo(args.carpeta, raizRepo);
  const carpeta = resolve(args.carpeta);
  const archivos = readdirSync(carpeta)
    .filter((n) => /\.jpe?g$/i.test(n) && statSync(join(carpeta, n)).isFile())
    .sort()
    .map((nombre) => ({ nombre, bytes: readFileSync(join(carpeta, nombre)) }));
  if (archivos.length === 0) throw new ErrorServicioPrueba('La carpeta no tiene ninguna foto .jpg.');
  const marca = marcaDeServicio(basename(carpeta));
  const cargar = (rel) => import(pathToFileURL(join(resolve('dist'), rel)).href);
  const { analizarJpeg } = await cargar('inspecciones/infrastructure/analizador-jpeg.js');
  const { PLANTILLA_ANGULOS } = await cargar('inspecciones/domain/plantilla-angulos.js');
  const plan = planearFotos({ archivos, plantilla: PLANTILLA_ANGULOS, analizar: analizarJpeg });

  // Las cuentas, el vehículo y el tipo de lavado: solo lecturas.
  const { createClient } = await import('@supabase/supabase-js');
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
  const usuarioCliente = await buscarUsuarioPorCorreo(admin, entorno.clienteCorreo);
  if (!usuarioCliente) throw new ErrorServicioPrueba('No existe ninguna cuenta con el correo de HU15_CLIENTE_CORREO.');
  const usuarioConductor = await buscarUsuarioPorCorreo(admin, entorno.conductorCorreo);
  if (!usuarioConductor) throw new ErrorServicioPrueba('No existe ninguna cuenta con el correo de HU15_CONDUCTOR_CORREO.');
  const { data: cliente } = await admin.from('clientes').select('id').eq('user_id', usuarioCliente.id).maybeSingle();
  if (!cliente) throw new ErrorServicioPrueba('La cuenta de HU15_CLIENTE_CORREO no tiene perfil de cliente.');
  const { data: conductor } = await admin.from('conductores').select('id').eq('user_id', usuarioConductor.id).maybeSingle();
  if (!conductor) throw new ErrorServicioPrueba('La cuenta de HU15_CONDUCTOR_CORREO no tiene perfil de conductor.');
  const { data: vehiculos } = await admin.from('vehiculos').select('id').eq('cliente_id', cliente.id).eq('placa', entorno.placa);
  if (!vehiculos || vehiculos.length !== 1) {
    throw new ErrorServicioPrueba(`El cliente tiene ${vehiculos?.length ?? 0} vehículos con la placa de HU15_PLACA (debe ser exactamente 1). El script no crea vehículos: regístralo desde la app.`);
  }
  const vehiculoId = vehiculos[0].id;
  const { data: tipo } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
  if (!tipo) throw new ErrorServicioPrueba('No hay ningún tipo de lavado activo.');
  const { data: previos } = await admin.from('servicios').select('id').eq('cliente_id', cliente.id).eq('vehiculo_id', vehiculoId).like('direccion_recogida', `${PREFIJO_MARCA}%`);
  if (previos && previos.length > 0) {
    throw new ErrorServicioPrueba(`Ya hay ${previos.length} servicio(s) de prueba marcados con este vehículo (${previos.map((p) => p.id).join(', ')}). Límpialos antes (parte B2 del SQL) para no duplicar.`);
  }

  console.log(`\n=== HU15 · servicio de prueba con fotos reales (${args.confirmo ? 'CREA' : 'EN SECO: no escribe nada'}) ===`);
  console.log(`Cliente: ${entorno.clienteCorreo} · conductor: ${entorno.conductorCorreo} · vehículo con la placa de HU15_PLACA: encontrado (1)`);
  console.log(`Marca del servicio: «${marca}» · backend: ${entorno.api}`);
  console.log(`Fotos (${plan.fotos.length}), todas validadas con las reglas de HU13 (JPEG, lado largo ≤ 1600 px, ≤ 5 MB, sin girar):`);
  for (const f of plan.fotos) console.log(`   ${f.angulo.padEnd(28)} ${f.ancho}×${f.alto}  ${Math.round(f.limpio.length / 1024)} KB`);
  console.log(`Tomas opcionales que no están (no se necesitan): ${plan.opcionalesFaltantes.length > 0 ? plan.opcionalesFaltantes.join(', ') : 'ninguna'}`);

  if (!args.confirmo) {
    console.log('\nEn seco: no se creó nada. Con --confirmo: crea el servicio en «inspeccion_inicial», asignado a tu conductor, con la inspección cerrada; NO genera el reporte ni llama a la IA.');
    return;
  }

  // ---- a partir de aquí SÍ se escribe. Antes de pedir nada: ¿el backend responde?
  if ((await llamarApi(entorno.api, 'GET', '/legal')) !== 200) throw new ErrorServicioPrueba(`El backend no responde en ${entorno.api} (GET /legal). Arráncalo y repite.`);

  // La sesión del conductor: enlace mágico canjeado en memoria; solo vale si es de ESE correo.
  const { data: enlace, error: eEnlace } = await admin.auth.admin.generateLink({ type: 'magiclink', email: entorno.conductorCorreo });
  if (eEnlace || !enlace?.properties?.hashed_token) throw new ErrorServicioPrueba('No se pudo obtener la sesión del conductor.');
  const publico = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });
  const { data: canje, error: eCanje } = await publico.auth.verifyOtp({ token_hash: enlace.properties.hashed_token, type: 'magiclink' });
  if (eCanje || !canje?.session) throw new ErrorServicioPrueba('No se pudo abrir la sesión del conductor.');
  if (!correoCoincide(entorno.conductorCorreo, canje.user?.email) || canje.user?.id !== usuarioConductor.id) {
    throw new ErrorServicioPrueba('La sesión obtenida no es de la cuenta pedida: se aborta sin usarla.');
  }
  const tokenConductor = canje.session.access_token;

  const creado = { servicioId: null, rutas: [] };
  try {
    const { data: servicio, error: eServicio } = await admin
      .from('servicios')
      .insert({
        cliente_id: cliente.id,
        vehiculo_id: vehiculoId,
        tipo_lavado_id: tipo.id,
        fecha_hora_recogida: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
        direccion_recogida: marca,
        latitud_recogida: 5.0703,
        longitud_recogida: -75.5138,
        direccion_entrega: marca,
        latitud_entrega: 5.0703,
        longitud_entrega: -75.5138,
      })
      .select('id')
      .single();
    if (eServicio) throw new ErrorServicioPrueba(`No se pudo crear el servicio (${eServicio.code}).`);
    creado.servicioId = servicio.id;

    const { error: eEstado } = await admin.from('servicios').update({ estado: 'inspeccion_inicial', conductor_id: conductor.id }).eq('id', servicio.id);
    if (eEstado) throw new ErrorServicioPrueba(`No se pudo llevar el servicio a inspección inicial (${eEstado.code}).`);

    const abierta = await llamarApi(entorno.api, 'POST', `/servicios/${servicio.id}/inspeccion`, tokenConductor, {});
    if (abierta !== 200) throw new ErrorServicioPrueba(`No se pudo abrir la inspección (HTTP ${abierta}).`);
    const { data: inspeccion } = await admin.from('inspecciones').select('id').eq('servicio_id', servicio.id).eq('tipo', 'inicial').single();
    if (!inspeccion) throw new ErrorServicioPrueba('No se encontró la inspección recién abierta.');

    for (const foto of plan.fotos) {
      const ruta = `${inspeccion.id}/${randomUUID()}.jpg`;
      const { error: eSubida } = await admin.storage.from(BUCKET).upload(ruta, foto.limpio, { contentType: 'image/jpeg', upsert: false });
      if (eSubida) throw new ErrorServicioPrueba(`No se pudo subir la foto de ${foto.angulo}.`);
      creado.rutas.push(ruta);
      const { data: toma, error: eToma } = await admin.rpc('hu13_registrar_toma', {
        p_inspeccion_id: inspeccion.id,
        p_angulo: foto.angulo,
        p_clave_toma: randomUUID(),
        p_ruta: ruta,
        p_metricas: null,
        p_aceptable: true,
        p_problemas: [],
        p_max_intentos: 8,
      });
      if (eToma) throw new ErrorServicioPrueba(`No se pudo registrar la toma ${foto.angulo} (${eToma.code}).`);
      const confirmada = await llamarApi(entorno.api, 'POST', `/servicios/${servicio.id}/inspeccion/fotos/${toma.foto.id}/confirmar`, tokenConductor, {});
      if (confirmada !== 200) throw new ErrorServicioPrueba(`No se pudo confirmar la toma ${foto.angulo} (HTTP ${confirmada}).`);
    }

    const cerrada = await llamarApi(entorno.api, 'POST', `/servicios/${servicio.id}/inspeccion/cerrar`, tokenConductor, {});
    if (cerrada !== 200) throw new ErrorServicioPrueba(`No se pudo cerrar la inspección (HTTP ${cerrada}).`);

    const { data: estado } = await admin.from('inspecciones').select('estado').eq('id', inspeccion.id).single();
    const { count } = await admin.from('inspeccion_fotos').select('id', { count: 'exact', head: true }).eq('inspeccion_id', inspeccion.id).eq('estado', 'confirmada');
    console.log(`\n✅ Servicio de prueba creado: ${servicio.id}`);
    console.log(`   Inspección ${estado?.estado}, ${count} fotos confirmadas. El servicio está en «inspeccion_inicial», asignado a ${entorno.conductorCorreo}.`);
    console.log('   NO se generó el reporte ni se llamó a la IA: ábrelo en la app como conductor y pulsa «Elaborar reporte de estado inicial».');
    console.log(`   Para limpiarlo: parte B2 de limpiar-reportes-de-prueba.sql (se reconoce por «${PREFIJO_MARCA}»).`);
  } catch (e) {
    console.log('\n⛔ Algo falló: se borra lo que esta corrida alcanzó a crear.');
    await limpiarLoCreado(admin, creado);
    throw e;
  }
}

principal().catch((e) => {
  console.error(e instanceof ErrorServicioPrueba || e?.name === 'ErrorComparativa' ? `⛔ ${e.message}` :'⛔ El script terminó con un error inesperado (sin detalles para no filtrar datos).');
  process.exit(1);
});
