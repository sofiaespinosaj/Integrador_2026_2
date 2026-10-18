import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { VARIABLES_DANOS } from './configuracion-danos.js';

// HU15 · T26 · RNF-04 — Contrato de fuente: ningún valor real en el repositorio. Las variables se documentan en .env.example SIN valores, y ni el
// código ni sus pruebas (salvo valores de juguete) traen una llave, una URL o un modelo de un proveedor real.
const RAIZ_BACKEND = join(import.meta.dirname, '..', '..', '..');
const leer = (ruta: string) => readFileSync(ruta, 'utf8').replace(/\r\n/g, '\n');

function archivos(carpeta: string, acumulado: string[] = []): string[] {
  for (const nombre of readdirSync(carpeta)) {
    const ruta = join(carpeta, nombre);
    if (statSync(ruta).isDirectory()) archivos(ruta, acumulado);
    else if (nombre.endsWith('.ts')) acumulado.push(ruta);
  }
  return acumulado;
}

describe('.env.example documenta las variables del detector sin valores', () => {
  const ejemplo = leer(join(RAIZ_BACKEND, '.env.example'));

  it('cada variable DANOS_* y VISION_* aparece, y ninguna lleva un valor', () => {
    for (const variable of VARIABLES_DANOS) {
      const lineas = ejemplo.split('\n').filter((l) => new RegExp(`^#?\\s*${variable}=`).test(l));
      expect(lineas.length, variable).toBeGreaterThan(0);
      for (const linea of lineas) {
        const valor = linea.replace(new RegExp(`^#?\\s*${variable}=`), '').replace(/\(.*$/, '').trim();
        expect(valor, linea).toBe('');
      }
    }
  });

  it('DANOS_IA_ACTIVA está comentada (apagada por defecto) y la llave nunca trae valor', () => {
    expect(ejemplo).toMatch(/^# DANOS_IA_ACTIVA=/m);
    expect(ejemplo).not.toMatch(/^DANOS_IA_ACTIVA=\s*true/im);
    expect(ejemplo).toMatch(/^VISION_API_KEY=\s*$/m);
  });

  it('ninguna línea del ejemplo parece una llave real', () => {
    expect(ejemplo).not.toMatch(/sk-[A-Za-z0-9_-]{16,}/);
    expect(ejemplo).not.toMatch(/Bearer\s+[A-Za-z0-9._-]{16,}/);
  });
});

describe('el código de producción no trae llaves, proveedores ni modelos reales', () => {
  const produccion = archivos(join(RAIZ_BACKEND, 'src')).filter((r) => !r.endsWith('.spec.ts') &&!/[\\/]testing[\\/]/.test(r));

  it('hay código que revisar', () => {
    expect(produccion.length).toBeGreaterThan(50);
  });

  it('ni llaves con forma real ni nombres de proveedores o de modelos de IA', () => {
    for (const ruta of produccion) {
      const sinComentarios = leer(ruta).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(sinComentarios, ruta).not.toMatch(/sk-[A-Za-z0-9_-]{16,}/);
      expect(sinComentarios, ruta).not.toMatch(/['"`](?:deepseek|kavanti|gpt-|claude-|gemini)/i);
    }
  });
});
