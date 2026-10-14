import { esEstadoActivo, NOMBRES_ESTADO } from '@/features/servicios/domain/estados';

// Secuencia del servicio: los estados de `NOMBRES_ESTADO` que siguen «activos», en el orden en que están
// declarados (que es el orden real del flujo). Se deriva de ahí para no duplicarla; `progreso.test.ts` fija el
// orden esperado por si alguien reordena `estados.ts`.
export const SECUENCIA_ACTIVA: readonly string[] = Object.keys(NOMBRES_ESTADO).filter(esEstadoActivo);

export interface ProgresoServicio {
  // Posición / total: solicitado 0, el último estado 0.9. Para el ancho de la barra.
  fraccion: number;
  paso: number;
  total: number;
  // «Paso 3 de 10»: se muestra y sirve de accessibilityLabel (el avance no se comunica solo con color).
  texto: string;
}

// `null` para un estado desconocido, `cancelado` o `servicio_finalizado`: la tarjeta no pinta la barra.
export function progresoServicio(estado: string): ProgresoServicio | null {
  const posicion = SECUENCIA_ACTIVA.indexOf(estado);
  if (posicion < 0) return null;
  const total = SECUENCIA_ACTIVA.length;
  const paso = posicion + 1;
  return { fraccion: posicion / total, paso, total, texto: `Paso ${paso} de ${total}` };
}

export function pasoServicio(estado: string): string | null {
  return progresoServicio(estado)?.texto ?? null;
}
