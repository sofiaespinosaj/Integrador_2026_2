export interface TipoLavado {
  id: string;
  nombre: string;
  descripcion: string | null;
  precio_base: number;
  activo: boolean;
}
