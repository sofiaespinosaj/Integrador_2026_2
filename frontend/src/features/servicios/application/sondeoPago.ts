import type { EstadoPagoServicio } from '../domain/pagos';

export interface OpcionesSondeo {
  intentos?: number;
  esperaMs?: number;
  esperar?: (ms: number) => Promise<void>;
}

const esperarReal = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

// Al volver de la pasarela, el banco puede tardar unos segundos en confirmar: se consulta hasta tener un estado final
// (pagado o fallido) o agotar los intentos. Un error de red no corta el sondeo. Devuelve null si nunca hubo respuesta.
export async function sondearEstadoPago(
  consultar: () => Promise<{ estadoPago: EstadoPagoServicio }>,
  { intentos = 3, esperaMs = 2000, esperar = esperarReal }: OpcionesSondeo = {},
): Promise<EstadoPagoServicio | null> {
  let ultimo: EstadoPagoServicio | null = null;
  for (let intento = 0; intento < intentos; intento++) {
    try {
      ultimo = (await consultar()).estadoPago;
      if (ultimo === 'pagado' || ultimo === 'fallido') return ultimo;
    } catch {
      // Se conserva el último estado conocido y se reintenta.
    }
    if (intento < intentos - 1) await esperar(esperaMs);
  }
  return ultimo;
}
