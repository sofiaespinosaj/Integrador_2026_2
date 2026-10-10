import {
  BadRequestException,
  ConflictException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import {
  CODIGO_SERVICIO_YA_AVANZO,
  MSG_NO_SE_PUDO_CANCELAR,
  MSG_SERVICIO_YA_AVANZO,
} from '../domain/cancelacion.js';
import { SupabaseCancelacionRepositorio } from './supabase-cancelacion.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

const config = {
  getOrThrow: (clave: string) => (clave === 'SUPABASE_URL' ? 'https://x.supabase.test' : 'service-role-de-prueba'),
} as unknown as ConfigService;

function crear(respuesta: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn(async () => ({ data: null, error: null, ...respuesta }));
  vi.mocked(createClient).mockReturnValue({ rpc } as never);
  return { repo: new SupabaseCancelacionRepositorio(config), rpc };
}

const SERVICIO = '11111111-1111-4111-8111-111111111111';
const USUARIO = '22222222-2222-4222-8222-222222222222';

const COTIZACION_BASE = {
  estadoPermiteCancelar: true,
  aplicaCobro: true,
  monto: null,
  minutosRestantes: 95,
  horaVencida: false,
  limiteSinCobro: '2026-10-12T19:45:00+00:00',
  conductorAsignado: true,
  bajoUmbral: true,
  umbralMinutos: 120,
  ahora: '2026-10-12T21:10:00.123456+00:00',
};

const CANCELADO = {
  resultado: 'cancelado',
  aplicoCobro: true,
  monto: null,
  canceladoAt: '2026-10-12T21:10:00+00:00',
  conductorId: 'c-1',
};

const fallo = async (p: Promise<unknown>) =>
  p.then(
    () => null,
    (e: unknown) => e as Error,
  );

describe('SupabaseCancelacionRepositorio', () => {
  let errores: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.clearAllMocks();
    errores = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => errores.mockRestore());

  describe('cotizar', () => {
    it('llama a cotizar_cancelacion_servicio con servicio y usuario, usando la llave de servicio', async () => {
      const { repo, rpc } = crear({ data: COTIZACION_BASE });
      await repo.cotizar(USUARIO, SERVICIO);
      expect(createClient).toHaveBeenCalledWith('https://x.supabase.test', 'service-role-de-prueba', expect.anything());
      expect(rpc).toHaveBeenCalledWith('cotizar_cancelacion_servicio', { p_servicio_id: SERVICIO, p_user_id: USUARIO });
    });

    it('devuelve solo la lista blanca, con las fechas en ISO con Z y el monto nulo intacto (nunca 0)', async () => {
      const { repo } = crear({ data: COTIZACION_BASE });
      const c = await repo.cotizar(USUARIO, SERVICIO);
      expect(c).toEqual({
        estadoPermiteCancelar: true,
        aplicaCobro: true,
        monto: null,
        minutosRestantes: 95,
        horaVencida: false,
        limiteSinCobro: '2026-10-12T19:45:00.000Z',
        conductorAsignado: true,
        ahora: '2026-10-12T21:10:00.123Z',
      });
      expect(c).not.toHaveProperty('bajoUmbral');
      expect(c).not.toHaveProperty('umbralMinutos');
    });

    it('conserva el monto numérico', async () => {
      const { repo } = crear({ data: { ...COTIZACION_BASE, monto: 8000 } });
      expect((await repo.cotizar(USUARIO, SERVICIO)).monto).toBe(8000);
    });

    it.each([
      ['sin datos', null],
      ['sin la bandera', { ...COTIZACION_BASE, aplicaCobro: undefined }],
      ['minutos que no son número', { ...COTIZACION_BASE, minutosRestantes: 'x' }],
      ['monto que no es número ni nulo', { ...COTIZACION_BASE, monto: 'mucho' }],
      ['fecha inválida', { ...COTIZACION_BASE, ahora: 'no-es-fecha' }],
    ])('respuesta inesperada (%s) → 500 sin detalles', async (_caso, data) => {
      const { repo } = crear({ data });
      const e = await fallo(repo.cotizar(USUARIO, SERVICIO));
      expect(e).toBeInstanceOf(InternalServerErrorException);
      expect(e!.message).toBe(MSG_NO_SE_PUDO_CANCELAR);
    });
  });

  describe('cancelar', () => {
    it('sin cotización: p_cotizo falso y lo visto nulo', async () => {
      const { repo, rpc } = crear({ data: { ...CANCELADO, aplicoCobro: false, conductorId: null } });
      await repo.cancelar(USUARIO, SERVICIO, null);
      expect(rpc).toHaveBeenCalledWith('cancelar_servicio_cliente', {
        p_servicio_id: SERVICIO,
        p_user_id: USUARIO,
        p_cotizo: false,
        p_aplica_visto: null,
        p_monto_visto: null,
      });
    });

    it('con cotización: envía lo que el cliente vio (bandera y monto)', async () => {
      const { repo, rpc } = crear({ data: { ...CANCELADO, monto: 8000 } });
      await repo.cancelar(USUARIO, SERVICIO, { aplicaCobro: true, monto: 8000 });
      expect(rpc).toHaveBeenCalledWith('cancelar_servicio_cliente', {
        p_servicio_id: SERVICIO,
        p_user_id: USUARIO,
        p_cotizo: true,
        p_aplica_visto: true,
        p_monto_visto: 8000,
      });
    });

    it('entiende «cancelado» (con el conductor para el notificador)', async () => {
      const { repo } = crear({ data: CANCELADO });
      expect(await repo.cancelar(USUARIO, SERVICIO, { aplicaCobro: true, monto: null })).toEqual({
        tipo: 'cancelado',
        aplicoCobro: true,
        monto: null,
        canceladoAt: '2026-10-12T21:10:00.000Z',
        conductorId: 'c-1',
      });
    });

    it('entiende «idempotente»', async () => {
      const { repo } = crear({ data: { ...CANCELADO, resultado: 'idempotente', aplicoCobro: false, conductorId: null } });
      expect(await repo.cancelar(USUARIO, SERVICIO, null)).toMatchObject({
        tipo: 'idempotente',
        aplicoCobro: false,
        conductorId: null,
      });
    });

    it('entiende «cambio_cotizacion» y trae la cotización nueva (lista blanca)', async () => {
      const { repo } = crear({ data: { resultado: 'cambio_cotizacion', cotizacion: COTIZACION_BASE } });
      const r = await repo.cancelar(USUARIO, SERVICIO, { aplicaCobro: false, monto: null });
      expect(r.tipo).toBe('cambio_cotizacion');
      if (r.tipo === 'cambio_cotizacion') {
        expect(r.cotizacion.aplicaCobro).toBe(true);
        expect(r.cotizacion).not.toHaveProperty('umbralMinutos');
      }
    });

    it.each([
      ['sin datos', null],
      ['resultado desconocido', { resultado: 'raro' }],
      ['cancelado sin fecha', { resultado: 'cancelado', aplicoCobro: true, monto: null }],
    ])('respuesta inesperada (%s) → 500', async (_caso, data) => {
      const { repo } = crear({ data });
      const e = await fallo(repo.cancelar(USUARIO, SERVICIO, null));
      expect(e).toBeInstanceOf(InternalServerErrorException);
    });
  });

  describe('errores de la base → HTTP en español', () => {
    it.each(['cotizar', 'cancelar'] as const)('%s: ES404 → 404 «Servicio no encontrado»', async (metodo) => {
      const { repo } = crear({ error: { code: 'ES404' } });
      const e = await fallo(
        metodo === 'cotizar' ? repo.cotizar(USUARIO, SERVICIO) : repo.cancelar(USUARIO, SERVICIO, null),
      );
      expect(e).toBeInstanceOf(NotFoundException);
      expect(e!.message).toBe('Servicio no encontrado');
    });

    it('ES409 → 409 con el código SERVICIO_YA_AVANZO', async () => {
      const { repo } = crear({ error: { code: 'ES409', hint: 'inspeccion_inicial' } });
      const e = await fallo(repo.cancelar(USUARIO, SERVICIO, null));
      expect(e).toBeInstanceOf(ConflictException);
      expect((e as ConflictException).getResponse()).toMatchObject({
        message: MSG_SERVICIO_YA_AVANZO,
        code: CODIGO_SERVICIO_YA_AVANZO,
      });
    });

    it('ES400 → 400 «La solicitud no es válida»', async () => {
      const { repo } = crear({ error: { code: 'ES400', hint: 'datos' } });
      const e = await fallo(repo.cancelar(USUARIO, SERVICIO, null));
      expect(e).toBeInstanceOf(BadRequestException);
      expect(e!.message).toBe('La solicitud no es válida');
    });

    it.each(['ES500', '42501', undefined])('código %s → 500 «No se pudo cancelar el servicio»', async (code) => {
      const { repo } = crear({ error: { code } });
      const e = await fallo(repo.cancelar(USUARIO, SERVICIO, null));
      expect(e).toBeInstanceOf(InternalServerErrorException);
      expect(e!.message).toBe(MSG_NO_SE_PUDO_CANCELAR);
    });

    it('el registro lleva SOLO el código de la base, nunca el mensaje, los detalles ni los parámetros', async () => {
      const { repo } = crear({
        error: {
          code: 'XX000',
          message: 'falló con Calle 12 # 3-45',
          details: 'fila: Ana Pérez',
          hint: 'ana@example.com',
        },
      });
      await fallo(repo.cancelar(USUARIO, SERVICIO, { aplicaCobro: true, monto: 8000 }));
      const log = errores.mock.calls.map((c: unknown[]) => String(c[0])).join(' ');
      expect(log).toContain('XX000');
      for (const dato of ['Calle 12', 'Ana', 'ana@example.com', USUARIO, SERVICIO, '8000']) {
        expect(log).not.toContain(dato);
      }
    });
  });
});
