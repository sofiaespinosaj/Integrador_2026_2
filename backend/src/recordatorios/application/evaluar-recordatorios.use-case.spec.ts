import { describe, it, expect, vi, beforeEach } from 'vitest';
import { EvaluarRecordatoriosUseCase } from './evaluar-recordatorios.use-case.js';
import type { SupabaseRecordatoriosRepository } from '../infrastructure/supabase-recordatorios.repository.js';
import type { OpenWeatherService } from '../infrastructure/open-weather.service.js';
import type { TwilioNotificationService } from '../../verificaciones/twilio-notification.service.js';

describe('EvaluarRecordatoriosUseCase (HU39)', () => {
  let useCase: EvaluarRecordatoriosUseCase;
  let repoMock: any;
  let weatherMock: any;
  let twilioMock: any;

  beforeEach(() => {
    repoMock = {
      obtenerClientesActivosParaRecordatorio: vi.fn(),
      obtenerHistorialServiciosFinalizados: vi.fn(),
      existeRecordatorioReciente: vi.fn(),
      guardarRecordatorio: vi.fn(),
      marcarEmailEnviado: vi.fn(),
    };

    weatherMock = {
      obtenerPronostico: vi.fn(),
    };

    twilioMock = {
      notificarRecordatorioLavado: vi.fn(),
    };

    useCase = new EvaluarRecordatoriosUseCase(
      repoMock as unknown as SupabaseRecordatoriosRepository,
      weatherMock as unknown as OpenWeatherService,
      twilioMock as unknown as TwilioNotificationService,
    );
  });

  it('omite clientes que no tienen historial de servicios finalizados', async () => {
    repoMock.obtenerClientesActivosParaRecordatorio.mockResolvedValue([
      { id: 'cli-1', userId: 'usr-1', nombre: 'Daniel', correo: 'daniel@ejemplo.com', recibirRecordatoriosLavado: true },
    ]);
    repoMock.obtenerHistorialServiciosFinalizados.mockResolvedValue([]);

    const resultado = await useCase.ejecutar();

    expect(resultado.totalClientesEvaluados).toBe(1);
    expect(resultado.clientesOmitidosSinHistorial).toBe(1);
    expect(resultado.recordatoriosGenerados).toBe(0);
    expect(repoMock.guardarRecordatorio).not.toHaveBeenCalled();
  });

  it('omite clientes si aún no han transcurrido los días promedio estimados desde el último servicio', async () => {
    repoMock.obtenerClientesActivosParaRecordatorio.mockResolvedValue([
      { id: 'cli-1', userId: 'usr-1', nombre: 'Daniel', correo: 'daniel@ejemplo.com', recibirRecordatoriosLavado: true },
    ]);
    // Último servicio hace solo 3 días, pero promedio es 14 días
    const haceTresDias = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
    const haceDiecisieteDias = new Date(Date.now() - 17 * 24 * 60 * 60 * 1000).toISOString();

    repoMock.obtenerHistorialServiciosFinalizados.mockResolvedValue([
      { id: 'svc-1', clienteId: 'cli-1', fechaHoraRecogida: haceDiecisieteDias },
      { id: 'svc-2', clienteId: 'cli-1', fechaHoraRecogida: haceTresDias },
    ]);

    const resultado = await useCase.ejecutar();

    expect(resultado.clientesSinCumplirFrecuencia).toBe(1);
    expect(resultado.recordatoriosGenerados).toBe(0);
    expect(repoMock.guardarRecordatorio).not.toHaveBeenCalled();
  });

  it('omite al cliente si ya se le envió un recordatorio reciente para este ciclo (ya notificado)', async () => {
    repoMock.obtenerClientesActivosParaRecordatorio.mockResolvedValue([
      { id: 'cli-1', userId: 'usr-1', nombre: 'Daniel', correo: 'daniel@ejemplo.com', recibirRecordatoriosLavado: true },
    ]);
    const haceVeinteDias = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
    const haceDiezDias = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    repoMock.obtenerHistorialServiciosFinalizados.mockResolvedValue([
      { id: 'svc-1', clienteId: 'cli-1', fechaHoraRecogida: haceVeinteDias },
      { id: 'svc-2', clienteId: 'cli-1', fechaHoraRecogida: haceDiezDias },
    ]);
    // Ya notificado
    repoMock.existeRecordatorioReciente.mockResolvedValue(true);

    const resultado = await useCase.ejecutar();

    expect(resultado.recordatoriosGenerados).toBe(0);
    expect(repoMock.guardarRecordatorio).not.toHaveBeenCalled();
    expect(twilioMock.notificarRecordatorioLavado).not.toHaveBeenCalled();
    expect(weatherMock.obtenerPronostico).not.toHaveBeenCalled();
  });

  it('omite al cliente sin enviar ni guardar nada si el servicio meteorológico está caído o devuelve null (sin clave de API o API caída)', async () => {
    repoMock.obtenerClientesActivosParaRecordatorio.mockResolvedValue([
      { id: 'cli-1', userId: 'usr-1', nombre: 'Daniel', correo: 'daniel@ejemplo.com', recibirRecordatoriosLavado: true },
    ]);
    const haceVeinteDias = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
    const haceDiezDias = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    repoMock.obtenerHistorialServiciosFinalizados.mockResolvedValue([
      { id: 'svc-1', clienteId: 'cli-1', fechaHoraRecogida: haceVeinteDias },
      { id: 'svc-2', clienteId: 'cli-1', fechaHoraRecogida: haceDiezDias, latitudRecogida: 5.06, longitudRecogida: -75.51 },
    ]);
    repoMock.existeRecordatorioReciente.mockResolvedValue(false);
    // Clima caído o sin clave API
    weatherMock.obtenerPronostico.mockResolvedValue(null);

    const resultado = await useCase.ejecutar();

    expect(resultado.recordatoriosGenerados).toBe(0);
    expect(repoMock.guardarRecordatorio).not.toHaveBeenCalled();
    expect(twilioMock.notificarRecordatorioLavado).not.toHaveBeenCalled();
  });

  it('pospone el recordatorio si el pronóstico meteorológico indica lluvia o tormenta', async () => {
    repoMock.obtenerClientesActivosParaRecordatorio.mockResolvedValue([
      { id: 'cli-1', userId: 'usr-1', nombre: 'Daniel', correo: 'daniel@ejemplo.com', recibirRecordatoriosLavado: true },
    ]);
    const haceVeinticincoDias = new Date(Date.now() - 25 * 24 * 60 * 60 * 1000).toISOString();
    const haceQuinceDias = new Date(Date.now() - 15 * 24 * 60 * 60 * 1000).toISOString();

    repoMock.obtenerHistorialServiciosFinalizados.mockResolvedValue([
      { id: 'svc-1', clienteId: 'cli-1', fechaHoraRecogida: haceVeinticincoDias },
      { id: 'svc-2', clienteId: 'cli-1', fechaHoraRecogida: haceQuinceDias, latitudRecogida: 5.06, longitudRecogida: -75.51 },
    ]);
    repoMock.existeRecordatorioReciente.mockResolvedValue(false);

    // Pronóstico con lluvia
    weatherMock.obtenerPronostico.mockResolvedValue([
      { weather: [{ id: 501, main: 'Rain', description: 'lluvia moderada' }], pop: 0.8 },
    ]);

    const resultado = await useCase.ejecutar();

    expect(resultado.recordatoriosPospuestosClima).toBe(1);
    expect(resultado.recordatoriosGenerados).toBe(0);
    expect(repoMock.guardarRecordatorio).not.toHaveBeenCalled();
    expect(twilioMock.notificarRecordatorioLavado).not.toHaveBeenCalled();
  });

  it('genera recordatorio en BD y envía correo cuando la frecuencia se cumple y el clima es favorable', async () => {
    repoMock.obtenerClientesActivosParaRecordatorio.mockResolvedValue([
      { id: 'cli-1', userId: 'usr-1', nombre: 'Daniel', correo: 'daniel@ejemplo.com', recibirRecordatoriosLavado: true },
    ]);
    const haceVeinteDias = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
    const haceDiezDias = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    repoMock.obtenerHistorialServiciosFinalizados.mockResolvedValue([
      { id: 'svc-1', clienteId: 'cli-1', fechaHoraRecogida: haceVeinteDias },
      { id: 'svc-2', clienteId: 'cli-1', fechaHoraRecogida: haceDiezDias, latitudRecogida: 5.06, longitudRecogida: -75.51 },
    ]);
    repoMock.existeRecordatorioReciente.mockResolvedValue(false);
    repoMock.guardarRecordatorio.mockResolvedValue('rec-uuid-123');
    twilioMock.notificarRecordatorioLavado.mockResolvedValue(true);

    // Pronóstico soleado
    weatherMock.obtenerPronostico.mockResolvedValue([
      { weather: [{ id: 800, main: 'Clear', description: 'cielo claro' }], pop: 0.05 },
    ]);

    const resultado = await useCase.ejecutar();

    expect(resultado.recordatoriosGenerados).toBe(1);
    expect(repoMock.guardarRecordatorio).toHaveBeenCalledWith(
      expect.objectContaining({
        clienteId: 'cli-1',
        userId: 'usr-1',
        ultimoServicioId: 'svc-2',
        ruta: '/solicitar',
      }),
    );
    expect(twilioMock.notificarRecordatorioLavado).toHaveBeenCalledWith(
      expect.objectContaining({
        destinatarioEmail: 'daniel@ejemplo.com',
        destinatarioNombre: 'Daniel',
        diasDesdeUltimoLavado: 10,
      }),
    );
    expect(repoMock.marcarEmailEnviado).toHaveBeenCalledWith('rec-uuid-123');
  });

  it('guarda el recordatorio in-app pero no marca el email si el envío de correo falla', async () => {
    repoMock.obtenerClientesActivosParaRecordatorio.mockResolvedValue([
      { id: 'cli-1', userId: 'usr-1', nombre: 'Daniel', correo: 'daniel@ejemplo.com', recibirRecordatoriosLavado: true },
    ]);
    const haceVeinteDias = new Date(Date.now() - 20 * 24 * 60 * 60 * 1000).toISOString();
    const haceDiezDias = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000).toISOString();

    repoMock.obtenerHistorialServiciosFinalizados.mockResolvedValue([
      { id: 'svc-1', clienteId: 'cli-1', fechaHoraRecogida: haceVeinteDias },
      { id: 'svc-2', clienteId: 'cli-1', fechaHoraRecogida: haceDiezDias, latitudRecogida: 5.06, longitudRecogida: -75.51 },
    ]);
    repoMock.existeRecordatorioReciente.mockResolvedValue(false);
    repoMock.guardarRecordatorio.mockResolvedValue('rec-uuid-123');
    // Falla el envío de correo
    twilioMock.notificarRecordatorioLavado.mockResolvedValue(false);

    // Pronóstico soleado
    weatherMock.obtenerPronostico.mockResolvedValue([
      { weather: [{ id: 800, main: 'Clear', description: 'cielo claro' }], pop: 0.05 },
    ]);

    const resultado = await useCase.ejecutar();

    expect(resultado.recordatoriosGenerados).toBe(1);
    expect(repoMock.guardarRecordatorio).toHaveBeenCalledWith(
      expect.objectContaining({
        clienteId: 'cli-1',
        userId: 'usr-1',
        ultimoServicioId: 'svc-2',
      }),
    );
    expect(twilioMock.notificarRecordatorioLavado).toHaveBeenCalledWith(
      expect.objectContaining({
        destinatarioEmail: 'daniel@ejemplo.com',
      }),
    );
    // Al fallar el email, marcarEmailEnviado NO debe haber sido llamado
    expect(repoMock.marcarEmailEnviado).not.toHaveBeenCalled();
  });
});
