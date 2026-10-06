import { ConflictException, ForbiddenException } from '@nestjs/common';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { AceptacionesService } from '../../legal/application/aceptaciones.service.js';
import type { CuentaRepository } from './cuenta.repository.js';
import { ReaceptarBiometriaUseCase } from './reaceptar-biometria.use-case.js';
import { ReactivarCuentaUseCase } from './reactivar-cuenta.use-case.js';

const USER: AuthUser = { id: 'user-1', email: 'persona@prueba.co', role: 'cliente' };

const fallo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error & { getResponse: () => unknown };
  }
  throw new Error('Se esperaba un error');
};

describe('ReaceptarBiometriaUseCase (RF-74, opción A de §5.6)', () => {
  function preparar() {
    const repo = { registrarReaceptacion: vi.fn().mockResolvedValue(true) };
    const aceptaciones = { aceptar: vi.fn().mockResolvedValue({ tipo: 'biometria', version: '1.0', aceptadoAt: 'x' }) };
    const useCase = new ReaceptarBiometriaUseCase(repo as unknown as CuentaRepository, aceptaciones as unknown as AceptacionesService);
    return { repo, aceptaciones, useCase };
  }

  it('asegura la aceptación de la versión vigente con el token de la persona y registra la reaceptación con su versión', async () => {
    const { useCase, repo, aceptaciones } = preparar();
    await expect(useCase.ejecutar(USER, 'token-1', '1.0')).resolves.toEqual({ ok: true });
    expect(aceptaciones.aceptar).toHaveBeenCalledWith('token-1', 'user-1', 'cliente', 'biometria', '1.0');
    expect(repo.registrarReaceptacion).toHaveBeenCalledWith('user-1', '1.0');
  });

  it('si la versión que la persona vio ya no es la vigente, el 409 VERSION_NO_VIGENTE sale de la aceptación y NO se registra nada', async () => {
    const { useCase, repo, aceptaciones } = preparar();
    aceptaciones.aceptar.mockRejectedValue(new ConflictException({ message: 'La versión que viste ya no es la vigente', code: 'VERSION_NO_VIGENTE' }));
    const e = await fallo(useCase.ejecutar(USER, 't', '0.9'));
    expect((e.getResponse() as { code: string }).code).toBe('VERSION_NO_VIGENTE');
    expect(repo.registrarReaceptacion).not.toHaveBeenCalled();
  });

  it('si la cuenta no está desactivada → 409 «Tu cuenta no está desactivada»', async () => {
    const { useCase, repo } = preparar();
    repo.registrarReaceptacion.mockResolvedValue(false);
    const e = await fallo(useCase.ejecutar(USER, 't', '1.0'));
    expect(e).toBeInstanceOf(ConflictException);
    expect(e.message).toBe('Tu cuenta no está desactivada');
  });

  it('un administrador o una cuenta sin rol → 403 sin tocar nada', async () => {
    const { useCase, repo, aceptaciones } = preparar();
    for (const role of ['admin', null] as const) {
      await expect(useCase.ejecutar({ ...USER, role }, 't', '1.0')).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(aceptaciones.aceptar).not.toHaveBeenCalled();
    expect(repo.registrarReaceptacion).not.toHaveBeenCalled();
  });
});

describe('ReactivarCuentaUseCase (RF-74)', () => {
  function preparar() {
    const repo = { reactivarCuenta: vi.fn().mockResolvedValue({ tipo: 'ok' }) };
    return { repo, useCase: new ReactivarCuentaUseCase(repo as unknown as CuentaRepository) };
  }

  it('con la reaceptación y la verificación posterior, la cuenta vuelve a «activa»', async () => {
    const { useCase, repo } = preparar();
    await expect(useCase.ejecutar(USER)).resolves.toEqual({ estado: 'activa' });
    expect(repo.reactivarCuenta).toHaveBeenCalledWith('user-1');
  });

  it('sin la nueva aceptación → 403 REACEPTACION_BIOMETRICA_PENDIENTE', async () => {
    const { useCase, repo } = preparar();
    repo.reactivarCuenta.mockResolvedValue({ tipo: 'error', codigo: 'REACEPTACION_BIOMETRICA_PENDIENTE' });
    const e = await fallo(useCase.ejecutar(USER));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect((e.getResponse() as { code: string }).code).toBe('REACEPTACION_BIOMETRICA_PENDIENTE');
  });

  it('sin una verificación de identidad posterior a la aceptación → 409 REACTIVACION_INCOMPLETA «Verifica tu identidad…»', async () => {
    const { useCase, repo } = preparar();
    repo.reactivarCuenta.mockResolvedValue({ tipo: 'error', codigo: 'VERIFICACION_PENDIENTE' });
    const e = await fallo(useCase.ejecutar(USER));
    expect(e).toBeInstanceOf(ConflictException);
    expect(e.getResponse()).toMatchObject({ code: 'REACTIVACION_INCOMPLETA', message: 'Verifica tu identidad para reactivar tu cuenta' });
  });

  it('si la cuenta no está desactivada → 409', async () => {
    const { useCase, repo } = preparar();
    repo.reactivarCuenta.mockResolvedValue({ tipo: 'error', codigo: 'NO_DESACTIVADA' });
    expect((await fallo(useCase.ejecutar(USER))).message).toBe('Tu cuenta no está desactivada');
  });

  it('un administrador o una cuenta sin rol → 403 sin tocar nada', async () => {
    const { useCase, repo } = preparar();
    for (const role of ['admin', null] as const) {
      await expect(useCase.ejecutar({ ...USER, role })).rejects.toBeInstanceOf(ForbiddenException);
    }
    expect(repo.reactivarCuenta).not.toHaveBeenCalled();
  });
});
