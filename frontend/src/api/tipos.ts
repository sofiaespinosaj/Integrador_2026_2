// Mismas formas que responde la API (design.md §4.1).
export type Rol = 'cliente' | 'conductor' | 'admin';
export type RolRegistrable = Exclude<Rol, 'admin'>;

export interface AuthUser {
  id: string;
  email: string;
  role: Rol | null;
}

export interface Sesion {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: AuthUser;
}
