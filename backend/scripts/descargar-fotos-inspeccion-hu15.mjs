// HU15 · T29/T30 — Baja las fotos CONFIRMADAS de UNA inspección a una carpeta FUERA del repositorio, para usarlas en la comparativa de modelos
// (comparar-detectores-hu15.mjs). SOLO LEE: un select de `inspeccion_fotos` y la descarga de sus objetos del bucket privado; no escribe en la base ni en
// Storage, y lo único que escribe es en disco, dentro de la carpeta de salida.
//
// Uso (desde backend/):
//   node scripts/descargar-fotos-inspeccion-hu15.mjs <id-de-la-inspeccion> "C:\Carros IA\app-01"
//   (el id puede ser el de la inspección o el del servicio; la carpeta de salida se crea si no existe y NO puede estar dentro del repo)
// Deja una subcarpeta lista: las fotos como <angulo>.jpg y un `verdad.json` BORRADOR con `dano: false` y sin daños, que hay que corregir a mano
// antes de usarlo (el guion se niega a usar un manifiesto que no cuadre).
//
// SEGURIDAD: la llave de servicio sale de backend/.env y no se imprime; las rutas de Storage no se imprimen; los nombres de archivo salen del ángulo
// (una lista cerrada), nunca de la ruta del objeto. Se niega a sobrescribir archivos que ya existen.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rechazarCarpetaDelRepo } from './comparar-detectores-hu15.mjs';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANGULOS = /^[a-z_]{3,40}$/;

export class ErrorDescarga extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorDescarga';
  }
}

export function validarEntrada(argv) {
  if (argv.length !== 2) throw new ErrorDescarga('Uso: <id-de-la-inspeccion-o-del-servicio> <carpeta-de-salida-fuera-del-repo>');
  const [id, carpeta] = argv;
  if (!UUID.test(id)) throw new ErrorDescarga('El id no es un UUID válido.');
  return { id: id.toLowerCase(), carpeta };
}

// Nombre de archivo a partir del ángulo (lista cerrada) y el intento: nunca de la ruta del objeto. Los repetidos llevan sufijo.
export function nombresDeArchivo(angulos) {
  const usados = new Map();
  return angulos.map((a) => {
    const base = typeof a === 'string' && ANGULOS.test(a) ? a : 'foto';
    const n = (usados.get(base) ?? 0) + 1;
    usados.set(base, n);
    return n === 1 ? `${base}.jpg` : `${base}-${n}.jpg`;
  });
}

export function manifiestoBorrador(angulos, nombres) {
  return { dano: false, fotos: nombres.map((archivo, i) => ({ archivo, angulo: ANGULOS.test(angulos[i]) ? angulos[i] : 'frontal', danos: [] })) };
}

async function principal() {
  const { id, carpeta } = validarEntrada(process.argv.slice(2));
  rechazarCarpetaDelRepo(carpeta, resolve(import.meta.dirname, '..', '..'));
  try {
    process.loadEnvFile('.env');
  } catch {
    // sin .env: se usa solo el entorno del proceso
  }
  const faltan = ['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY'].filter((v) => !process.env[v]);
  if (faltan.length > 0) throw new ErrorDescarga(`Falta en el entorno: ${faltan.join(', ')}`);
  const { createClient } = await import('@supabase/supabase-js');
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  // El id puede ser el de la inspección o el del servicio.
  let inspeccionId = id;
  const { data: porId } = await admin.from('inspecciones').select('id').eq('id', id).maybeSingle();
  if (!porId) {
    const { data: porServicio } = await admin.from('inspecciones').select('id').eq('servicio_id', id).eq('tipo', 'inicial').maybeSingle();
    if (!porServicio) throw new ErrorDescarga('No encontré ninguna inspección con ese id.');
    inspeccionId = porServicio.id;
  }

  const { data: fotos, error } = await admin.from('inspeccion_fotos').select('angulo, foto_url, created_at').eq('inspeccion_id', inspeccionId).eq('estado', 'confirmada').order('created_at', { ascending: true });
  if (error) throw new ErrorDescarga('No se pudieron leer las fotos de la inspección.');
  if (!fotos || fotos.length === 0) throw new ErrorDescarga('La inspección no tiene fotos confirmadas.');

  const destino = resolve(carpeta);
  const nombres = nombresDeArchivo(fotos.map((f) => f.angulo));
  mkdirSync(destino, { recursive: true });
  for (const n of [...nombres, 'verdad.json']) if (existsSync(join(destino, n))) throw new ErrorDescarga('La carpeta de salida ya tiene archivos con esos nombres: no se sobrescribe nada.');

  let bajadas = 0;
  for (const [i, f] of fotos.entries()) {
    const { data, error: eBajar } = await admin.storage.from('inspecciones-fotos').download(f.foto_url);
    if (eBajar || !data) throw new ErrorDescarga(`No se pudo descargar la foto ${i + 1} de ${fotos.length}.`);
    writeFileSync(join(destino, nombres[i]), Buffer.from(await data.arrayBuffer()));
    bajadas += 1;
  }
  writeFileSync(join(destino, 'verdad.json'), JSON.stringify(manifiestoBorrador(fotos.map((f) => f.angulo), nombres), null, 2));
  console.log(`Listo: ${bajadas} fotos confirmadas en ${destino}`);
  console.log('Se creó un verdad.json BORRADOR (dano: false, sin daños marcados): corrígelo antes de usar la carpeta en la comparativa.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((e) => {
    console.error(e instanceof ErrorDescarga || e?.name === 'ErrorComparativa' ? `⛔ ${e.message}` : '⛔ La descarga terminó con un error inesperado (sin detalles para no filtrar datos).');
    process.exit(1);
  });
}
