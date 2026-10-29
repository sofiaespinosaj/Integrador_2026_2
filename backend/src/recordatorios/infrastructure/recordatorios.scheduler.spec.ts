import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RecordatoriosScheduler } from './recordatorios.scheduler.js';
import type { EvaluarRecordatoriosUseCase } from '../application/evaluar-recordatorios.use-case.js';

describe('RecordatoriosScheduler (HU39)', () => {
  let scheduler: RecordatoriosScheduler;
  let useCaseMock: any;

  beforeEach(() => {
    vi.clearAllMocks();

    useCaseMock = {
      ejecutar: vi.fn(),
    };

    scheduler = new RecordatoriosScheduler(useCaseMock as unknown as EvaluarRecordatoriosUseCase);
  });

  it('ejecutar invoca el caso de uso y registra el resultado', async () => {
    useCaseMock.ejecutar.mockResolvedValue({
      totalClientesEvaluados: 3,
      recordatoriosGenerados: 2,
      recordatoriosPospuestosClima: 1,
      clientesOmitidosSinHistorial: 0,
      clientesSinCumplirFrecuencia: 0,
    });

    await scheduler.ejecutar();

    expect(useCaseMock.ejecutar).toHaveBeenCalledTimes(1);
  });

  it('captura y maneja cualquier excepción lanzada durante el ciclo sin propagarla', async () => {
    useCaseMock.ejecutar.mockRejectedValue(new Error('Fallo de conexión o base de datos'));

    await expect(scheduler.ejecutar()).resolves.toBeUndefined();
    expect(useCaseMock.ejecutar).toHaveBeenCalledTimes(1);
  });

  it('onApplicationBootstrap dispara la primera evaluación al inicio en entornos no productivos', () => {
    const spy = vi.spyOn(scheduler, 'ejecutar').mockResolvedValue(undefined);

    scheduler.onApplicationBootstrap();

    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('onApplicationBootstrap omite la evaluación en producción para evitar envíos en reinicios o despliegues nocturnos', () => {
    const envOriginal = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      const spy = vi.spyOn(scheduler, 'ejecutar').mockResolvedValue(undefined);

      scheduler.onApplicationBootstrap();

      expect(spy).not.toHaveBeenCalled();
    } finally {
      process.env.NODE_ENV = envOriginal;
    }
  });
});

