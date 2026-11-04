import type { ConductorLeido, ResultadoLecturaServicio } from '../domain/conductor-asignado.js';
import type { ResumenRegulatorio } from '../domain/resumen-regulatorio.js';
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

// HU44 — Cupo de LECTURAS (ver mi foto, ver mi conductor) por usuario: protege las consultas y la firma de URLs.
export abstract class LimitadorLecturas {
  abstract intentar(userId: string): ResultadoLimiteCambios;
}

// HU44 · T-15 — Lectura (solo lectura) del servicio de un CLIENTE y de su conductor asignado. La comprobación de pertenencia vive en la
// implementación: el servicio debe ser del cliente de ese usuario. El id del conductor nunca viene de la petición.
export abstract class LecturaServicioConductor {
  abstract buscar(servicioId: string, userId: string): Promise<ResultadoLecturaServicio>;
}

// HU44 · T-22 · RF-09 — ÚNICO punto de donde sale el contenido del resumen de verificación del conductor. Hoy lo implementa
// `ResumenRegulatorioReal` (lee `verificaciones_conductor`). Cambiar de implementación es cambiar un `provide` del módulo. `null` = no hay
// resumen que mostrar (la verificación no está completa).
export abstract class ResumenRegulatorioConductor {
  abstract obtener(conductor: ConductorLeido): Promise<ResumenRegulatorio | null>;
}

// HU44 · RF-15 — Consulta de fotos de CONDUCTORES para la regla «foto obligatoria». Los errores salen como Error genérico (sin detalles).
export abstract class ConsultaFotosConductores {
  abstract userTieneFoto(userId: string): Promise<boolean>;
  // De los `conductores.id` recibidos, los que tienen foto de perfil.
  abstract conductoresConFoto(conductorIds: string[]): Promise<Set<string>>;
}

// HU44 · RF-15 — Interruptor «foto obligatoria del conductor» (variable FOTO_CONDUCTOR_OBLIGATORIA, apagado por defecto).
export abstract class ConfiguracionFotoConductor {
  abstract obligatoria(): boolean;
}

// HU44 · T-22b · D-13 — Interruptor del resumen (variable RESUMEN_REGULATORIO_ACTIVO, apagado por defecto).
export abstract class ConfiguracionResumen {
  abstract activo(): boolean;
}
