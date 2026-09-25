import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createClient,
  isAuthError,
  isAuthSessionMissingError,
  type AuthError,
  type Session,
  type SupabaseClient,
} from '@supabase/supabase-js';
import { AuthGateway } from '../application/auth.gateway.js';
import type { Sesion } from '../domain/auth-user.js';
import { MSG_PASSWORD } from '../domain/password.js';
import { ROLES, type Rol, type RolRegistrable } from '../domain/rol.js';

const MSG_CREDENCIALES = 'Correo o contraseña incorrectos';
const MSG_SESION_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo';
const MSG_RATE_LIMIT = 'Demasiados intentos. Intenta de nuevo en unos minutos';

const VERSION_POLITICAS = '1.0';

// Clientes sin sesión propia: cada operación usa uno nuevo para no mezclar sesiones (D-7).
const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

@Injectable()
export class SupabaseAuthGateway extends AuthGateway {
  private readonly url: string;
  private readonly publishableKey: string;
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.url = config.getOrThrow<string>('SUPABASE_URL');
    this.publishableKey = config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY');
    this.admin = createClient(this.url, config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'), {
      auth: SIN_SESION,
    });
  }

  async createUser(email: string, password: string, rol: RolRegistrable) {
    const { data, error } = await this.admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { role: rol },
    });
    if (error) throw traducirError(error);
    return { id: data.user.id };
  }

  async deleteUser(userId: string) {
    const { error } = await this.admin.auth.admin.deleteUser(userId);
    if (error) throw traducirError(error);
  }

  async signIn(email: string, password: string) {
    const { data, error } = await this.nuevoCliente().auth.signInWithPassword({ email, password });
    if (error) throw traducirError(error);
    return aSesion(data.session);
  }

  async refresh(refreshToken: string) {
    const { data, error } = await this.nuevoCliente().auth.refreshSession({
      refresh_token: refreshToken,
    });
    // Cualquier rechazo del refresh token (inválido, usado, revocado) cierra la sesión.
    if (error && error.status && error.status < 500 && error.status !== 429) {
      throw new UnauthorizedException(MSG_SESION_EXPIRADA);
    }
    if (error) throw traducirError(error);
    if (!data.session) throw new UnauthorizedException(MSG_SESION_EXPIRADA);
    return aSesion(data.session);
  }

  async signOut(accessToken: string) {
    const { error } = await this.admin.auth.admin.signOut(accessToken, 'local');
    // Si la sesión ya no existe (logout repetido), el resultado es el mismo que cerrarla.
    if (error && error.code !== 'session_not_found' && !isAuthSessionMissingError(error)) {
      throw traducirError(error);
    }
  }

  async insertAceptaciones(accessToken: string, userId: string) {
    const { error } = await this.nuevoCliente(accessToken)
      .from('aceptaciones_politica')
      // ON CONFLICT DO NOTHING: solo necesita la política de INSERT (no hay UPDATE para usuarios).
      .upsert(
        [
          { user_id: userId, tipo: 'terminos', version: VERSION_POLITICAS },
          { user_id: userId, tipo: 'privacidad', version: VERSION_POLITICAS },
        ],
        { onConflict: 'user_id,tipo,version', ignoreDuplicates: true },
      );
    if (error) throw new Error(`No se pudieron insertar las aceptaciones (${error.code})`);
  }

  async getUserRole(userId: string) {
    const { data, error } = await this.admin.auth.admin.getUserById(userId);
    if (error) throw traducirError(error);
    return rolDe(data.user.app_metadata);
  }

  // Supabase combina app_metadata: se conservan provider y providers.
  async setUserRole(userId: string, rol: RolRegistrable) {
    const { error } = await this.admin.auth.admin.updateUserById(userId, { app_metadata: { role: rol } });
    if (error) throw traducirError(error);
  }

  // Con accessToken, las consultas se hacen como ese usuario y pasan por RLS (D-4).
  private nuevoCliente(accessToken?: string) {
    return createClient(this.url, this.publishableKey, {
      auth: SIN_SESION,
      global: accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
    });
  }
}

function rolDe(appMetadata: Record<string, unknown> | undefined): Rol | null {
  const role = appMetadata?.role as Rol | undefined;
  return role && ROLES.includes(role) ? role : null;
}

function aSesion(session: Session): Sesion {
  return {
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: session.expires_at ?? Math.floor(Date.now() / 1000) + session.expires_in,
    user: {
      id: session.user.id,
      email: session.user.email ?? '',
      role: rolDe(session.user.app_metadata),
    },
  };
}

// Traduce los errores de Supabase Auth a respuestas en español (design.md §4.3).
// Nunca se reenvía el mensaje original de Supabase.
function traducirError(error: AuthError): Error {
  switch (isAuthError(error) ? error.code : undefined) {
    case 'email_exists':
    case 'user_already_exists':
      return new ConflictException('Ya existe una cuenta con este correo');
    case 'invalid_credentials':
      return new UnauthorizedException(MSG_CREDENCIALES);
    case 'weak_password':
      return new BadRequestException(MSG_PASSWORD);
    case 'email_address_invalid':
      return new BadRequestException('Ingresa un correo válido');
    case 'refresh_token_not_found':
    case 'refresh_token_already_used':
    case 'session_not_found':
    case 'session_expired':
      return new UnauthorizedException(MSG_SESION_EXPIRADA);
    case 'over_request_rate_limit':
      return new HttpException(MSG_RATE_LIMIT, HttpStatus.TOO_MANY_REQUESTS);
    default:
      // El filtro global responde 500 genérico y registra solo el código.
      return new Error(`Supabase Auth: ${error.code ?? 'sin código'} (HTTP ${error.status ?? '?'})`);
  }
}
