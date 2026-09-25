import { api } from './client';
import type { AuthUser, RolRegistrable, Sesion } from './tipos';

export interface DatosRegistro {
  email: string;
  password: string;
  rol: RolRegistrable;
  aceptaTerminos: boolean;
  aceptaPrivacidad: boolean;
}

export const authApi = {
  register: (datos: DatosRegistro) =>
    api.post<Sesion>('/auth/register', datos).then((r) => r.data),

  login: (email: string, password: string) =>
    api.post<Sesion>('/auth/login', { email, password }).then((r) => r.data),

  logout: () => api.post('/auth/logout').then(() => undefined),

  me: () => api.get<AuthUser>('/me').then((r) => r.data),

  adminPing: () => api.get<{ ok: boolean }>('/admin/ping').then((r) => r.data),
};
