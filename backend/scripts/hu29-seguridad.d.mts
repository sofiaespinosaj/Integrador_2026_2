// Tipos de hu29-seguridad.mjs (solo para que sus pruebas compilen con `tsc --noEmit`).
export const DOMINIO: string;
export const PREFIJO: string;
export const MARCA: string;
export class ErrorSeguridad extends Error {}
export function prefijoCorreo(corrida: string): string;
export function correoDe(corrida: string, n: number): string;
export function contrasenaAleatoria(): string;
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
export function esMarcadaPropia(usuario: UsuarioPrueba | null | undefined): boolean;
export interface Registro {
  contiene(email: string): boolean;
  idDe(email: string): string | null;
  corridaDe(email: string): string | null;
  pendientes(): Array<{ email: string; corrida: string; id: string | null; limpia: boolean }>;
  total(): number;
}
export function crearRegistro(texto?: string): Registro;
export function lineaIntencion(corrida: string, email: string): string;
export function lineaId(email: string, id: string): string;
export function lineaLimpia(email: string): string;
export function evaluarHuerfano(args: { usuario: UsuarioPrueba | null | undefined; registro: Registro }): true;
export function subDelToken(token: unknown): string | null;
export function adminsDesechablesRestantes(args: { admin: unknown }): Promise<string[]>;
export function cuentasDesechablesRestantes(args: { admin: unknown }): Promise<Array<{ id: string; email: string }>>;
export function crearGuardia(args: { admin: unknown; corrida: string }): {
  corrida: string;
  creadas: Set<string>;
  registrar(id: string): void;
  cuentaDePrueba(id: string): Promise<UsuarioPrueba>;
  tokenDeCuentaDePrueba(id: string, token: string): Promise<true>;
};
