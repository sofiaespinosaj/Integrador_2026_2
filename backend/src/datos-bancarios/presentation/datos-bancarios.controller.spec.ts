import { describe, expect, it, vi, beforeEach } from 'vitest';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { validate } from 'class-validator';
import { DatosBancariosController } from './datos-bancarios.controller.js';
import type { DatosBancariosService } from '../application/datos-bancarios.service.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import { RegistrarDatosBancariosDto } from './dto/registrar-datos-bancarios.dto.js';
import type { DatosBancariosRespuesta } from '../domain/datos-bancarios.types.js';
import { RolesGuard } from '../../auth/presentation/guards/roles.guard.js';
import { contextoDe } from '../../../test/guard-context.js';

describe('DatosBancariosController', () => {
  let controller: DatosBancariosController;
  let mockService: Partial<DatosBancariosService>;

  const mockUser: AuthUser = {
    id: 'user-test-1',
    role: 'conductor',
    email: 'conductor@ejemplo.com',
  } as unknown as AuthUser;

  const mockDto: RegistrarDatosBancariosDto = {
    titular_nombre: 'Carlos Gómez',
    tipo_documento: 'CC',
    numero_documento: '1020304050',
    banco: 'Bancolombia',
    tipo_cuenta: 'Ahorros',
    numero_cuenta: '12345678901',
    confirmacion_cuenta: '12345678901',
    correo_notificacion: 'conductor@ejemplo.com',
  };

  const mockRespuesta: DatosBancariosRespuesta = {
    registrado: true,
    titular_nombre: 'Carlos Gómez',
    tipo_documento: 'CC',
    numero_documento: '1020304050',
    banco: 'Bancolombia',
    tipo_cuenta: 'Ahorros',
    numero_cuenta_mascara: '••••8901',
    correo_notificacion: 'conductor@ejemplo.com',
    tiene_certificacion: true,
    estado_verificacion: 'pendiente',
    es_precargado: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockService = {
      obtenerMiCuenta: vi.fn().mockResolvedValue(mockRespuesta),
      registrarOActualizar: vi.fn().mockResolvedValue(mockRespuesta),
      subirCertificacion: vi.fn().mockResolvedValue({ success: true, path: 'user-test-1/cert.pdf' }),
    };
    controller = new DatosBancariosController(mockService as DatosBancariosService);
  });

  describe('obtenerMiCuenta', () => {
    it('delega al servicio y retorna la información bancaria del usuario', async () => {
      const res = await controller.obtenerMiCuenta(mockUser);
      expect(mockService.obtenerMiCuenta).toHaveBeenCalledWith(mockUser);
      expect(res).toEqual(mockRespuesta);
    });
  });

  describe('registrar', () => {
    it('delega al servicio con el usuario y DTO correspondiente', async () => {
      const res = await controller.registrar(mockUser, mockDto);
      expect(mockService.registrarOActualizar).toHaveBeenCalledWith(mockUser, mockDto);
      expect(res).toEqual(mockRespuesta);
    });
  });

  describe('subirCertificacion', () => {
    it('lanza BadRequestException si no se envía ningún archivo', async () => {
      await expect(controller.subirCertificacion(mockUser, undefined)).rejects.toThrow(
        BadRequestException,
      );
      expect(mockService.subirCertificacion).not.toHaveBeenCalled();
    });

    it('delega al servicio cuando se provee un archivo válido', async () => {
      const mockFile = {
        buffer: Buffer.from('%PDF-1.4 test'),
        mimetype: 'application/pdf',
        originalname: 'certificacion.pdf',
        size: 15,
      } as Express.Multer.File;

      const res = await controller.subirCertificacion(mockUser, mockFile);
      expect(mockService.subirCertificacion).toHaveBeenCalledWith(mockUser, mockFile);
      expect(res).toEqual({ success: true, path: 'user-test-1/cert.pdf' });
    });
  });

  describe('RegistrarDatosBancariosDto validaciones', () => {
    it('permite NIT con puntos y guiones para lavaderos', async () => {
      const dto = new RegistrarDatosBancariosDto();
      Object.assign(dto, mockDto, {
        tipo_documento: 'NIT',
        numero_documento: '900.123.456-7',
      });
      const errors = await validate(dto);
      expect(errors.find((e) => e.property === 'numero_documento')).toBeUndefined();
    });

    it('rechaza cédula CC si contiene puntos o guiones', async () => {
      const dto = new RegistrarDatosBancariosDto();
      Object.assign(dto, mockDto, {
        tipo_documento: 'CC',
        numero_documento: '10.203.040-5',
      });
      const errors = await validate(dto);
      const docError = errors.find((e) => e.property === 'numero_documento');
      expect(docError).toBeDefined();
    });

    it('acepta cédula CC si es alfanumérica sin puntos ni guiones', async () => {
      const dto = new RegistrarDatosBancariosDto();
      Object.assign(dto, mockDto, {
        tipo_documento: 'CC',
        numero_documento: '1020304050',
      });
      const errors = await validate(dto);
      expect(errors.find((e) => e.property === 'numero_documento')).toBeUndefined();
    });

    it('rechaza correo_notificacion si excede 120 caracteres', async () => {
      const dto = new RegistrarDatosBancariosDto();
      Object.assign(dto, mockDto, {
        correo_notificacion: 'a'.repeat(115) + '@test.com', // 124 caracteres
      });
      const errors = await validate(dto);
      const correoError = errors.find((e) => e.property === 'correo_notificacion');
      expect(correoError).toBeDefined();
    });
  });

  describe('Control de acceso por roles', () => {
    it('RolesGuard rechaza el acceso a usuarios con rol "cliente"', () => {
      const guard = new RolesGuard(new Reflector());
      const contextoCliente = contextoDe(DatosBancariosController, 'obtenerMiCuenta', {
        user: { id: 'u-cliente', role: 'cliente' },
      });
      expect(() => guard.canActivate(contextoCliente)).toThrow(ForbiddenException);
    });

    it.each(['conductor', 'lavadero'] as const)(
      'RolesGuard permite el acceso a usuarios con rol %s',
      (role) => {
        const guard = new RolesGuard(new Reflector());
        const contexto = contextoDe(DatosBancariosController, 'obtenerMiCuenta', {
          user: { id: 'u-valido', role },
        });
        expect(guard.canActivate(contexto)).toBe(true);
      },
    );
  });
});

