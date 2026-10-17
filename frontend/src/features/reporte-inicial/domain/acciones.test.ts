import { describe, expect, it } from 'vitest';
import { accionReporteTarjeta, accionesConductor, intervaloDeConsultaMs, motivoLlevarAlLavadero } from './acciones';
import type { EstadoReporte, VistaReporte } from './tipos';

// HU15 · T32 · RH15-47, RH15-63, RH15-65. Qué muestra y qué permite la pantalla del conductor según el estado del reporte, y por qué el botón
// «Llevar al lavadero» está deshabilitado. Todo puro, en español, sin NaN/undefined/null.
const FEO = /NaN|undefined|null|\[object/;
// Todas las cadenas que contiene un valor (los null del JSON no cuentan: aquí solo importa lo que se le MUESTRA a la persona).
const cadenas = (v: unknown): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(cadenas) : []);

const resumen = (cambios: Partial<VistaReporte['resumen'] & object> = {}) => ({ confirmados: 0, descartados: 0, agregados: 0, propuestos: 0, bajaConfianza: 0, ...cambios });
const vista = (estado: EstadoReporte, cambios: Partial<VistaReporte> = {}): VistaReporte => ({
  disponible: true,
  id: 'r1',
  version: 1,
  estado,
  sinRespuesta: false,
  fotos: [],
  hallazgos: [],
  generadoPor: 'manual',
  analisisParcial: false,
  ronda: 0,
  escalado: false,
  resumen: resumen(),
  ...cambios,
});

describe('accionesConductor: una fase por estado del reporte', () => {
  it('generando: solo espera (con consulta periódica), sin botones, y avisa que puede tardar', () => {
    const a = accionesConductor(vista('generando'));
    expect(a.fase).toBe('generando');
    expect(a.puedeAuditar).toBe(false);
    expect(a.agregar).toBe(false);
    expect(a.enviar).toEqual({ visible: false, habilitado: false, motivo: null });
    expect(a.ajustar).toEqual({ visible: false });
    expect(a.mensaje).toBe('Generando reporte… Esto puede tardar un momento.');
  });

  it('borrador por revisar (IA) con hallazgos propuestos: audita, y «Enviar» está deshabilitado con el motivo y cuántos faltan', () => {
    const a = accionesConductor(vista('borrador_ia', { generadoPor: 'ia', resumen: resumen({ propuestos: 3, confirmados: 1 }) }));
    expect(a.fase).toBe('auditoria');
    expect(a.puedeAuditar).toBe(true);
    expect(a.agregar).toBe(true);
    expect(a.enviar).toEqual({ visible: true, habilitado: false, motivo: 'Revisa los 3 hallazgos pendientes antes de enviar.' });
  });

  it('un solo pendiente se dice en singular', () => {
    const a = accionesConductor(vista('borrador_ia', { resumen: resumen({ propuestos: 1 }) }));
    expect(a.enviar.motivo).toBe('Revisa el hallazgo pendiente antes de enviar.');
  });

  it('borrador sin pendientes: «Enviar al cliente» habilitado (también sin daños registrados)', () => {
    for (const estado of ['borrador_ia', 'borrador_manual'] as const) {
      const a = accionesConductor(vista(estado, { resumen: resumen({ confirmados: 2 }) }));
      expect(a.enviar).toEqual({ visible: true, habilitado: true, motivo: null });
    }
    expect(accionesConductor(vista('borrador_manual')).enviar.habilitado).toBe(true);
  });

  it('borrador manual: dice por qué se elabora a mano', () => {
    expect(accionesConductor(vista('borrador_manual', { motivoManual: 'ia_apagada' })).mensaje).toBe('Este reporte se elabora a mano.');
    expect(accionesConductor(vista('borrador_manual', { motivoManual: 'tiempo_agotado' })).mensaje).toBe('No pudimos generar el reporte automático. Elabóralo a mano.');
    expect(accionesConductor(vista('borrador_manual', { motivoManual: 'ajuste_discrepancia' })).mensaje).toBe(
      'Versión nueva: revisa lo que el cliente marcó y ajusta el reporte.',
    );
  });

  it('un análisis parcial lo advierte', () => {
    const a = accionesConductor(vista('borrador_ia', { generadoPor: 'ia', analisisParcial: true }));
    expect(a.mensaje).toContain('El análisis automático quedó incompleto');
  });

  it('enviado al cliente: solo espera; sin respuesta lo dice; no se audita ni se envía otra vez', () => {
    const a = accionesConductor(vista('enviado_cliente'));
    expect(a).toMatchObject({ fase: 'esperando_cliente', puedeAuditar: false, agregar: false, enviar: { visible: false }, ajustar: { visible: false } });
    expect(a.mensaje).toBe('Enviado al cliente. Esperando su respuesta.');
    const s = accionesConductor(vista('enviado_cliente', { sinRespuesta: true }));
    expect(s.fase).toBe('sin_respuesta');
    expect(s.mensaje).toBe('El cliente no ha respondido en más de 24 horas. Contáctalo o pide ayuda a administración.');
  });

  it('con discrepancia: se puede ajustar (versión nueva) y se muestra lo que dijo el cliente', () => {
    const a = accionesConductor(
      vista('con_discrepancia', { respuesta: { respondidoAt: '2026-10-16T10:00:00.000Z', aceptado: false, conCorrecciones: false, comentario: 'No veo ese rayón' } }),
    );
    expect(a.fase).toBe('discrepancia');
    expect(a.ajustar).toEqual({ visible: true });
    expect(a.puedeAuditar).toBe(false);
    expect(a.enviar.visible).toBe(false);
    expect(a.mensaje).toBe('El cliente no estuvo de acuerdo con el reporte.');
  });

  it('escalado a administración tras varios rechazos: lo avisa, y el conductor aún puede ajustar', () => {
    const a = accionesConductor(vista('con_discrepancia', { escalado: true, ronda: 3, respuesta: { respondidoAt: '2026-10-16T10:00:00.000Z', aceptado: false, conCorrecciones: false } }));
    expect(a.ajustar.visible).toBe(true);
    expect(a.mensaje).toContain('Administración ya está al tanto');
  });

  it('aceptado: terminal, sin botones de edición; dice si fue con correcciones', () => {
    const a = accionesConductor(vista('aceptado', { respuesta: { respondidoAt: '2026-10-16T10:00:00.000Z', aceptado: true, conCorrecciones: true } }));
    expect(a).toMatchObject({ fase: 'aceptado', puedeAuditar: false, agregar: false, enviar: { visible: false }, ajustar: { visible: false } });
    expect(a.mensaje).toBe('El cliente aceptó el reporte con correcciones.');
    expect(accionesConductor(vista('aceptado')).mensaje).toBe('El cliente aceptó el reporte.');
  });

  it('reemplazado (no debería llegar a la pantalla): solo lectura', () => {
    expect(accionesConductor(vista('reemplazado'))).toMatchObject({ fase: 'reemplazado', puedeAuditar: false, enviar: { visible: false }, ajustar: { visible: false } });
  });

  it('el resumen de la respuesta anterior se pasa tal cual para que el conductor lo vea al ajustar', () => {
    const a = accionesConductor(vista('borrador_manual', { motivoManual: 'ajuste_discrepancia', respuestaAnterior: { comentario: 'No coincide con la foto' } }));
    expect(a.comentarioAnterior).toBe('No coincide con la foto');
    expect(accionesConductor(vista('borrador_manual')).comentarioAnterior).toBeNull();
  });

  it('ningún texto de ninguna fase muestra NaN, undefined ni null, ni con resúmenes raros', () => {
    for (const estado of ['generando', 'borrador_ia', 'borrador_manual', 'enviado_cliente', 'aceptado', 'con_discrepancia', 'reemplazado'] as const) {
      const a = accionesConductor(vista(estado, { resumen: { confirmados: Number.NaN, descartados: -1, agregados: 0, propuestos: Number.NaN, bajaConfianza: 0 } }));
      expect(cadenas(a).join('|'), estado).not.toMatch(FEO);
    }
  });

  it('un estado desconocido es solo lectura (falla cerrado: no deja enviar ni auditar)', () => {
    const a = accionesConductor(vista('inventado' as EstadoReporte));
    expect(a).toMatchObject({ puedeAuditar: false, agregar: false, enviar: { visible: false }, ajustar: { visible: false } });
  });
});

describe('intervaloDeConsultaMs: la consulta periódica solo mientras se genera (RH15-04)', () => {
  it('generando → cada 3 s; cualquier otro estado → no consulta', () => {
    expect(intervaloDeConsultaMs('generando')).toBe(3000);
    for (const estado of ['borrador_ia', 'borrador_manual', 'enviado_cliente', 'aceptado', 'con_discrepancia', 'reemplazado', 'raro', undefined]) {
      expect(intervaloDeConsultaMs(estado)).toBeNull();
    }
  });
});

describe('motivoLlevarAlLavadero: el botón «Llevar al lavadero» (RH15-47)', () => {
  it('solo con el reporte ACEPTADO está habilitado', () => {
    expect(motivoLlevarAlLavadero('aceptado')).toEqual({ habilitado: true, motivo: null });
  });

  it.each([
    [null, 'Falta elaborar el reporte de estado inicial'],
    ['generando', 'Generando reporte…'],
    ['borrador_ia', 'Falta enviar el reporte al cliente'],
    ['borrador_manual', 'Falta enviar el reporte al cliente'],
    ['enviado_cliente', 'Falta que el cliente acepte el reporte'],
    ['con_discrepancia', 'El cliente no aceptó: revísalo con él'],
  ])('reporte %s → deshabilitado con «%s»', (estado, motivo) => {
    expect(motivoLlevarAlLavadero(estado)).toEqual({ habilitado: false, motivo });
  });

  it.each([undefined, '', 'reemplazado', 'raro', 3, 'constructor'])('un estado raro (%j) también queda deshabilitado, con un motivo claro', (estado) => {
    const r = motivoLlevarAlLavadero(estado as never);
    expect(r.habilitado).toBe(false);
    expect(r.motivo).toBe('Falta que el cliente acepte el reporte');
    expect(r.motivo).not.toMatch(FEO);
  });

  it('«undefined» (todavía no se sabe) nunca es habilitado', () => {
    expect(motivoLlevarAlLavadero(undefined as never).habilitado).toBe(false);
  });
});

describe('accionReporteTarjeta: el texto del botón del reporte en la tarjeta del servicio (RH15-63)', () => {
  it.each([
    [{ estado: null }, 'Elaborar reporte de estado inicial', 'Falta elaborar el reporte de estado inicial'],
    [{ estado: 'generando' }, 'Ver reporte de estado inicial', 'Generando reporte…'],
    [{ estado: 'borrador_ia' }, 'Revisar y enviar el reporte', 'Borrador por revisar'],
    [{ estado: 'borrador_manual' }, 'Revisar y enviar el reporte', 'Borrador por elaborar'],
    [{ estado: 'enviado_cliente' }, 'Ver reporte enviado', 'Enviado al cliente'],
    [{ estado: 'enviado_cliente', sinRespuesta: true }, 'Ver reporte enviado', 'El cliente no ha respondido'],
    [{ estado: 'con_discrepancia' }, 'Revisar respuesta del cliente', 'El cliente no estuvo de acuerdo'],
    [{ estado: 'aceptado' }, 'Ver reporte aceptado', 'Aceptado por el cliente'],
    [{ estado: 'raro' }, 'Ver reporte de estado inicial', 'Estado desconocido'],
  ])('%j → «%s» · «%s»', (reporte, texto, ayuda) => {
    expect(accionReporteTarjeta(reporte)).toEqual({ texto, ayuda });
  });

  it('«sin respuesta» solo cambia «enviado al cliente»', () => {
    expect(accionReporteTarjeta({ estado: 'aceptado', sinRespuesta: true }).ayuda).toBe('Aceptado por el cliente');
  });
});
