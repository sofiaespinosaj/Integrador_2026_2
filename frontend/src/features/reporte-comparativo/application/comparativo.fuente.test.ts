import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU19 · T37. No hay librería de pruebas de hooks: este contrato lee el código de la capa de datos y fija las reglas que no deben romperse por descuido
// (reloj del teléfono, consola, nada guardado en el teléfono, sondeo solo mientras se genera y con limpieza, URL firmada solo en memoria).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const ARCHIVOS = [
  ['useReporteComparativo', './useReporteComparativo.ts'],
  ['useAccionesComparativo', './useAccionesComparativo.ts'],
  ['controladorAcciones', './controladorAcciones.ts'],
  ['ocupacion', '../domain/ocupacion.ts'],
  ['useUrlFotoComparativo', './useUrlFotoComparativo.ts'],
  ['comparativoApi', '../infrastructure/comparativoApi.ts'],
  ['normalizar', '../domain/normalizar.ts'],
  ['errores', '../domain/errores.ts'],
  ['acciones', '../domain/acciones.ts'],
  ['tipos', '../domain/tipos.ts'],
] as const;

describe.each(ARCHIVOS)('%s: reglas de la capa de datos', (_nombre, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('no usa el reloj del teléfono: las horas las pone el servidor', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
  });

  it('no escribe en la consola ni guarda nada en el teléfono', () => {
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
    expect(codigo).not.toMatch(/AsyncStorage|SecureStore|localStorage/);
  });

  it('no deja pasar valores técnicos a pantalla', () => {
    expect(codigo).not.toMatch(/\{\s*(String\()?(error|e|err)\.(stack|name)\b/);
    expect(codigo).not.toMatch(/JSON\.stringify\s*\(/);
  });
});

describe('useReporteComparativo', () => {
  const codigo = sinComentarios(leer('./useReporteComparativo.ts'));
  it('sondea con iniciarConsultaPeriodica y el intervalo del dominio (solo mientras genera), y lo limpia', () => {
    expect(codigo).toContain('iniciarConsultaPeriodica');
    expect(codigo).toContain('intervaloDeConsultaMs');
    expect(codigo).toMatch(/return\s+iniciarConsultaPeriodica|return\s+\(\)\s*=>/);
  });
  it('crea o retoma con POST; si el servicio ya no está en camino de regreso, solo lee', () => {
    expect(codigo).toContain('comparativoApi.crear');
    expect(codigo).toContain('ESTADO_SERVICIO_INVALIDO');
    expect(codigo).toContain('comparativoApi.obtener');
  });
});

describe('controladorAcciones y useAccionesComparativo', () => {
  const controlador = sinComentarios(leer('./controladorAcciones.ts'));
  const hook = sinComentarios(leer('./useAccionesComparativo.ts'));
  it('se protege del doble toque POR OBJETIVO y relee el reporte del servidor al terminar o ante un 409', () => {
    expect(controlador).toContain('reservar(ocupadas, clave)');
    expect(controlador).toContain('api.obtener');
    expect(controlador).toContain('409');
    expect(controlador).toContain('claveDiferencia(');
    expect(controlador).toContain('claveAngulo(');
  });
  it('el hook no vuelve a tener un booleano único de «ocupado» para todo: delega en el controlador y expone el estado por objetivo', () => {
    expect(hook).toContain('crearControladorAcciones');
    expect(hook).toContain('estaOcupado');
    expect(hook).not.toMatch(/useState\(false\)/);
  });
});

describe('useUrlFotoComparativo', () => {
  const codigo = sinComentarios(leer('./useUrlFotoComparativo.ts'));
  it('renueva con temporizador, lo cancela y no guarda la URL fuera de la memoria', () => {
    expect(codigo).toContain('esperaParaRenovarUrlMs');
    expect(codigo).toContain('clearTimeout');
    expect(codigo).not.toMatch(/localStorage|AsyncStorage|FileSystem/);
  });
});
