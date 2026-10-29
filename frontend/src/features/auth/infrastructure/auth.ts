import { api } from '@/core/api/client';
import type { TipoDocumento } from '@/core/legal/documentos';
import type { AuthUser, RolRegistrable, Sesion } from '@/features/auth/domain/tipos';

export interface DatosRegistro {
  email: string;
  password: string;
  rol: RolRegistrable;
  // Documentos del registro del rol que la persona marcó; la versión la pone la API (HU32, RF-11).
  aceptaciones: TipoDocumento[];
}

export interface DatosPerfil {
  names: string;
  lastNames: string;
  documentNumber: string;
  birthDate?: string;
  bloodType?: string;
  expeditionDate?: string;
  expeditionPlace?: string;
  gender?: string;
}

export const authApi = {
  register: (datos: DatosRegistro) =>
    api.post<Sesion>('/auth/register', datos).then((r) => r.data),

  login: (email: string, password: string) =>
    api.post<Sesion>('/auth/login', { email, password }).then((r) => r.data),

  logout: () => api.post('/auth/logout').then(() => undefined),

  completeRegistration: (datos: Omit<DatosRegistro, 'email' | 'password'>) =>
    api.post<{ user: AuthUser }>('/auth/complete-registration', datos).then((r) => r.data),

  me: () => api.get<AuthUser>('/me').then((r) => r.data),

  updateProfile: (datos: DatosPerfil) =>
    api.post<void>('/auth/profile', datos).then((r) => r.data),

  // Cliente y conductor. Cadena vacía = quitar el teléfono.
  updateTelefono: (telefono: string) =>
    api.patch<void>('/auth/profile/telefono', { telefono }).then(() => undefined),

  adminPing: () => api.get<{ ok: boolean }>('/admin/ping').then((r) => r.data),
};
