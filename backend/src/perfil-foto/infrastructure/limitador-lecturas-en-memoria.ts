import { LimitadorSubidas } from '../../inspecciones/infrastructure/limitador-subidas.js';
import { LimitadorLecturas, type ResultadoLimiteCambios } from '../application/puertos.js';
import { REGLAS_FOTO_PERFIL } from '../domain/reglas-foto-perfil.js';

// HU44 — Cupo de lecturas por USUARIO y minuto, en memoria (mismo mecanismo y mismo límite conocido que el de cambios: se reinicia con el
// contenedor y no se comparte entre instancias). No usa @nestjs/throttler: un cubo nuevo obligaría a añadirlo al @SkipThrottle de todos los
// controladores.
export class LimitadorLecturasEnMemoria extends LimitadorLecturas {
  private readonly limitador: LimitadorSubidas;

  constructor(
    maximo: number = REGLAS_FOTO_PERFIL.lecturasPorMinuto,
    ventanaMs: number = REGLAS_FOTO_PERFIL.ventanaLecturasMs,
    ahora: () => number = Date.now,
  ) {
    super();
    this.limitador = new LimitadorSubidas(maximo, ventanaMs, ahora);
  }

  intentar(userId: string): ResultadoLimiteCambios {
    return this.limitador.intentar(userId);
  }
}
