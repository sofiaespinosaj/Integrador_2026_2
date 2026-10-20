export interface DatosNuevaEvidenciaLavado {
  servicioId: string;
  tipo: 'foto' | 'video';
  archivoPath: string;
  nota?: string | null;
  subidoPor?: string | null;
  publicado?: boolean;
}

export interface EvidenciaLavadoGuardada {
  id: string;
  servicioId: string;
  tipo: string;
  archivoPath: string;
  urlFirmada?: string;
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

export interface VerificacionObjetoStorage {
  existe: boolean;
  tamano?: number;
  mime?: string;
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
  abstract verificarObjetoEnStorage(archivoPath: string): Promise<VerificacionObjetoStorage>;
  abstract eliminarObjetoStorage(archivoPath: string): Promise<void>;
  abstract existeRutaRegistrada(archivoPath: string): Promise<boolean>;
}
