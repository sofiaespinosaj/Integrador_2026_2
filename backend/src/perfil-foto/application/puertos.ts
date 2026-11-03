import type { RolConFoto } from '../domain/reglas-foto-perfil.js';

// HU44 · T-04 — Puertos del módulo perfil-foto. Las implementaciones (Supabase) viven en infrastructure.

// Almacén en el bucket PRIVADO `perfiles-fotos`. Los métodos lanzan ErrorFotoPerfil('ALMACENAMIENTO_NO_DISPONIBLE') si Storage falla
// (nunca el error crudo, que podría traer rutas). Las rutas son opacas: `<user_id>/<uuid>.jpg`.
export abstract class AlmacenFotosPerfil {
  abstract subir(ruta: string, contenido: Buffer): Promise<void>;
  // Borra todo lo que haya bajo `<userId>/` salvo `rutaVigente` (null = borra todo). Idempotente: sin objetos no falla.
  abstract borrarTodasMenos(userId: string, rutaVigente: string | null): Promise<void>;
  abstract borrarRuta(ruta: string): Promise<void>;
  // URL firmada de vida corta.
  abstract firmar(ruta: string, segundos: number): Promise<string>;
}

export interface FilaFotoPerfil {
  ruta: string;
  rol: RolConFoto;
}

// Tabla `fotos_perfil` (solo service_role).
export abstract class RepositorioFotosPerfil {
  abstract obtener(userId: string): Promise<FilaFotoPerfil | null>;
  abstract guardar(userId: string, rol: RolConFoto, ruta: string): Promise<void>;
  // Idempotente: sin fila no falla.
  abstract quitar(userId: string): Promise<void>;
}

// ¿Existe la fila de perfil (clientes / conductores) de este usuario y rol?
export abstract class PerfilDeUsuario {
  abstract existe(userId: string, rol: RolConFoto): Promise<boolean>;
}

export type ResultadoLimiteCambios = { permitido: true } | { permitido: false; esperaSegundos: number };

// Cupo de cambios (subir o quitar) por usuario: un solo contador para ambas operaciones.
export abstract class LimitadorCambios {
  abstract intentar(userId: string): ResultadoLimiteCambios;
}
