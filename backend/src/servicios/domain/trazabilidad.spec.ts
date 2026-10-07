import { aTrazabilidadAdmin, aTrazabilidadCliente, ordenarEventos, type EventoTraza } from './trazabilidad.js';

const ev = (id: string, estado: EventoTraza['estado'], createdAt: string): EventoTraza => ({ id, estado, createdAt });

describe('ordenarEventos', () => {
  it('ordena por hora', () => {
    const r = ordenarEventos([
      ev('b', 'conductor_asignado', '2026-10-07T15:00:00.000Z'),
      ev('a', 'solicitado', '2026-10-07T14:00:00.000Z'),
    ]);
    expect(r.map((e) => e.estado)).toEqual(['solicitado', 'conductor_asignado']);
  });

  it('con la misma hora desempata por la posición del estado en el enum', () => {
    const hora = '2026-10-07T14:00:00.000Z';
    const r = ordenarEventos([ev('1', 'en_camino_recogida', hora), ev('2', 'conductor_asignado', hora)]);
    expect(r.map((e) => e.estado)).toEqual(['conductor_asignado', 'en_camino_recogida']);
  });

  it('con la misma hora y el mismo estado desempata por id, siempre igual', () => {
    const hora = '2026-10-07T14:00:00.000Z';
    const a = ev('a', 'solicitado', hora);
    const b = ev('b', 'solicitado', hora);
    expect(ordenarEventos([b, a])).toEqual([a, b]);
    expect(ordenarEventos([a, b])).toEqual([a, b]);
  });

  it('no muta la lista recibida', () => {
    const lista = [ev('b', 'conductor_asignado', '2026-10-07T15:00:00.000Z'), ev('a', 'solicitado', '2026-10-07T14:00:00.000Z')];
    ordenarEventos(lista);
    expect(lista[0].id).toBe('b');
  });

  it('una lista vacía da una lista vacía', () => {
    expect(ordenarEventos([])).toEqual([]);
  });
});

describe('aTrazabilidadCliente', () => {
  const traza = {
    estado: 'conductor_asignado' as const,
    eventos: [
      ev('fila-2', 'conductor_asignado', '2026-10-07T15:00:00.000Z'),
      ev('fila-1', 'solicitado', '2026-10-07T14:00:00.000Z'),
    ],
  };

  it('contrato: claves exactas, sin actor, rol, motivo, id de fila ni datos del conductor', () => {
    const dto = aTrazabilidadCliente('srv-1', traza, new Date('2026-10-07T20:15:00.000Z'));
    expect(Object.keys(dto).sort()).toEqual(['estado', 'eventos', 'generadoAt', 'servicioId']);
    for (const e of dto.eventos) expect(Object.keys(e).sort()).toEqual(['estado', 'fechaHora']);
    expect(JSON.stringify(dto)).not.toMatch(/actor|"rol"|motivo|fila-|cedula|telefono|licencia/i);
  });

  it('entrega los eventos ordenados, en ISO, y generadoAt con la hora recibida', () => {
    const dto = aTrazabilidadCliente('srv-1', traza, new Date('2026-10-07T20:15:00.000Z'));
    expect(dto).toEqual({
      servicioId: 'srv-1',
      estado: 'conductor_asignado',
      generadoAt: '2026-10-07T20:15:00.000Z',
      eventos: [
        { estado: 'solicitado', fechaHora: '2026-10-07T14:00:00.000Z' },
        { estado: 'conductor_asignado', fechaHora: '2026-10-07T15:00:00.000Z' },
      ],
    });
  });

  it('normaliza el formato de hora que devuelve la base (+00:00)', () => {
    const dto = aTrazabilidadCliente('s', { estado: 'solicitado', eventos: [ev('1', 'solicitado', '2026-10-07T14:00:00+00:00')] }, new Date(0));
    expect(dto.eventos[0].fechaHora).toBe('2026-10-07T14:00:00.000Z');
  });
});

describe('aTrazabilidadAdmin', () => {
  const admin = (id: string, estado: EventoTraza['estado'], createdAt: string, extra: Partial<{ actor: string | null; rol: string | null; motivo: string | null }> = {}) => ({
    ...ev(id, estado, createdAt),
    actor: null,
    rol: null,
    motivo: null,
    ...extra,
  });
  const traza = {
    estado: 'en_camino_lavadero' as const,
    eventos: [
      admin('b', 'en_camino_lavadero', '2026-10-07T15:00:00.000Z', { actor: 'user-9', rol: 'admin', motivo: 'Corrección de prueba' }),
      admin('a', 'solicitado', '2026-10-07T14:00:00.000Z'),
    ],
  };

  it('contrato de claves: las del cliente más actor y motivo, sin id de fila ni datos personales', () => {
    const dto = aTrazabilidadAdmin('srv-1', traza, new Date('2026-10-07T20:15:00.000Z'));
    expect(Object.keys(dto).sort()).toEqual(['estado', 'eventos', 'generadoAt', 'servicioId']);
    for (const e of dto.eventos) expect(Object.keys(e).sort()).toEqual(['actor', 'estado', 'fechaHora', 'motivo']);
    expect(dto.eventos[1].actor).toEqual({ id: 'user-9', rol: 'admin' });
    expect(Object.keys(dto.eventos[1].actor!).sort()).toEqual(['id', 'rol']);
    expect(JSON.stringify(dto)).not.toMatch(/cedula|telefono|licencia|conductor_id|"id":"[ab]"/i);
  });

  it('ordena igual que el del cliente y entrega la hora en ISO', () => {
    const dto = aTrazabilidadAdmin('srv-1', traza, new Date('2026-10-07T20:15:00.000Z'));
    expect(dto.eventos.map((e) => e.estado)).toEqual(['solicitado', 'en_camino_lavadero']);
    expect(dto.eventos[0].fechaHora).toBe('2026-10-07T14:00:00.000Z');
  });

  it('sin actor (cambio que no pasó por el motor) el actor es null y no se inventa un rol', () => {
    const dto = aTrazabilidadAdmin('s', { estado: 'solicitado', eventos: [admin('a', 'solicitado', HORA_ADMIN, { rol: 'cliente' })] }, new Date(0));
    expect(dto.eventos[0]).toEqual({ estado: 'solicitado', fechaHora: HORA_ADMIN, actor: null, motivo: null });
  });

  it('con actor pero sin rol (historial anterior) el rol es null', () => {
    const dto = aTrazabilidadAdmin('s', { estado: 'solicitado', eventos: [admin('a', 'solicitado', HORA_ADMIN, { actor: 'u1' })] }, new Date(0));
    expect(dto.eventos[0].actor).toEqual({ id: 'u1', rol: null });
  });

  it('el DTO del cliente de la MISMA traza no filtra actor ni motivo', () => {
    const cliente = aTrazabilidadCliente('srv-1', traza, new Date(0));
    expect(JSON.stringify(cliente)).not.toMatch(/user-9|admin|Corrección/);
  });
});

const HORA_ADMIN = '2026-10-07T14:00:00.000Z';
