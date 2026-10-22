import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// HU18 · CA-25, RH18-92, D10. «Fotos finales» es el nombre de la inspección final de HU18 (otra tabla, otro momento). Las pantallas y avisos de
// HU16 (evidencias del lavado) y HU17 (el cliente ve el lavado) no pueden usarlo: hablan de «evidencia del lavado». Falla si alguien lo escribe fuera
// de los archivos de la inspección final.
const RAIZ_SRC = fileURLToPath(new URL('../../../', import.meta.url));
const FRASE = /fotos?\s+finales|fotograf[ií]as\s+finales/i;

// Dónde SÍ puede aparecer: el módulo de la inspección (lista y resumen de la final) y la pantalla de la final.
const PERMITIDO = (rutaRelativa: string) => rutaRelativa.startsWith('features/inspeccion/') || rutaRelativa.startsWith('app/inspeccion-final/');

const esCodigo = (nombre: string) => /\.(ts|tsx)$/.test(nombre) && !/\.(test|spec)\.(ts|tsx)$/.test(nombre);
function archivos(carpeta: string): string[] {
  return readdirSync(carpeta).flatMap((nombre) => {
    const ruta = join(carpeta, nombre);
    return statSync(ruta).isDirectory() ? archivos(ruta) : esCodigo(nombre) ? [ruta] : [];
  });
}
const rel = (ruta: string) => relative(RAIZ_SRC, ruta).split(sep).join('/');
const leer = (rutaRelativa: string) => readFileSync(join(RAIZ_SRC, rutaRelativa), 'utf8');

describe('el detector de la frase funciona (si no detectara, las pruebas de abajo no valdrían)', () => {
  it('detecta las dos formas y distingue lo que no es la frase', () => {
    for (const texto of ['Revisa las fotos finales', 'Revisa las fotografías finales del resultado', 'FOTOS FINALES', 'Aún no hay fotos  finales']) expect(FRASE.test(texto)).toBe(true);
    for (const texto of ['Revisa la evidencia del lavado.', 'fotos iniciales', 'la final de las fotos', 'Inspección final cerrada']) expect(FRASE.test(texto)).toBe(false);
  });

  it('el permitido solo cubre los archivos de la inspección final', () => {
    expect(PERMITIDO('features/inspeccion/domain/inspeccionFinal.ts')).toBe(true);
    expect(PERMITIDO('app/inspeccion-final/[servicioId].tsx')).toBe(true);
    for (const otro of ['features/servicios/domain/notificacionesLavado.ts', 'features/conductor/presentation/ModalVisorEvidencias.tsx', 'app/(app)/servicios/[id].tsx']) {
      expect(PERMITIDO(otro)).toBe(false);
    }
  });
});

describe('CA-25 · «fotos finales» solo en la inspección final', () => {
  it('ningún archivo de la app fuera de la inspección final usa «fotos finales» o «fotografías finales»', () => {
    const con = archivos(RAIZ_SRC).map(rel).filter((r) => !PERMITIDO(r) && FRASE.test(leer(r)));
    expect(con).toEqual([]);
  });

  it.each([
    'features/servicios/domain/notificacionesLavado.ts',
    'features/servicios/application/NotificacionesLavadoContext.tsx',
    'features/conductor/presentation/ModalVisorEvidencias.tsx',
    'features/conductor/presentation/ModalPreviewEvidencia.tsx',
    'features/conductor/presentation/PantallaDetalleServicioConductor.tsx',
  ])('%s (HU16/HU17) existe y no usa la frase', (archivo) => {
    expect(FRASE.test(leer(archivo)), archivo).toBe(false);
  });

  it('el aviso de HU17 sigue diciendo «Revisa la evidencia del lavado.»', () => {
    expect(leer('features/servicios/domain/notificacionesLavado.ts')).toContain('Revisa la evidencia del lavado.');
  });
});

// HU18 · CA-5 (sin IA) en la app: los archivos de la inspección final no llaman a ningún proveedor de IA ni de visión ni hacen peticiones por su cuenta
// (la única salida es el cliente del backend, `@/core/api/client`, a través de inspeccionFinalApi).
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const PROHIBIDO = /\bfetch\s*\(|from\s+['"]axios['"]|XMLHttpRequest|openai|anthropic|gemini|rekognition|VISION_|DANOS_IA|EXPO_PUBLIC_[A-Z_]*(VISION|IA)\b/i;
const ARCHIVOS_DE_LA_FINAL = [
  'app/inspeccion-final/[servicioId].tsx',
  'features/inspeccion/application/casosFinal.ts',
  'features/inspeccion/application/useAvanceInspeccionFinal.ts',
  'features/inspeccion/application/useFotoInicialGuia.ts',
  'features/inspeccion/application/useInspeccionFinal.ts',
  'features/inspeccion/domain/estadoFinal.ts',
  'features/inspeccion/domain/guiaFoto.ts',
  'features/inspeccion/domain/inspeccionFinal.ts',
  'features/inspeccion/domain/tiposFinal.ts',
  'features/inspeccion/infrastructure/inspeccionFinalApi.ts',
  'features/inspeccion/presentation/GuiaFotoInicial.tsx',
  'features/inspeccion/presentation/ListaAngulosFinal.tsx',
  'features/inspeccion/presentation/ResumenInspeccionFinal.tsx',
  'features/inspeccion/presentation/SelectorExcepcion.tsx',
];

describe('CA-5 · sin IA ni red propia en la app', () => {
  it('el detector funciona', () => {
    for (const codigo of ["await fetch('https://x')", "import axios from 'axios';", 'const k = process.env.VISION_API_KEY', "new OpenAI()"]) expect(PROHIBIDO.test(sinComentarios(codigo))).toBe(true);
    expect(PROHIBIDO.test(sinComentarios("// usa fetch(x) y openai\nimport { api } from '@/core/api/client';"))).toBe(false);
  });

  it.each(ARCHIVOS_DE_LA_FINAL)('%s no llama IA, visión ni red por su cuenta', (archivo) => {
    expect(PROHIBIDO.test(sinComentarios(leer(archivo))), archivo).toBe(false);
  });

  it('la única salida a la red de la final es el cliente del backend', () => {
    expect(sinComentarios(leer('features/inspeccion/infrastructure/inspeccionFinalApi.ts'))).toContain("from '@/core/api/client'");
  });
});
