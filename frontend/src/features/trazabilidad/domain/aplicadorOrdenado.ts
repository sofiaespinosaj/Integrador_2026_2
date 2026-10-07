// Decide qué respuestas de trazabilidad se aplican cuando varias lecturas pueden cruzarse (foco, canal en vivo,
// respaldo). Una respuesta se aplica solo si su lectura es POSTERIOR a la última aplicada (número de secuencia) y su
// `generadoAt` no es anterior al de la última aplicada. `generadoAt` es ISO 8601 en UTC con el mismo formato que
// escribe el servidor (`toISOString`), así que se compara como texto, sin `Date` ni reloj del teléfono.
export interface AplicadorOrdenado {
  // Número de la lectura que se va a hacer: llamar justo antes de pedir.
  siguiente(): number;
  // true si la respuesta debe mostrarse; false si es vieja y se descarta.
  aplicar(secuencia: number, generadoAt: string): boolean;
  // true si ya hay una lectura posterior pedida o aplicada (la respuesta de esta ya no importa).
  esAntigua(secuencia: number): boolean;
}

export function crearAplicadorOrdenado(): AplicadorOrdenado {
  let pedida = 0;
  let aplicada = 0;
  let ultimoGeneradoAt = '';

  return {
    siguiente: () => ++pedida,
    aplicar(secuencia, generadoAt) {
      if (secuencia <= aplicada) return false;
      if (typeof generadoAt === 'string' && generadoAt < ultimoGeneradoAt) return false;
      aplicada = secuencia;
      if (typeof generadoAt === 'string') ultimoGeneradoAt = generadoAt;
      return true;
    },
    esAntigua: (secuencia) => secuencia < pedida || secuencia <= aplicada,
  };
}
