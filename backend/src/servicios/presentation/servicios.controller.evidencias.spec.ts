import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it, expect, vi } from 'vitest';
import { TransicionServicioController } from './transicion-servicio.controller.js';
import type { ListarEvidenciasClienteUseCase } from '../application/listar-evidencias-cliente.use-case.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';

describe('TransicionServicioController · evidencias del lavado para cliente (HU17)', () => {
  const controllerCode = readFileSync(join(import.meta.dirname, 'transicion-servicio.controller.ts'), 'utf8');

  it('el endpoint :id/evidencias permite roles conductor, admin y cliente', () => {
    expect(controllerCode).toMatch(/@Roles\('conductor',\s*'admin',\s*'cliente'\)/);
  });

  it('el endpoint :id/evidencias está definido con método GET', () => {
    const bloqueEvidencias = /@Get\(':id\/evidencias'\)[\s\S]*?listarEvidencias\(/.exec(controllerCode);
    expect(bloqueEvidencias).not.toBeNull();
    expect(bloqueEvidencias![0]).toContain("@Get(':id/evidencias')");
  });

  it('listarEvidencias() delega correctamente en ListarEvidenciasClienteUseCase cuando el rol es cliente', async () => {
    const mockEvidencias = [
      {
        id: 'ev-1',
        servicioId: 'srv-1',
        tipo: 'foto',
        urlFirmada: 'https://storage.example.com/foto.jpg',
        nota: 'Lavado iniciado',
        creadoAt: '2026-10-20T09:00:00Z',
      },
    ];

    const mockUseCase = {
      execute: vi.fn().mockResolvedValue(mockEvidencias),
    } as unknown as ListarEvidenciasClienteUseCase;

    const controller = new TransicionServicioController(
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      {} as any,
      mockUseCase,
      {} as any,
    );

    const user = { id: 'usr-cliente-1', role: 'cliente' } as unknown as AuthUser;
    const resultado = await controller.listarEvidencias(user, 'srv-1');

    expect(mockUseCase.execute).toHaveBeenCalledWith('usr-cliente-1', 'srv-1');
    expect(resultado).toEqual(mockEvidencias);
  });
});
