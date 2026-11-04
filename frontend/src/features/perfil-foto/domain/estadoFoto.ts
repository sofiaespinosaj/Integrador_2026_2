// HU44 · T-09 — Estado de la foto de perfil propia (RF-01, RF-02, RF-13). Reductor puro: sin React, sin red.
//  · un fallo (subir, quitar, cargar) NUNCA borra la foto que ya se tenía: se conserva `url` y se avisa con `error`;
//  · `previa` es la foto recién elegida (archivo local) que se muestra atenuada mientras sube.
export type FaseFoto = 'cargando' | 'lista' | 'subiendo' | 'quitando' | 'error_carga';

export interface EstadoFoto {
  fase: FaseFoto;
  // URL firmada vigente de la foto guardada; null = sin foto.
  url: string | null;
  // Archivo local de la foto que se está subiendo.
  previa: string | null;
  // Mensaje para la persona (en español, sin detalles técnicos) tras un fallo de subir o quitar.
  error: string | null;
}

export const ESTADO_INICIAL: EstadoFoto = Object.freeze({ fase: 'cargando', url: null, previa: null, error: null });

export interface FotoServidor {
  tieneFoto: boolean;
  url: string | null;
}

export type EventoFoto =
  | { tipo: 'cargar_inicio' }
  | { tipo: 'cargar_ok'; foto: FotoServidor }
  | { tipo: 'cargar_error' }
  | { tipo: 'subir_inicio'; previa: string }
  | { tipo: 'subir_ok'; foto: FotoServidor }
  | { tipo: 'subir_error'; mensaje: string }
  | { tipo: 'quitar_inicio' }
  | { tipo: 'quitar_ok' }
  | { tipo: 'quitar_error'; mensaje: string }
  | { tipo: 'descartar_error' };

const urlDe = (foto: FotoServidor): string | null => (foto.tieneFoto && typeof foto.url === 'string' && foto.url !== '' ? foto.url : null);

export function reducirFoto(estado: EstadoFoto, evento: EventoFoto): EstadoFoto {
  switch (evento.tipo) {
    case 'cargar_inicio':
      // Con datos ya cargados se recarga sin parpadeo (sigue 'lista').
      return estado.fase === 'lista' ? estado : { ...estado, fase: 'cargando', error: null };
    case 'cargar_ok':
      // Una carga que llega mientras se sube o se quita no pisa la operación en curso.
      if (estado.fase === 'subiendo' || estado.fase === 'quitando') return estado;
      return { fase: 'lista', url: urlDe(evento.foto), previa: null, error: null };
    case 'cargar_error':
      if (estado.fase === 'subiendo' || estado.fase === 'quitando') return estado;
      // Con foto ya conocida se conserva (la imagen puede seguir cargando); sin ella, se muestran las iniciales.
      return { ...estado, fase: estado.url ? 'lista' : 'error_carga', previa: null };
    case 'subir_inicio':
      if (estado.fase === 'subiendo' || estado.fase === 'quitando') return estado; // un solo cambio a la vez
      return { ...estado, fase: 'subiendo', previa: evento.previa, error: null };
    case 'subir_ok':
      return { fase: 'lista', url: urlDe(evento.foto), previa: null, error: null };
    case 'subir_error':
      return { ...estado, fase: 'lista', previa: null, error: evento.mensaje };
    case 'quitar_inicio':
      if (estado.fase === 'subiendo' || estado.fase === 'quitando') return estado;
      return { ...estado, fase: 'quitando', error: null };
    case 'quitar_ok':
      return { fase: 'lista', url: null, previa: null, error: null };
    case 'quitar_error':
      return { ...estado, fase: 'lista', error: evento.mensaje };
    case 'descartar_error':
      return { ...estado, error: null };
  }
}

// ¿La persona puede iniciar un cambio ahora? (RF-02.8: nada de dobles envíos)
export const puedeCambiar = (estado: EstadoFoto): boolean => estado.fase !== 'subiendo' && estado.fase !== 'quitando';

// «Quitar foto» solo aparece si hay foto guardada y no hay una operación en curso (RF-02.1, RF-13).
export const puedeQuitar = (estado: EstadoFoto): boolean => estado.url !== null && puedeCambiar(estado);

// Qué imagen pintar: la recién elegida mientras sube; si no, la guardada; si no, nada (iniciales).
export const imagenAMostrar = (estado: EstadoFoto): string | null => estado.previa ?? estado.url;
