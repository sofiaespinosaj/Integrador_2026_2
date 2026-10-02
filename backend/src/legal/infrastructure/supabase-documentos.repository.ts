import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DocumentosRepository } from '../application/documentos.repository.js';
import type { Documento, DocumentoConContenido, TipoDocumento } from '../domain/documento.js';

const SIN_SESION = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
const COLUMNAS = 'tipo, slug, titulo, version, vigente_desde';

interface Fila {
  tipo: TipoDocumento;
  slug: string;
  titulo: string;
  version: string;
  vigente_desde: string;
  contenido_md?: string;
}

const aDocumento = (f: Fila): Documento => ({
  tipo: f.tipo,
  slug: f.slug,
  titulo: f.titulo,
  version: f.version,
  vigenteDesde: f.vigente_desde,
});

// Los documentos son públicos: se leen con la clave pública, y RLS solo deja ver las versiones activas.
@Injectable()
export class SupabaseDocumentosRepository extends DocumentosRepository {
  private readonly cliente: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.cliente = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_PUBLISHABLE_KEY'),
      { auth: SIN_SESION },
    );
  }

  async vigentes(): Promise<Documento[]> {
    const { data, error } = await this.cliente
      .from('documentos_legales')
      .select(COLUMNAS)
      .eq('activo', true)
      .order('tipo');
    if (error) throw new Error(`No se pudieron leer los documentos legales (${error.code})`);
    return (data as Fila[]).map(aDocumento);
  }

  async vigentePorSlug(slug: string): Promise<DocumentoConContenido | null> {
    const { data, error } = await this.cliente
      .from('documentos_legales')
      .select(`${COLUMNAS}, contenido_md`)
      .eq('activo', true)
      .eq('slug', slug)
      .maybeSingle();
    if (error) throw new Error(`No se pudo leer el documento legal (${error.code})`);
    if (!data) return null;
    const fila = data as Fila;
    return { ...aDocumento(fila), contenido: fila.contenido_md ?? '' };
  }

  async vigentePorTipo(tipo: TipoDocumento): Promise<Documento | null> {
    const { data, error } = await this.cliente
      .from('documentos_legales')
      .select(COLUMNAS)
      .eq('activo', true)
      .eq('tipo', tipo)
      .maybeSingle();
    if (error) throw new Error(`No se pudo leer el documento legal (${error.code})`);
    return data ? aDocumento(data as Fila) : null;
  }
}
