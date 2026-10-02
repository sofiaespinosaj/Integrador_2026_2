import { ConflictException, Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import type { AuthUser, Sesion, SesionAuth, UsuarioSesion } from '../domain/auth-user.js';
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
      // Cuenta nueva: sin perfil todavía y con las versiones vigentes recién aceptadas.
      return {
        ...sesion,
        user: { ...sesion.user, profileCompleted: false, identidadVerificada: false, politicasPendientes: [] },
      };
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
    return this.conPerfil(await this.gateway.signIn(email, password));
  }

  // Devuelve un par nuevo; el refresh token usado deja de servir (rota en cada uso).
  async refresh(refreshToken: string): Promise<Sesion> {
    return this.conPerfil(await this.gateway.refresh(refreshToken));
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
  ): Promise<{ user: UsuarioSesion }> {
    if (await this.gateway.getUserRole(user.id)) {
      throw new ConflictException('Tu registro ya está completo');
    }
    const documentos = await this.aceptaciones.prepararAlta(rol, aceptaciones);
    await this.aceptaciones.registrarEnAlta(accessToken, user.id, documentos);
    await this.gateway.setUserRole(user.id, rol);
    return { user: await this.usuarioDeSesion({ ...user, role: rol }) };
  }

  // Usuario de la sesión y de /me: perfil e identidad desde clientes/conductores (DD-8, RF-26)
  // y documentos por re-aceptar (RF-12). Sin rol no hay perfil ni documentos del registro.
  async usuarioDeSesion(user: AuthUser): Promise<UsuarioSesion> {
    if (!user.role) {
      return { ...user, profileCompleted: false, identidadVerificada: false, politicasPendientes: [] };
    }
    const [perfil, pendientes] = await Promise.all([
      this.gateway.getPerfil(user.id, user.role),
      this.aceptaciones.pendientes(user.id, user.role),
    ]);
    const { identidadVerificada = false, ...datos } = perfil ?? {};
    return {
      ...datos,
      ...user,
      profileCompleted: perfil !== null,
      identidadVerificada,
      politicasPendientes: pendientes.map((p) => p.tipo),
    };
  }

  private async conPerfil(sesion: SesionAuth): Promise<Sesion> {
    return { ...sesion, user: await this.usuarioDeSesion(sesion.user) };
  }

  async updateProfile(user: AuthUser, perfil: PerfilUsuario): Promise<void> {
    await this.gateway.updateUserProfile(user, perfil);
  }
}

function describir(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
