import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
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
import { AuthGateway, type PerfilUsuario } from '../application/auth.gateway.js';
import type { AuthUser, PerfilGuardado, SesionAuth } from '../domain/auth-user.js';
import { MSG_PASSWORD } from '../domain/password.js';
import { ROLES, type Rol, type RolRegistrable } from '../domain/rol.js';

const MSG_CREDENCIALES = 'Correo o contraseña incorrectos';
const MSG_SESION_EXPIRADA = 'Tu sesión expiró. Inicia sesión de nuevo';
const MSG_RATE_LIMIT = 'Demasiados intentos. Intenta de nuevo en unos minutos';

// Clientes sin sesión propia: cada operación usa uno nuevo para no mezclar sesiones (D-7).
const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };

@Injectable()
export class SupabaseAuthGateway extends AuthGateway {
  private readonly logger = new Logger(SupabaseAuthGateway.name);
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
    try {
      // Limpieza de certificados bancarios asociados al usuario en Storage vía API oficial (HU40/HU33)
      const { data: archivos, error: listError } = await this.admin.storage
        .from('certificaciones-bancarias')
        .list(userId, { limit: 100 });
      if (listError) {
        this.logger.warn(`No se pudo listar certificaciones bancarias para usuario ${userId}: ${listError.message}`);
      } else if (archivos && archivos.length > 0) {
        const paths = archivos.map((a) => `${userId}/${a.name}`);
        const { error: removeError } = await this.admin.storage
          .from('certificaciones-bancarias')
          .remove(paths);
        if (removeError) {
          this.logger.warn(`No se pudieron eliminar certificaciones bancarias para usuario ${userId}: ${removeError.message}`);
        }
      }
    } catch (err: any) {
      this.logger.warn(`Excepción al limpiar certificaciones de storage para ${userId}: ${err?.message}`);
    }

    const { error } = await this.admin.auth.admin.deleteUser(userId);
    // Repetir el borrado (HU33, RF-35) no es un error: el usuario ya no existe.
    if (error && !(isAuthError(error) && error.code === 'user_not_found')) throw traducirError(error);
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

  async updateUserProfile(user: AuthUser, perfil: PerfilUsuario) {
    const docNormalizado = perfil.documentNumber.trim();

    // 1. Validar que el número de documento no esté ya registrado en clientes ni conductores (S-3)
    const { data: clienteDoc } = await this.admin
      .from('clientes')
      .select('id, user_id')
      .eq('cedula', docNormalizado)
      .neq('user_id', user.id)
      .maybeSingle();

    if (clienteDoc) {
      throw new ConflictException('Este número de documento ya se encuentra registrado con otra cuenta.');
    }

    const { data: conductorDoc } = await this.admin
      .from('conductores')
      .select('id, user_id')
      .eq('cedula', docNormalizado)
      .neq('user_id', user.id)
      .maybeSingle();

    if (conductorDoc) {
      throw new ConflictException('Este número de documento ya se encuentra registrado con otra cuenta.');
    }

    // 2. Determinar el rol del usuario
    const rol = user.role ?? (await this.getUserRole(user.id));

    // 3. Almacenar en la tabla respectiva según el rol
    if (rol === 'conductor') {
      const { data: conductorExistente } = await this.admin
        .from('conductores')
        .select('id, licencia_conduccion, estado_verificacion, estado_disponibilidad')
        .eq('user_id', user.id)
        .maybeSingle();

      const payloadCompleto = {
        user_id: user.id,
        nombre: perfil.names.trim(),
        apellido: perfil.lastNames.trim(),
        cedula: docNormalizado,
        licencia_conduccion: conductorExistente?.licencia_conduccion ?? null,
        estado_verificacion: conductorExistente?.estado_verificacion ?? 'sin_registrar',
        estado_disponibilidad: conductorExistente?.estado_disponibilidad ?? 'bloqueado',
        fecha_nacimiento: perfil.birthDate?.trim() || null,
        fecha_expedicion: perfil.expeditionDate?.trim() || null,
        lugar_expedicion: perfil.expeditionPlace?.trim() || null,
        tipo_sangre: perfil.bloodType?.trim() || null,
        sexo: perfil.gender?.trim() || null,
      };

      let { error: errorConductor } = await this.admin
        .from('conductores')
        .upsert(payloadCompleto, { onConflict: 'user_id' });

      // Si las columnas nuevas aún no se han aplicado en la BD, reintentar con columnas base
      if (errorConductor && errorConductor.message?.includes('column')) {
        const { error: errorFallback } = await this.admin.from('conductores').upsert(
          {
            user_id: user.id,
            nombre: perfil.names.trim(),
            apellido: perfil.lastNames.trim(),
            cedula: docNormalizado,
            licencia_conduccion: conductorExistente?.licencia_conduccion ?? null,
            estado_verificacion: conductorExistente?.estado_verificacion ?? 'sin_registrar',
            estado_disponibilidad: conductorExistente?.estado_disponibilidad ?? 'bloqueado',
          },
          { onConflict: 'user_id' },
        );
        errorConductor = errorFallback;
      }

      if (errorConductor) {
        throw new Error(`No se pudo guardar en la tabla conductores: ${errorConductor.message}`);
      }
    } else {
      // Por defecto para 'cliente'
      const payloadCompleto = {
        user_id: user.id,
        nombre: perfil.names.trim(),
        apellido: perfil.lastNames.trim(),
        cedula: docNormalizado,
        correo: user.email,
        fecha_nacimiento: perfil.birthDate?.trim() || null,
        fecha_expedicion: perfil.expeditionDate?.trim() || null,
        lugar_expedicion: perfil.expeditionPlace?.trim() || null,
        tipo_sangre: perfil.bloodType?.trim() || null,
        sexo: perfil.gender?.trim() || null,
      };

      let { error: errorCliente } = await this.admin
        .from('clientes')
        .upsert(payloadCompleto, { onConflict: 'user_id' });

      // Si las columnas nuevas aún no se han aplicado en la BD, reintentar con columnas base
      if (errorCliente && errorCliente.message?.includes('column')) {
        const { error: errorFallback } = await this.admin.from('clientes').upsert(
          {
            user_id: user.id,
            nombre: perfil.names.trim(),
            apellido: perfil.lastNames.trim(),
            cedula: docNormalizado,
            correo: user.email,
          },
          { onConflict: 'user_id' },
        );
        errorCliente = errorFallback;
      }

      if (errorCliente) {
        throw new Error(`No se pudo guardar en la tabla clientes: ${errorCliente.message}`);
      }
    }

    // 4. Almacenar el perfil completo en user_metadata para sincronización inmediata de JWT y sesión
    const { error } = await this.admin.auth.admin.updateUserById(user.id, {
      user_metadata: {
        names: perfil.names.trim(),
        lastNames: perfil.lastNames.trim(),
        documentNumber: docNormalizado,
        birthDate: perfil.birthDate?.trim() || null,
        bloodType: perfil.bloodType?.trim() || null,
        expeditionDate: perfil.expeditionDate?.trim() || null,
        expeditionPlace: perfil.expeditionPlace?.trim() || null,
        gender: perfil.gender?.trim() || null,
        profile_completed: true,
      },
    });
    if (error) throw traducirError(error);
  }

  async updateTelefono(userId: string, rol: 'cliente' | 'conductor', telefono: string | null): Promise<void> {
    const { data, error } = await this.admin
      .from(rol === 'conductor' ? 'conductores' : 'clientes')
      .update({ telefono })
      .eq('user_id', userId)
      .select('id');
    if (error) throw new Error(`No se pudo guardar el teléfono (${error.code})`);
    if (!data || data.length === 0) throw new NotFoundException('Primero completa tus datos personales.');
  }

  async getPerfil(userId: string, rol: Rol): Promise<PerfilGuardado | null> {
    if (rol === 'admin') return null;
    const texto = (v: unknown) => (typeof v === 'string' && v !== '' ? v : undefined);

    if (rol === 'lavadero') {
      const { data, error } = await this.admin
        .from('lavaderos')
        .select('id, nombre, direccion, telefono, horarios, nit, foto_url, estado')
        .eq('usuario_id', userId)
        .maybeSingle();

      if (error) throw new Error(`No se pudo leer el perfil de lavadero (${error.code})`);
      if (!data) return null;

      return {
        identidadVerificada: true,
        names: texto(data.nombre),
      };
    }

    if (rol === 'conductor') {
      const { data, error } = await this.admin
        .from('conductores')
        .select(
          'nombre, apellido, cedula, fecha_nacimiento, tipo_sangre, fecha_expedicion, lugar_expedicion, sexo, telefono, rostro_verificado, licencia_conduccion, vencimiento_licencia, foto_licencia_url, estado_verificacion, estado_disponibilidad',
        )
        .eq('user_id', userId)
        .maybeSingle();

      if (error) throw new Error(`No se pudo leer el perfil (${error.code})`);
      if (!data) return null;

      const d = data as Record<string, any>;
      return {
        identidadVerificada: d.rostro_verificado === true,
        names: texto(d.nombre),
        lastNames: texto(d.apellido),
        documentNumber: texto(d.cedula),
        birthDate: texto(d.fecha_nacimiento),
        bloodType: texto(d.tipo_sangre),
        expeditionDate: texto(d.fecha_expedicion),
        expeditionPlace: texto(d.lugar_expedicion),
        gender: texto(d.sexo),
        telefono: texto(d.telefono),
        numeroLicencia: texto(d.licencia_conduccion),
        vencimientoLicencia: texto(d.vencimiento_licencia),
        fotoLicenciaUrl: texto(d.foto_licencia_url),
        estadoVerificacion: texto(d.estado_verificacion),
        estadoDisponibilidad: texto(d.estado_disponibilidad),
      };
    }

    const { data, error } = await this.admin
      .from('clientes')
      .select(
        'nombre, apellido, cedula, fecha_nacimiento, tipo_sangre, fecha_expedicion, lugar_expedicion, sexo, telefono, rostro_verificado',
      )
      .eq('user_id', userId)
      .maybeSingle();

    if (error) throw new Error(`No se pudo leer el perfil (${error.code})`);
    if (!data) return null;

    return {
      identidadVerificada: data.rostro_verificado === true,
      names: texto(data.nombre),
      lastNames: texto(data.apellido),
      documentNumber: texto(data.cedula),
      birthDate: texto(data.fecha_nacimiento),
      bloodType: texto(data.tipo_sangre),
      expeditionDate: texto(data.fecha_expedicion),
      expeditionPlace: texto(data.lugar_expedicion),
      gender: texto(data.sexo),
      telefono: texto(data.telefono),
    };
  }

  private nuevoCliente() {
    return createClient(this.url, this.publishableKey, { auth: SIN_SESION });
  }
}

function rolDe(appMetadata: Record<string, unknown> | undefined): Rol | null {
  const role = appMetadata?.role as Rol | undefined;
  return role && ROLES.includes(role) ? role : null;
}

// Solo tokens, id, correo y rol: el perfil lo agrega AuthService desde las tablas (S-1).
function aSesion(session: Session): SesionAuth {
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
