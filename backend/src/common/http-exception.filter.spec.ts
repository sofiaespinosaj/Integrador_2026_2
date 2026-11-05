import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  UnauthorizedException,
  type ArgumentsHost,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter.js';

function ejecutar(excepcion: unknown) {
  const res = { status: vi.fn().mockReturnThis(), json: vi.fn() };
  const host = { switchToHttp: () => ({ getResponse: () => res }) } as unknown as ArgumentsHost;
  new HttpExceptionFilter().catch(excepcion, host);
  return { estado: res.status.mock.calls[0][0] as number, cuerpo: res.json.mock.calls[0][0] as Record<string, unknown> };
}

describe('HttpExceptionFilter', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => vi.restoreAllMocks());

  describe('los errores existentes conservan EXACTAMENTE { statusCode, message } (RF-12)', () => {
    it.each([
      ['400', new BadRequestException('Datos inválidos'), 400, 'Datos inválidos'],
      ['401', new UnauthorizedException('Tu sesión expiró'), 401, 'Tu sesión expiró'],
      ['403', new ForbiddenException('No tienes permiso para esta acción'), 403, 'No tienes permiso para esta acción'],
      ['404', new NotFoundException('Servicio no encontrado'), 404, 'Servicio no encontrado'],
      ['409', new ConflictException('Ya tienes 3 solicitudes activas'), 409, 'Ya tienes 3 solicitudes activas'],
      ['500', new InternalServerErrorException('No pudimos crear tu solicitud'), 500, 'No pudimos crear tu solicitud'],
    ])('%s', (_nombre, excepcion, estado, mensaje) => {
      const r = ejecutar(excepcion);
      expect(r.estado).toBe(estado);
      expect(r.cuerpo).toEqual({ statusCode: estado, message: mensaje });
      expect(Object.keys(r.cuerpo).sort()).toEqual(['message', 'statusCode']);
    });

    it('un mensaje de validación en arreglo devuelve solo el primero', () => {
      const r = ejecutar(new BadRequestException(['La dirección es obligatoria', 'La ubicación no es válida']));
      expect(r.cuerpo).toEqual({ statusCode: 400, message: 'La dirección es obligatoria' });
    });

    it('una excepción con cuerpo de objeto pero sin código no lo inventa', () => {
      const r = ejecutar(new ForbiddenException({ message: 'Sin permiso', error: 'Forbidden', statusCode: 403 }));
      expect(r.cuerpo).toEqual({ statusCode: 403, message: 'Sin permiso' });
    });

    // HU29: el 409 CANCELACION_CAMBIO lleva la cotización nueva para que la app la muestre. Solo ese campo extra y solo si
    // es un objeto: el resto del cuerpo del error sigue sin colarse.
    it('HU29: una cotización (objeto) viaja en el cuerpo junto con el código', () => {
      const cotizacion = { aplicaCobro: true, monto: null };
      const r = ejecutar(new ConflictException({ message: 'Cambió', code: 'CANCELACION_CAMBIO', cotizacion, secreto: 'x' }));
      expect(r.cuerpo).toEqual({ statusCode: 409, message: 'Cambió', code: 'CANCELACION_CAMBIO', cotizacion });
      expect(r.cuerpo).not.toHaveProperty('secreto');
    });

    it.each([['texto', 'x'], ['arreglo', [1]], ['número', 5], ['nulo', null]])(
      'HU29: una cotización que es %s se ignora',
      (_nombre, cotizacion) => {
        const r = ejecutar(new ConflictException({ message: 'Cambió', code: 'X', cotizacion }));
        expect(r.cuerpo).toEqual({ statusCode: 409, message: 'Cambió', code: 'X' });
      },
    );

    it('un código que no es texto se ignora', () => {
      const r = ejecutar(new ForbiddenException({ message: 'Sin permiso', code: 42 }));
      expect(r.cuerpo).toEqual({ statusCode: 403, message: 'Sin permiso' });
    });

    it('una excepción cualquiera (no HTTP) responde 500 con el mensaje fijo y sin detalles', () => {
      const r = ejecutar(new Error('falló la base (código 57014) en cra 5 # 8 -22'));
      expect(r.estado).toBe(500);
      expect(r.cuerpo).toEqual({ statusCode: 500, message: 'Ocurrió un error inesperado. Intenta de nuevo' });
      expect(JSON.stringify(r.cuerpo)).not.toContain('57014');
    });
  });

  describe('con código (solo los errores de la HU28)', () => {
    it('el 403 de la política de servicio lleva el código', () => {
      const r = ejecutar(
        new ForbiddenException({ message: 'Debes aceptar la política de servicio y cancelación', code: 'POLITICA_SERVICIO_PENDIENTE' }),
      );
      expect(r.estado).toBe(403);
      expect(r.cuerpo).toEqual({
        statusCode: 403,
        message: 'Debes aceptar la política de servicio y cancelación',
        code: 'POLITICA_SERVICIO_PENDIENTE',
      });
    });

    it('el 409 de versión no vigente lleva el código', () => {
      const r = ejecutar(
        new ConflictException({ message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala', code: 'VERSION_NO_VIGENTE' }),
      );
      expect(r.estado).toBe(409);
      expect(r.cuerpo).toEqual({
        statusCode: 409,
        message: 'La versión que viste ya no es la vigente. Léela de nuevo y acéptala',
        code: 'VERSION_NO_VIGENTE',
      });
    });

    it('funciona con cualquier HttpException que traiga un código', () => {
      const r = ejecutar(new HttpException({ message: 'x', code: 'OTRO' }, 418));
      expect(r.cuerpo).toEqual({ statusCode: 418, message: 'x', code: 'OTRO' });
    });
  });

  it('el 403 del aviso del chat (HU45) lleva exactamente { statusCode, message, code: AVISO_CHAT_PENDIENTE }', () => {
    const message = 'Debes aceptar el aviso de privacidad y términos de uso del chat para enviar mensajes';
    const r = ejecutar(new ForbiddenException({ message, code: 'AVISO_CHAT_PENDIENTE' }));
    expect(r.estado).toBe(403);
    expect(r.cuerpo).toEqual({ statusCode: 403, message, code: 'AVISO_CHAT_PENDIENTE' });
  });
});
