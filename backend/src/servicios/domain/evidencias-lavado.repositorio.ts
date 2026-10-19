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
  archivoPath?: string;
  nota: string | null;
  subidoPor: string | null;
  publicado: boolean;
  creadoAt?: string;
}

export interface VerificacionConductorServicio {
  asignado: boolean;
  conductorId: string | null;
  estado: string | null;
}

export abstract class EvidenciasLavadoRepositorio {
  abstract guardarVarias(datos: DatosNuevaEvidenciaLavado[]): Promise<EvidenciaLavadoGuardada[]>;
  abstract guardarUna(dato: DatosNuevaEvidenciaLavado): Promise<EvidenciaLavadoGuardada>;
  abstract listarPorServicio(servicioId: string): Promise<EvidenciaLavadoGuardada[]>;
  abstract contarPorTipo(servicioId: string): Promise<{ fotos: number; videos: number }>;
  abstract verificarConductorAsignado(
    servicioId: string,
    conductorUserId: string,
  ): Promise<VerificacionConductorServicio>;
  abstract eliminarPorId(id: string): Promise<void>;
  abstract eliminarPorServicio(servicioId: string): Promise<void>;
}
