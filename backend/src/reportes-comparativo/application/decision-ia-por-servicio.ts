import type { ComparadorEstadoVehiculo } from './comparador-estado-vehiculo.js';

// HU19 · T30 · RH19-31b — La ÚNICA fuente del `p_ia_activa` que se pasa a `hu19_crear_reporte`. La IA se aplica a un servicio solo si el comparador está
// ACTIVO (RH19-31: interruptores, VISION_* y calibración) Y el cliente del servicio está permitido (COMPARATIVO_IA_CLIENTES_PERMITIDOS: vacía = a ninguno,
// «*» = a todos). La usan por igual el `POST` de la app y el barrido, así el mismo servicio da el mismo resultado por cualquiera de los dos caminos. Si da
// falso, el reporte nace `borrador_manual` con `ia_apagada` (sin motivos nuevos). Nunca registra ids de clientes.
export class DecisionIaPorServicio {
  constructor(
    private readonly comparador: Pick<ComparadorEstadoVehiculo, 'activo'>,
    private readonly clientePermitido: (clienteId: unknown) => boolean,
  ) {}

  decidir(servicio: { clienteId: string | null }): boolean {
    return this.comparador.activo && this.clientePermitido(servicio.clienteId);
  }
}
