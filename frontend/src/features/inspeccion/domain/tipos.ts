// HU13 — Tipos de lo que responde el backend en /servicios/:id/inspeccion. Espejo de `vista-inspeccion.ts` del backend. La plantilla
// de ángulos NO se copia en la app: la entrega el backend (así nunca diverge y la HU18 usa la misma).

export const SILUETAS = ['frente', 'trasera', 'lateral', 'capo', 'rueda', 'tablero', 'interior', 'baul'] as const;
export type SiluetaId = (typeof SILUETAS)[number];

export type Orientacion = 'apaisada' | 'vertical' | 'cualquiera';

// Lo que muestra la lista de ángulos.
export type EstadoAvance = 'pendiente' | 'tomada' | 'confirmada' | 'con_advertencia';

export interface Advertencia {
  codigo: string;
  texto: string;
}

export interface AnguloVista {
  id: string;
  etiqueta: string;
  instruccion: string;
  obligatorio: boolean;
  orientacion: Orientacion;
  silueta: SiluetaId;
  orden: number;
  estado: EstadoAvance;
  fotoId: string | null;
  intento: number | null;
  aceptable: boolean | null;
  problemas: Advertencia[];
  conAdvertencias: boolean;
}

export interface VistaInspeccion {
  servicioId: string;
  iniciada: boolean;
  cerrada: boolean;
  version: number;
  angulos: AnguloVista[];
  puedeCerrar: boolean;
  faltan: string[];
}

export type EstadoToma = 'subida' | 'confirmada' | 'reemplazada' | 'descartada';

// La toma que devuelve subir, confirmar o descartar. Nunca trae la ruta del objeto ni la clave.
export interface TomaVista {
  id: string;
  angulo: string;
  intento: number;
  estado: EstadoToma;
  aceptable: boolean | null;
  problemas: Advertencia[];
  conAdvertencias: boolean;
  repetida: boolean;
}

export interface UrlFirmada {
  url: string;
  expiraEnSegundos: number;
}
