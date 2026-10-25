// HU19 · T38 (ajuste de UX) — Qué está «en curso» en la pantalla del conductor. Se lleva POR OBJETIVO, no con un solo booleano para todo:
//  · por ÁNGULO: las marcas («Sin diferencias») y «Agregar diferencia»;
//  · por ID de DIFERENCIA: confirmar, corregir, descartar y reabrir;
//  · las dos acciones MASIVAS («Confirmar los N sin diferencias» y «Confirmar reporte») afectan a todo el reporte: mientras corren, todo está ocupado, y no
//    arrancan si hay algo en curso.
// Así solo el botón tocado muestra su estado ocupado, los demás ángulos y diferencias se siguen usando, y un segundo toque sobre el mismo objetivo no envía otra
// petición. PURO.

export const CLAVE_MASIVA_SIN_DIFERENCIAS = 'masiva:sin-diferencias';
export const CLAVE_MASIVA_CONFIRMAR = 'masiva:confirmar';

export const claveAngulo = (angulo: string): string => `angulo:${angulo}`;
export const claveDiferencia = (diferenciaId: string): string => `diferencia:${diferenciaId}`;

const esMasiva = (clave: string): boolean => clave.startsWith('masiva:');
const hayMasiva = (ocupadas: ReadonlySet<string>): boolean => [...ocupadas].some(esMasiva);

// ¿Está ocupado este objetivo? Con una masiva en curso, todo lo está.
export const estaOcupado = (ocupadas: ReadonlySet<string>, clave: string): boolean => ocupadas.has(clave) || hayMasiva(ocupadas);

export const hayAlgoEnCurso = (ocupadas: ReadonlySet<string>): boolean => ocupadas.size > 0;

// Reserva el objetivo (síncrono: sirve de guarda contra el toque doble). false = no se puede: ya está ocupado, hay una masiva en curso, o es una masiva y hay algo en curso.
export function reservar(ocupadas: Set<string>, clave: string): boolean {
  if (hayMasiva(ocupadas) || ocupadas.has(clave)) return false;
  if (esMasiva(clave) && ocupadas.size > 0) return false;
  ocupadas.add(clave);
  return true;
}
