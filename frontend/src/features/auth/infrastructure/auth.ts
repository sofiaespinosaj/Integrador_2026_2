import { api } from '@/core/api/client';
import type { AuthUser, RolRegistrable, Sesion } from '@/features/auth/domain/tipos';

export interface DatosRegistro {
  email: string;
  password: string;
  rol: RolRegistrable;
  aceptaTerminos: boolean;
  aceptaPrivacidad: boolean;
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

  adminPing: () => api.get<{ ok: boolean }>('/admin/ping').then((r) => r.data),
};
