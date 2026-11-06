// Genera el sitio estático público de los documentos legales (HU32, T18; design.md DD-2).
// Lee legal/*.md (menos README.md) y escribe legal/site/dist/<slug>.html y un index.html.
// Uso: npm run build (desde legal/site) o node legal/site/build.mjs (desde la raíz).
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { marked } from 'marked';

const AQUI = dirname(fileURLToPath(import.meta.url));
const ORIGEN = join(AQUI, '..');
const DESTINO = join(AQUI, 'dist');
const NUM_DOCUMENTOS = 8; // HU45 sumó aviso-chat.md; si agregas otro documento a legal/, sube este número

const escapar = (texto) =>
  texto.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Mismo encabezado que lee legal:sync: «# Título», «- **Versión:** x.y» y «- **Vigente desde:** …».
function leerDocumento(archivo) {
  const texto = readFileSync(join(ORIGEN, archivo), 'utf8').replace(/\r\n/g, '\n');
  const slug = basename(archivo, '.md');
  const titulo = /^# (.+)$/m.exec(texto)?.[1].trim();
  const version = /^- \*\*Versión:\*\* *(\d+(?:\.\d+)*)\s*$/m.exec(texto)?.[1];
  const vigenteDesde = /^- \*\*Vigente desde:\*\* *(.+)$/m.exec(texto)?.[1].trim();
  if (!titulo || !version || !vigenteDesde) {
    throw new Error(`${archivo}: falta el título, la versión o la fecha de vigencia en el encabezado`);
  }
  // Leyenda de borrador («> **Borrador …**»): se muestra destacada en la cabecera, con su texto exacto.
  const leyenda = /^> \*\*(Borrador[^*]+)\*\*\s*$/m.exec(texto)?.[1].trim() ?? null;
  // El título, la versión, la vigencia y la leyenda van en la cabecera de la página; el cuerpo empieza después.
  const cuerpo = texto
    .replace(/^# .+\n/m, '')
    .replace(/^- \*\*Versión:\*\*.*\n/m, '')
    .replace(/^- \*\*Vigente desde:\*\*.*\n/m, '')
    .replace(/^> \*\*Borrador[^*]+\*\*\s*\n/m, '');
  return { slug, titulo, version, vigenteDesde, cuerpo, leyenda };
}

const ESTILOS = `
:root { --fondo: #ffffff; --texto: #1d2129; --suave: #5b6270; --borde: #d9dde3; --acento: #0b5cad;
  --aviso-fondo: #fff4d6; --aviso-texto: #5c4100; --tabla-cabecera: #f2f4f7; color-scheme: light dark; }
@media (prefers-color-scheme: dark) {
  :root { --fondo: #14171c; --texto: #e6e8eb; --suave: #a3a9b4; --borde: #333a44; --acento: #7cb7ff;
    --aviso-fondo: #3a2f12; --aviso-texto: #f3dc9b; --tabla-cabecera: #1e232a; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--fondo); color: var(--texto);
  font: 16px/1.6 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { max-width: 820px; margin: 0 auto; padding: 24px 16px 64px; }
a { color: var(--acento); }
nav { font-size: 14px; margin-bottom: 16px; }
h1 { font-size: 1.7rem; line-height: 1.25; margin: 0 0 8px; }
h2 { font-size: 1.3rem; margin-top: 2em; }
h3 { font-size: 1.1rem; margin-top: 1.6em; }
.meta { color: var(--suave); font-size: 14px; margin: 0 0 16px; }
.borrador { background: var(--aviso-fondo); color: var(--aviso-texto); border-radius: 8px;
  padding: 12px 16px; font-weight: 600; margin: 16px 0 24px; }
blockquote { margin: 16px 0; padding: 4px 16px; border-left: 4px solid var(--borde); color: var(--suave); }
.tabla { overflow-x: auto; margin: 16px 0; }
table { border-collapse: collapse; width: 100%; font-size: 14px; }
th, td { border: 1px solid var(--borde); padding: 8px 10px; text-align: left; vertical-align: top; }
th { background: var(--tabla-cabecera); }
/* Tablas de dos columnas sin títulos en el Markdown: no se muestra la fila vacía. */
thead:not(:has(th:not(:empty))) { display: none; }
hr { border: 0; border-top: 1px solid var(--borde); margin: 24px 0; }
ul.documentos { list-style: none; padding: 0; }
ul.documentos li { padding: 12px 0; border-bottom: 1px solid var(--borde); }
footer { color: var(--suave); font-size: 13px; margin-top: 48px; }
`;

function pagina({ titulo, contenido }) {
  return `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapar(titulo)}</title>
<style>${ESTILOS}</style>
</head>
<body>
<main>
${contenido}
<footer>Estos documentos también están en la app. Si tienes preguntas sobre tus datos, escríbenos desde la sección PQRS de la app.</footer>
</main>
</body>
</html>
`;
}

const banner = (leyenda) => (leyenda ? `<p class="borrador">${escapar(leyenda)}</p>` : '');

function paginaDocumento(doc) {
  // Las tablas se envuelven para que se puedan desplazar en pantallas angostas.
  const html = marked
    .parse(doc.cuerpo)
    .replaceAll('<table>', '<div class="tabla"><table>')
    .replaceAll('</table>', '</table></div>');
  return pagina({
    titulo: doc.titulo,
    contenido: `<nav><a href="index.html">← Todos los documentos</a></nav>
<h1>${escapar(doc.titulo)}</h1>
<p class="meta">Versión ${escapar(doc.version)} · Vigente desde ${escapar(doc.vigenteDesde)}</p>
${banner(doc.leyenda)}
${html}`,
  });
}

function paginaIndice(documentos) {
  const items = documentos
    .map(
      (d) =>
        `<li><a href="${d.slug}.html">${escapar(d.titulo)}</a><br><span class="meta">Versión ${escapar(d.version)} · Vigente desde ${escapar(d.vigenteDesde)}</span></li>`,
    )
    .join('\n');
  return pagina({
    titulo: 'Documentos legales',
    contenido: `<h1>Documentos legales</h1>
<p class="meta">Términos, políticas y autorizaciones vigentes del servicio.</p>
${banner(documentos.find((d) => d.leyenda)?.leyenda)}
<ul class="documentos">
${items}
</ul>`,
  });
}

const archivos = readdirSync(ORIGEN)
  .filter((a) => a.endsWith('.md') && a !== 'README.md')
  .sort();
if (archivos.length !== NUM_DOCUMENTOS) {
  throw new Error(`Se esperaban ${NUM_DOCUMENTOS} documentos en legal/ y hay ${archivos.length}`);
}
const documentos = archivos.map(leerDocumento);

// Se vacía la carpeta en lugar de borrarla: en Windows no se puede borrar si está abierta.
mkdirSync(DESTINO, { recursive: true });
for (const viejo of readdirSync(DESTINO)) rmSync(join(DESTINO, viejo), { recursive: true, force: true });
for (const doc of documentos) writeFileSync(join(DESTINO, `${doc.slug}.html`), paginaDocumento(doc));
writeFileSync(join(DESTINO, 'index.html'), paginaIndice(documentos));

console.log(`Sitio legal: ${documentos.length} documentos y un índice en ${DESTINO}`);
for (const d of documentos) console.log(`  ${d.slug}.html  (versión ${d.version})`);
