export interface TipoLavado {
  id: string;
  nombre: string;
  descripcion: string | null;
  precioBase: number;
  duracionMinutos?: number;
}
