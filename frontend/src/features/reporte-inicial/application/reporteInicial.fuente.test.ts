import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · T33 · RH15-65, RH15-67. No hay librería de pruebas de componentes ni de hooks: este contrato lee el código de la capa de datos del reporte y fija las
// reglas que no deben romperse por descuido (reloj del teléfono, consola, textos técnicos, consulta periódica y su limpieza).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const ARCHIVOS = [
  ['useReporteInicial', './useReporteInicial.ts'],
  ['consultaPeriodica', './consultaPeriodica.ts'],
  ['reporteApi', '../infrastructure/reporteApi.ts'],
  ['normalizar', '../domain/normalizar.ts'],
  ['errores', '../domain/errores.ts'],
  ['textos', '../domain/textos.ts'],
  ['acciones', '../domain/acciones.ts'],
  ['hallazgos', '../domain/hallazgos.ts'],
  ['geometria', '../domain/geometria.ts'],
  ['formulario', '../domain/formulario.ts'],
  ['useUrlFoto', './useUrlFoto.ts'],
  ['useAccionesReporte', './useAccionesReporte.ts'],
] as const;

describe.each(ARCHIVOS)('%s: reglas de la capa de datos', (_nombre, ruta) => {
  const codigo = sinComentarios(leer(ruta));

  it('no usa el reloj del teléfono: las horas las pone el servidor', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
  });

  it('no escribe nada en la consola (una foto o una URL firmada podrían filtrarse)', () => {
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
  });

  it('no deja pasar valores técnicos a pantalla', () => {
    expect(codigo).not.toMatch(/\{\s*(String\()?(error|e|err)\.(stack|name)\b/);
    expect(codigo).not.toMatch(/JSON\.stringify\s*\(/);
  });
});

describe('useReporteInicial', () => {
  const codigo = sinComentarios(leer('./useReporteInicial.ts'));

  it('crea o retoma el reporte (idempotente) y, si el servicio ya no está en inspección inicial, solo lo lee', () => {
    expect(codigo).toContain('reporteApi.crear(');
    expect(codigo).toContain("'ESTADO_SERVICIO_INVALIDO'");
    expect(codigo).toContain('reporteApi.obtener(');
  });

  it('consulta cada 3 s SOLO mientras se genera, con la consulta periódica (temporizadores), y la detiene al salir', () => {
    expect(codigo).toContain('iniciarConsultaPeriodica');
    expect(codigo).toContain('intervaloDeConsultaMs');
    expect(codigo).not.toMatch(/setInterval\s*\(/);
    // El efecto devuelve la función que la detiene.
    expect(codigo).toMatch(/return iniciarConsultaPeriodica</);
  });

  it('un fallo de red durante la consulta no borra lo que ya se ve: marca sin conexión y sigue', () => {
    expect(codigo).toContain('setSinConexion');
    expect(codigo).not.toMatch(/alFallar:[^)]*setVista\(null\)/);
  });

  it('no escribe estado después de desmontar', () => {
    expect(codigo).toMatch(/montado\.current && /);
  });
});

describe('consultaPeriodica', () => {
  const codigo = sinComentarios(leer('./consultaPeriodica.ts'));

  it('usa temporizadores, nunca un intervalo fijo (no pisa peticiones) y limpia al detener', () => {
    expect(codigo).toContain('setTimeout');
    expect(codigo).toContain('clearTimeout');
    expect(codigo).not.toMatch(/setInterval\s*\(/);
  });
});

describe('reporteApi', () => {
  const codigo = sinComentarios(leer('../infrastructure/reporteApi.ts'));

  it('toda respuesta se comprueba antes de llegar a una pantalla', () => {
    expect(codigo).toContain('normalizarRespuesta(');
    expect(codigo).toContain('normalizarAvisos(');
    expect(codigo).toContain('normalizarPendientes(');
  });

  it('no manda ni guarda la URL firmada ni las fotos en ningún sitio', () => {
    expect(codigo).not.toMatch(/AsyncStorage|SecureStore|localStorage/);
  });
});
