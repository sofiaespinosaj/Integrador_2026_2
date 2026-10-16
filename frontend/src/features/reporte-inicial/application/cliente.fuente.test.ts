import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// HU15 · T38 · RH15-36, RH15-37, RH15-67. Contrato de fuente de los hooks del cliente: solo leen, no usan el reloj del teléfono, y el recordatorio se limpia.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

const ARCHIVOS = [
  ['usePendientesReporte', './usePendientesReporte.ts'],
  ['useRecordatorioReporte', './useRecordatorioReporte.ts'],
  ['useResponderReporte', './useResponderReporte.ts'],
  ['recordatorio', './recordatorio.ts'],
  ['respuesta', '../domain/respuesta.ts'],
] as const;

describe.each(ARCHIVOS)('%s: reglas', (_n, ruta) => {
  const codigo = sinComentarios(leer(ruta));
  it('no usa el reloj del teléfono ni escribe en la consola ni guarda nada en el teléfono', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|Date\.parse\s*\(/);
    expect(codigo).not.toMatch(/console\.(log|warn|error|info)\s*\(/);
    expect(codigo).not.toMatch(/AsyncStorage|SecureStore|localStorage/);
  });
});

describe('usePendientesReporte', () => {
  const codigo = sinComentarios(leer('./usePendientesReporte.ts'));
  it('solo LEE, con el foco de la pantalla (así el banner desaparece al volver de responder), y un fallo deja la lista vacía', () => {
    expect(codigo).toContain('useFocusEffect');
    expect(codigo).toContain('reporteApi');
    expect(codigo).toContain('.pendientes()');
    expect(codigo).not.toMatch(/\.responder\(|\.enviar\(|\.crear\(/);
    expect(codigo).toContain('setPendientes([])');
  });
});

describe('useRecordatorioReporte', () => {
  const codigo = sinComentarios(leer('./useRecordatorioReporte.ts'));
  it('usa el recordatorio de 10 minutos con temporizadores (no setInterval) y lo devuelve al efecto para detenerlo al salir', () => {
    expect(codigo).toContain('iniciarRecordatorio(');
    expect(codigo).toMatch(/return iniciarRecordatorio\(/);
    expect(codigo).not.toMatch(/setInterval\s*\(/);
  });

  it('pregunta al servidor si sigue pendiente (la vuelta se detiene al responder) y ofrece «Ver reporte» y «Más tarde»', () => {
    expect(codigo).toContain('hayPendiente');
    expect(codigo).toContain('Ver reporte');
    expect(codigo).toContain('Más tarde');
  });

  it('solo se activa con pendientes', () => {
    expect(codigo).toMatch(/if \(!activo\) return undefined/);
  });
});

describe('useResponderReporte', () => {
  const codigo = sinComentarios(leer('./useResponderReporte.ts'));
  it('valida antes de mandar y protege del doble toque con una referencia', () => {
    expect(codigo).toContain('validarRespuestaCliente(');
    expect(codigo).toMatch(/enCurso\s*=\s*useRef\(false\)/);
    expect(codigo).toMatch(/if \(enCurso\.current\) return null/);
    expect(codigo).toMatch(/finally \{[\s\S]*enCurso\.current = false/);
  });

  it('ante un error muestra el mensaje en español, nunca el texto técnico', () => {
    expect(codigo).toContain('e instanceof ErrorReporteApp ? e.message : MENSAJE_GENERICO');
  });
});
