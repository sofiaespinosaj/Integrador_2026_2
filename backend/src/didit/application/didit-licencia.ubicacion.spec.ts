import { ForbiddenException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { DiditApiClient } from '../infrastructure/didit-api.client.js';
import { DiditLicenciaService } from './didit-licencia.service.js';

// HU29 (aviso a HU11/HU25) · registrarUbicacion: una posición NUNCA se liga a un servicio que ya no está en curso (p. ej.
// uno que el cliente canceló justo antes de que el panel del conductor se enterara). Un servicio ajeno o inexistente
// sigue dando 403 como antes.
const USUARIO = { id: 'u-1', role: 'conductor' } as unknown as AuthUser;
const CONDUCTOR = { id: 'cond-1', user_id: 'u-1', estado_verificacion: 'verificado', estado_disponibilidad: 'disponible' };
const SERVICIO = '11111111-1111-4111-8111-111111111111';
const POSICION = { latitud: 5.07, longitud: -75.52 };

interface Escenario {
  // Lo que devuelve la consulta de «servicio activo» (con .in(estados)).
  activo?: { id: string } | null;
  // Lo que devuelve la verificación del servicio_id enviado (sin .in): {id, estado} o null si es ajeno o no existe.
  verificado?: { id: string; estado: string } | null;
}

function crearServicio({ activo = null, verificado = null }: Escenario) {
  const insertados: Record<string, unknown>[] = [];
  const consultasDeVerificacion = vi.fn();
  const from = (tabla: string) => {
    const q: Record<string, unknown> & { _in?: boolean; _payload?: Record<string, unknown> } = {};
    q.select = () => q;
    q.eq = () => q;
    q.order = () => q;
    q.limit = () => q;
    q.in = () => {
      q._in = true;
      return q;
    };
    q.insert = (payload: Record<string, unknown>) => {
      insertados.push(payload);
      q._payload = payload;
      return q;
    };
    q.maybeSingle = async () => {
      if (tabla === 'conductores') return { data: CONDUCTOR, error: null };
      if (tabla === 'servicios') {
        if (q._in) return { data: activo, error: null };
        consultasDeVerificacion();
        return { data: verificado, error: null };
      }
      return { data: q._payload ?? null, error: null };
    };
    return q;
  };
  const config = {
    getOrThrow: (k: string) => (k === 'SUPABASE_URL' ? 'https://test.supabase.co' : 'llave-de-prueba'),
    get: () => undefined,
  } as unknown as ConfigService;
  const servicio = new DiditLicenciaService({} as DiditApiClient, config);
  (servicio as unknown as { admin: { from: typeof from } }).admin = { from };
  return { servicio, insertados, consultasDeVerificacion };
}

describe('DiditLicenciaService.registrarUbicacion · servicio_id', () => {
  it('un servicio propio EN CURSO se conserva', async () => {
    const { servicio, insertados } = crearServicio({ verificado: { id: SERVICIO, estado: 'en_camino_recogida' } });
    const r = await servicio.registrarUbicacion(USUARIO, { ...POSICION, servicio_id: SERVICIO });
    expect(r.success).toBe(true);
    expect(insertados[0]).toMatchObject({ conductor_id: 'cond-1', servicio_id: SERVICIO });
  });

  it.each(['cancelado', 'solicitado', 'vehiculo_entregado', 'servicio_finalizado'])(
    'un servicio propio en estado «%s» (no en curso) se IGNORA: la posición se guarda sin servicio y sin error',
    async (estado) => {
      const { servicio, insertados } = crearServicio({ verificado: { id: SERVICIO, estado } });
      const r = await servicio.registrarUbicacion(USUARIO, { ...POSICION, servicio_id: SERVICIO });
      expect(r.success).toBe(true);
      expect(insertados).toHaveLength(1);
      expect(insertados[0]).not.toHaveProperty('servicio_id');
      expect(insertados[0]).toMatchObject({ conductor_id: 'cond-1', latitud: 5.07, longitud: -75.52 });
    },
  );

  it('un servicio ajeno o inexistente sigue dando 403 y no guarda nada', async () => {
    const { servicio, insertados } = crearServicio({ verificado: null });
    await expect(servicio.registrarUbicacion(USUARIO, { ...POSICION, servicio_id: SERVICIO })).rejects.toThrow(
      ForbiddenException,
    );
    expect(insertados).toHaveLength(0);
  });

  it('si el servicio enviado es el activo, se conserva sin consultar de nuevo', async () => {
    const { servicio, insertados, consultasDeVerificacion } = crearServicio({ activo: { id: SERVICIO } });
    await servicio.registrarUbicacion(USUARIO, { ...POSICION, servicio_id: SERVICIO });
    expect(insertados[0]).toMatchObject({ servicio_id: SERVICIO });
    expect(consultasDeVerificacion).not.toHaveBeenCalled();
  });

  it('sin servicio_id y con servicio activo, se liga al activo (comportamiento de la HU11)', async () => {
    const { servicio, insertados } = crearServicio({ activo: { id: SERVICIO } });
    await servicio.registrarUbicacion(USUARIO, POSICION);
    expect(insertados[0]).toMatchObject({ servicio_id: SERVICIO });
  });

  it('sin servicio_id y sin servicio activo, se guarda sin servicio', async () => {
    const { servicio, insertados } = crearServicio({});
    await servicio.registrarUbicacion(USUARIO, POSICION);
    expect(insertados[0]).not.toHaveProperty('servicio_id');
  });
});
