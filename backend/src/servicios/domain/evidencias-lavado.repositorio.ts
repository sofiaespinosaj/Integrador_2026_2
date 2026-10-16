export interface DatosNuevaEvidenciaLavado {
  servicioId: string;
  tipo: 'foto' | 'video';
  archivoUrl: string;
  nota?: string | null;
  subidoPor?: string | null;
  publicado?: boolean;
}

export interface EvidenciaLavadoGuardada {
  id: string;
  servicioId: string;
  tipo: string;
  archivoUrl: string;
  nota: string | null;
  subidoPor: string | null;
  publicado: boolean;
  creadoAt?: string;
}

export abstract class EvidenciasLavadoRepositorio {
  abstract guardarVarias(datos: DatosNuevaEvidenciaLavado[]): Promise<EvidenciaLavadoGuardada[]>;
  abstract listarPorServicio(servicioId: string): Promise<EvidenciaLavadoGuardada[]>;
}
