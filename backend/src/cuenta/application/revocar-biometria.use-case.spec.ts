import { ConflictException, ForbiddenException, Logger, UnauthorizedException } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { CuentaRepository } from './cuenta.repository.js';
import type { DiditBorradoGateway } from './didit-borrado.gateway.js';
import { RevocarBiometriaUseCase } from './revocar-biometria.use-case.js';

const CLIENTE: AuthUser = { id: 'user-1', email: 'persona@prueba.co', role: 'cliente' };
const SOLICITUD = 'sol-rev-1';

function preparar() {
  const repo = {
    revocarBiometria: vi.fn().mockResolvedValue({ tipo: 'revocada', solicitudId: SOLICITUD }),
    sesionesPendientes: vi.fn().mockResolvedValue(['s-rostro']),
    confirmarSesionDidit: vi.fn().mockResolvedValue(undefined),
    falloDidit: vi.fn().mockResolvedValue(undefined),
    diditPendiente: vi.fn().mockResolvedValue(false),
  };
  const didit = { borrarSesion: vi.fn().mockResolvedValue(undefined) };
  const useCase = new RevocarBiometriaUseCase(repo as unknown as CuentaRepository, didit as unknown as DiditBorradoGateway);
  return { repo, didit, useCase };
}

const fallo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error & { getResponse: () => unknown };
  }
  throw new Error('Se esperaba un error');
};

describe('RevocarBiometriaUseCase (HU33, RF-70 a RF-76)', () => {
  beforeEach(() => {
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {});
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  it('revoca con el id del token y el rol, pide borrar en Didit y devuelve la cuenta desactivada', async () => {
    const { useCase, repo, didit } = preparar();
    await expect(useCase.ejecutar(CLIENTE)).resolves.toEqual({ estado: 'desactivada', diditPendiente: false });
    expect(repo.revocarBiometria).toHaveBeenCalledWith('user-1', 'cliente', 'app');
    expect(didit.borrarSesion).toHaveBeenCalledWith('s-rostro');
    expect(repo.confirmarSesionDidit).toHaveBeenCalledWith(SOLICITUD, 's-rostro');
  });

  it('también el conductor', async () => {
    const { useCase, repo } = preparar();
    await useCase.ejecutar({ ...CLIENTE, role: 'conductor' });
    expect(repo.revocarBiometria).toHaveBeenCalledWith('user-1', 'conductor', 'app');
  });

  it('un administrador o una cuenta sin rol → 403 y no toca nada', async () => {
    const { useCase, repo } = preparar();
    for (const role of ['admin', null] as const) {
      const e = await fallo(useCase.ejecutar({ ...CLIENTE, role }));
      expect(e).toBeInstanceOf(ForbiddenException);
    }
    expect(repo.revocarBiometria).not.toHaveBeenCalled();
  });

  it.each(['SERVICIO_EN_CURSO', 'SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE'] as const)('bloqueo %s → 409 con su code y no pide nada a Didit', async (codigo) => {
    const { useCase, repo, didit } = preparar();
    repo.revocarBiometria.mockResolvedValue({ tipo: 'bloqueo', codigo });
    const e = await fallo(useCase.ejecutar(CLIENTE));
    expect(e).toBeInstanceOf(ConflictException);
    expect((e.getResponse() as { code: string }).code).toBe(codigo);
    expect(didit.borrarSesion).not.toHaveBeenCalled();
  });

  it('SERVICIO_EN_CURSO para un conductor: texto sin invitar a cancelar', async () => {
    const { useCase, repo } = preparar();
    repo.revocarBiometria.mockResolvedValue({ tipo: 'bloqueo', codigo: 'SERVICIO_EN_CURSO' });
    const e = await fallo(useCase.ejecutar({ ...CLIENTE, role: 'conductor' }));
    expect(e.message).toBe('Tienes un servicio en curso. Podrás continuar cuando termine');
  });

  it('repetir la revocación (ya desactivada) responde igual y no vuelve a llamar a Didit', async () => {
    const { useCase, repo, didit } = preparar();
    repo.revocarBiometria.mockResolvedValue({ tipo: 'ya_desactivada' });
    await expect(useCase.ejecutar(CLIENTE)).resolves.toEqual({ estado: 'desactivada', diditPendiente: false });
    expect(didit.borrarSesion).not.toHaveBeenCalled();
  });

  it('cuenta que se está eliminando → 409 ELIMINACION_EN_CURSO; ya eliminada → 401', async () => {
    const { useCase, repo } = preparar();
    repo.revocarBiometria.mockResolvedValueOnce({ tipo: 'no_disponible', estado: 'eliminando' });
    const e = await fallo(useCase.ejecutar(CLIENTE));
    expect((e.getResponse() as { code: string }).code).toBe('ELIMINACION_EN_CURSO');
    repo.revocarBiometria.mockResolvedValueOnce({ tipo: 'no_disponible', estado: 'eliminada' });
    await expect(useCase.ejecutar(CLIENTE)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  describe('Didit (no bloquea)', () => {
    it('si Didit falla: la cuenta queda desactivada igual, con diditPendiente = true y el fallo anotado', async () => {
      const { useCase, repo, didit } = preparar();
      didit.borrarSesion.mockRejectedValue(new Error('HTTP 500'));
      repo.diditPendiente.mockResolvedValue(true);
      await expect(useCase.ejecutar(CLIENTE)).resolves.toEqual({ estado: 'desactivada', diditPendiente: true });
      expect(repo.falloDidit).toHaveBeenCalledWith(SOLICITUD, 'HTTP 500');
      expect(repo.confirmarSesionDidit).not.toHaveBeenCalled();
    });

    it('si no se puede leer diditPendiente, se asume pendiente (nunca se afirma un borrado no confirmado)', async () => {
      const { useCase, repo } = preparar();
      repo.diditPendiente.mockRejectedValue(new Error('x'));
      await expect(useCase.ejecutar(CLIENTE)).resolves.toEqual({ estado: 'desactivada', diditPendiente: true });
    });

    it('el registro no lleva ids de sesión de Didit', async () => {
      const { useCase, didit } = preparar();
      didit.borrarSesion.mockRejectedValue(new Error('HTTP 500'));
      await useCase.ejecutar(CLIENTE);
      const texto = JSON.stringify(vi.mocked(Logger.prototype.warn).mock.calls);
      expect(texto).not.toContain('s-rostro');
    });
  });
});
