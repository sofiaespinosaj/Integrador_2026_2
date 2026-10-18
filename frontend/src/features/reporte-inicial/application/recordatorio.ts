// HU15 · T38 · RH15-36, RH15-37, RH15-67 — Recordatorio al CLIENTE cada 10 minutos CON LA APP ABIERTA mientras un reporte espera su respuesta. Sin push y sin el reloj del
// teléfono: un temporizador. Reglas:
//  · el primer recordatorio sale a los 10 minutos (no al abrir: al abrir ya se ve el banner);
//  · cada vuelta vuelve a preguntar al servidor si sigue pendiente; si ya no, se detiene sola y no recuerda;
//  · un fallo al preguntar (sin conexión) no recuerda ni se detiene: lo intenta en la siguiente vuelta;
//  · la siguiente vuelta se programa DESPUÉS de responder la anterior (no se pisan consultas);
//  · al detenerla se cancela el temporizador y no recuerda aunque una consulta siga en vuelo.
export const INTERVALO_RECORDATORIO_MS = 10 * 60_000;

export interface OpcionesRecordatorio {
  // true = el reporte sigue esperando la respuesta del cliente.
  hayPendiente: () => Promise<boolean>;
  alRecordar: () => void;
}

export function iniciarRecordatorio({ hayPendiente, alRecordar }: OpcionesRecordatorio): () => void {
  let detenido = false;
  let temporizador: ReturnType<typeof setTimeout> | null = null;

  const programar = () => {
    if (!detenido) temporizador = setTimeout(vuelta, INTERVALO_RECORDATORIO_MS);
  };

  async function vuelta() {
    temporizador = null;
    if (detenido) return;
    let pendiente = true;
    let fallo = false;
    try {
      pendiente = await hayPendiente();
    } catch {
      fallo = true;
    }
    if (detenido) return;
    if (!fallo && !pendiente) {
      detenido = true;
      return;
    }
    if (!fallo) {
      try {
        alRecordar();
      } catch {
        // Un error de la pantalla no debe matar el recordatorio.
      }
    }
    programar();
  }

  programar();
  return () => {
    detenido = true;
    if (temporizador !== null) clearTimeout(temporizador);
    temporizador = null;
  };
}
