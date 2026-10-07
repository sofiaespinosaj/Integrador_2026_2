import { tipoSeleccionable } from '@/features/servicios/domain/seleccion';
import type { TipoLavado } from '@/features/servicios/domain/tipos';

// Servicio destacado del carrusel («Recomendado»).
// REGLA PROVISIONAL, aislada aquí a propósito: hasta que Credilondon defina cuál es el lavado principal, se toma el
// del medio de la lista ordenada por precio (índice floor((n-1)/2): con 4 tipos, el segundo). No afirma que sea el
// más popular. Cuando exista una columna que lo marque (p. ej. `destacado` en `tipos_lavado`), esta función se
// reemplaza sin tocar la pantalla.
// Recibe la lista tal cual se muestra (el backend la entrega ordenada por precio ascendente) y no la modifica.
// Un tipo sin precio válido nunca se destaca: no se recomienda lo que no se puede pedir.
export function servicioDestacado(tipos: readonly TipoLavado[]): TipoLavado | null {
  if (tipos.length === 0) return null;
  const candidato = tipos[Math.floor((tipos.length - 1) / 2)];
  return tipoSeleccionable(candidato) ? candidato : null;
}
