// Tipos de hu33-seguridad.mjs (solo para que sus pruebas compilen con `tsc --noEmit`).
export const DOMINIO: string;
export const PREFIJO: string;
export class ErrorSeguridad extends Error {}
export function prefijoCorreo(corrida: string): string;
export function correoDe(corrida: string, n: number): string;
export interface UsuarioPrueba {
  id?: string;
  email?: string;
  app_metadata?: Record<string, unknown>;
}
export function evaluarCuentaDePrueba(args: {
  id: unknown;
  usuario: UsuarioPrueba | null | undefined;
  creadas: Set<string>;
  corrida: unknown;
}): true;
export function esRestoPropio(usuario: UsuarioPrueba | null | undefined): boolean;
export function subDelToken(token: unknown): string | null;
export function crearGuardia(args: { admin: unknown; corrida: string }): {
  corrida: string;
  creadas: Set<string>;
  registrar(id: string): void;
  cuentaDePrueba(id: string): Promise<UsuarioPrueba>;
  tokenDeCuentaDePrueba(id: string, token: string): Promise<true>;
};
