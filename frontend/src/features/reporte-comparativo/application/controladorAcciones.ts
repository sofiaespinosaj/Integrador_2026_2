import { ErrorComparativoApp, MENSAJE_GENERICO } from '../domain/errores';
import { CLAVE_MASIVA_CONFIRMAR, CLAVE_MASIVA_SIN_DIFERENCIAS, claveAngulo, claveDiferencia, reservar } from '../domain/ocupacion';
import type { EntradaAuditoria, EntradaDiferencia, VistaComparativo } from '../domain/tipos';
import type { comparativoApi } from '../infrastructure/comparativoApi';

// HU19 · T38 · RH19-28, RH19-35, RH19-36 — Las acciones del CONDUCTOR sobre el reporte comparativo, SIN React (el hook solo lo envuelve), para poder probar que:
//  · el «en curso» se lleva POR OBJETIVO (ángulo o id de diferencia): una acción ocupa solo su objetivo y las de otros objetivos corren a la vez;
//  · un segundo toque sobre el mismo objetivo no envía otra petición (la reserva es síncrona);
//  · las dos acciones masivas bloquean todo mientras corren;
//  · al terminar se vuelve a leer el reporte del servidor y se entrega la vista nueva (la pantalla nunca inventa el estado), y una lectura vieja que llega tarde no
//    pisa a una más nueva;
//  · ante un error se muestra el mensaje en español (incluido el 429); si el servidor dice que el reporte cambió (409), también se relee para mostrar la verdad.
export interface EstadoAcciones {
  // Objetivos con una acción en curso (copia: no se modifica desde fuera).
  ocupadas: ReadonlySet<string>;
  error: string | null;
}

export interface DependenciasControlador {
  servicioId: string;
  api: Pick<typeof comparativoApi, 'auditar' | 'agregar' | 'marcarAngulo' | 'confirmarSinDiferencias' | 'confirmar' | 'obtener'>;
  alActualizar: (vista: VistaComparativo) => void;
  alCambiar: (estado: EstadoAcciones) => void;
}

export interface ControladorAcciones {
  limpiarError: () => void;
  auditar: (diferenciaId: string, entrada: EntradaAuditoria) => Promise<boolean>;
  // true si se agregó (para cerrar el formulario).
  agregar: (entrada: EntradaDiferencia) => Promise<boolean>;
  marcarAngulo: (angulo: string, marca: 'igual' | 'pendiente') => Promise<boolean>;
  confirmarSinDiferencias: () => Promise<boolean>;
  confirmarReporte: () => Promise<boolean>;
}

export function crearControladorAcciones({ servicioId, api, alActualizar, alCambiar }: DependenciasControlador): ControladorAcciones {
  const ocupadas = new Set<string>();
  let error: string | null = null;
  // Cada lectura lleva un número; solo se aplica si es más nueva que la última aplicada.
  let pedidas = 0;
  let aplicada = 0;

  const publicar = () => alCambiar({ ocupadas: new Set(ocupadas), error });

  async function refrescar() {
    const numero = ++pedidas;
    const vista = await api.obtener(servicioId);
    if (numero > aplicada) {
      aplicada = numero;
      alActualizar(vista);
    }
  }

  // Ejecuta una acción sobre un objetivo con la guarda del doble toque. Devuelve true si salió bien.
  async function ejecutar(clave: string, accion: () => Promise<unknown>): Promise<boolean> {
    if (!reservar(ocupadas, clave)) return false;
    error = null;
    publicar();
    try {
      await accion();
      await refrescar();
      return true;
    } catch (e) {
      error = e instanceof ErrorComparativoApp ? e.message : MENSAJE_GENERICO;
      publicar();
      // El reporte cambió por otro lado (por ejemplo, ya se confirmó): se relee para mostrar lo que hay de verdad.
      if (e instanceof ErrorComparativoApp && e.status === 409) await refrescar().catch(() => undefined);
      return false;
    } finally {
      ocupadas.delete(clave);
      publicar();
    }
  }

  return {
    limpiarError: () => {
      error = null;
      publicar();
    },
    auditar: (diferenciaId, entrada) => ejecutar(claveDiferencia(diferenciaId), () => api.auditar(servicioId, diferenciaId, entrada)),
    agregar: (entrada) => ejecutar(claveAngulo(entrada.angulo), () => api.agregar(servicioId, entrada)),
    marcarAngulo: (angulo, marca) => ejecutar(claveAngulo(angulo), () => api.marcarAngulo(servicioId, angulo, marca)),
    confirmarSinDiferencias: () => ejecutar(CLAVE_MASIVA_SIN_DIFERENCIAS, () => api.confirmarSinDiferencias(servicioId)),
    confirmarReporte: () => ejecutar(CLAVE_MASIVA_CONFIRMAR, () => api.confirmar(servicioId)),
  };
}
