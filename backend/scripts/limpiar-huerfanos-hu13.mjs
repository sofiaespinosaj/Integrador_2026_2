// HU13 · T35: lista (y, con --confirmo, borra) los objetos HUÉRFANOS del bucket privado inspecciones-fotos: los que ninguna fila de
// inspeccion_fotos referencia. El ON DELETE CASCADE de servicios borra las filas pero NO los objetos de Storage.
//
// Uso (desde backend/):
//   node scripts/limpiar-huerfanos-hu13.mjs               → SOLO LISTA (cuántos y de cuántas carpetas); no borra nada
//   node scripts/limpiar-huerfanos-hu13.mjs --confirmo    → borra los huérfanos
//
// Escribe en Storage compartido solo con --confirmo: lo ejecuta Sofía. Solo toca objetos con la forma opaca `<uuid>/<uuid>.jpg`;
// cualquier otra cosa en el bucket se ignora. No imprime rutas (podrían servir para ubicar una foto): solo conteos.
import { objetosHuerfanos } from './huerfanos-hu13.mjs';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');

const argumentos = process.argv.slice(2);
const desconocidos = argumentos.filter((a) => a !== '--confirmo');
if (desconocidos.length > 0) {
  console.error('Argumento no permitido. Solo se admite --confirmo.');
  process.exit(2);
}
const CONFIRMADO = argumentos.includes('--confirmo');
const BUCKET = 'inspecciones-fotos';

const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Todos los objetos del bucket (carpeta por inspección, objeto dentro).
async function listarObjetos() {
  const { data: carpetas, error } = await admin.storage.from(BUCKET).list('', { limit: 1000 });
  if (error) throw new Error(`No se pudo listar el bucket (${error.message})`);
  const rutas = [];
  for (const carpeta of carpetas ?? []) {
    if (carpeta.id) {
      rutas.push(carpeta.name); // un objeto suelto en la raíz: no tiene la forma opaca y se ignorará
      continue;
    }
    for (let desde = 0; ; desde += 1000) {
      const { data: objetos, error: e2 } = await admin.storage.from(BUCKET).list(carpeta.name, { limit: 1000, offset: desde });
      if (e2) throw new Error(`No se pudo listar una carpeta del bucket (${e2.message})`);
      for (const o of objetos ?? []) if (o.id) rutas.push(`${carpeta.name}/${o.name}`);
      if ((objetos ?? []).length < 1000) break;
    }
  }
  return rutas;
}

async function rutasConFila() {
  const rutas = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await admin.from('inspeccion_fotos').select('foto_url').range(desde, desde + 999);
    if (error) throw new Error(`No se pudo leer inspeccion_fotos (${error.code})`);
    for (const f of data ?? []) rutas.push(f.foto_url);
    if ((data ?? []).length < 1000) break;
  }
  return rutas;
}

const objetos = await listarObjetos();
const { huerfanos, ignorados } = objetosHuerfanos(objetos, await rutasConFila());
console.log(`Objetos en el bucket: ${objetos.length} · huérfanos: ${huerfanos.length} · ignorados (forma no opaca): ${ignorados.length}`);

if (huerfanos.length === 0) {
  console.log('No hay nada que borrar.');
  process.exit(0);
}
if (!CONFIRMADO) {
  console.log('Solo se listó. Para borrar los huérfanos, repite con --confirmo.');
  process.exit(0);
}

let borrados = 0;
for (let i = 0; i < huerfanos.length; i += 100) {
  const lote = huerfanos.slice(i, i + 100);
  const { error } = await admin.storage.from(BUCKET).remove(lote);
  if (error) {
    console.error(`⚠ No se pudo borrar un lote (${error.message}). Se detiene.`);
    process.exit(1);
  }
  borrados += lote.length;
}
console.log(`Borrados: ${borrados} objeto(s) huérfano(s).`);
