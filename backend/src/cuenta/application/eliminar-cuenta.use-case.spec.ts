import {
  ConflictException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { AuthGateway } from '../../auth/application/auth.gateway.js';
import type { AuthUser } from '../../auth/domain/auth-user.js';
import type { BorrarFotoPerfil } from '../../perfil-foto/application/borrar-foto-perfil.js';
import { CuentaNoEnEliminacionError, type CuentaRepository } from './cuenta.repository.js';
import type { DiditBorradoGateway } from './didit-borrado.gateway.js';
import { EliminarCuentaUseCase } from './eliminar-cuenta.use-case.js';

const USER: AuthUser = { id: 'user-1', email: 'persona@prueba.co', role: 'cliente' };
const SOLICITUD = 'sol-1';

function preparar() {
  const llamadas: string[] = [];
  const marcar = <T>(nombre: string, valor: T) =>
    vi.fn(async () => {
      llamadas.push(nombre);
      return valor;
    });

  const repo = {
    iniciarEliminacion: marcar('iniciar', { tipo: 'iniciada', solicitudId: SOLICITUD }),
    sesionesPendientes: marcar('sesiones', ['s-rostro', 's-licencia']),
    confirmarSesionDidit: marcar('confirmar', undefined),
    falloDidit: marcar('falloDidit', undefined),
    anonimizar: marcar('anonimizar', { ok: true }),
    cerrarEliminacion: marcar('cerrar', undefined),
    marcarFallida: marcar('marcarFallida', undefined),
    diditPendiente: marcar('diditPendiente', false),
  };
  const auth = {
    getUserRole: marcar<string | null>('rol', 'cliente'),
    deleteUser: marcar('deleteUser', undefined),
  };
  const didit = { borrarSesion: marcar('didit', undefined) };
  const fotoPerfil = { ejecutar: marcar('foto_perfil', undefined) };
  const useCase = new EliminarCuentaUseCase(
    repo as unknown as CuentaRepository,
    auth as unknown as AuthGateway,
    didit as unknown as DiditBorradoGateway,
    fotoPerfil as unknown as BorrarFotoPerfil,
  );
  return { repo, auth, didit, fotoPerfil, useCase, llamadas };
}

const fallo = async (promesa: Promise<unknown>) => {
  try {
    await promesa;
  } catch (e) {
    return e as Error & { getResponse: () => unknown };
  }
  throw new Error('Se esperaba un error');
};

describe('EliminarCuentaUseCase', () => {
  let logs: { error: ReturnType<typeof vi.spyOn>; warn: ReturnType<typeof vi.spyOn> };
  beforeEach(() => {
    logs = {
      error: vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {}),
      warn: vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {}),
    };
  });

  it('camino feliz: valida, borra en Didit, borra la foto de perfil, anonimiza, borra el usuario de Auth y cierra, en ese orden', async () => {
    const { useCase, llamadas, repo } = preparar();
    await expect(useCase.ejecutar(USER)).resolves.toEqual({ estado: 'completada', diditPendiente: false });
    expect(llamadas).toEqual([
      'rol',
      'iniciar',
      'sesiones',
      'didit',
      'confirmar',
      'didit',
      'confirmar',
      'foto_perfil',
      'anonimizar',
      'deleteUser',
      'cerrar',
      'diditPendiente',
    ]);
    // El id sale solo del token y el canal es la app.
    expect(repo.iniciarEliminacion).toHaveBeenCalledWith('user-1', 'cliente', 'app');
    expect(repo.anonimizar).toHaveBeenCalledWith('user-1', SOLICITUD);
  });

  it('un administrador no puede eliminarse: 403 y no toca nada (se decide con el rol de Supabase, no el del token)', async () => {
    const { useCase, auth, repo } = preparar();
    auth.getUserRole.mockResolvedValue('admin');
    const e = await fallo(useCase.ejecutar({ ...USER, role: 'cliente' }));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(e.message).toBe('Un administrador no puede eliminar su cuenta desde la app');
    expect(repo.iniciarEliminacion).not.toHaveBeenCalled();
  });

  it('una cuenta sin rol (role = null) también puede eliminarse', async () => {
    const { useCase, auth, repo } = preparar();
    auth.getUserRole.mockResolvedValue(null);
    await expect(useCase.ejecutar({ ...USER, role: null })).resolves.toMatchObject({ estado: 'completada' });
    expect(repo.iniciarEliminacion).toHaveBeenCalledWith('user-1', null, 'app');
  });

  describe('bloqueos', () => {
    it.each(['SERVICIO_EN_CURSO', 'SERVICIOS_SOLICITADOS', 'PAGO_PENDIENTE'] as const)(
      '%s → 409 con su code y no se llama a nada más',
      async (codigo) => {
        const { useCase, repo, didit, auth } = preparar();
        repo.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo } as never);
        const e = await fallo(useCase.ejecutar(USER));
        expect(e).toBeInstanceOf(ConflictException);
        expect((e.getResponse() as { code: string }).code).toBe(codigo);
        expect(didit.borrarSesion).not.toHaveBeenCalled();
        expect(repo.anonimizar).not.toHaveBeenCalled();
        expect(auth.deleteUser).not.toHaveBeenCalled();
      },
    );

    it('los mensajes de SERVICIO_EN_CURSO y de SERVICIOS_SOLICITADOS son los de la HU29 (se puede cancelar)', async () => {
      const { useCase, repo } = preparar();
      repo.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo: 'SERVICIO_EN_CURSO' } as never);
      expect((await fallo(useCase.ejecutar(USER))).message).toBe('Tienes un servicio en curso. Si el conductor aún no llegó por tu vehículo, puedes cancelarlo; si no, podrás continuar cuando termine');
      repo.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo: 'SERVICIOS_SOLICITADOS' } as never);
      expect((await fallo(useCase.ejecutar(USER))).message).toBe('Cancela tus servicios solicitados antes de continuar');
    });

    it('SERVICIO_EN_CURSO para un conductor: mismo code, texto sin invitar a cancelar', async () => {
      const { useCase, repo, auth } = preparar();
      auth.getUserRole.mockResolvedValue('conductor');
      repo.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo: 'SERVICIO_EN_CURSO' } as never);
      const e = await fallo(useCase.ejecutar({ ...USER, role: 'conductor' }));
      expect(e.message).toBe('Tienes un servicio en curso. Podrás continuar cuando termine');
      expect((e.getResponse() as { code: string }).code).toBe('SERVICIO_EN_CURSO');
    });

    it('bloqueo tardío (petición en vuelo): 409, no borra el usuario de Auth y no cierra', async () => {
      const { useCase, repo, auth } = preparar();
      repo.anonimizar.mockResolvedValue({ bloqueo: 'SERVICIOS_SOLICITADOS' } as never);
      const e = await fallo(useCase.ejecutar(USER));
      expect(e).toBeInstanceOf(ConflictException);
      expect((e.getResponse() as { code: string }).code).toBe('SERVICIOS_SOLICITADOS');
      expect(auth.deleteUser).not.toHaveBeenCalled();
      expect(repo.cerrarEliminacion).not.toHaveBeenCalled();
      // No es un fallo del sistema: la solicitud ya la cerró la función SQL como «rechazada».
      expect(repo.marcarFallida).not.toHaveBeenCalled();
    });

    it('migración 2 sin ejecutar → 503 ELIMINACION_NO_DISPONIBLE y no toca nada', async () => {
      const { useCase, repo, didit } = preparar();
      repo.iniciarEliminacion.mockResolvedValue({ tipo: 'esquema_no_listo' } as never);
      const e = await fallo(useCase.ejecutar(USER));
      expect(e).toBeInstanceOf(ServiceUnavailableException);
      expect((e.getResponse() as { code: string }).code).toBe('ELIMINACION_NO_DISPONIBLE');
      expect(didit.borrarSesion).not.toHaveBeenCalled();
    });

    it('cuenta ya eliminada → 401', async () => {
      const { useCase, repo } = preparar();
      repo.iniciarEliminacion.mockResolvedValue({ tipo: 'eliminada' } as never);
      await expect(useCase.ejecutar(USER)).rejects.toBeInstanceOf(UnauthorizedException);
    });
  });

  describe('Didit (no bloquea)', () => {
    it('si Didit falla en una sesión: sigue, confirma la otra, anota el fallo y termina con diditPendiente = true', async () => {
      const { useCase, didit, repo } = preparar();
      didit.borrarSesion.mockRejectedValueOnce(new Error('HTTP 500')).mockResolvedValueOnce(undefined);
      repo.diditPendiente.mockResolvedValue(true);
      await expect(useCase.ejecutar(USER)).resolves.toEqual({ estado: 'completada', diditPendiente: true });
      expect(repo.confirmarSesionDidit).toHaveBeenCalledTimes(1);
      expect(repo.confirmarSesionDidit).toHaveBeenCalledWith(SOLICITUD, 's-licencia');
      expect(repo.falloDidit).toHaveBeenCalledWith(SOLICITUD, 'HTTP 500');
      expect(repo.anonimizar).toHaveBeenCalled();
    });

    it('si no se puede leer diditPendiente, se asume pendiente (nunca se afirma un borrado no confirmado)', async () => {
      const { useCase, repo } = preparar();
      repo.diditPendiente.mockRejectedValue(new Error('x'));
      await expect(useCase.ejecutar(USER)).resolves.toEqual({ estado: 'completada', diditPendiente: true });
    });

    it('si no se pueden leer las sesiones pendientes, sigue (el reintento programado las confirmará)', async () => {
      const { useCase, repo, didit } = preparar();
      repo.sesionesPendientes.mockRejectedValue(new Error('x'));
      await expect(useCase.ejecutar(USER)).resolves.toMatchObject({ estado: 'completada' });
      expect(didit.borrarSesion).not.toHaveBeenCalled();
    });

    it('el registro no lleva ids de sesión de Didit', async () => {
      const { useCase, didit } = preparar();
      didit.borrarSesion.mockRejectedValue(new Error('HTTP 500'));
      await useCase.ejecutar(USER);
      const texto = JSON.stringify([...logs.warn.mock.calls, ...logs.error.mock.calls]);
      expect(texto).not.toContain('s-rostro');
      expect(texto).not.toContain('s-licencia');
    });
  });

  describe('fallos y reintento', () => {
    it.each([
      ['anonimizar', 'anonimizar'],
      ['deleteUser', 'auth'],
      ['cerrarEliminacion', 'cerrar'],
    ] as const)('si falla %s → 500 ELIMINACION_FALLIDA y la solicitud queda fallida en el paso «%s»', async (cual, paso) => {
      const { useCase, repo, auth } = preparar();
      const objetivo = cual === 'deleteUser' ? auth.deleteUser : (repo as Record<string, ReturnType<typeof vi.fn>>)[cual];
      objetivo.mockRejectedValue(new Error('boom (23505)'));
      const e = await fallo(useCase.ejecutar(USER));
      expect(e).toBeInstanceOf(InternalServerErrorException);
      expect((e.getResponse() as { code: string }).code).toBe('ELIMINACION_FALLIDA');
      expect(repo.marcarFallida).toHaveBeenCalledWith(SOLICITUD, paso);
    });

    // HU44 · RF-10: la foto de perfil se borra ANTES de anonimizar, con el mismo borrado de «Quitar foto».
    describe('foto de perfil (HU44)', () => {
      it('se borra la foto del usuario del token, después de Didit y antes de anonimizar', async () => {
        const { useCase, fotoPerfil, llamadas } = preparar();
        await useCase.ejecutar(USER);
        expect(fotoPerfil.ejecutar).toHaveBeenCalledTimes(1);
        expect(fotoPerfil.ejecutar).toHaveBeenCalledWith('user-1');
        expect(llamadas.lastIndexOf('didit')).toBeLessThan(llamadas.indexOf('foto_perfil'));
        expect(llamadas.indexOf('foto_perfil')).toBeLessThan(llamadas.indexOf('anonimizar'));
      });

      it('si falla, la solicitud queda fallida en el paso «foto_perfil», no se anonimiza ni se borra el usuario de Auth, y es un 500 ELIMINACION_FALLIDA', async () => {
        const { useCase, repo, auth, fotoPerfil } = preparar();
        fotoPerfil.ejecutar.mockRejectedValue(new Error('storage caído'));
        const e = await fallo(useCase.ejecutar(USER));
        expect(e).toBeInstanceOf(InternalServerErrorException);
        expect((e.getResponse() as { code: string }).code).toBe('ELIMINACION_FALLIDA');
        expect(repo.marcarFallida).toHaveBeenCalledWith(SOLICITUD, 'foto_perfil');
        expect(repo.anonimizar).not.toHaveBeenCalled();
        expect(auth.deleteUser).not.toHaveBeenCalled();
      });

      it('el reintento tras el fallo completa la eliminación (el borrado de la foto es idempotente)', async () => {
        const { useCase, fotoPerfil, repo } = preparar();
        fotoPerfil.ejecutar.mockRejectedValueOnce(new Error('storage caído')).mockResolvedValueOnce(undefined);
        await fallo(useCase.ejecutar(USER));
        await expect(useCase.ejecutar(USER)).resolves.toMatchObject({ estado: 'completada' });
        expect(fotoPerfil.ejecutar).toHaveBeenCalledTimes(2);
        expect(repo.cerrarEliminacion).toHaveBeenCalledTimes(1);
      });

      it('el registro del fallo no incluye el id del usuario ni la ruta', async () => {
        const { useCase, fotoPerfil } = preparar();
        fotoPerfil.ejecutar.mockRejectedValue(new Error('x'));
        await fallo(useCase.ejecutar(USER));
        const texto = logs.error.mock.calls.map((c: unknown[]) => String(c[0])).join(' ');
        expect(texto).toContain('foto_perfil');
        expect(texto).not.toContain('user-1');
        expect(texto).not.toContain('persona@prueba.co');
      });

      it('un bloqueo (servicio en curso) se detecta ANTES de tocar la foto: la foto no se borra', async () => {
        const { useCase, repo, fotoPerfil } = preparar();
        repo.iniciarEliminacion.mockResolvedValue({ tipo: 'bloqueo', codigo: 'SERVICIO_EN_CURSO' } as never);
        await fallo(useCase.ejecutar(USER));
        expect(fotoPerfil.ejecutar).not.toHaveBeenCalled();
      });

      it('un administrador o un lavadero no pasan por aquí: la foto no se toca', async () => {
        const { useCase, auth, fotoPerfil } = preparar();
        auth.getUserRole.mockResolvedValue('admin');
        await fallo(useCase.ejecutar(USER));
        auth.getUserRole.mockResolvedValue('lavadero');
        await fallo(useCase.ejecutar(USER));
        expect(fotoPerfil.ejecutar).not.toHaveBeenCalled();
      });
    });

    it('si falla anonimizar, NO se borra el usuario de Auth (la persona conserva el acceso para reintentar)', async () => {
      const { useCase, repo, auth } = preparar();
      repo.anonimizar.mockRejectedValue(new Error('x'));
      await fallo(useCase.ejecutar(USER));
      expect(auth.deleteUser).not.toHaveBeenCalled();
    });

    it('el registro del fallo lleva el id de la solicitud y el paso, nunca el correo ni el id de la persona', async () => {
      const { useCase, repo } = preparar();
      repo.anonimizar.mockRejectedValue(new Error('anonimizar_cuenta falló (P0001)'));
      await fallo(useCase.ejecutar(USER));
      const texto = JSON.stringify(logs.error.mock.calls);
      expect(texto).toContain(SOLICITUD);
      expect(texto).toContain('anonimizar');
      expect(texto).not.toContain('persona@prueba.co');
      expect(texto).not.toContain('user-1');
    });

    it('si marcar la solicitud como fallida también falla, igual responde 500 ELIMINACION_FALLIDA', async () => {
      const { useCase, repo } = preparar();
      repo.anonimizar.mockRejectedValue(new Error('x'));
      repo.marcarFallida.mockRejectedValue(new Error('y'));
      await expect(useCase.ejecutar(USER)).rejects.toBeInstanceOf(InternalServerErrorException);
    });

    describe('dos llamadas simultáneas de la misma cuenta (la que llega tarde)', () => {
      it('si la otra ya la eliminó: se vuelve a evaluar y responde 401 «Tu sesión expiró», NO un 500', async () => {
        const { useCase, repo, auth } = preparar();
        repo.anonimizar.mockRejectedValueOnce(new CuentaNoEnEliminacionError());
        repo.iniciarEliminacion
          .mockResolvedValueOnce({ tipo: 'iniciada', solicitudId: SOLICITUD } as never)
          .mockResolvedValueOnce({ tipo: 'eliminada' } as never);
        await expect(useCase.ejecutar(USER)).rejects.toBeInstanceOf(UnauthorizedException);
        expect(repo.marcarFallida).not.toHaveBeenCalled();
        expect(auth.deleteUser).not.toHaveBeenCalled();
      });

      it('si la otra devolvió la cuenta a su estado (bloqueo tardío): la segunda pasada la bloquea con el mismo code', async () => {
        const { useCase, repo } = preparar();
        repo.anonimizar.mockRejectedValueOnce(new CuentaNoEnEliminacionError());
        repo.iniciarEliminacion
          .mockResolvedValueOnce({ tipo: 'iniciada', solicitudId: SOLICITUD } as never)
          .mockResolvedValueOnce({ tipo: 'bloqueo', codigo: 'SERVICIOS_SOLICITADOS' } as never);
        const e = await fallo(useCase.ejecutar(USER));
        expect(e).toBeInstanceOf(ConflictException);
        expect((e.getResponse() as { code: string }).code).toBe('SERVICIOS_SOLICITADOS');
      });

      it('si la segunda pasada puede seguir, termina bien (200)', async () => {
        const { useCase, repo } = preparar();
        repo.anonimizar.mockRejectedValueOnce(new CuentaNoEnEliminacionError());
        await expect(useCase.ejecutar(USER)).resolves.toEqual({ estado: 'completada', diditPendiente: false });
        expect(repo.iniciarEliminacion).toHaveBeenCalledTimes(2);
      });

      it('si la carrera se repite dos veces seguidas, responde el 500 reintentable (no hay bucle)', async () => {
        const { useCase, repo } = preparar();
        repo.anonimizar.mockRejectedValue(new CuentaNoEnEliminacionError());
        const e = await fallo(useCase.ejecutar(USER));
        expect(e).toBeInstanceOf(InternalServerErrorException);
        expect(repo.iniciarEliminacion).toHaveBeenCalledTimes(2);
      });
    });

    it('un reintento tras un fallo vuelve a llamar al mismo flujo completo y termina bien', async () => {
      const { useCase, repo } = preparar();
      repo.anonimizar.mockRejectedValueOnce(new Error('x'));
      await fallo(useCase.ejecutar(USER));
      await expect(useCase.ejecutar(USER)).resolves.toEqual({ estado: 'completada', diditPendiente: false });
      expect(repo.iniciarEliminacion).toHaveBeenCalledTimes(2);
    });
  });
});
