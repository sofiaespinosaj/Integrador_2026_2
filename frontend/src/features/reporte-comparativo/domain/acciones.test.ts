import { describe, expect, it } from 'vitest';
import { accionesComparativo, angulosSinDiferencias, botonDeMarca, intervaloDeConsultaMs, textoPorcentaje } from './acciones';
import type { VistaAnguloComparativo, VistaComparativo, VistaDiferenciaComparativa } from './tipos';

// HU19 · T37 · RH19-28, RH19-35, RH19-36, CA 24. Qué permite la pantalla del conductor según el estado: reglas puras (el servidor sigue siendo la autoridad;
// un estado raro falla CERRADO: solo lectura).
const dif = (estado: VistaDiferenciaComparativa['estado'], id = 'd1'): VistaDiferenciaComparativa => ({ id, origen: 'ia', tipo: 'golpe', tipoEtiqueta: 'Golpe', estado });
const ang = (marca: VistaAnguloComparativo['marca'], diferencias: VistaDiferenciaComparativa[] = [], resultado: VistaAnguloComparativo['resultado'] = 'comparable', angulo = 'frente'): VistaAnguloComparativo => ({
  angulo,
  etiqueta: angulo,
  resultado,
  marca,
  diferencias,
  preexistentesSugeridos: [],
});
const vista = (estado: string, angulos: VistaAnguloComparativo[] = [], extra: Partial<VistaComparativo> = {}): VistaComparativo => ({
  estado: estado as VistaComparativo['estado'],
  modo: 'manual',
  textoModo: 'Revisado por tu conductor, sin análisis automático',
  sinBasePreexistentes: false,
  advertencias: [],
  porcentajeProvisional: true,
  explicacionPorcentaje: '',
  explicacionCobertura: '',
  angulosExigidos: angulos.length,
  angulosComparables: angulos.length,
  sinRespuesta: false,
  angulos,
  ...extra,
});

describe('accionesComparativo', () => {
  it('generando: solo lectura con el mensaje de espera', () => {
    const a = accionesComparativo(vista('generando'));
    expect(a).toMatchObject({ fase: 'generando', puedeAuditar: false, puedeAgregar: false, confirmar: { visible: false } });
    expect(a.mensaje).toMatch(/Comparando/);
  });

  it.each(['borrador_ia', 'borrador_manual'])('%s: audita y agrega; confirmar visible', (estado) => {
    const a = accionesComparativo(vista(estado, [ang('igual')]));
    expect(a).toMatchObject({ fase: 'auditoria', puedeAuditar: true, puedeAgregar: true, confirmar: { visible: true, habilitado: true, motivo: null } });
  });

  it('confirmar se deshabilita con el motivo mientras haya propuestas', () => {
    const a = accionesComparativo(vista('borrador_ia', [ang('pendiente', [dif('propuesta'), dif('propuesta', 'd2')])]));
    expect(a.confirmar).toMatchObject({ visible: true, habilitado: false });
    expect(a.confirmar.motivo).toMatch(/2 diferencias propuestas/);
  });

  it('confirmar se deshabilita con un ángulo comparable sin marcar (singular y plural)', () => {
    const uno = accionesComparativo(vista('borrador_manual', [ang('pendiente'), ang('igual', [], 'comparable', 'atras')]));
    expect(uno.confirmar.habilitado).toBe(false);
    expect(uno.confirmar.motivo).toMatch(/1 ángulo sin marcar/);
    const dos = accionesComparativo(vista('borrador_manual', [ang('pendiente'), ang('pendiente', [], 'comparable', 'atras')]));
    expect(dos.confirmar.motivo).toMatch(/2 ángulos sin marcar/);
  });

  it('un ángulo no comparable no cuenta como pendiente', () => {
    const a = accionesComparativo(vista('borrador_manual', [ang('pendiente', [], 'no_comparable')]));
    expect(a.confirmar.habilitado).toBe(true);
  });

  it('con propuestas Y ángulos sin marcar, el motivo menciona ambos', () => {
    const a = accionesComparativo(vista('borrador_ia', [ang('pendiente', [dif('propuesta')]), ang('pendiente', [], 'comparable', 'atras')]));
    expect(a.confirmar.motivo).toMatch(/1 diferencia propuesta/);
    expect(a.confirmar.motivo).toMatch(/2 ángulos sin marcar/);
  });

  it('«Confirmar los N sin diferencias»: visible solo con N > 0', () => {
    expect(accionesComparativo(vista('borrador_manual', [ang('pendiente'), ang('pendiente', [dif('descartada')], 'comparable', 'atras')])).sinDiferencias).toEqual({ visible: true, cantidad: 2 });
    expect(accionesComparativo(vista('borrador_manual', [ang('igual')])).sinDiferencias).toEqual({ visible: false, cantidad: 0 });
  });

  it.each(['confirmado_conductor', 'validado_cliente', 'con_desacuerdo', 'resuelto_admin'])('%s: solo lectura', (estado) => {
    const a = accionesComparativo(vista(estado, [ang('igual')]));
    expect(a).toMatchObject({ puedeAuditar: false, puedeAgregar: false, confirmar: { visible: false }, sinDiferencias: { visible: false } });
    expect(a.mensaje).not.toBeNull();
  });

  it('confirmado sin respuesta del cliente pasada la espera: mensaje distinto, sin acciones', () => {
    const esperando = accionesComparativo(vista('confirmado_conductor'));
    const sin = accionesComparativo(vista('confirmado_conductor', [], { sinRespuesta: true }));
    expect(sin.fase).toBe('sin_respuesta');
    expect(sin.mensaje).not.toBe(esperando.mensaje);
    expect(sin.puedeAuditar).toBe(false);
  });

  it('un estado desconocido falla cerrado', () => {
    const a = accionesComparativo(vista('inventado'));
    expect(a).toMatchObject({ fase: 'desconocida', puedeAuditar: false, puedeAgregar: false, confirmar: { visible: false } });
  });

  it('el modo manual y el análisis parcial se avisan', () => {
    const a = accionesComparativo(vista('borrador_manual', [ang('igual')], { motivoManual: 'fallo_proveedor', analisisParcial: true }));
    expect(a.mensaje).toMatch(/revisa/i);
    expect(a.mensaje).not.toMatch(/undefined|null|NaN/);
  });
});

describe('angulosSinDiferencias', () => {
  it('cuenta solo comparables pendientes sin diferencias vigentes ni propuestas', () => {
    const angulos = [ang('pendiente'), ang('pendiente', [dif('confirmada')], 'comparable', 'a2'), ang('pendiente', [dif('propuesta')], 'comparable', 'a3'), ang('igual', [], 'comparable', 'a4'), ang('pendiente', [], 'no_comparable', 'a5')];
    expect(angulosSinDiferencias(angulos)).toBe(1);
  });
});

describe('botonDeMarca: qué botón de marca muestra un ángulo comparable', () => {
  it('«igual» → «quitar»; el botón NO desaparece tras quitarlo: pendiente sin diferencias abiertas → «marcar»', () => {
    expect(botonDeMarca(ang('igual'))).toBe('quitar');
    expect(botonDeMarca(ang('pendiente'))).toBe('marcar');
  });

  it('pendiente con solo diferencias descartadas → «marcar»; con una abierta o vigente → ninguno', () => {
    expect(botonDeMarca(ang('pendiente', [dif('descartada')]))).toBe('marcar');
    for (const estado of ['propuesta', 'confirmada', 'corregida', 'agregada_a_mano'] as const) expect(botonDeMarca(ang('pendiente', [dif(estado)]))).toBeNull();
  });

  it('«con diferencias» no se marca ni se quita a mano → ninguno; un ángulo no comparable tampoco tiene botón', () => {
    expect(botonDeMarca(ang('con_diferencias', [dif('confirmada')]))).toBeNull();
    expect(botonDeMarca(ang('pendiente', [], 'no_comparable'))).toBeNull();
  });

  it('pasar por cada marca nunca deja a un ángulo comparable sin diferencias sin botón', () => {
    for (const marca of ['pendiente', 'igual'] as const) expect(botonDeMarca(ang(marca))).not.toBeNull();
  });
});

describe('textoPorcentaje', () => {
  it('con porcentaje: «66,7 %» con coma, y «provisional» mientras es borrador', () => {
    expect(textoPorcentaje(66.7, true)).toBe('66,7 % (provisional)');
    expect(textoPorcentaje(100, false)).toBe('100 %');
  });
  it('sin porcentaje (nulo, NaN o fuera de rango): «Sin porcentaje», nunca 0 % ni NaN', () => {
    for (const v of [null, undefined, Number.NaN, -1, 101]) expect(textoPorcentaje(v, false)).toBe('Sin porcentaje');
  });
});

describe('intervaloDeConsultaMs', () => {
  it('solo consulta mientras se genera', () => {
    expect(intervaloDeConsultaMs('generando')).toBe(3000);
    for (const e of ['borrador_ia', 'borrador_manual', 'confirmado_conductor', undefined, 'otro']) expect(intervaloDeConsultaMs(e)).toBeNull();
  });
});
