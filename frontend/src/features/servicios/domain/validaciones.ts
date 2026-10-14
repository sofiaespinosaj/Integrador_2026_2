// Límites provisionales (pendientes de Credilondon). Son los mismos del backend, que es quien manda:
// vuelve a validar todo y su respuesta (400) siempre prevalece.
export interface LimitesTexto {
  direccion: { min: number; max: number };
  indicacionesMax: number;
}

export const LIMITES_PROVISIONALES: LimitesTexto = {
  direccion: { min: 5, max: 200 },
  indicacionesMax: 500,
};

// Sin espacios al inicio ni al final, como los normaliza el backend antes de contar.
export function normalizarDireccion(texto: string): string {
  return texto.trim();
}

// Vacío o solo espacios cuenta como «sin indicaciones» (undefined).
export function normalizarIndicaciones(texto: string): string | undefined {
  const limpio = texto.trim();
  return limpio === '' ? undefined : limpio;
}

// Devuelve el mensaje de error en español o null si la dirección es válida.
export function validarDireccion(texto: string, limites: LimitesTexto = LIMITES_PROVISIONALES): string | null {
  const direccion = normalizarDireccion(texto);
  if (direccion === '') return 'La dirección es obligatoria';
  if (direccion.length < limites.direccion.min || direccion.length > limites.direccion.max) {
    return `La dirección debe tener entre ${limites.direccion.min} y ${limites.direccion.max} caracteres`;
  }
  return null;
}

// Las indicaciones son opcionales: vacías son válidas; solo se rechaza pasar del máximo.
export function validarIndicaciones(texto: string, limites: LimitesTexto = LIMITES_PROVISIONALES): string | null {
  const indicaciones = normalizarIndicaciones(texto);
  if (indicaciones !== undefined && indicaciones.length > limites.indicacionesMax) {
    return `Las indicaciones no pueden pasar de ${limites.indicacionesMax} caracteres`;
  }
  return null;
}

// «123/500»: lo que muestra el contador del campo de indicaciones.
export function contadorIndicaciones(texto: string, limites: LimitesTexto = LIMITES_PROVISIONALES): string {
  return `${normalizarIndicaciones(texto)?.length ?? 0}/${limites.indicacionesMax}`;
}
