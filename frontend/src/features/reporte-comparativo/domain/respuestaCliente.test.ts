import { describe, expect, it } from 'vitest';
import {
  AVISO_CLIENTE_IA,
  AVISO_CLIENTE_MANUAL,
  LIMITE_COMENTARIO_MARCA,
  LIMITE_COMENTARIO_RESPUESTA,
  accionesCliente,
  construirEntradaRespuesta,
  etiquetaAccesibleDiferenciaCliente,
  textoBannerCliente,
  textoDeLaVista,
  textoEstadoCliente,
  validarRespuesta,
  type BorradorComparativo,
} from './respuestaCliente';
import type { VistaComparativoCliente } from './tipos';

// HU19 · T57 · RH19-41 a RH19-47, CA 26 a 29 — La respuesta del CLIENTE al reporte comparativo: validar (con o sin observaciones) o «No estoy de acuerdo», que EXIGE un comentario.
// PURO y en español: la pantalla solo lo pinta y lo que se manda al servidor sale solo de aquí. Los topes son los del servidor (500 el comentario, 280 el de una diferencia).
const vacio: BorradorComparativo = { comentario: '', marcas: {} };
const vista = (estado: string, extra: Partial<VistaComparativoCliente> = {}): VistaComparativoCliente => ({
  estado: estado as VistaComparativoCliente['estado'],
  modo: 'manual',
  textoModo: '',
  sinBasePreexistentes: false,
  reporteInicialDisponible: true,
  advertencias: [],
  porcentajeProvisional: false,
  explicacionPorcentaje: '',
  explicacionCobertura: '',
  angulosExigidos: 0,
  angulosComparables: 0,
  sinRespuesta: false,
  angulos: [],
  ...extra,
});

describe('validarRespuesta', () => {
  it('validar sin nada es válido (sin observaciones)', () => {
    expect(validarRespuesta('validar', vacio)).toEqual({ valido: true, error: null });
  });

  it('no estar de acuerdo EXIGE un comentario con texto', () => {
    for (const comentario of ['', '   ', '\n\t']) {
      const r = validarRespuesta('desacuerdo', { comentario, marcas: {} });
      expect(r.valido).toBe(false);
      expect(r.error).toMatch(/comentario/);
    }
    expect(validarRespuesta('desacuerdo', { comentario: 'No coincide con mi vehículo', marcas: {} })).toEqual({ valido: true, error: null });
  });

  it('el comentario no pasa de 500 y el de una diferencia no pasa de 280', () => {
    expect(LIMITE_COMENTARIO_RESPUESTA).toBe(500);
    expect(LIMITE_COMENTARIO_MARCA).toBe(280);
    expect(validarRespuesta('validar', { comentario: 'x'.repeat(501), marcas: {} }).valido).toBe(false);
    expect(validarRespuesta('validar', { comentario: 'x'.repeat(500), marcas: {} }).valido).toBe(true);
    expect(validarRespuesta('validar', { comentario: '', marcas: { d1: { marcada: true, comentario: 'x'.repeat(281) } } }).valido).toBe(false);
  });
});

describe('construirEntradaRespuesta', () => {
  it('validar sin nada manda solo la decisión', () => {
    expect(construirEntradaRespuesta('validar', vacio)).toEqual({ decision: 'validar' });
  });

  it('recorta el comentario, omite el vacío y manda solo las diferencias señaladas o comentadas', () => {
    const borrador: BorradorComparativo = {
      comentario: '  Todo bien salvo el golpe  ',
      marcas: {
        d1: { marcada: true, comentario: '  No lo vi así  ' },
        d2: { marcada: false, comentario: '' },
        d3: { marcada: false, comentario: 'solo un comentario' },
        d4: { marcada: true, comentario: '' },
      },
    };
    expect(construirEntradaRespuesta('validar', borrador)).toEqual({
      decision: 'validar',
      comentario: 'Todo bien salvo el golpe',
      marcas: [{ diferenciaId: 'd1', comentario: 'No lo vi así' }, { diferenciaId: 'd3', comentario: 'solo un comentario' }, { diferenciaId: 'd4' }],
    });
  });

  it('el desacuerdo manda la decisión y el comentario', () => {
    expect(construirEntradaRespuesta('desacuerdo', { comentario: ' no ', marcas: {} })).toEqual({ decision: 'desacuerdo', comentario: 'no' });
  });
});

describe('accionesCliente', () => {
  it('solo responde con el reporte confirmado por el conductor; todo lo demás es solo lectura', () => {
    expect(accionesCliente(vista('confirmado_conductor'))).toMatchObject({ fase: 'pendiente', puedeResponder: true });
    expect(accionesCliente(vista('confirmado_conductor', { sinRespuesta: true }))).toMatchObject({ fase: 'sin_respuesta', puedeResponder: true });
    for (const [estado, fase] of [['validado_cliente', 'validado'], ['con_desacuerdo', 'con_desacuerdo'], ['resuelto_admin', 'resuelto']] as const) {
      expect(accionesCliente(vista(estado))).toMatchObject({ fase, puedeResponder: false });
    }
  });

  it('un estado desconocido o un borrador (que el servidor no manda) falla cerrado', () => {
    for (const estado of ['borrador_ia', 'generando', 'inventado']) expect(accionesCliente(vista(estado))).toMatchObject({ fase: 'desconocida', puedeResponder: false });
  });
});

describe('textoBannerCliente: el cliente SIEMPRE puede volver a abrir el reporte', () => {
  it('pendiente: invita a revisarlo; después de responder o resolver: dice en qué quedó (y deja abrirlo)', () => {
    expect(textoBannerCliente('confirmado_conductor')).toBe('Tienes el reporte comparativo de tu vehículo por revisar.');
    expect(textoBannerCliente('validado_cliente')).toMatch(/Validaste/);
    expect(textoBannerCliente('con_desacuerdo')).toMatch(/revisión/);
    expect(textoBannerCliente('resuelto_admin')).toMatch(/resolvió/i);
  });

  it('sin reporte, en generación o en borrador (que el cliente no ve), un estado desconocido o ninguno: nada', () => {
    for (const e of ['sin_reporte', 'generando', 'borrador_ia', 'borrador_manual', 'inventado', '', null, undefined]) expect(textoBannerCliente(e)).toBeNull();
  });

  it('nunca «null», «undefined» ni «NaN»', () => {
    for (const e of ['confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin']) expect(textoBannerCliente(e)).not.toMatch(/undefined|null|NaN/);
  });
});

describe('textos para el cliente', () => {
  it('pendiente: invita a revisar; sin respuesta a 24 h: dice que el conductor no puede entregar y que el silencio no valida', () => {
    expect(textoEstadoCliente(vista('confirmado_conductor'))).toMatch(/válidalo|valídalo/i);
    const t = textoEstadoCliente(vista('confirmado_conductor', { sinRespuesta: true }))!;
    expect(t).toMatch(/Aún no respondes/);
    expect(t).toMatch(/no puede entregarte el vehículo/);
  });

  it('validado, con desacuerdo y resuelto: cada uno dice qué pasó y qué sigue', () => {
    expect(textoEstadoCliente(vista('validado_cliente'))).toMatch(/validaste/i);
    expect(textoEstadoCliente(vista('validado_cliente', { conObservaciones: true }))).toMatch(/observaciones/);
    expect(textoEstadoCliente(vista('con_desacuerdo'))).toMatch(/administrador revisará/i);
    expect(textoEstadoCliente(vista('con_desacuerdo'))).toMatch(/espera/);
    expect(textoEstadoCliente(vista('resuelto_admin', { motivoResolucion: 'Se revisaron las fotos' }))).toMatch(/resolvió/i);
  });

  it('nunca «null», «undefined» ni «NaN»; sin texto en un estado que el cliente no ve', () => {
    for (const e of ['confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin']) {
      const t = textoEstadoCliente(vista(e, { conObservaciones: true, motivoResolucion: 'motivo' }))!;
      expect(t).not.toMatch(/undefined|null|NaN/);
    }
    expect(textoEstadoCliente(vista('generando'))).toBeNull();
  });

  it('el aviso depende del modo: con IA dice que el conductor revisó; manual, que no hubo análisis automático', () => {
    expect(textoDeLaVista(vista('confirmado_conductor', { modo: 'ia' }))).toBe(AVISO_CLIENTE_IA);
    expect(textoDeLaVista(vista('confirmado_conductor', { modo: 'manual' }))).toBe(AVISO_CLIENTE_MANUAL);
    expect(AVISO_CLIENTE_IA).toMatch(/Revisado por tu conductor/);
    expect(AVISO_CLIENTE_MANUAL).toMatch(/sin análisis automático/);
    expect(`${AVISO_CLIENTE_IA} ${AVISO_CLIENTE_MANUAL}`).not.toMatch(new RegExp('fotos ' + 'finales', 'i'));
  });

  it('la etiqueta accesible de una diferencia EMPIEZA por su título visible', () => {
    const e = etiquetaAccesibleDiferenciaCliente({ id: 'd', tipo: 'golpe', tipoEtiqueta: 'Golpe', categoriaEtiqueta: 'Posible daño nuevo', clienteTeniaObservaciones: false, marcaCliente: false }, 2, 'Frente');
    expect(e.startsWith('Diferencia 2: Golpe')).toBe(true);
    expect(e).toMatch(/Frente/);
    expect(e).toMatch(/Posible daño nuevo/);
    expect(e).not.toMatch(/undefined|null|NaN/);
  });
});
