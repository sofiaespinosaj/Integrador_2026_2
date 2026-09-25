import { ConflictException, InternalServerErrorException, Logger } from '@nestjs/common';
import type { Sesion } from '../domain/auth-user.js';
import type { AuthGateway } from './auth.gateway.js';
import { AuthService } from './auth.service.js';

const SESION: Sesion = {
  accessToken: 'access',
  refreshToken: 'refresh',
  expiresAt: 1_900_000_000,
  user: { id: 'user-1', email: 'a@b.co', role: 'cliente' },
};

function gatewayFalso() {
  return {
    createUser: vi.fn().mockResolvedValue({ id: 'user-1' }),
    deleteUser: vi.fn().mockResolvedValue(undefined),
    signIn: vi.fn().mockResolvedValue(SESION),
    refresh: vi.fn().mockResolvedValue(SESION),
    signOut: vi.fn().mockResolvedValue(undefined),
    insertAceptaciones: vi.fn().mockResolvedValue(undefined),
  };
}

describe('AuthService', () => {
  let gateway: ReturnType<typeof gatewayFalso>;
  let service: AuthService;

  beforeEach(() => {
    gateway = gatewayFalso();
    service = new AuthService(gateway as unknown as AuthGateway);
    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  });

  describe('register', () => {
    it('crea el usuario con el rol, inicia sesión e inserta las aceptaciones con el token del usuario', async () => {
      await expect(service.register('a@b.co', 'Lavado2026', 'conductor')).resolves.toEqual(SESION);
      expect(gateway.createUser).toHaveBeenCalledWith('a@b.co', 'Lavado2026', 'conductor');
      expect(gateway.signIn).toHaveBeenCalledWith('a@b.co', 'Lavado2026');
      expect(gateway.insertAceptaciones).toHaveBeenCalledWith('access', 'user-1');
      expect(gateway.deleteUser).not.toHaveBeenCalled();
    });

    it('si el correo ya existe, propaga el 409 sin borrar nada', async () => {
      gateway.createUser.mockRejectedValue(new ConflictException('Ya existe una cuenta con este correo'));
      await expect(service.register('a@b.co', 'Lavado2026', 'cliente')).rejects.toThrow(ConflictException);
      expect(gateway.signIn).not.toHaveBeenCalled();
      expect(gateway.deleteUser).not.toHaveBeenCalled();
    });

    it.each([
      ['falla el inicio de sesión', 'signIn'],
      ['falla la inserción de aceptaciones', 'insertAceptaciones'],
    ] as const)('si %s, borra el usuario creado y responde 500 (RF-05)', async (_caso, paso) => {
      gateway[paso].mockRejectedValue(new Error('falla'));
      const promesa = service.register('a@b.co', 'Lavado2026', 'cliente');
      await expect(promesa).rejects.toThrow(InternalServerErrorException);
      await expect(promesa).rejects.toThrow('No se pudo completar el registro. Intenta de nuevo');
      expect(gateway.deleteUser).toHaveBeenCalledWith('user-1');
    });

    it('si además falla el borrado, responde igual 500 (y lo registra en el log)', async () => {
      gateway.insertAceptaciones.mockRejectedValue(new Error('falla'));
      gateway.deleteUser.mockRejectedValue(new Error('también falla'));
      await expect(service.register('a@b.co', 'Lavado2026', 'cliente')).rejects.toThrow(
        InternalServerErrorException,
      );
      expect(Logger.prototype.error).toHaveBeenCalledWith(
        expect.stringContaining('No se pudo borrar el usuario user-1'),
      );
    });
  });

  it('login delega en el gateway', async () => {
    await expect(service.login('a@b.co', 'x')).resolves.toEqual(SESION);
    expect(gateway.signIn).toHaveBeenCalledWith('a@b.co', 'x');
  });

  it('refresh delega en el gateway', async () => {
    await expect(service.refresh('refresh')).resolves.toEqual(SESION);
    expect(gateway.refresh).toHaveBeenCalledWith('refresh');
  });

  it('logout revoca la sesión del access token', async () => {
    await service.logout('access');
    expect(gateway.signOut).toHaveBeenCalledWith('access');
  });
});
