// Estado de la cuenta (HU33, design.md §1). Sin fila en estado_cuenta = `activa`.
export const ESTADOS_CUENTA = ['activa', 'desactivada', 'eliminando', 'eliminada'] as const;
export type EstadoCuenta = (typeof ESTADOS_CUENTA)[number];

// Los que una persona con sesión puede llegar a ver: una cuenta `eliminada` ya no tiene sesión (401).
export type EstadoCuentaVisible = Exclude<EstadoCuenta, 'eliminada'>;

export interface FilaEstadoCuenta {
  estado: EstadoCuenta;
  biometriaRevocadaAt: string | null;
  biometriaReaceptadaAt: string | null;
}
