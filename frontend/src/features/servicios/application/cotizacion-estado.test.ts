import { describe, expect, it } from 'vitest';
import type { CotizacionCancelacion } from '../domain/cancelacion';
import { ESTADO_INICIAL_COTIZACION, reducirCotizacion, type EstadoCotizacion } from './cotizacion-estado';

const cot = (extra: Partial<CotizacionCancelacion> = {}): CotizacionCancelacion => ({
  estadoPermiteCancelar: true,
  aplicaCobro: false,
  monto: null,
  minutosRestantes: 200,
  horaVencida: false,
  limiteSinCobro: '2026-10-12T20:45:00.000Z',
  conductorAsignado: false,
  ahora: '2026-10-12T17:25:00.000Z',
  ...extra,
});

describe('reducirCotizacion', () => {
  it('empieza cargando', () => {
    expect(ESTADO_INICIAL_COTIZACION).toEqual({ fase: 'cargando' });
  });

  it('cargando → listo con la cotización y sin aviso de cambio', () => {
    const e = reducirCotizacion(ESTADO_INICIAL_COTIZACION, { tipo: 'recibida', cotizacion: cot() });
    expect(e).toEqual({ fase: 'listo', cotizacion: cot(), avisoCambio: false });
  });

  it('una cotización que ya no permite cancelar cierra con «avanzó»', () => {
    const e = reducirCotizacion(ESTADO_INICIAL_COTIZACION, { tipo: 'recibida', cotizacion: cot({ estadoPermiteCancelar: false }) });
    expect(e).toEqual({ fase: 'cerrado', motivo: 'avanzo' });
  });

  it('cargando → error; sin respuesta del servidor se marca como sin conexión', () => {
    expect(reducirCotizacion(ESTADO_INICIAL_COTIZACION, { tipo: 'fallo', estadoHttp: null })).toEqual({ fase: 'error', sinConexion: true });
    expect(reducirCotizacion(ESTADO_INICIAL_COTIZACION, { tipo: 'fallo', estadoHttp: 500 })).toEqual({ fase: 'error', sinConexion: false });
  });

  it('un 404 cierra como «no encontrado»', () => {
    expect(reducirCotizacion(ESTADO_INICIAL_COTIZACION, { tipo: 'fallo', estadoHttp: 404 })).toEqual({ fase: 'cerrado', motivo: 'noEncontrado' });
  });

  it('error → recotizar vuelve a cargando (Reintentar)', () => {
    const error: EstadoCotizacion = { fase: 'error', sinConexion: true };
    expect(reducirCotizacion(error, { tipo: 'recotizar' })).toEqual({ fase: 'cargando' });
  });

  it('listo → recotizar → cargando, y la nueva cotización quita el aviso de cambio', () => {
    const conAviso: EstadoCotizacion = { fase: 'listo', cotizacion: cot(), avisoCambio: true };
    const cargando = reducirCotizacion(conAviso, { tipo: 'recotizar' });
    expect(cargando).toEqual({ fase: 'cargando' });
    expect(reducirCotizacion(cargando, { tipo: 'recibida', cotizacion: cot({ aplicaCobro: true }) })).toEqual({
      fase: 'listo',
      cotizacion: cot({ aplicaCobro: true }),
      avisoCambio: false,
    });
  });

  it('un 409 CANCELACION_CAMBIO SUSTITUYE la cotización y marca el aviso', () => {
    const antes: EstadoCotizacion = { fase: 'listo', cotizacion: cot(), avisoCambio: false };
    const nueva = cot({ aplicaCobro: true, monto: 9000, minutosRestantes: 119 });
    expect(reducirCotizacion(antes, { tipo: 'cambio', cotizacion: nueva })).toEqual({ fase: 'listo', cotizacion: nueva, avisoCambio: true });
  });

  it('un cambio cuya cotización ya no permite cancelar cierra con «avanzó»', () => {
    const antes: EstadoCotizacion = { fase: 'listo', cotizacion: cot(), avisoCambio: false };
    expect(reducirCotizacion(antes, { tipo: 'cambio', cotizacion: cot({ estadoPermiteCancelar: false }) })).toEqual({ fase: 'cerrado', motivo: 'avanzo' });
  });

  it('SERVICIO_YA_AVANZO cierra desde cualquier fase', () => {
    for (const e of [ESTADO_INICIAL_COTIZACION, { fase: 'listo', cotizacion: cot(), avisoCambio: false }, { fase: 'error', sinConexion: false }] as EstadoCotizacion[]) {
      expect(reducirCotizacion(e, { tipo: 'yaAvanzo' })).toEqual({ fase: 'cerrado', motivo: 'avanzo' });
    }
  });

  it('cerrado es final: ningún evento lo reabre', () => {
    const cerrado: EstadoCotizacion = { fase: 'cerrado', motivo: 'avanzo' };
    expect(reducirCotizacion(cerrado, { tipo: 'recotizar' })).toBe(cerrado);
    expect(reducirCotizacion(cerrado, { tipo: 'recibida', cotizacion: cot() })).toBe(cerrado);
    expect(reducirCotizacion(cerrado, { tipo: 'cambio', cotizacion: cot() })).toBe(cerrado);
    expect(reducirCotizacion(cerrado, { tipo: 'fallo', estadoHttp: 500 })).toBe(cerrado);
  });
});
