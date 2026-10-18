// HU15 · T33 · RH15-04, RH15-67 — Consulta periódica al servidor (mientras el reporte se genera, o para recordar al cliente). Se programa con temporizadores,
// NUNCA con el reloj del teléfono (las horas las pone el servidor). Reglas:
//  · la primera consulta sale tras `primerIntervaloMs` (la carga inicial es de quien la inicia); `null` = no consultar;
//  · la siguiente se programa DESPUÉS de que responde la anterior (no se pisan peticiones), con el intervalo que decida la última respuesta;
//    `intervaloDe` devolviendo null la termina;
//  · un fallo se avisa y la consulta SIGUE con el mismo intervalo (para recuperarse tras quedarse sin conexión);
//  · al detenerla se cancela el temporizador y no se vuelve a llamar a nadie, aunque una petición siga en vuelo.
export interface OpcionesConsulta<T> {
  consultar: () => Promise<T>;
  // Cada cuántos ms volver a consultar según la última respuesta; null = ya no hace falta.
  intervaloDe: (respuesta: T) => number | null;
  alResponder: (respuesta: T) => void;
  alFallar: (error: unknown) => void;
  primerIntervaloMs: number | null;
}

export function iniciarConsultaPeriodica<T>(opciones: OpcionesConsulta<T>): () => void {
  let detenida = false;
  let temporizador: ReturnType<typeof setTimeout> | null = null;
  let ultimoIntervalo = opciones.primerIntervaloMs;

  const programar = (ms: number | null) => {
    if (detenida || ms === null) return;
    temporizador = setTimeout(consultar, ms);
  };

  async function consultar() {
    temporizador = null;
    if (detenida) return;
    try {
      const respuesta = await opciones.consultar();
      if (detenida) return;
      ultimoIntervalo = opciones.intervaloDe(respuesta);
      try {
        opciones.alResponder(respuesta);
      } catch {
        // Un error de la pantalla no debe matar la consulta.
      }
    } catch (error) {
      if (detenida) return;
      try {
        opciones.alFallar(error);
      } catch {
        // idem
      }
    }
    programar(ultimoIntervalo);
  }

  programar(opciones.primerIntervaloMs);

  return () => {
    detenida = true;
    if (temporizador !== null) clearTimeout(temporizador);
    temporizador = null;
  };
}
