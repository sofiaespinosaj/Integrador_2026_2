import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseLecturaServicioConductor } from './supabase-lectura-servicio-conductor.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'llave-de-servicio-de-prueba'),
} as unknown as ConfigService;

const SERVICIO = '11111111-1111-4111-8111-111111111111';
const USUARIO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLIENTE_ID = '99999999-9999-4999-8999-999999999999';
const CONDUCTOR_ID = '88888888-8888-4888-8888-888888888888';

type Respuesta = { data?: unknown; error?: unknown };
// Cadena mínima de PostgREST por tabla: from(t).select(..).eq(..).eq(..).maybeSingle()
function montar(r: { clientes?: Respuesta; servicios?: Respuesta; conductores?: Respuesta }) {
  const llamadas: Record<string, { select?: string; eq: Array<[string, unknown]> }> = {};
  const from = vi.fn((tabla: string) => {
    const reg = (llamadas[tabla] = { eq: [] as Array<[string, unknown]> } as { select?: string; eq: Array<[string, unknown]> });
    const res = { data: null, error: null, ...r[tabla as keyof typeof r] };
    const cadena = {
      select: vi.fn((c: string) => {
        reg.select = c;
        return cadena;
      }),
      eq: vi.fn((k: string, v: unknown) => {
        reg.eq.push([k, v]);
        return cadena;
      }),
      maybeSingle: vi.fn(async () => res),
    };
    return cadena;
  });
  vi.mocked(createClient).mockReturnValue({ from } as never);
  return { from, llamadas, lectura: new SupabaseLecturaServicioConductor(config) };
}
const COMPLETO = {
  clientes: { data: { id: CLIENTE_ID } },
  servicios: { data: { estado: 'en_camino_lavadero', conductor_id: CONDUCTOR_ID } },
  conductores: { data: { user_id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nombre: 'JUAN', apellido: 'MOLINA', estado_verificacion: 'verificado', rostro_verificado: true } },
};

describe('SupabaseLecturaServicioConductor', () => {
  beforeEach(() => {
    vi.mocked(createClient).mockReset();
    vi.restoreAllMocks();
  });

  it('camino feliz: cliente del token → servicio SUYO → conductor del servicio', async () => {
    const m = montar(COMPLETO);
    expect(await m.lectura.buscar(SERVICIO, USUARIO)).toEqual({
      tipo: 'ok',
      estado: 'en_camino_lavadero',
      conductor: { conductorId: CONDUCTOR_ID, userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', nombre: 'JUAN', apellido: 'MOLINA', estadoVerificacion: 'verificado', rostroVerificado: true },
    });
    expect(m.llamadas.clientes.eq).toEqual([['user_id', USUARIO]]);
    // La pertenencia: el servicio se filtra por su id Y por el cliente del token.
    expect(m.llamadas.servicios.eq).toEqual([['id', SERVICIO], ['cliente_id', CLIENTE_ID]]);
    expect(m.llamadas.conductores.eq).toEqual([['id', CONDUCTOR_ID]]);
  });

  it('solo lee las columnas necesarias del conductor (sin cédula, licencia ni enlaces de Didit)', async () => {
    const m = montar(COMPLETO);
    await m.lectura.buscar(SERVICIO, USUARIO);
    expect(m.llamadas.conductores.select).toBe('user_id, nombre, apellido, estado_verificacion, rostro_verificado');
    expect(m.llamadas.conductores.select).not.toMatch(/cedula|licencia|foto_|reconocimiento|telefono/);
  });

  it('un id de servicio que no es UUID → no_encontrado sin tocar la base', async () => {
    const m = montar(COMPLETO);
    expect(await m.lectura.buscar('../otro', USUARIO)).toEqual({ tipo: 'no_encontrado' });
    expect(m.from).not.toHaveBeenCalled();
  });

  it('el usuario no tiene fila de cliente → sin_perfil, y no consulta servicios', async () => {
    const m = montar({ ...COMPLETO, clientes: { data: null } });
    expect(await m.lectura.buscar(SERVICIO, USUARIO)).toEqual({ tipo: 'sin_perfil' });
    expect(m.from).toHaveBeenCalledTimes(1);
  });

  it('servicio ajeno o inexistente (la consulta con el cliente del token no devuelve fila) → no_encontrado', async () => {
    const m = montar({ ...COMPLETO, servicios: { data: null } });
    expect(await m.lectura.buscar(SERVICIO, USUARIO)).toEqual({ tipo: 'no_encontrado' });
    expect(m.from).toHaveBeenCalledTimes(2);
  });

  it('servicio sin conductor asignado → no_encontrado', async () => {
    const m = montar({ ...COMPLETO, servicios: { data: { estado: 'solicitado', conductor_id: null } } });
    expect(await m.lectura.buscar(SERVICIO, USUARIO)).toEqual({ tipo: 'no_encontrado' });
  });

  it('conductor que ya no existe → no_encontrado', async () => {
    const m = montar({ ...COMPLETO, conductores: { data: null } });
    expect(await m.lectura.buscar(SERVICIO, USUARIO)).toEqual({ tipo: 'no_encontrado' });
  });

  it('campos con tipos raros se normalizan (nulos, rostro_verificado distinto de true = false)', async () => {
    const m = montar({ ...COMPLETO, conductores: { data: { user_id: 5, nombre: null, apellido: 7, estado_verificacion: null, rostro_verificado: 'sí' } } });
    expect(await m.lectura.buscar(SERVICIO, USUARIO)).toMatchObject({
      conductor: { conductorId: CONDUCTOR_ID, userId: null, nombre: null, apellido: null, estadoVerificacion: null, rostroVerificado: false },
    });
  });

  it.each(['clientes', 'servicios', 'conductores'] as const)('un error de la base al leer %s → 503 y el registro no trae texto de la base ni ids', async (tabla) => {
    const registro = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    const m = montar({ ...COMPLETO, [tabla]: { data: null, error: { code: '42501', message: `permission denied ${USUARIO}` } } });
    await expect(m.lectura.buscar(SERVICIO, USUARIO)).rejects.toMatchObject({ response: { code: 'ALMACENAMIENTO_NO_DISPONIBLE' } });
    const texto = registro.mock.calls.map((c) => String(c[0])).join(' ');
    expect(texto).toContain('42501');
    expect(texto).not.toContain('permission denied');
    expect(texto).not.toContain(USUARIO);
  });
});
