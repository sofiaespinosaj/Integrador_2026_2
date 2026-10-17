import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import type { CambioDeEstado } from '../application/motor-estados.gateway.js';
import {
  MSG_CONDUCTOR,
  MSG_ESTADO_CAMBIO,
  MSG_MOTIVO_OBLIGATORIO,
  MSG_NO_SE_PUDO_CAMBIAR,
  MSG_REPORTE_NO_ACEPTADO,
  MSG_SERVICIO_NO_ENCONTRADO,
  MSG_SIN_PERMISO,
  MSG_SOLICITUD_INVALIDA,
} from '../domain/mensajes-transicion.js';
import { SupabaseMotorEstadosGateway } from './supabase-motor-estados.gateway.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'service-role-de-prueba'),
} as unknown as ConfigService;

function crear(respuesta: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn(async () => ({ data: null, error: null, ...respuesta }));
  vi.mocked(createClient).mockReturnValue({ rpc } as never);
  return { gateway: new SupabaseMotorEstadosGateway(config), rpc };
}

const CAMBIO: CambioDeEstado = {
  servicioId: '11111111-1111-4111-8111-111111111111',
  estadoEsperado: 'en_lavadero',
  estadoDestino: 'servicio_finalizado',
  actorId: null,
  rol: 'sistema',
  motivo: null,
  conductorId: null,
};

describe('SupabaseMotorEstadosGateway', () => {
  let errores: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    errores = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => errores.mockRestore());

  it('llama a la función con todos los parámetros (actor nulo para «sistema») y usa la llave de servicio', async () => {
    const { gateway, rpc } = crear({ data: { resultado: 'cambiado', estado: 'servicio_finalizado' } });
    const r = await gateway.cambiar(CAMBIO);
    expect(r).toEqual({ resultado: 'cambiado', estado: 'servicio_finalizado' });
    expect(rpc).toHaveBeenCalledWith('cambiar_estado_servicio', {
      p_servicio_id: CAMBIO.servicioId,
      p_estado_esperado: 'en_lavadero',
      p_estado_destino: 'servicio_finalizado',
      p_actor: null,
      p_rol: 'sistema',
      p_motivo: null,
      p_conductor_id: null,
    });
    expect(createClient).toHaveBeenCalledWith('https://x.supabase.test', 'service-role-de-prueba', {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  });

  it('devuelve «idempotente» cuando la base lo dice', async () => {
    const { gateway } = crear({ data: { resultado: 'idempotente', estado: 'servicio_finalizado' } });
    await expect(gateway.cambiar(CAMBIO)).resolves.toEqual({ resultado: 'idempotente', estado: 'servicio_finalizado' });
  });

  it.each([
    ['ES404', null, NotFoundException, MSG_SERVICIO_NO_ENCONTRADO],
    ['ES409', 'solicitado', ConflictException, MSG_ESTADO_CAMBIO],
    ['ES422', 'en_lavadero>servicio_finalizado', ConflictException, 'No se puede pasar de «En el lavadero» a «Finalizado»'],
    ['ES423', 'conductor_no_existe', ConflictException, MSG_CONDUCTOR.conductor_no_existe],
    ['ES423', 'conductor_no_verificado', ConflictException, 'El conductor no está verificado'],
    ['ES423', 'conductor_no_disponible', ConflictException, 'El conductor no está disponible'],
    ['ES423', 'conductor_cuenta_no_activa', ConflictException, 'La cuenta del conductor no está activa'],
    ['ES423', 'otra_cosa', ConflictException, 'El conductor no puede atender este servicio'],
    // HU15: el conductor no lleva el vehículo al lavadero sin un reporte de estado inicial aceptado por el cliente.
    ['ES424', 'reporte_no_aceptado', ConflictException, MSG_REPORTE_NO_ACEPTADO],
    ['ES424', null, ConflictException, MSG_REPORTE_NO_ACEPTADO],
    ['ES400', 'rol', ForbiddenException, MSG_SIN_PERMISO],
    ['ES400', 'motivo', BadRequestException, MSG_MOTIVO_OBLIGATORIO],
    ['ES400', 'actor', BadRequestException, MSG_SOLICITUD_INVALIDA],
    ['ES400', 'datos', BadRequestException, MSG_SOLICITUD_INVALIDA],
    ['ES400', 'conductor_requerido', BadRequestException, MSG_SOLICITUD_INVALIDA],
    ['ES400', null, BadRequestException, MSG_SOLICITUD_INVALIDA],
  ])('traduce %s (hint %s) a la excepción HTTP correcta', async (code, hint, clase, mensaje) => {
    const { gateway } = crear({ error: { code, hint, message: 'texto de la base', details: null } });
    const falla = await gateway.cambiar(CAMBIO).catch((e) => e);
    expect(falla).toBeInstanceOf(clase);
    expect(falla.message).toBe(mensaje);
    expect(errores).not.toHaveBeenCalled();
  });

  it('un error que no es nuestro (permiso, función ausente…) es 500 genérico y el registro lleva solo el código', async () => {
    const { gateway } = crear({
      error: {
        code: '42501',
        message: 'permission denied for function; fila (Calle 10 # 5-20, 3001234567)',
        details: 'Failing row contains (Calle 10 # 5-20)',
        hint: null,
      },
    });
    const falla = await gateway.cambiar(CAMBIO).catch((e) => e);
    expect(falla).toBeInstanceOf(InternalServerErrorException);
    expect(falla.message).toBe(MSG_NO_SE_PUDO_CAMBIAR);
    const registro = String(errores.mock.calls[0][0]);
    expect(registro).toBe('No se pudo cambiar el estado del servicio (código 42501)');
    expect(registro).not.toMatch(/Calle|3001234567|Failing/);
  });

  it('un error sin código se registra como desconocido', async () => {
    const { gateway } = crear({ error: { message: 'timeout' } });
    await expect(gateway.cambiar(CAMBIO)).rejects.toBeInstanceOf(InternalServerErrorException);
    expect(String(errores.mock.calls[0][0])).toContain('código desconocido');
  });

  it.each([
    ['vacía', null],
    ['sin resultado', { estado: 'servicio_finalizado' }],
    ['con un resultado desconocido', { resultado: 'quizas', estado: 'servicio_finalizado' }],
    ['con un estado que no existe', { resultado: 'cambiado', estado: 'inventado' }],
  ])('una respuesta %s es un 500 y no inventa un resultado', async (_caso, data) => {
    const { gateway } = crear({ data });
    await expect(gateway.cambiar(CAMBIO)).rejects.toThrow(new InternalServerErrorException(MSG_NO_SE_PUDO_CAMBIAR));
    expect(errores).toHaveBeenCalledTimes(1);
  });
});
