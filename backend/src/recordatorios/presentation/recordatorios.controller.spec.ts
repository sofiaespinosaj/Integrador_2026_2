import { describe, it, expect, vi, beforeEach } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { RecordatoriosController } from './recordatorios.controller.js';
import type { SupabaseRecordatoriosRepository } from '../infrastructure/supabase-recordatorios.repository.js';
import type { EvaluarRecordatoriosUseCase } from '../application/evaluar-recordatorios.use-case.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

describe('RecordatoriosController (HU39)', () => {
  let controller: RecordatoriosController;
  let repoMock: any;
  let evaluarUseCaseMock: any;

  const mockUser: AuthUser = {
    id: 'user-uuid-1',
    email: 'cliente@ejemplo.com',
    role: 'cliente',
  };

  beforeEach(() => {
    repoMock = {
      obtenerPreferencia: vi.fn(),
      actualizarPreferencia: vi.fn(),
      obtenerRecordatoriosPorUsuario: vi.fn(),
      marcarLeida: vi.fn(),
    };

    evaluarUseCaseMock = {
      ejecutar: vi.fn(),
    };

    controller = new RecordatoriosController(
      repoMock as unknown as SupabaseRecordatoriosRepository,
      evaluarUseCaseMock as unknown as EvaluarRecordatoriosUseCase,
    );
  });

  it('obtiene la preferencia actual del usuario autenticado', async () => {
    repoMock.obtenerPreferencia.mockResolvedValue(true);

    const resultado = await controller.obtenerPreferencia(mockUser);

    expect(repoMock.obtenerPreferencia).toHaveBeenCalledWith('user-uuid-1');
    expect(resultado).toEqual({ recibir_recordatorios_lavado: true });
  });

  it('actualiza la preferencia del usuario', async () => {
    repoMock.actualizarPreferencia.mockResolvedValue(true);

    const resultado = await controller.actualizarPreferencia(mockUser, {
      recibir_recordatorios_lavado: false,
    });

    expect(repoMock.actualizarPreferencia).toHaveBeenCalledWith('user-uuid-1', false);
    expect(resultado).toEqual({
      exito: true,
      recibir_recordatorios_lavado: false,
    });
  });

  it('lanza BadRequestException si actualizarPreferencia devuelve false (ej. 0 filas afectadas)', async () => {
    repoMock.actualizarPreferencia.mockResolvedValue(false);

    await expect(
      controller.actualizarPreferencia(mockUser, { recibir_recordatorios_lavado: true }),
    ).rejects.toThrow(BadRequestException);
  });

  it('lista los recordatorios del usuario', async () => {
    const lista = [
      {
        id: 'rec-1',
        titulo: '¡Tiempo de lavar tu auto!',
        mensaje: 'Clima soleado',
        ruta: '/solicitar',
      },
    ];
    repoMock.obtenerRecordatoriosPorUsuario.mockResolvedValue(lista);

    const resultado = await controller.misRecordatorios(mockUser);

    expect(repoMock.obtenerRecordatoriosPorUsuario).toHaveBeenCalledWith('user-uuid-1');
    expect(resultado).toEqual(lista);
  });

  it('marca como leído un recordatorio', async () => {
    repoMock.marcarLeida.mockResolvedValue(true);

    const resultado = await controller.marcarLeida(mockUser, 'rec-1');

    expect(repoMock.marcarLeida).toHaveBeenCalledWith('rec-1', 'user-uuid-1');
    expect(resultado).toEqual({ exito: true });
  });
});
