import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { ConfigService } from '@nestjs/config';
import {
  evaluarConsolidado,
  VerificacionesOrchestratorService,
} from './verificaciones-orchestrator.service.js';
import type { TwilioNotificationService } from './twilio-notification.service.js';
import type { VerificacionDetalleFuente } from './interfaces/verificaciones.interfaces.js';

describe('VerificacionesOrchestratorService', () => {
  describe('evaluarConsolidado (función pura de consolidación)', () => {
    const fuenteAprobada = (fuente: 'policia' | 'simit' | 'runt'): VerificacionDetalleFuente => ({
      fuente,
      resultado: 'aprobado',
      detalle: 'Sin hallazgos',
      consultado_at: new Date().toISOString(),
    });

    const fuenteConHallazgos = (fuente: 'policia' | 'simit' | 'runt'): VerificacionDetalleFuente => ({
      fuente,
      resultado: 'con_hallazgos',
      detalle: 'Presenta hallazgos o multas',
      consultado_at: new Date().toISOString(),
    });

    const fuenteError = (fuente: 'policia' | 'simit' | 'runt'): VerificacionDetalleFuente => ({
      fuente,
      resultado: 'error_consulta',
      detalle: 'Error de conexión',
      consultado_at: new Date().toISOString(),
    });

    it('debe consolidar como aprobado cuando las 3 fuentes están aprobadas', () => {
      const res = evaluarConsolidado(
        fuenteAprobada('policia'),
        fuenteAprobada('simit'),
        fuenteAprobada('runt'),
      );

      expect(res.todas_aprobadas).toBe(true);
      expect(res.estado_consolidado).toBe('verificado');
      expect(res.disponibilidad_asignada).toBe('inactivo'); // Habilitado para ponerse disponible
      expect(res.fuentesConHallazgos).toHaveLength(0);
    });

    it('debe consolidar como pendiente e inactivo si Policía Nacional arroja con_hallazgos', () => {
      const res = evaluarConsolidado(
        fuenteConHallazgos('policia'),
        fuenteAprobada('simit'),
        fuenteAprobada('runt'),
      );

      expect(res.todas_aprobadas).toBe(false);
      expect(res.estado_consolidado).toBe('pendiente');
      expect(res.disponibilidad_asignada).toBe('inactivo');
      expect(res.fuentesConHallazgos.map((f) => f.fuente)).toEqual(['policia']);
    });

    it('debe consolidar como pendiente e inactivo si SIMIT arroja multas pendientes', () => {
      const res = evaluarConsolidado(
        fuenteAprobada('policia'),
        fuenteConHallazgos('simit'),
        fuenteAprobada('runt'),
      );

      expect(res.todas_aprobadas).toBe(false);
      expect(res.estado_consolidado).toBe('pendiente');
      expect(res.disponibilidad_asignada).toBe('inactivo');
      expect(res.fuentesConHallazgos.map((f) => f.fuente)).toEqual(['simit']);
    });

    it('debe consolidar como pendiente e inactivo si RUNT arroja licencia no válida o con hallazgos', () => {
      const res = evaluarConsolidado(
        fuenteAprobada('policia'),
        fuenteAprobada('simit'),
        fuenteConHallazgos('runt'),
      );

      expect(res.todas_aprobadas).toBe(false);
      expect(res.estado_consolidado).toBe('pendiente');
      expect(res.disponibilidad_asignada).toBe('inactivo');
      expect(res.fuentesConHallazgos.map((f) => f.fuente)).toEqual(['runt']);
    });

    it('debe consolidar como pendiente e inactivo si ocurre un error de consulta técnica', () => {
      const res = evaluarConsolidado(
        fuenteAprobada('policia'),
        fuenteError('simit'),
        fuenteAprobada('runt'),
      );

      expect(res.todas_aprobadas).toBe(false);
      expect(res.estado_consolidado).toBe('pendiente');
      expect(res.disponibilidad_asignada).toBe('inactivo');
      expect(res.fuentesConHallazgos.map((f) => f.fuente)).toEqual(['simit']);
    });
  });

  describe('orquestarVerificacionesConductor', () => {
    let service: VerificacionesOrchestratorService;
    let mockConfig: Partial<ConfigService>;
    let mockTwilioService: Partial<TwilioNotificationService>;

    beforeEach(() => {
      mockConfig = {
        getOrThrow: vi.fn((key: string) => {
          if (key === 'SUPABASE_URL') return 'https://test.supabase.co';
          if (key === 'SUPABASE_SERVICE_ROLE_KEY') return 'test_service_key';
          return '';
        }),
        get: vi.fn((key: string, def?: any) => {
          if (key === 'RUNT_SERVICE_URL') return 'http://localhost:8001';
          return def;
        }),
      };

      mockTwilioService = {
        notificarConductorAprobado: vi.fn().mockResolvedValue(true),
        notificarConductorEnRevision: vi.fn().mockResolvedValue(true),
        notificarAdminAlerta: vi.fn().mockResolvedValue(true),
      };

      service = new VerificacionesOrchestratorService(
        mockConfig as ConfigService,
        mockTwilioService as TwilioNotificationService,
      );
    });

    it('debe ejecutar las 3 verificaciones concurrentemente y aprobar al conductor si todas son limpias', async () => {
      // Mock de DB conductores
      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        or: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { nombre: 'Juan', apellido: 'Gómez', user_id: 'user-1' },
          error: null,
        }),
        update: mockUpdate,
      } as any);

      // Mock de auth.admin.getUserById
      vi.spyOn((service as any).admin.auth.admin, 'getUserById').mockResolvedValue({
        data: { user: { email: 'juan@lavacarti.com' } },
        error: null,
      });

      // Mock de las 3 consultas concurrentes
      vi.spyOn(service, 'ejecutarConsultaPoliciaConSondeo').mockResolvedValue({
        fuente: 'policia',
        resultado: 'aprobado',
        detalle: 'Sin antecedentes judiciales en Policía Nacional',
        evidencia_url: 'https://storage/policia.png',
        consultado_at: new Date().toISOString(),
      });

      vi.spyOn(service, 'ejecutarConsultaSimitConSondeo').mockResolvedValue({
        fuente: 'simit',
        resultado: 'aprobado',
        detalle: 'Conductor a paz y salvo en SIMIT',
        evidencia_url: 'https://storage/simit.png',
        consultado_at: new Date().toISOString(),
      });

      vi.spyOn(service, 'ejecutarConsultaRuntConSondeo').mockResolvedValue({
        fuente: 'runt',
        resultado: 'aprobado',
        detalle: 'Licencia activa y apta en RUNT',
        evidencia_url: null,
        consultado_at: new Date().toISOString(),
      });

      const res = await service.orquestarVerificacionesConductor(
        'cond-123',
        '1053860546',
        'GOMEZ',
      );

      expect(res.estado_consolidado).toBe('verificado');
      expect(res.disponibilidad_asignada).toBe('inactivo');
      expect(res.todas_aprobadas).toBe(true);

      // Verificación en DB
      expect(mockUpdate).toHaveBeenCalledWith({
        estado_verificacion: 'verificado',
        estado_disponibilidad: 'inactivo',
      });

      // Notificación de aprobación enviada al conductor
      expect(mockTwilioService.notificarConductorAprobado).toHaveBeenCalledWith(
        expect.objectContaining({
          conductorId: 'cond-123',
          email: 'juan@lavacarti.com',
        }),
      );
      // No debe alertar al admin
      expect(mockTwilioService.notificarAdminAlerta).not.toHaveBeenCalled();
    });

    it('debe asignar en_revision y bloqueado si alguna consulta tiene hallazgos, alertando al admin', async () => {
      const mockUpdate = vi.fn().mockReturnValue({
        eq: vi.fn().mockResolvedValue({ error: null }),
      });

      vi.spyOn((service as any).admin, 'from').mockReturnValue({
        select: vi.fn().mockReturnThis(),
        eq: vi.fn().mockReturnThis(),
        maybeSingle: vi.fn().mockResolvedValue({
          data: { nombre: 'Juan', apellido: 'Gómez', user_id: 'user-1' },
          error: null,
        }),
        update: mockUpdate,
      } as any);

      vi.spyOn((service as any).admin.auth.admin, 'getUserById').mockResolvedValue({
        data: { user: { email: 'juan@lavacarti.com' } },
        error: null,
      });

      // Policía reporta antecedentes
      vi.spyOn(service, 'ejecutarConsultaPoliciaConSondeo').mockResolvedValue({
        fuente: 'policia',
        resultado: 'con_hallazgos',
        detalle: 'Registra requerimientos judiciales activos',
        evidencia_url: 'https://storage/policia_hallazgo.png',
        consultado_at: new Date().toISOString(),
      });

      vi.spyOn(service, 'ejecutarConsultaSimitConSondeo').mockResolvedValue({
        fuente: 'simit',
        resultado: 'aprobado',
        detalle: 'A paz y salvo',
        consultado_at: new Date().toISOString(),
      });

      vi.spyOn(service, 'ejecutarConsultaRuntConSondeo').mockResolvedValue({
        fuente: 'runt',
        resultado: 'aprobado',
        detalle: 'Licencia activa',
        consultado_at: new Date().toISOString(),
      });

      const res = await service.orquestarVerificacionesConductor(
        'cond-123',
        '1053860546',
        'GOMEZ',
      );

      expect(res.estado_consolidado).toBe('pendiente');
      expect(res.disponibilidad_asignada).toBe('inactivo');
      expect(res.todas_aprobadas).toBe(false);

      // DB actualizada a pendiente e inactivo
      expect(mockUpdate).toHaveBeenCalledWith({
        estado_verificacion: 'pendiente',
        estado_disponibilidad: 'inactivo',
      });

      // Notificación de revisión al conductor
      expect(mockTwilioService.notificarConductorEnRevision).toHaveBeenCalledWith(
        expect.objectContaining({
          conductorId: 'cond-123',
          email: 'juan@lavacarti.com',
        }),
      );

      // Alerta de seguridad enviada al administrador
      expect(mockTwilioService.notificarAdminAlerta).toHaveBeenCalledWith(
        expect.objectContaining({
          conductorId: 'cond-123',
          cedula: '1053860546',
          evidenciaUrl: 'https://storage/policia_hallazgo.png',
        }),
      );
    });
  });
});
