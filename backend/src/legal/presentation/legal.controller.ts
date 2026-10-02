import { Controller, Get, NotFoundException, Param } from '@nestjs/common';
import { Public } from '../../auth/presentation/decorators/public.decorator.js';
import { DocumentosRepository } from '../application/documentos.repository.js';
import type { Documento, DocumentoConContenido } from '../domain/documento.js';

// Documentos legales vigentes. Públicos: se pueden leer sin iniciar sesión (RF-03).
@Controller('legal')
export class LegalController {
  constructor(private readonly documentos: DocumentosRepository) {}

  @Get()
  @Public()
  listar(): Promise<Documento[]> {
    return this.documentos.vigentes();
  }

  @Get(':documento')
  @Public()
  async obtener(@Param('documento') slug: string): Promise<DocumentoConContenido> {
    const documento = await this.documentos.vigentePorSlug(slug);
    if (!documento) throw new NotFoundException('No encontramos ese documento');
    return documento;
  }
}
