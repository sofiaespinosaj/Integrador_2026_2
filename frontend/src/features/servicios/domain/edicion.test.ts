import { describe, expect, it } from 'vitest';
import type { ServicioDetalle } from './detalle';
import { evaluarFormularioEdicion, type FormularioEdicion } from './edicion';

const SERVICIO: ServicioDetalle = {
  id: 'ac8e5331-5309-40f7-bb0b-b07864b84c3e',
  estado: 'solicitado',
  tipoLavado: { id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503', nombre: 'Lavado Premium' },
  precio: 60000,
  vehiculo: { id: 'ea284f73-559e-4e84-9b32-32666d0a1d96', placa: 'ABC123', marca: 'RENAULT', linea: 'LOGAN' },
  direccion: 'cra 5 # 8 -22',
  fechaHoraRecogida: '2026-10-08T20:30:00.000Z',
  indicacionesAcceso: 'En portería',
  creadoAt: '2026-10-05T01:24:32.250Z',
  acciones: { puedeEditar: true, motivoNoEditar: null, puedeCancelar: true, motivoNoCancelar: null },
};

// Formulario tal como arranca la pantalla: lo mismo que el servicio, sin ubicación nueva ni hora nueva.
const SIN_CAMBIOS: FormularioEdicion = {
  direccion: SERVICIO.direccion,
  indicaciones: SERVICIO.indicacionesAcceso ?? '',
  coordenadas: null,
  nuevaHora: null,
};
const evaluar = (parcial: Partial<FormularioEdicion>) => evaluarFormularioEdicion(SERVICIO, { ...SIN_CAMBIOS, ...parcial });

describe('evaluarFormularioEdicion', () => {
  it('sin cambios: «Guardar» desactivado y cuerpo vacío', () => {
    expect(evaluar({})).toEqual({
      cambios: {},
      hayCambios: false,
      direccionCambio: false,
      errorDireccion: null,
      errorIndicaciones: null,
      faltaUbicacion: false,
      puedeGuardar: false,
    });
  });

  it('espacios sobrantes no cuentan como cambio', () => {
    expect(evaluar({ direccion: '  cra 5 # 8 -22  ', indicaciones: ' En portería ' }).hayCambios).toBe(false);
  });

  describe('indicaciones', () => {
    it('cambiarlas envía solo las indicaciones', () => {
      const r = evaluar({ indicaciones: 'Timbre 2' });
      expect(r.cambios).toEqual({ indicacionesAcceso: 'Timbre 2' });
      expect(r.puedeGuardar).toBe(true);
    });

    it('borrarlas envía un texto vacío', () => {
      const r = evaluar({ indicaciones: '   ' });
      expect(r.cambios).toEqual({ indicacionesAcceso: '' });
      expect(r.puedeGuardar).toBe(true);
    });

    it('si el servicio no tenía y sigue vacío, no hay cambio', () => {
      const sin = { ...SERVICIO, indicacionesAcceso: null };
      expect(evaluarFormularioEdicion(sin, { ...SIN_CAMBIOS, indicaciones: '' }).hayCambios).toBe(false);
    });

    it('pasar de 500 caracteres es un error y no se envía', () => {
      const r = evaluar({ indicaciones: 'a'.repeat(501) });
      expect(r.errorIndicaciones).toBe('Las indicaciones no pueden pasar de 500 caracteres');
      expect(r.cambios).toEqual({});
      expect(r.puedeGuardar).toBe(false);
    });
  });

  describe('dirección: va junta con sus coordenadas o no va', () => {
    const UBICACION = { latitud: 5.07, longitud: -75.52 };

    it('cambiar la dirección sin pedir la ubicación → falta la ubicación y no se puede guardar', () => {
      const r = evaluar({ direccion: 'Cra 23 # 45-12' });
      expect(r.hayCambios).toBe(true);
      expect(r.direccionCambio).toBe(true);
      expect(r.faltaUbicacion).toBe(true);
      expect(r.puedeGuardar).toBe(false);
      expect(r.cambios).toEqual({});
    });

    it('con la ubicación, envía dirección, latitud y longitud juntas', () => {
      const r = evaluar({ direccion: '  Cra 23 # 45-12  ', coordenadas: UBICACION });
      expect(r.cambios).toEqual({ direccion: 'Cra 23 # 45-12', latitud: 5.07, longitud: -75.52 });
      expect(r.faltaUbicacion).toBe(false);
      expect(r.puedeGuardar).toBe(true);
    });

    it('si la dirección no cambió, NO se envían dirección ni coordenadas aunque haya una lectura nueva', () => {
      const r = evaluar({ coordenadas: UBICACION, indicaciones: 'Timbre 2' });
      expect(r.cambios).toEqual({ indicacionesAcceso: 'Timbre 2' });
      expect(r.cambios).not.toHaveProperty('latitud');
    });

    it('volver a escribir la dirección original anula el cambio', () => {
      expect(evaluar({ direccion: SERVICIO.direccion, coordenadas: UBICACION }).hayCambios).toBe(false);
    });

    it.each([
      ['vacía', '', 'La dirección es obligatoria'],
      ['solo espacios', '    ', 'La dirección es obligatoria'],
      ['demasiado corta', 'Cra', 'La dirección debe tener entre 5 y 200 caracteres'],
      ['demasiado larga', 'a'.repeat(201), 'La dirección debe tener entre 5 y 200 caracteres'],
    ])('dirección %s → error y no se puede guardar', (_caso, direccion, mensaje) => {
      const r = evaluar({ direccion, coordenadas: UBICACION });
      expect(r.errorDireccion).toBe(mensaje);
      expect(r.cambios).toEqual({});
      expect(r.puedeGuardar).toBe(false);
    });
  });

  describe('hora', () => {
    it('una hora nueva se envía', () => {
      const r = evaluar({ nuevaHora: '2026-10-09T13:00:00.000Z' });
      expect(r.cambios).toEqual({ fechaHoraRecogida: '2026-10-09T13:00:00.000Z' });
      expect(r.puedeGuardar).toBe(true);
    });

    it('elegir la misma hora que ya tiene no es un cambio', () => {
      expect(evaluar({ nuevaHora: SERVICIO.fechaHoraRecogida }).hayCambios).toBe(false);
    });

    it('sin hora elegida se mantiene la actual (no se envía)', () => {
      expect(evaluar({ nuevaHora: null }).cambios).not.toHaveProperty('fechaHoraRecogida');
    });
  });

  it('varios cambios viajan juntos, y solo lo que cambió', () => {
    const r = evaluar({
      direccion: 'Cra 23 # 45-12',
      coordenadas: { latitud: 5.07, longitud: -75.52 },
      indicaciones: '',
      nuevaHora: '2026-10-09T13:00:00.000Z',
    });
    expect(r.cambios).toEqual({
      direccion: 'Cra 23 # 45-12',
      latitud: 5.07,
      longitud: -75.52,
      indicacionesAcceso: '',
      fechaHoraRecogida: '2026-10-09T13:00:00.000Z',
    });
    expect(r.puedeGuardar).toBe(true);
  });

  it('un cambio válido y otro inválido: no se puede guardar (ninguno se envía a medias)', () => {
    const r = evaluar({ nuevaHora: '2026-10-09T13:00:00.000Z', indicaciones: 'a'.repeat(501) });
    expect(r.puedeGuardar).toBe(false);
  });

  it('el cuerpo nunca trae precio, estado, vehículo ni tipo de lavado', () => {
    const r = evaluar({
      direccion: 'Cra 23 # 45-12',
      coordenadas: { latitud: 1, longitud: 2 },
      indicaciones: 'x',
      nuevaHora: '2026-10-09T13:00:00.000Z',
    });
    for (const prohibido of ['precio', 'estado', 'vehiculoId', 'tipoLavadoId', 'id']) {
      expect(r.cambios).not.toHaveProperty(prohibido);
    }
  });
});
