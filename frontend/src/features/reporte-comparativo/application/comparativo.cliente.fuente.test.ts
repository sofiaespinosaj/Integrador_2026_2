import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU19 · T57. No hay librería de pruebas de hooks: este contrato lee el código de los hooks del CLIENTE y fija las reglas que no deben romperse por descuido (reloj del
// teléfono, consola, nada guardado en el teléfono, el doble toque, y que un fallo del aviso no moleste ni invente estado).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const ARCHIVOS = [
  ['useReporteComparativoCliente', './useReporteComparativoCliente.ts'],
  ['useResponderComparativo', './useResponderComparativo.ts'],
  ['useEstadoReporteComparativo', './useEstadoReporteComparativo.ts'],
  ['respuestaCliente', '../domain/respuestaCliente.ts'],
] as const;

describe.each(ARCHIVOS)('%s: reglas de la capa de datos', (_nombre, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('no usa el reloj del teléfono, la consola ni guarda nada en el teléfono', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
    expect(codigo).not.toMatch(/AsyncStorage|SecureStore|localStorage/);
  });

  it('no deja pasar valores técnicos a pantalla', () => {
    expect(codigo).not.toMatch(/\{\s*(String\()?(error|e|err)\.(stack|name)\b/);
    expect(codigo).not.toMatch(/JSON\.stringify\s*\(/);
  });
});

describe('useReporteComparativoCliente', () => {
  const codigo = sinComentarios(leer('./useReporteComparativoCliente.ts'));
  it('solo LEE (nunca crea el reporte), con el foco de la pantalla', () => {
    expect(codigo).toContain('useFocusEffect');
    expect(codigo).toContain('comparativoApi.obtenerComoCliente');
    expect(codigo).not.toMatch(/comparativoApi\.(crear|auditar|agregar|confirmar)\b/);
  });
  it('un 404 (el conductor aún no confirmó) no es un error: es «todavía no hay reporte»', () => {
    expect(codigo).toContain('REPORTE_NO_ENCONTRADO');
  });
});

describe('useResponderComparativo', () => {
  const codigo = sinComentarios(leer('./useResponderComparativo.ts'));
  it('valida antes de mandar, se protege del doble toque con una referencia y muestra el error en español', () => {
    expect(codigo).toContain('validarRespuesta(');
    expect(codigo).toMatch(/enCurso\.current/);
    expect(codigo).toContain('construirEntradaRespuesta(');
    expect(codigo).toContain('comparativoApi.responder');
    expect(codigo).toContain('MENSAJE_GENERICO');
  });
});

describe('useEstadoReporteComparativo', () => {
  const codigo = sinComentarios(leer('./useEstadoReporteComparativo.ts'));
  it('solo LEE el estado liviano, con el foco; un fallo deja el aviso sin mostrar (no inventa estado)', () => {
    expect(codigo).toContain('useFocusEffect');
    expect(codigo).toContain('comparativoApi.estado');
    expect(codigo).toContain('setEstado(null)');
  });
});
