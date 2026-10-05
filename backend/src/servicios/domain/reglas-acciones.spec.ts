import {
  evaluarCancelacion,
  evaluarEdicion,
  limiteEdicion,
  MSG_NO_CANCELABLE_ESTADO,
  MSG_NO_CANCELABLE_PLAZO,
  MSG_NO_EDITABLE,
} from './reglas-acciones.js';

const AHORA = new Date('2026-10-06T19:10:00.000Z');
const MS_HORA = 3_600_000;
const conRecogida = (deltaMs: number, estado = 'solicitado') => ({
  estado,
  fechaHoraRecogida: new Date(AHORA.getTime() + deltaMs).toISOString(),
});

const ok = { permitido: true, motivo: null };
const no = (motivo: string) => ({ permitido: false, motivo });

describe('evaluarEdicion', () => {
  it.each([
    ['más de 2 h', 3 * MS_HORA, ok],
    ['exactamente 2 h (inclusive)', 2 * MS_HORA, ok],
    ['2 h menos 1 ms', 2 * MS_HORA - 1, no(MSG_NO_EDITABLE)],
    ['faltan 30 min', MS_HORA / 2, no(MSG_NO_EDITABLE)],
    ['justo ahora', 0, no(MSG_NO_EDITABLE)],
    ['ya venció (−1 ms)', -1, no(MSG_NO_EDITABLE)],
    ['venció hace un día', -24 * MS_HORA, no(MSG_NO_EDITABLE)],
  ])('en «solicitado», %s', (_caso, delta, esperado) => {
    expect(evaluarEdicion(conRecogida(delta), AHORA)).toEqual(esperado);
  });

  it.each([
    'conductor_asignado',
    'en_camino_recogida',
    'inspeccion_inicial',
    'en_camino_lavadero',
    'en_lavadero',
    'lavado_en_proceso',
    'lavado_terminado',
    'en_camino_regreso',
    'vehiculo_entregado',
    'servicio_finalizado',
    'cancelado',
    'estado_desconocido',
  ])('con estado «%s» nunca se edita, aunque falten días', (estado) => {
    expect(evaluarEdicion(conRecogida(72 * MS_HORA, estado), AHORA)).toEqual(no(MSG_NO_EDITABLE));
  });

  it('una fecha inválida no se puede editar', () => {
    expect(evaluarEdicion({ estado: 'solicitado', fechaHoraRecogida: 'no-es-fecha' }, AHORA).permitido).toBe(false);
  });
});

describe('evaluarCancelacion', () => {
  it.each([
    ['más de 2 h', 3 * MS_HORA, ok],
    ['exactamente 2 h (la política dice «2 horas o más»)', 2 * MS_HORA, ok],
    ['2 h menos 1 ms', 2 * MS_HORA - 1, no(MSG_NO_CANCELABLE_PLAZO)],
    ['faltan 30 min', MS_HORA / 2, no(MSG_NO_CANCELABLE_PLAZO)],
    ['justo ahora (0)', 0, no(MSG_NO_CANCELABLE_PLAZO)],
    ['ya venció (−1 ms): sí, sin cobro', -1, ok],
    ['venció hace un día: sí, sin cobro', -24 * MS_HORA, ok],
  ])('en «solicitado», %s', (_caso, delta, esperado) => {
    expect(evaluarCancelacion(conRecogida(delta), AHORA)).toEqual(esperado);
  });

  it.each([
    'conductor_asignado',
    'en_camino_recogida',
    'inspeccion_inicial',
    'en_camino_lavadero',
    'en_lavadero',
    'lavado_en_proceso',
    'lavado_terminado',
    'en_camino_regreso',
    'vehiculo_entregado',
    'servicio_finalizado',
    'cancelado',
    'estado_desconocido',
  ])('con estado «%s» no se cancela desde la app, en ningún plazo', (estado) => {
    for (const delta of [72 * MS_HORA, MS_HORA, -MS_HORA]) {
      expect(evaluarCancelacion(conRecogida(delta, estado), AHORA)).toEqual(no(MSG_NO_CANCELABLE_ESTADO));
    }
  });

  it('una fecha inválida no se puede cancelar', () => {
    expect(evaluarCancelacion({ estado: 'solicitado', fechaHoraRecogida: 'x' }, AHORA).permitido).toBe(false);
  });
});

describe('limiteEdicion', () => {
  it('es ahora + 2 h y coincide con evaluarEdicion en el borde', () => {
    const limite = limiteEdicion(AHORA);
    expect(limite.getTime() - AHORA.getTime()).toBe(2 * MS_HORA);
    const enElLimite = { estado: 'solicitado', fechaHoraRecogida: limite.toISOString() };
    const justoAntes = { estado: 'solicitado', fechaHoraRecogida: new Date(limite.getTime() - 1).toISOString() };
    expect(evaluarEdicion(enElLimite, AHORA).permitido).toBe(true);
    expect(evaluarEdicion(justoAntes, AHORA).permitido).toBe(false);
  });
});
