// HU44 · T-04 — Reglas de la foto de perfil (RF-03, RF-04). Valores en un solo sitio.
export const REGLAS_FOTO_PERFIL = Object.freeze({
  // La app envía ~60–150 KB; 2 MB deja margen y es el límite del bucket perfiles-fotos.
  maxBytes: 2 * 1024 * 1024,
  ladoMin: 200,
  ladoMax: 4096,
  // Cambios (subir o quitar) por usuario y hora; comparten el mismo contador.
  operacionesPorHora: 10,
  ventanaMs: 60 * 60 * 1000,
  // Lecturas (GET /perfil/foto y GET /servicios/:id/conductor): cada una hace consultas y firma una URL. Por usuario y minuto.
  lecturasPorMinuto: 60,
  ventanaLecturasMs: 60 * 1000,
  // Vida de las URLs firmadas: el dueño ve su foto 5 minutos; un tercero (cliente con servicio asignado) 2 minutos.
  segundosUrlPropia: 300,
  segundosUrlTercero: 120,
});

export const ROLES_CON_FOTO = ['cliente', 'conductor'] as const;
export type RolConFoto = (typeof ROLES_CON_FOTO)[number];

export function esRolConFoto(rol: string): rol is RolConFoto {
  return (ROLES_CON_FOTO as readonly string[]).includes(rol);
}

// Quien opera sobre SU foto: sale siempre del token (nunca del cuerpo ni de la URL).
export interface ActorFotoPerfil {
  userId: string;
  rol: string;
}

// Respuesta de GET/PUT/DELETE /perfil/foto.
export interface EstadoFotoPerfil {
  tieneFoto: boolean;
  url: string | null;
  expiraEnSegundos: number;
}

export const SIN_FOTO: EstadoFotoPerfil = Object.freeze({ tieneFoto: false, url: null, expiraEnSegundos: 0 });

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const RUTA = new RegExp(`^(${UUID})/${UUID}[.]jpg$`, 'i');

// La ruta es opaca: `<user_id>/<uuid>.jpg`. Devuelve el user_id de la ruta o null si no tiene ese formato.
export function usuarioDeRuta(ruta: string): string | null {
  const m = RUTA.exec(ruta);
  return m ? m[1].toLowerCase() : null;
}
