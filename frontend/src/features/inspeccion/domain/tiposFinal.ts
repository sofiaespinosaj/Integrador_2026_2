import type { AnguloVista, VistaInspeccion } from './tipos';

// HU18 — Tipos de lo que responde el backend en /servicios/:id/inspeccion-final. Espejo de `vista-inspeccion-final.ts` del backend. Los motivos
// de excepción y la plantilla de ángulos NO se copian en la app: los entrega el backend (así nunca divergen).

export interface ExcepcionVista {
  id: string;
  motivo: string;
}

export interface AnguloVistaFinal extends AnguloVista {
  // Se exige para cerrar (las obligatorias siempre; los opcionales solo con foto inicial).
  exigido: boolean;
  tieneFotoInicial: boolean;
  // Excepción activa que cuenta (la de un ángulo sin foto confirmada), o null.
  excepcion: ExcepcionVista | null;
}

export interface MotivoExcepcion {
  codigo: string;
  texto: string;
}

export interface VistaInspeccionFinal extends Omit<VistaInspeccion, 'angulos'> {
  angulos: AnguloVistaFinal[];
  excepcionesActivas: number;
  maxExcepciones: number;
  motivos: MotivoExcepcion[];
}

// Respuesta del endpoint de la foto inicial de guía (D7): sin foto inicial NO es un error.
export type GuiaFotoInicial = { disponible: false } | { disponible: true; url: string; expiraEnSegundos: number };

export interface ExcepcionRegistrada {
  id: string;
  angulo: string;
  motivo: string;
  estado: 'activa' | 'retirada';
}

export interface ResultadoCierreFinal {
  cerrada: true;
  repetida: boolean;
  excepciones: number;
}
