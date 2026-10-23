import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

// HU18 · CA-5, CA-25, RH18-12, RH18-92 · reglas de LECTURA DE CÓDIGO. Fallan si alguien las rompe.
//  · CA-5 (sin IA): ningún archivo propio de la inspección final importa ni llama IA, visión, proveedores externos ni red; y el único camino
//    compartido con HU13 que sí envía fotos a un proveedor (la revisión de contenido) está acotado a la inspección INICIAL.
//  · CA-25 (terminología): «fotos finales» es el nombre de la inspección final de HU18; el backend de HU16 y HU17 no lo usa.
const RAIZ_SRC = join(import.meta.dirname, '..');
const RAIZ_INSPECCIONES = import.meta.dirname;

const sinComentarios = (codigo: string) =>
  codigo
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((linea) => linea.replace(/(^|\s)\/\/.*$/, '$1'))
    .join('\n');

// Lo que NO puede aparecer en el código de la inspección final: imports o llamadas a IA, visión, red o configuración de proveedores.
const PROHIBIDO_EN_LA_FINAL: readonly [string, RegExp][] = [
  ['importa el módulo del reporte con IA (reportes-inicial)', /reportes-inicial/],
  ['importa el revisor de contenido con visión', /revisor-contenido/i],
  ['usa un detector de daños', /detector-danos|DetectorDanos/],
  ['nombra a un proveedor de IA', /openai|anthropic|gemini|rekognition/i],
  ['lee variables de IA o visión', /VISION_[A-Z_]+|DANOS_IA/],
  ['hace una llamada de red', /\bfetch\s*\(|\baxios\b|from\s+['"]node:https?['"]|from\s+['"]https?['"]|\bXMLHttpRequest\b/],
];

export function violacionesSinIA(codigo: string): string[] {
  const limpio = sinComentarios(codigo);
  return PROHIBIDO_EN_LA_FINAL.filter(([, patron]) => patron.test(limpio)).map(([motivo]) => motivo);
}

// Los archivos propios de la inspección final en el backend (los compartidos con HU13 se revisan aparte).
const ARCHIVOS_DE_LA_FINAL = [
  'application/abrir-inspeccion-final.use-case.ts',
  'application/obtener-inspeccion-final.use-case.ts',
  'application/registrar-excepcion.use-case.ts',
  'application/retirar-excepcion.use-case.ts',
  'application/cerrar-inspeccion-final.use-case.ts',
  'application/obtener-foto-inicial-guia.use-case.ts',
  'application/cargar-vista-final.ts',
  'application/vista-inspeccion-final.ts',
  'domain/angulos-exigidos.ts',
  'domain/excepciones.ts',
  'domain/tipo-inspeccion.ts',
  'infrastructure/precondicion-inspeccion-final-cerrada.ts',
  'presentation/inspeccion-final.controller.ts',
  'presentation/dto/registrar-excepcion.dto.ts',
];
const leer = (ruta: string) => readFileSync(join(RAIZ_INSPECCIONES, ruta), 'utf8').replace(/\r\n/g, '\n');

describe('el detector de reglas funciona (si no detectara, las pruebas de abajo no valdrían)', () => {
  it.each([
    ["import { DetectorDanos } from '../../reportes-inicial/x.js';", 'reportes-inicial'],
    ["import { RevisorContenidoVision } from './revisor-contenido-vision.js';", 'revisor de contenido'],
    ['const r = await fetch(url);', 'llamada de red'],
    ["import axios from 'axios';", 'llamada de red'],
    ["const llave = config.get('VISION_API_KEY');", 'variables de IA'],
    ["const modelo = 'gpt-4'; // openai\nconst c = new OpenAI();", 'proveedor de IA'],
  ])('detecta %s', (codigo, parte) => {
    expect(violacionesSinIA(codigo).join(' | ')).toContain(parte);
  });

  it('no se deja engañar por comentarios ni por código inocente', () => {
    expect(violacionesSinIA("// usa fetch(url) y VISION_API_KEY\n/* openai */\nconst x = 1;")).toEqual([]);
  });
});

describe('CA-5 · sin IA en la inspección final', () => {
  it.each(ARCHIVOS_DE_LA_FINAL)('%s no importa ni llama IA, visión ni red', (archivo) => {
    expect(violacionesSinIA(leer(archivo)), archivo).toEqual([]);
  });

  it('la lista de archivos de la final existe completa (si se renombra uno, esta prueba avisa)', () => {
    for (const archivo of ARCHIVOS_DE_LA_FINAL) expect(statSync(join(RAIZ_INSPECCIONES, archivo)).isFile(), archivo).toBe(true);
  });

  it('el camino compartido que SÍ usa visión (subir una toma) solo la aplica a la inspección que lo declara: la inicial', () => {
    const subir = sinComentarios(leer('application/subir-toma.use-case.ts'));
    expect(subir).toMatch(/CONTEXTO_INSPECCION\[tipo\]\.revisaContenido\s*&&\s*\(await this\.revisarContenido\(/);
    const tipo = sinComentarios(leer('domain/tipo-inspeccion.ts'));
    expect(tipo).toMatch(/inicial:[^\n]*revisaContenido:\s*true/);
    expect(tipo).toMatch(/final:[^\n]*revisaContenido:\s*false/);
  });

  it('el revisor de visión solo se llama desde el caso de uso de subir (ningún otro archivo del módulo lo invoca)', () => {
    const invocadores: string[] = [];
    const recorrer = (carpeta: string) => {
      for (const nombre of readdirSync(carpeta)) {
        const ruta = join(carpeta, nombre);
        if (statSync(ruta).isDirectory()) recorrer(ruta);
        else if (nombre.endsWith('.ts') && !/\.(spec|test)\.ts$/.test(nombre) && /\.revisar\(/.test(sinComentarios(readFileSync(ruta, 'utf8')))) {
          invocadores.push(relative(RAIZ_INSPECCIONES, ruta).split(sep).join('/'));
        }
      }
    };
    recorrer(RAIZ_INSPECCIONES);
    expect(invocadores.sort()).toEqual(['application/subir-toma.use-case.ts']);
  });
});

describe('CA-25 · terminología en el backend de HU16 y HU17', () => {
  const FRASE = /fotos?\s+finales|fotograf[ií]as\s+finales/i;
  it('ningún archivo del backend fuera de la inspección usa «fotos finales» o «fotografías finales»', () => {
    const con: string[] = [];
    const recorrer = (carpeta: string) => {
      for (const nombre of readdirSync(carpeta)) {
        const ruta = join(carpeta, nombre);
        if (statSync(ruta).isDirectory()) {
          if (ruta !== RAIZ_INSPECCIONES) recorrer(ruta);
        } else if (nombre.endsWith('.ts') && !/\.(spec|test)\.ts$/.test(nombre) && FRASE.test(readFileSync(ruta, 'utf8'))) {
          con.push(relative(RAIZ_SRC, ruta).split(sep).join('/'));
        }
      }
    };
    recorrer(RAIZ_SRC);
    expect(con).toEqual([]);
  });

  it('el detector de la frase funciona', () => {
    for (const texto of ['Revisa las fotos finales', 'Revisa las fotografías finales del resultado', 'FOTOS FINALES']) expect(FRASE.test(texto)).toBe(true);
    for (const texto of ['Revisa la evidencia del lavado', 'fotos iniciales', 'la final de las fotos']) expect(FRASE.test(texto)).toBe(false);
  });
});
