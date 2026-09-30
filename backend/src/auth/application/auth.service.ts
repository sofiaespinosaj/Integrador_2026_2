import { ConflictException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import type { AuthUser, Sesion } from '../domain/auth-user.js';
import type { TipoDocumento } from '../../legal/domain/documento.js';
import { AceptacionesService } from '../../legal/application/aceptaciones.service.js';
import type { RolRegistrable } from '../domain/rol.js';
import { AuthGateway, type PerfilUsuario } from './auth.gateway.js';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly gateway: AuthGateway,
    private readonly aceptaciones: AceptacionesService,
  ) {}

  // design.md §3.1: validar aceptaciones → crear usuario con rol → iniciar sesión → registrar aceptaciones.
  // Si algo falla después de crear el usuario, se borra para no dejar una cuenta a medias (RF-05, D-5).
  async register(
    email: string,
    password: string,
    rol: RolRegistrable,
    aceptaciones: TipoDocumento[],
  ): Promise<Sesion> {
    const documentos = await this.aceptaciones.prepararAlta(rol, aceptaciones);
    const { id } = await this.gateway.createUser(email, password, rol);
    try {
      const sesion = await this.gateway.signIn(email, password);
      await this.aceptaciones.registrarEnAlta(sesion.accessToken, id, documentos);
      // Acaba de aceptar las versiones vigentes.
      return { ...sesion, user: { ...sesion.user, politicasPendientes: [] } };
    } catch (error) {
      this.logger.error(`Registro incompleto del usuario ${id}: ${describir(error)}`);
      await this.gateway
        .deleteUser(id)
        .catch((e) => this.logger.error(`No se pudo borrar el usuario ${id}: ${describir(e)}`));
      throw new InternalServerErrorException('No se pudo completar el registro. Intenta de nuevo');
    }
  }

  // Correo inexistente y contraseña errada dan el mismo 401 (RF-11); lo resuelve el gateway.
  async login(email: string, password: string): Promise<Sesion> {
    return this.conPendientes(await this.gateway.signIn(email, password));
  }

  // Devuelve un par nuevo; el refresh token usado deja de servir (rota en cada uso).
  async refresh(refreshToken: string): Promise<Sesion> {
    return this.conPendientes(await this.gateway.refresh(refreshToken));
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
    aceptaciones: TipoDocumento[],
  ): Promise<{ user: AuthUser }> {
    if (await this.gateway.getUserRole(user.id)) {
      throw new ConflictException('Tu registro ya está completo');
    }
    const documentos = await this.aceptaciones.prepararAlta(rol, aceptaciones);
    await this.aceptaciones.registrarEnAlta(accessToken, user.id, documentos);
    await this.gateway.setUserRole(user.id, rol);
    return { user: { ...user, role: rol, politicasPendientes: [] } };
  }

  // Agrega los documentos que la persona debe re-aceptar (RF-12). Sin rol no hay documentos del registro.
  async usuarioConPendientes(user: AuthUser): Promise<AuthUser> {
    const politicasPendientes = user.role
      ? (await this.aceptaciones.pendientes(user.id, user.role)).map((p) => p.tipo)
      : [];
    return { ...user, politicasPendientes };
  }

  private async conPendientes(sesion: Sesion): Promise<Sesion> {
    return { ...sesion, user: await this.usuarioConPendientes(sesion.user) };
  }

  async updateProfile(user: AuthUser, perfil: PerfilUsuario): Promise<void> {
    await this.gateway.updateUserProfile(user, perfil);
  }
}

function describir(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
