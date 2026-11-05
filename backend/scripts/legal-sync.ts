// Sincroniza legal/*.md con la tabla documentos_legales (HU32, design.md §5.7).
//
//   npm run legal:sync -- --excluir terminos,privacidad   (mientras HU32 no esté en develop)
//   npm run legal:sync -- --simular                       (muestra el plan sin escribir)
//   npm run legal:sync                                    (al integrar HU32, activa todo)
//
// Usa la service role key: solo se ejecuta desde el computador de quien administra, nunca en la App.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createClient } from '@supabase/supabase-js';

// Nombre del archivo (sin .md) → tipo en documentos_legales y aceptaciones_politica.
export const TIPO_POR_ARCHIVO: Record<string, string> = {
  'terminos-clientes': 'terminos',
  'terminos-conductores': 'terminos_conductor',
  'politica-tratamiento-datos': 'privacidad',
  'aviso-privacidad': 'aviso',
  'autorizacion-biometricos': 'biometria',
  'autorizacion-antecedentes-conductores': 'antecedentes',
  'politica-servicio-cancelacion': 'servicio',
  'aviso-chat': 'chat',
};

export interface DocumentoLegal {
  tipo: string;
  slug: string;
  titulo: string;
  version: string;
  contenido: string;
}

export interface VersionExistente {
  tipo: string;
  version: string;
  contenido_md: string;
  activo: boolean;
}

export interface Accion {
  tipo: string;
  slug: string;
  version: string;
  accion: 'insertar_y_activar' | 'activar' | 'sin_cambios' | 'excluido';
  anteriorActiva?: string;
}

export function parsearDocumento(archivo: string, texto: string): DocumentoLegal {
  const slug = archivo.replace(/\.md$/, '');
  const tipo = TIPO_POR_ARCHIVO[slug];
  if (!tipo) throw new Error(`No sé a qué tipo de documento corresponde ${archivo}`);

  // Mismo contenido aunque el archivo tenga fin de línea de Windows.
  const contenido = texto.replace(/\r\n/g, '\n').trimEnd() + '\n';
  const titulo = /^# (.+)$/m.exec(contenido)?.[1]?.trim();
  if (!titulo) throw new Error(`${archivo} no tiene título (una línea que empiece por "# ")`);
  const version = /^- \*\*Versión:\*\* *(\d+(?:\.\d+)*)\s*$/m.exec(contenido)?.[1];
  if (!version) throw new Error(`${archivo} no tiene la línea "- **Versión:** x.y" en el encabezado`);

  return { tipo, slug, titulo, version, contenido };
}

export function compararVersiones(a: string, b: string): number {
  const pa = a.split('.').map(Number);
  const pb = b.split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const diferencia = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diferencia !== 0) return Math.sign(diferencia);
  }
  return 0;
}

// Decide qué hacer con cada documento. Falla, sin escribir nada, si un texto cambió sin subir la versión
// (así un cambio de contenido siempre obliga a aceptar de nuevo) o si la versión es menor que la activa.
export function planificar(
  documentos: DocumentoLegal[],
  existentes: VersionExistente[],
  excluir: ReadonlySet<string>,
): Accion[] {
  return documentos.map((d) => {
    const base = { tipo: d.tipo, slug: d.slug, version: d.version };
    if (excluir.has(d.tipo)) return { ...base, accion: 'excluido' };

    const misma = existentes.find((e) => e.tipo === d.tipo && e.version === d.version);
    const activa = existentes.find((e) => e.tipo === d.tipo && e.activo);

    if (misma && misma.contenido_md !== d.contenido) {
      throw new Error(
        `Cambiaste el contenido de ${d.slug}.md sin subir la versión (la ${d.version} ya está publicada). ` +
          'Sube la versión en el encabezado del archivo.',
      );
    }
    if (misma?.activo) return { ...base, accion: 'sin_cambios' };
    if (activa && compararVersiones(d.version, activa.version) < 0) {
      throw new Error(`${d.slug}.md tiene la versión ${d.version}, menor que la activa (${activa.version}).`);
    }
    return { ...base, accion: misma ? 'activar' : 'insertar_y_activar', anteriorActiva: activa?.version };
  });
}

export function leerExcluidos(argv: string[]): Set<string> {
  const i = argv.indexOf('--excluir');
  if (i === -1) return new Set();
  const valores = (argv[i + 1] ?? '').split(',').map((v) => v.trim()).filter(Boolean);
  const validos = new Set(Object.values(TIPO_POR_ARCHIVO));
  const invalidos = valores.filter((v) => !validos.has(v));
  if (valores.length === 0 || invalidos.length > 0) {
    throw new Error(`--excluir necesita tipos válidos separados por coma (${[...validos].join(', ')}).`);
  }
  return new Set(valores);
}

async function main() {
  const argv = process.argv.slice(2);
  const excluir = leerExcluidos(argv);
  const simular = argv.includes('--simular');

  // backend/.env y, si no existe, el .env de la raíz (igual que la API).
  for (const archivo of ['.env', '../.env']) {
    if (existsSync(archivo)) {
      process.loadEnvFile(archivo);
      break;
    }
  }
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) throw new Error('Faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY en el .env');

  const dir = resolve(process.env.LEGAL_DIR ?? '../legal');
  const documentos = readdirSync(dir)
    .filter((f) => f.endsWith('.md') && f !== 'README.md')
    .sort()
    .map((f) => parsearDocumento(f, readFileSync(join(dir, f), 'utf8')));

  const sb = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: existentes, error } = await sb
    .from('documentos_legales')
    .select('tipo, version, contenido_md, activo');
  if (error) throw new Error(`No se pudo leer documentos_legales: ${error.message}`);

  const plan = planificar(documentos, existentes ?? [], excluir);
  console.log(`Plan${simular ? ' (simulación, no se escribe nada)' : ''}:`);
  for (const a of plan) {
    const extra = a.anteriorActiva ? ` (reemplaza a ${a.anteriorActiva})` : '';
    console.log(`  ${a.slug.padEnd(40)} ${a.version.padEnd(6)} ${a.accion}${extra}`);
  }
  if (simular) return;

  for (const a of plan) {
    if (a.accion !== 'insertar_y_activar' && a.accion !== 'activar') continue;
    const doc = documentos.find((d) => d.tipo === a.tipo)!;
    const ahora = new Date().toISOString();

    if (a.accion === 'insertar_y_activar') {
      const { error: e } = await sb.from('documentos_legales').insert({
        tipo: doc.tipo,
        version: doc.version,
        slug: doc.slug,
        titulo: doc.titulo,
        contenido_md: doc.contenido,
        vigente_desde: ahora,
        activo: false,
      });
      if (e) throw new Error(`No se pudo insertar ${doc.slug} ${doc.version}: ${e.message}`);
    }
    // Solo puede haber una versión activa por tipo: primero se desactiva la anterior.
    const { error: e1 } = await sb
      .from('documentos_legales')
      .update({ activo: false })
      .eq('tipo', doc.tipo)
      .eq('activo', true);
    if (e1) throw new Error(`No se pudo desactivar la versión anterior de ${doc.slug}: ${e1.message}`);
    const { error: e2 } = await sb
      .from('documentos_legales')
      .update({ activo: true, vigente_desde: ahora })
      .eq('tipo', doc.tipo)
      .eq('version', doc.version);
    if (e2) throw new Error(`No se pudo activar ${doc.slug} ${doc.version}: ${e2.message}`);
  }

  const { data: activos } = await sb
    .from('documentos_legales')
    .select('tipo, version')
    .eq('activo', true)
    .order('tipo');
  console.log('Versiones activas:', (activos ?? []).map((d) => `${d.tipo} ${d.version}`).join(' · '));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
