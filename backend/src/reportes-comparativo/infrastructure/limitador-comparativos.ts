import { LimitadorSubidas } from '../../inspecciones/infrastructure/limitador-subidas.js';
import { ErrorComparativo } from '../application/errores-comparativo.js';

// HU19 · T34 · RH19-73 — Límite de peticiones POR USUARIO (no por IP: varios conductores comparten IP móvil), en memoria, con ventana deslizante de un minuto.
// Reutiliza el limitador de HU13 sin tocarlo y NO usa @Throttle con nombre (así no se toca ThrottlerModule). Tres cubos independientes: las ESCRITURAS son pocas
// (20 por minuto), las LECTURAS incluyen el sondeo mientras se genera (60) y las URL FIRMADAS son una por foto, ~18 al abrir el reporte (120).
// Límite conocido y documentado (el mismo de HU13 y HU15): el contador vive en el proceso, se reinicia con el contenedor y no se comparte entre instancias
// (hoy hay una sola). Los intentos rechazados no se cuentan: insistir no alarga la espera.
export type TipoLimiteComparativo = 'lectura' | 'escritura' | 'fotos';

export const LIMITES_PETICIONES_COMPARATIVO: Readonly<Record<TipoLimiteComparativo, number>> = Object.freeze({ lectura: 60, escritura: 20, fotos: 120 });

export class LimitadorComparativos {
  private readonly cubos: Record<TipoLimiteComparativo, LimitadorSubidas>;

  constructor(maximos: Readonly<Record<TipoLimiteComparativo, number>> = LIMITES_PETICIONES_COMPARATIVO, ahora: () => number = Date.now) {
    const cubo = (maximo: number) => new LimitadorSubidas(maximo, undefined, ahora);
    this.cubos = { lectura: cubo(maximos.lectura), escritura: cubo(maximos.escritura), fotos: cubo(maximos.fotos) };
  }

  // Lanza DEMASIADAS_PETICIONES (429, con cuántos segundos esperar) si el usuario ya gastó su cupo. Un usuario vacío no tiene cupo propio.
  exigir(usuarioId: string, tipo: TipoLimiteComparativo): void {
    if (!usuarioId) throw new ErrorComparativo('PROHIBIDO');
    const resultado = this.cubos[tipo].intentar(usuarioId);
    if (!resultado.permitido) throw new ErrorComparativo('DEMASIADAS_PETICIONES', { esperaSegundos: resultado.esperaSegundos });
  }
}
