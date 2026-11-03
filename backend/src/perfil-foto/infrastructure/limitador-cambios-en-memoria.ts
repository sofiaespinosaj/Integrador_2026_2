import { LimitadorSubidas } from '../../inspecciones/infrastructure/limitador-subidas.js';
import { LimitadorCambios, type ResultadoLimiteCambios } from '../application/puertos.js';
import { REGLAS_FOTO_PERFIL } from '../domain/reglas-foto-perfil.js';

// HU44 · T-06 — Cupo de cambios de foto (subir o quitar) por USUARIO y hora, en memoria. Reutiliza LimitadorSubidas de HU13 (ventana
// deslizante, sin dependencias, los intentos rechazados no alargan la espera) con otra ventana y otro máximo. Mismo límite conocido
// que HU13: el contador vive en el proceso; se reinicia con el contenedor y no se comparte entre instancias.
export class LimitadorCambiosEnMemoria extends LimitadorCambios {
  private readonly limitador: LimitadorSubidas;

  constructor(
    maximo: number = REGLAS_FOTO_PERFIL.operacionesPorHora,
    ventanaMs: number = REGLAS_FOTO_PERFIL.ventanaMs,
    ahora: () => number = Date.now,
  ) {
    super();
    this.limitador = new LimitadorSubidas(maximo, ventanaMs, ahora);
  }

  intentar(userId: string): ResultadoLimiteCambios {
    return this.limitador.intentar(userId);
  }
}
