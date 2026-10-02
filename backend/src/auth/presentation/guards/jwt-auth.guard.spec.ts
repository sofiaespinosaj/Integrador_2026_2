import { UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { TokenVerifier } from '../../application/token-verifier.js';
import type { AuthUser } from '../../domain/auth-user.js';
import { Public } from '../decorators/public.decorator.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { contextoDe } from '../../../../test/guard-context.js';

class Rutas {
  @Public()
  publica() {}

  protegida() {}
}

const USUARIO: AuthUser = { id: 'u1', email: 'a@b.co', role: 'cliente' };

describe('JwtAuthGuard', () => {
  let verify: ReturnType<typeof vi.fn>;
  let guard: JwtAuthGuard;

  beforeEach(() => {
    verify = vi.fn();
    guard = new JwtAuthGuard(new Reflector(), { verify } as unknown as TokenVerifier);
  });

  it('deja pasar una ruta @Public() sin token y sin verificar nada', async () => {
    await expect(guard.canActivate(contextoDe(Rutas, 'publica', { headers: {} }))).resolves.toBe(true);
    expect(verify).not.toHaveBeenCalled();
  });

  it('responde 401 «Debes iniciar sesión» si no hay cabecera Authorization', async () => {
    const promesa = guard.canActivate(contextoDe(Rutas, 'protegida', { headers: {} }));
    await expect(promesa).rejects.toThrow(UnauthorizedException);
    await expect(promesa).rejects.toThrow('Debes iniciar sesión');
  });

  it('responde 401 si la cabecera no es Bearer', async () => {
    const req = { headers: { authorization: 'Basic abc' } };
    await expect(guard.canActivate(contextoDe(Rutas, 'protegida', req))).rejects.toThrow(
      'Debes iniciar sesión',
    );
    expect(verify).not.toHaveBeenCalled();
  });

  it('responde 401 «Tu sesión expiró…» si el token no pasa la verificación', async () => {
    verify.mockRejectedValue(new Error('"exp" claim timestamp check failed'));
    const req = { headers: { authorization: 'Bearer vencido' } };
    const promesa = guard.canActivate(contextoDe(Rutas, 'protegida', req));
    await expect(promesa).rejects.toThrow(UnauthorizedException);
    await expect(promesa).rejects.toThrow('Tu sesión expiró. Inicia sesión de nuevo');
  });

  it('con un token válido deja pasar y guarda el usuario y el token en la petición', async () => {
    verify.mockResolvedValue(USUARIO);
    const req: Record<string, unknown> = { headers: { authorization: 'Bearer bueno' } };
    await expect(guard.canActivate(contextoDe(Rutas, 'protegida', req))).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('bueno');
    expect(req.user).toEqual(USUARIO);
    expect(req.accessToken).toBe('bueno');
  });
});
