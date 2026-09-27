import { ConflictException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import type { AuthUser, Sesion } from '../domain/auth-user.js';
import type { RolRegistrable } from '../domain/rol.js';
import { AuthGateway, type PerfilUsuario } from './auth.gateway.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(private readonly gateway: AuthGateway) {}

  // design.md §3.1: crear usuario con rol → iniciar sesión → registrar aceptaciones.
  // Si algo falla después de crear el usuario, se borra para no dejar una cuenta a medias (RF-05, D-5).
  async register(email: string, password: string, rol: RolRegistrable): Promise<Sesion> {
    const { id } = await this.gateway.createUser(email, password, rol);
    try {
      const sesion = await this.gateway.signIn(email, password);
      await this.gateway.insertAceptaciones(sesion.accessToken, id);
      return sesion;
    } catch (error) {
      this.logger.error(`Registro incompleto del usuario ${id}: ${describir(error)}`);
      await this.gateway
        .deleteUser(id)
        .catch((e) => this.logger.error(`No se pudo borrar el usuario ${id}: ${describir(e)}`));
      throw new InternalServerErrorException('No se pudo completar el registro. Intenta de nuevo');
    }
  }

  // Correo inexistente y contraseña errada dan el mismo 401 (RF-11); lo resuelve el gateway.
  login(email: string, password: string): Promise<Sesion> {
    return this.gateway.signIn(email, password);
  }

  // Devuelve un par nuevo; el refresh token usado deja de servir (rota en cada uso).
  refresh(refreshToken: string): Promise<Sesion> {
    return this.gateway.refresh(refreshToken);
  }

  // Revoca el refresh token de la sesión. El access token vive hasta su exp (L-01).
  logout(accessToken: string): Promise<void> {
    return this.gateway.signOut(accessToken);
  }

  // Primer ingreso con Google (RF-30, RF-31): aceptaciones primero y rol al final (D-6).
  // Después la App renueva la sesión para que el JWT traiga el rol.
  async completeRegistration(
    user: AuthUser,
    accessToken: string,
    rol: RolRegistrable,
  ): Promise<{ user: AuthUser }> {
    if (await this.gateway.getUserRole(user.id)) {
      throw new ConflictException('Tu registro ya está completo');
    }
    await this.gateway.insertAceptaciones(accessToken, user.id);
    await this.gateway.setUserRole(user.id, rol);
    return { user: { ...user, role: rol } };
  }

  async updateProfile(user: AuthUser, perfil: PerfilUsuario): Promise<void> {
    await this.gateway.updateUserProfile(user, perfil);
  }
}

function describir(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
