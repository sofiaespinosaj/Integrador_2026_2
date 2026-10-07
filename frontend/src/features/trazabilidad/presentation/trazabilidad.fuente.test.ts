import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// No hay librería de pruebas de componentes: estas pruebas leen el código de `features/trazabilidad` y fijan lo que no
// debe romperse por descuido: tokens del tema y `tipografia`, el reloj del teléfono fuera, y nada de actor, rol ni motivo.
const RAIZ = new URL('../', import.meta.url);
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const ARCHIVOS = (readdirSync(RAIZ, { recursive: true }) as string[])
  .map((ruta) => ruta.replaceAll('\\', '/'))
  .filter((ruta) => /\.(ts|tsx)$/.test(ruta) && !/\.test\.ts$/.test(ruta));
const codigoDe = (ruta: string) => sinComentarios(readFileSync(new URL(ruta, RAIZ), 'utf8'));

describe('features/trazabilidad: archivos', () => {
  it('encuentra el código a revisar', () => {
    expect(ARCHIVOS).toEqual(
      expect.arrayContaining([
        'domain/lineaDeTiempo.ts',
        'domain/aplicadorOrdenado.ts',
        'infrastructure/trazabilidad.api.ts',
        'application/useTrazabilidad.ts',
        'presentation/LineaDeTiempo.tsx',
        'presentation/IndicadorConexion.tsx',
      ]),
    );
  });
});

describe.each(ARCHIVOS)('%s', (ruta) => {
  const codigo = codigoDe(ruta);

  it('sin colores hexadecimales sueltos ni fuentes propias ni tamaños escritos a mano', () => {
    expect(codigo).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(codigo).not.toMatch(/fontFamily/);
    expect(codigo).not.toMatch(/fontSize\s*:/);
  });

  it('sin el reloj del teléfono (la hora es la del servidor)', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(/);
    expect(codigo).not.toMatch(/new\s+Date\s*\(/);
    expect(codigo).not.toMatch(/Date\.parse\s*\(/);
  });

  it('sin console.* (un evento en vivo trae la dirección: nunca se registra)', () => {
    expect(codigo).not.toMatch(/console\./);
  });

  it('sin actor, rol ni motivo (el cliente no los recibe)', () => {
    expect(codigo).not.toMatch(/\b(actor|rol|motivo)\b/i);
  });
});

describe('tiempo real', () => {
  it('el canal es el único archivo que toca supabase-js, y el evento no se lee', () => {
    const usanSupabase = ARCHIVOS.filter((r) => /core\/lib\/supabase|@supabase\/supabase-js/.test(codigoDe(r)));
    expect(usanSupabase).toEqual(['infrastructure/canalServicio.ts']);
    expect(codigoDe('infrastructure/canalServicio.ts')).toMatch(/\(\)\s*=>\s*onCambio\(\)/);
  });

  it('el detalle usa useServicioEnVivo con la misma recarga y le pasa la conexión al indicador', () => {
    const detalle = sinComentarios(
      readFileSync(new URL('../../../app/(app)/servicios/[id]/index.tsx', import.meta.url), 'utf8'),
    );
    expect(detalle).toMatch(/useServicioEnVivo\(String\(id\),\s*recargarTodo\)/);
    expect(detalle).toMatch(/<IndicadorConexion[^>]*conexion=\{conexion\}/);
  });

  it('el aviso de respaldo solo sale cuando la conexión es «respaldo»', () => {
    const codigo = codigoDe('presentation/IndicadorConexion.tsx');
    expect(codigo).toMatch(/conexion\s*===\s*'respaldo'/);
    expect(codigo).toContain('Sin conexión en vivo; actualizando cada 15 s');
  });
});

describe('presentación', () => {
  it('la línea de tiempo usa la tipografía y los tokens del tema, y respeta «reducir movimiento»', () => {
    const codigo = codigoDe('presentation/LineaDeTiempo.tsx');
    expect(codigo).toContain("from '@/core/ui/tema'");
    expect(codigo).toContain('...tipografia.');
    expect(codigo).toContain('isReduceMotionEnabled');
    expect(codigo).toContain('minHeight');
  });

  it('no hay una segunda secuencia de hitos: sale de SECUENCIA_ACTIVA', () => {
    const codigo = codigoDe('domain/lineaDeTiempo.ts');
    expect(codigo).toContain('SECUENCIA_ACTIVA');
    expect(codigo).not.toMatch(/conductor_asignado/);
  });
});
