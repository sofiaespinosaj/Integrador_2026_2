import type { TipoDocumento } from '@/core/legal/documentos';

// Mismas formas que responde la API (design.md §4.1; HU32 §5.5).
export type Rol = 'cliente' | 'conductor' | 'admin';
export type RolRegistrable = Exclude<Rol, 'admin'>;

export interface AuthUser {
  id: string;
  email: string;
  role: Rol | null;
  // Tiene fila en clientes/conductores (lo decide la API, no user_metadata).
  profileCompleted: boolean;
  // Verificó su identidad con Didit (rostro_verificado, leído por la API).
  identidadVerificada: boolean;
  // Documentos del registro con una versión nueva sin aceptar (HU32, RF-12).
  politicasPendientes: TipoDocumento[];
  names?: string;
  lastNames?: string;
  documentNumber?: string;
  birthDate?: string;
  bloodType?: string;
  expeditionDate?: string;
  expeditionPlace?: string;
  gender?: string;
  // HU04: Datos de licencia y disponibilidad operativa (conductor)
  numeroLicencia?: string;
  vencimientoLicencia?: string;
  fotoLicenciaUrl?: string;
  estadoVerificacion?: 'pendiente' | 'aprobado' | 'rechazado';
  estadoDisponibilidad?: 'disponible' | 'no_disponible' | 'bloqueado';
}

export interface ConductorLicenciaInfo {
  numeroLicencia?: string;
  vencimientoLicencia?: string;
  fotoLicenciaUrl?: string;
  estadoVerificacion?: 'pendiente' | 'aprobado' | 'rechazado';
  estadoDisponibilidad?: 'disponible' | 'no_disponible' | 'bloqueado';
  categoriasAutorizadas?: string[];
}

export interface Sesion {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}
