// HU19 · T16 · RH19-32 — Baja a una carpeta FUERA del repositorio los PARES inicial/final de UN servicio de prueba, para calibrar el prompt con
// `comparar-pares-hu19.mjs`. SOLO LEE: la función `hu18_comparativo_final` (la misma regla de emparejamiento de producción), un select de `inspeccion_fotos` y la
// descarga de sus objetos del bucket privado; no escribe en la base ni en Storage. Lo único que escribe es en disco, dentro de la carpeta de salida.
//
// Uso (desde backend/):
//   node scripts/preparar-pares-hu19.mjs <id-del-servicio-de-prueba> "C:\Pares IA"
//   (crea la subcarpeta `servicio-<8 primeros del id>`; la carpeta de salida NO puede estar dentro del repo)
// Deja una subcarpeta lista: <angulo>_A.jpg (inicial) y <angulo>_B.jpg (final) por cada ángulo `comparable`, y un `verdad.json` BORRADOR con TODOS los
// pares sin diferencias reales y sin etiquetas: hay que corregirlo a mano (qué diferencias reales hay y por qué es difícil cada par) antes de usarlo.
//
// SEGURIDAD: solo con cuentas y servicios de PRUEBA propios (regla de proceso, RH19-34). La llave de servicio sale de backend/.env y no se imprime; las rutas
// de Storage no se imprimen; los nombres de archivo salen del ángulo (lista cerrada), nunca de la ruta del objeto. Se niega a sobrescribir archivos.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { rechazarCarpetaDelRepo } from './comparar-detectores-hu15.mjs';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ANGULO = /^[a-z_]{1,50}$/;

export class ErrorPreparacion extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorPreparacion';
  }
}

export function validarEntrada(argv) {
  if (argv.length !== 2) throw new ErrorPreparacion('Uso: <id-del-servicio-de-prueba> <carpeta-de-salida-fuera-del-repo>');
  const [id, carpeta] = argv;
  if (!UUID.test(id)) throw new ErrorPreparacion('El id no es un UUID válido.');
  return { id: id.toLowerCase(), carpeta };
}

export const nombreDeCaso = (servicioId) => `servicio-${servicioId.slice(0, 8)}`;

// Nombres de archivo a partir del ángulo (lista cerrada): nunca de la ruta del objeto.
export function nombresDePar(angulo) {
  if (typeof angulo !== 'string' || !ANGULO.test(angulo)) throw new ErrorPreparacion('Un ángulo no es válido');
  return { inicial: `${angulo}_A.jpg`, final: `${angulo}_B.jpg` };
}

// Solo los ángulos `comparable` con las dos fotos (la misma regla que producción).
export function paresComparables(filas) {
  return (filas ?? []).filter((f) => f?.resultado === 'comparable' && f.foto_inicial_id && f.foto_final_id);
}

export function manifiestoBorrador(angulos) {
  return { pares: angulos.map((angulo) => ({ angulo, ...nombresDePar(angulo), diferencias: [], etiquetas: [] })) };
}

// `admin` y `escribir` se INYECTAN (en las pruebas son simulados). Devuelve cuántos pares bajó.
export async function prepararPares({ admin, servicioId, destino, escribir = writeFileSync, existe = existsSync, crear = mkdirSync }) {
  const { data: inspecciones, error: eInsp } = await admin.from('inspecciones').select('id, tipo, estado').eq('servicio_id', servicioId).eq('estado', 'cerrada');
  if (eInsp) throw new ErrorPreparacion('No se pudieron leer las inspecciones del servicio.');
  const inicial = inspecciones?.find((i) => i.tipo === 'inicial');
  const final = inspecciones?.find((i) => i.tipo === 'final');
  if (!inicial || !final) throw new ErrorPreparacion('El servicio no tiene las inspecciones inicial y final CERRADAS.');

  const { data: confirmadas, error: eFotos } = await admin.from('inspeccion_fotos').select('angulo').in('inspeccion_id', [inicial.id, final.id]).eq('estado', 'confirmada');
  if (eFotos) throw new ErrorPreparacion('No se pudieron leer las fotos del servicio.');
  const angulos = [...new Set((confirmadas ?? []).map((f) => f.angulo).filter((a) => typeof a === 'string' && ANGULO.test(a)))].sort();
  if (angulos.length === 0) throw new ErrorPreparacion('El servicio no tiene fotos confirmadas.');

  const { data: filas, error: eFuncion } = await admin.rpc('hu18_comparativo_final', { p_servicio_id: servicioId, p_angulos: angulos });
  if (eFuncion) throw new ErrorPreparacion('No se pudo consultar el emparejamiento de la inspección final.');
  const pares = paresComparables(filas);
  if (pares.length === 0) throw new ErrorPreparacion('El servicio no tiene ángulos comparables (con foto inicial y final).');

  const ids = pares.flatMap((p) => [p.foto_inicial_id, p.foto_final_id]);
  const { data: rutas, error: eRutas } = await admin.from('inspeccion_fotos').select('id, foto_url').in('id', ids);
  if (eRutas) throw new ErrorPreparacion('No se pudieron leer las fotos de los pares.');
  const rutaDe = new Map((rutas ?? []).map((r) => [r.id, r.foto_url]));

  const carpeta = join(destino, nombreDeCaso(servicioId));
  crear(carpeta, { recursive: true });
  const archivos = pares.flatMap((p) => Object.values(nombresDePar(p.angulo)));
  for (const n of [...archivos, 'verdad.json']) if (existe(join(carpeta, n))) throw new ErrorPreparacion('La carpeta de salida ya tiene archivos con esos nombres: no se sobrescribe nada.');

  let bajados = 0;
  for (const p of pares) {
    const nombres = nombresDePar(p.angulo);
    for (const [lado, id] of [['inicial', p.foto_inicial_id], ['final', p.foto_final_id]]) {
      const ruta = rutaDe.get(id);
      if (!ruta) throw new ErrorPreparacion('Falta la ubicación de una foto.');
      const { data, error } = await admin.storage.from('inspecciones-fotos').download(ruta);
      if (error || !data) throw new ErrorPreparacion(`No se pudo descargar una foto (${bajados + 1} de ${pares.length} pares).`);
      escribir(join(carpeta, nombres[lado]), Buffer.from(await data.arrayBuffer()));
    }
    bajados += 1;
  }
  escribir(join(carpeta, 'verdad.json'), JSON.stringify(manifiestoBorrador(pares.map((p) => p.angulo)), null, 2));
  return { pares: bajados, carpeta };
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
  if (faltan.length > 0) throw new ErrorPreparacion(`Falta en el entorno: ${faltan.join(', ')}`);
  const { createClient } = await import('@supabase/supabase-js');
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { pares, carpeta: salida } = await prepararPares({ admin, servicioId: id, destino: resolve(carpeta) });
  console.log(`Listo: ${pares} pares comparables en ${salida}`);
  console.log('Se creó un verdad.json BORRADOR (todos los pares sin diferencias y sin etiquetas): corrígelo a mano antes de usar la carpeta en la calibración.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  principal().catch((e) => {
    console.error(e instanceof ErrorPreparacion || e?.name === 'ErrorComparativa' ? `ERROR: ${e.message}` : 'ERROR: la preparación terminó con un error inesperado (sin detalles para no filtrar datos).');
    process.exit(1);
  });
}
