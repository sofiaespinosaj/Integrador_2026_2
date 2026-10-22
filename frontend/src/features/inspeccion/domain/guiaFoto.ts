import type { GuiaFotoInicial } from './tiposFinal';

// HU18 · T31b — Qué sabe la app de la foto inicial de guía de un ángulo (D7, D17). «Sin foto inicial» NO es un error del servidor: el ángulo
// simplemente no tiene foto inicial confirmada. Una respuesta ilegible tampoco se toma por «sin foto».
export const TEXTO_SIN_FOTO_INICIAL = 'Sin foto inicial de este ángulo';
export const TEXTO_GUIA_NO_DISPONIBLE = 'No se pudo cargar la foto inicial';

export type EstadoGuia = { tipo: 'cargando' } | { tipo: 'con_foto'; url: string } | { tipo: 'sin_foto' } | { tipo: 'error' };

export function estadoDeGuia(respuesta: GuiaFotoInicial | null | undefined): EstadoGuia {
  if (respuesta?.disponible === false) return { tipo: 'sin_foto' };
  if (respuesta?.disponible === true && typeof respuesta.url === 'string' && respuesta.url.length > 0) return { tipo: 'con_foto', url: respuesta.url };
  return { tipo: 'error' };
}
