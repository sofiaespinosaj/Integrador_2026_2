import { Logger } from '@nestjs/common';
import type { CuentaRepository } from './cuenta.repository.js';
import type { DiditBorradoGateway } from './didit-borrado.gateway.js';
import { ReintentarDiditService } from './reintentar-didit.service.js';

function preparar(solicitudes: { id: string; sesiones: string[] }[]) {
  const repo = {
    solicitudesConDiditPendiente: vi.fn().mockResolvedValue(solicitudes),
    confirmarSesionDidit: vi.fn().mockResolvedValue(undefined),
    falloDidit: vi.fn().mockResolvedValue(undefined),
  };
  const didit = { borrarSesion: vi.fn().mockResolvedValue(undefined) };
  const service = new ReintentarDiditService(repo as unknown as CuentaRepository, didit as unknown as DiditBorradoGateway);
  return { repo, didit, service };
}

describe('ReintentarDiditService', () => {
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    log = vi.spyOn(Logger.prototype, 'log').mockImplementation(() => {});
  });

  it('sin pendientes no llama a Didit', async () => {
    const { service, didit } = preparar([]);
    await expect(service.ejecutar()).resolves.toEqual({ solicitudes: 0, confirmadas: 0, conError: 0 });
    expect(didit.borrarSesion).not.toHaveBeenCalled();
  });

  it('cada sesión borrada (200 o 404, que el adaptador trata como éxito) se confirma en su solicitud', async () => {
    const { service, repo, didit } = preparar([
      { id: 'sol-1', sesiones: ['a', 'b'] },
      { id: 'sol-2', sesiones: ['c'] },
    ]);
    await expect(service.ejecutar()).resolves.toEqual({ solicitudes: 2, confirmadas: 3, conError: 0 });
    expect(didit.borrarSesion.mock.calls.map((c) => c[0])).toEqual(['a', 'b', 'c']);
    expect(repo.confirmarSesionDidit).toHaveBeenCalledWith('sol-1', 'a');
    expect(repo.confirmarSesionDidit).toHaveBeenCalledWith('sol-2', 'c');
    expect(repo.falloDidit).not.toHaveBeenCalled();
  });

  it('un fallo (500) deja la sesión pendiente, suma un intento y no impide las demás solicitudes', async () => {
    const { service, repo, didit } = preparar([
      { id: 'sol-1', sesiones: ['a'] },
      { id: 'sol-2', sesiones: ['b'] },
    ]);
    didit.borrarSesion.mockRejectedValueOnce(new Error('HTTP 500'));
    await expect(service.ejecutar()).resolves.toEqual({ solicitudes: 2, confirmadas: 1, conError: 1 });
    expect(repo.falloDidit).toHaveBeenCalledTimes(1);
    expect(repo.falloDidit).toHaveBeenCalledWith('sol-1', 'HTTP 500');
    expect(repo.confirmarSesionDidit).not.toHaveBeenCalledWith('sol-1', 'a');
    expect(repo.confirmarSesionDidit).toHaveBeenCalledWith('sol-2', 'b');
  });

  it('dos sesiones de una solicitud: una falla y otra no → se confirma la buena y se anota UN solo fallo', async () => {
    const { service, repo, didit } = preparar([{ id: 'sol-1', sesiones: ['a', 'b'] }]);
    didit.borrarSesion.mockRejectedValueOnce(new Error('sin conexión con Didit')).mockResolvedValueOnce(undefined);
    await service.ejecutar();
    expect(repo.confirmarSesionDidit).toHaveBeenCalledTimes(1);
    expect(repo.falloDidit).toHaveBeenCalledTimes(1);
  });

  it('el registro lleva solo conteos: ni ids de solicitud ni de sesión', async () => {
    const { service } = preparar([{ id: 'sol-secreta', sesiones: ['sesion-secreta'] }]);
    await service.ejecutar();
    const texto = JSON.stringify(log.mock.calls);
    expect(texto).not.toContain('sol-secreta');
    expect(texto).not.toContain('sesion-secreta');
    expect(texto).toContain('1 solicitudes');
  });
});
