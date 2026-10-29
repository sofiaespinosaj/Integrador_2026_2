import type { TipoDocumento } from '@/core/legal/documentos';
import type { EstadoCuentaApp } from '@/features/cuenta/domain/cuenta';

// Mismas formas que responde la API (design.md §4.1; HU32 §5.5).
export type Rol = 'cliente' | 'conductor' | 'admin' | 'lavadero';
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
  // Estado de la cuenta (HU33): `eliminando` = la eliminación quedó a medias; `desactivada` es de la entrega 2. Sin el campo = activa.
  estadoCuenta?: EstadoCuentaApp;
  names?: string;
  lastNames?: string;
  documentNumber?: string;
  birthDate?: string;
  bloodType?: string;
  expeditionDate?: string;
  expeditionPlace?: string;
  gender?: string;
  telefono?: string;
  // HU04: Datos de licencia y disponibilidad operativa (conductor)
  numeroLicencia?: string;
  vencimientoLicencia?: string;
  fotoLicenciaUrl?: string;
  estadoVerificacion?: 'sin_registrar' | 'pendiente' | 'aprobado' | 'verificado' | 'rechazado';
  estadoDisponibilidad?: 'disponible' | 'no_disponible' | 'bloqueado';
}

export interface ConductorLicenciaInfo {
  numeroLicencia?: string;
  vencimientoLicencia?: string;
  fotoLicenciaUrl?: string;
  estadoVerificacion?: 'sin_registrar' | 'pendiente' | 'aprobado' | 'verificado' | 'rechazado';
  estadoDisponibilidad?: 'disponible' | 'no_disponible' | 'bloqueado';
  categoriasAutorizadas?: string[];
}

export interface Sesion {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}
