import type { Documento, DocumentoConContenido, TipoDocumento } from '../domain/documento.js';

// Puerto de lectura de las versiones VIGENTES (activas) de los documentos legales.
export abstract class DocumentosRepository {
  abstract vigentes(): Promise<Documento[]>;
  abstract vigentePorSlug(slug: string): Promise<DocumentoConContenido | null>;
  abstract vigentePorTipo(tipo: TipoDocumento): Promise<Documento | null>;
}
