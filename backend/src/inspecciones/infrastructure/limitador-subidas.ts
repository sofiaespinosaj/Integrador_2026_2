import { LIMITES_INSPECCION } from '../domain/umbrales-calidad.js';

// HU13 · T16 — Límite de subidas por USUARIO (no por IP), en memoria, con ventana deslizante (RF-55). Sin dependencias: no usa Redis
// ni @nestjs/throttler (que es por IP; varios conductores comparten IP móvil).
//
// Límite conocido y documentado: el contador vive en el proceso. Se reinicia con el contenedor y no se comparte entre instancias
// (hoy hay una sola). Si algún día hay varias, hay que moverlo a Redis.
//
// Los intentos rechazados NO se cuentan: la espera no se alarga por insistir.

export type ResultadoLimite = { permitido: true } | { permitido: false; esperaSegundos: number };

const VENTANA_MS = 60_000;

export class LimitadorSubidas {
  private readonly subidas = new Map<string, number[]>();

  constructor(
    private readonly maximo: number = LIMITES_INSPECCION.subidasPorMinuto,
    private readonly ventanaMs: number = VENTANA_MS,
    private readonly ahora: () => number = Date.now,
  ) {
    if (!Number.isInteger(maximo) || maximo < 1) throw new Error('El máximo de subidas no es válido');
    if (!Number.isFinite(ventanaMs) || ventanaMs <= 0) throw new Error('La ventana no es válida');
  }

  intentar(usuarioId: string): ResultadoLimite {
    if (!usuarioId) throw new Error('Falta el identificador del usuario');
    const t = this.ahora();
    this.purgar(t);

    const marcas = this.subidas.get(usuarioId) ?? [];
    if (marcas.length >= this.maximo) {
      // Podrá subir cuando salga de la ventana la subida que deja el conteo en máximo - 1.
      const bloqueante = marcas[marcas.length - this.maximo];
      return { permitido: false, esperaSegundos: Math.max(1, Math.ceil((bloqueante + this.ventanaMs - t) / 1000)) };
    }
    marcas.push(t);
    this.subidas.set(usuarioId, marcas);
    return { permitido: true };
  }

  // Cantidad de usuarios con subidas dentro de la ventana (para probar que la memoria no crece sin límite).
  usuariosSeguidos(): number {
    return this.subidas.size;
  }

  // Quita las subidas que ya salieron de la ventana y los usuarios que se quedaron sin ninguna.
  private purgar(t: number): void {
    for (const [usuario, marcas] of this.subidas) {
      const vigentes = marcas.filter((m) => m > t - this.ventanaMs);
      if (vigentes.length === 0) this.subidas.delete(usuario);
      else if (vigentes.length !== marcas.length) this.subidas.set(usuario, vigentes);
    }
  }
}
