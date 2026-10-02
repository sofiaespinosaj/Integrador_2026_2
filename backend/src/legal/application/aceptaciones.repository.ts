import type { Aceptacion, TipoAceptable } from '../domain/documento.js';

// Puerto de las aceptaciones de cada persona (tabla aceptaciones_politica).
export abstract class AceptacionesRepository {
  // Todas las aceptaciones de la persona (todas las versiones).
  abstract deUsuario(userId: string): Promise<Aceptacion[]>;
  // Registra la aceptación con el token de la persona, pasando por RLS (DD-4).
  // Idempotente: si ya existe esa (tipo, versión), devuelve la aceptación existente.
  abstract registrar(accessToken: string, userId: string, tipo: TipoAceptable, version: string): Promise<Aceptacion>;
}
