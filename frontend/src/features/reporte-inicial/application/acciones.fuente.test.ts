import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · T35 · RH15-49, RH15-67 — Contrato de fuente de los hooks de las acciones del conductor y de la URL firmada de las fotos.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('useAccionesReporte', () => {
  const codigo = sinComentarios(leer('./useAccionesReporte.ts'));

  it('protege cada acción del doble toque con una referencia (responde en el mismo instante)', () => {
    expect(codigo).toMatch(/enCurso\s*=\s*useRef\(false\)/);
    expect(codigo).toMatch(/if \(enCurso\.current\) return false/);
    expect(codigo).toMatch(/finally \{[\s\S]*enCurso\.current = false/);
  });

  it('tras cada acción vuelve a leer el reporte del servidor (la pantalla nunca inventa el estado) y, ante un 409, también', () => {
    expect(codigo).toContain('reporteApi.obtener(');
    expect(codigo).toMatch(/await accion\(\);\s*await refrescar\(\)/);
    expect(codigo).toMatch(/e\.status === 409\) await refrescar\(\)/);
  });

  it('usa las rutas del servidor: auditar (confirmar/descartar), agregar, enviar y ajustar', () => {
    for (const f of ['reporteApi.auditarHallazgo(', 'reporteApi.agregarHallazgo(', 'reporteApi.enviar(', 'reporteApi.ajustar(']) expect(codigo, f).toContain(f);
    expect(codigo).toContain("{ estado: 'confirmado' }");
    expect(codigo).toContain("{ estado: 'descartado' }");
  });

  it('ante un error muestra el mensaje en español, nunca el texto técnico', () => {
    expect(codigo).toContain('e instanceof ErrorReporteApp ? e.message : MENSAJE_GENERICO');
  });
});

describe('useUrlFoto', () => {
  const codigo = sinComentarios(leer('./useUrlFoto.ts'));

  it('pide la URL firmada al servidor y la renueva con un temporizador, nunca con el reloj del teléfono', () => {
    expect(codigo).toContain('reporteApi');
    expect(codigo).toContain('.url(servicioId, fotoId)');
    expect(codigo).toContain('esperaParaRenovarUrlMs(');
    expect(codigo).toContain('setTimeout(pedir');
    expect(codigo).not.toMatch(/Date\.now|new Date/);
  });

  it('limpia el temporizador al salir y no escribe estado después de desmontar', () => {
    expect(codigo).toMatch(/clearTimeout\(temporizador\)/);
    expect(codigo).toMatch(/if \(!activo\) return/);
  });

  it('la URL vive solo en memoria: no se guarda en ningún almacenamiento', () => {
    expect(codigo).not.toMatch(/AsyncStorage|SecureStore|localStorage|FileSystem/);
  });
});
