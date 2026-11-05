// HU44 · RF-16 · Vía de SOPORTE para retirar una foto de perfil indebida (contenido ofensivo, foto de otra persona, etc.).
// No existe pantalla de administrador para esto: lo ejecuta quien tenga la llave de servicio, desde backend/.
//
// Uso:  npm run soporte:foto-hu44 -- --usuario <uuid> --motivo "<por qué se retira>"             (SIMULACIÓN: no borra nada)
//       npm run soporte:foto-hu44 -- --usuario <uuid> --motivo "<por qué se retira>" --confirmo   (borra el archivo y la fila)
//
// Qué hace: borra TODOS los archivos de `perfiles-fotos/<uuid>/` y la fila de `fotos_perfil` (mismo borrado que «Quitar foto» y que la
// eliminación de cuenta). La persona queda sin foto y puede subir otra. Un CONDUCTOR sin foto, con la regla FOTO_CONDUCTOR_OBLIGATORIA activa,
// no podrá ponerse «disponible» ni recibir ofertas nuevas hasta subir otra; si tiene un servicio en curso, lo termina con normalidad.
// Qué NO hace: no toca la cuenta, el servicio ni las demás fotos del sistema; no imprime rutas, URLs ni la imagen. Escribe en la base compartida.
// Deja una línea de registro por consola (fecha, id, rol, motivo): cópiala al registro de soporte del equipo.
import { analizarArgumentosRetiro } from './hu44-pruebas.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');

const args = analizarArgumentosRetiro(process.argv.slice(2));
if (!args.ok) {
  console.error(`${args.error}.\nUso: npm run soporte:foto-hu44 -- --usuario <uuid> --motivo "<texto>" [--confirmo]`);
  process.exit(2);
}

const BUCKET = 'perfiles-fotos';
const EN_CURSO = ['conductor_asignado', 'en_camino_recogida', 'inspeccion_inicial', 'en_camino_lavadero', 'en_lavadero', 'lavado_en_proceso', 'lavado_terminado', 'en_camino_regreso'];
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

const { data: fila, error: errFila } = await admin.from('fotos_perfil').select('rol').eq('user_id', args.usuario).maybeSingle();
if (errFila) {
  console.error('No se pudo leer la foto de ese usuario. No se borró nada.');
  process.exit(1);
}
const { data: objetos, error: errLista } = await admin.storage.from(BUCKET).list(args.usuario, { limit: 100 });
if (errLista) {
  console.error('No se pudo listar el almacenamiento. No se borró nada.');
  process.exit(1);
}
if (!fila && (objetos ?? []).length === 0) {
  console.log('Ese usuario no tiene foto de perfil. No hay nada que retirar.');
  process.exit(0);
}

let aviso = '';
if (fila?.rol === 'conductor') {
  const { data: conductor } = await admin.from('conductores').select('id').eq('user_id', args.usuario).maybeSingle();
  if (conductor) {
    const { data: enCurso } = await admin.from('servicios').select('id').eq('conductor_id', conductor.id).in('estado', EN_CURSO).limit(1);
    if ((enCurso ?? []).length > 0) aviso = ' · tiene un servicio en curso: lo termina con normalidad, solo se borra la foto';
  }
}
console.log(`Usuario ${args.usuario} · rol ${fila?.rol ?? 'desconocido'} · archivos: ${(objetos ?? []).length} · fila: ${fila ? 'sí' : 'no'}${aviso}`);

if (!args.confirmo) {
  console.log('SIMULACIÓN: no se borró nada. Repite el comando con --confirmo para retirar la foto.');
  process.exit(0);
}

// Primero los archivos, luego la fila: si algo falla a medias, repetir el comando termina el trabajo (es idempotente).
const rutas = (objetos ?? []).filter((o) => o.name).map((o) => `${args.usuario}/${o.name}`);
if (rutas.length > 0) {
  const { error } = await admin.storage.from(BUCKET).remove(rutas);
  if (error) {
    console.error('No se pudieron borrar los archivos. La fila se conserva; repite el comando.');
    process.exit(1);
  }
}
const { error: errBorrar } = await admin.from('fotos_perfil').delete().eq('user_id', args.usuario);
if (errBorrar) {
  console.error('Se borraron los archivos pero no la fila. Repite el comando.');
  process.exit(1);
}
console.log('Foto retirada.');
console.log(`REGISTRO ${new Date().toISOString()} · usuario ${args.usuario} · rol ${fila?.rol ?? 'desconocido'} · motivo: ${args.motivo}`);
