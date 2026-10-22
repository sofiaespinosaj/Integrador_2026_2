import { ESTADO_SERVICIO_CAPTURA } from './reglas-captura.js';

// HU18 — Tipo de inspección y estado del servicio en el que se captura cada una (D3). La INICIAL queda exactamente como en HU13: es el
// valor por defecto de todo lo que se parametriza por tipo (RH18-61). La FINAL se captura con el servicio en `en_camino_regreso`
// (no se crea ningún estado de servicio nuevo, RH18-02).
export const TIPOS_INSPECCION = ['inicial', 'final'] as const;
export type TipoInspeccion = (typeof TIPOS_INSPECCION)[number];

// `revisaContenido`: la revisión de contenido con un modelo de visión (¿es un vehículo?) es de la INICIAL (HU13). La FINAL no usa IA ni envía fotos
// a ningún proveedor externo (D2, RH18-12, CA-5), aunque VISION_* esté configurada.
export const CONTEXTO_INSPECCION = Object.freeze({
  inicial: Object.freeze({ tipo: 'inicial', estadoServicioCaptura: ESTADO_SERVICIO_CAPTURA, revisaContenido: true }),
  final: Object.freeze({ tipo: 'final', estadoServicioCaptura: 'en_camino_regreso', revisaContenido: false }),
} as const);

export function esTipoInspeccion(valor: unknown): valor is TipoInspeccion {
  return typeof valor === 'string' && (TIPOS_INSPECCION as readonly string[]).includes(valor);
}
