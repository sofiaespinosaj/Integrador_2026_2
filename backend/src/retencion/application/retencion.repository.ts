// Verificación de identidad cuyas fotos ya cumplieron el plazo de conservación.
export interface VerificacionVencida {
  id: string;
  userId: string;
  // null en las verificaciones anteriores a HU32 (no se guardaba, H-11).
  diditSessionId: string | null;
}

export interface MarcaRetencion {
  fotosEliminadasAt?: Date;
  borradoDiditAt?: Date;
  // Código del último error al borrar en Didit; null lo limpia.
  borradoError?: string | null;
}

// Puerto de datos de la retención de biométricos (RF-20 a RF-22).
export abstract class RetencionRepository {
  // Verificaciones creadas hasta `corte` y sin fotos_eliminadas_at.
  abstract vencidas(corte: Date): Promise<VerificacionVencida[]>;
  abstract borrarFotoVerificacion(id: string): Promise<void>;
  // Borra las URLs de cédula y rostro en clientes/conductores si la verificación del perfil es de antes de `corte`.
  abstract borrarFotosPerfil(userId: string, corte: Date): Promise<void>;
  // Borra identidad/<userId>/* en Storage. Devuelve cuántos archivos borró.
  abstract borrarArchivosIdentidad(userId: string): Promise<number>;
  abstract marcar(id: string, marca: MarcaRetencion): Promise<void>;
}
