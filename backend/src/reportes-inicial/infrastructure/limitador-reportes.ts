import { LimitadorSubidas } from '../../inspecciones/infrastructure/limitador-subidas.js';
import { ErrorReporte } from '../application/errores-reporte.js';

// HU15 · T16a · RH15-60 — Límite de peticiones POR USUARIO (no por IP: varios conductores comparten IP móvil), en memoria, con ventana deslizante
// de un minuto. Reutiliza el limitador de HU13 sin tocarlo. NO usa @Throttle con nombre: así no se toca ThrottlerModule ni el SkipThrottle de
// `DELETE /cuenta`, y `cuenta.controller.ts` queda igual.
//
// Tres cubos independientes para que un uso normal no se estorbe: las ESCRITURAS son pocas y las que cambian el reporte (20 por minuto), las
// LECTURAS incluyen el sondeo cada 3 s mientras se genera (60) y las URL FIRMADAS son una por foto, ~13 al abrir el reporte (120).
// Límite conocido y documentado (el mismo de HU13): el contador vive en el proceso, se reinicia con el contenedor y no se comparte entre
// instancias (hoy hay una sola). Los intentos rechazados no se cuentan: insistir no alarga la espera.
export type TipoLimite = 'lectura' | 'escritura' | 'fotos';

export const LIMITES_PETICIONES: Readonly<Record<TipoLimite, number>> = Object.freeze({ lectura: 60, escritura: 20, fotos: 120 });

export class LimitadorReportes {
  private readonly cubos: Record<TipoLimite, LimitadorSubidas>;

  constructor(maximos: Readonly<Record<TipoLimite, number>> = LIMITES_PETICIONES, ahora: () => number = Date.now) {
    const cubo = (maximo: number) => new LimitadorSubidas(maximo, undefined, ahora);
    this.cubos = { lectura: cubo(maximos.lectura), escritura: cubo(maximos.escritura), fotos: cubo(maximos.fotos) };
  }

  // Lanza DEMASIADAS_PETICIONES (429, con cuántos segundos esperar) si el usuario ya gastó su cupo. Un usuario vacío no tiene cupo propio.
  exigir(usuarioId: string, tipo: TipoLimite): void {
    if (!usuarioId) throw new ErrorReporte('PROHIBIDO');
    const resultado = this.cubos[tipo].intentar(usuarioId);
    if (!resultado.permitido) throw new ErrorReporte('DEMASIADAS_PETICIONES', { esperaSegundos: resultado.esperaSegundos });
  }
}
