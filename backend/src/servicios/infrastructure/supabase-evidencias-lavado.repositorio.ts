import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  EvidenciasLavadoRepositorio,
  type DatosNuevaEvidenciaLavado,
  type EvidenciaLavadoGuardada,
  type VerificacionConductorServicio,
} from '../domain/evidencias-lavado.repositorio.js';

interface FilaEvidenciaLavado {
  id: string;
  servicio_id: string;
  tipo: string;
  archivo_url: string;
  nota: string | null;
  subido_por: string | null;
  publicado: boolean;
  created_at?: string;
}

@Injectable()
export class SupabaseEvidenciasLavadoRepositorio extends EvidenciasLavadoRepositorio {
  private readonly logger = new Logger(SupabaseEvidenciasLavadoRepositorio.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async guardarVarias(datos: DatosNuevaEvidenciaLavado[]): Promise<EvidenciaLavadoGuardada[]> {
    if (datos.length === 0) return [];

    const filasParaInsertar = datos.map((d) => ({
      servicio_id: d.servicioId,
      tipo: d.tipo,
      archivo_url: d.archivoUrl,
      nota: d.nota ?? null,
      subido_por: d.subidoPor ?? null,
      publicado: d.publicado ?? true,
    }));

    const { data, error } = await this.admin
      .from('evidencias_lavado')
      .insert(filasParaInsertar)
      .select('id, servicio_id, tipo, archivo_url, nota, subido_por, publicado, created_at');

    if (error) {
      this.logger.error(`Error al insertar evidencias de lavado: ${error.message} (${error.code})`);
      throw new InternalServerErrorException('No se pudieron registrar las evidencias de lavado');
    }

    const filas = (data as FilaEvidenciaLavado[] | null) ?? [];
    return Promise.all(
      filas.map(async (f) => {
        const urlFirmada = await this.generarUrlFirmada(f.archivo_url);
        return this.mapear(f, urlFirmada);
      }),
    );
  }

  async guardarUna(dato: DatosNuevaEvidenciaLavado): Promise<EvidenciaLavadoGuardada> {
    const [guardada] = await this.guardarVarias([dato]);
    if (!guardada) {
      throw new InternalServerErrorException('No se pudo registrar la evidencia de lavado');
    }
    return guardada;
  }

  async listarPorServicio(servicioId: string): Promise<EvidenciaLavadoGuardada[]> {
    const { data, error } = await this.admin
      .from('evidencias_lavado')
      .select('id, servicio_id, tipo, archivo_url, nota, subido_por, publicado, created_at')
      .eq('servicio_id', servicioId)
      .order('created_at', { ascending: true });

    if (error) {
      this.logger.error(`Error al listar evidencias del servicio ${servicioId}: ${error.message}`);
      throw new InternalServerErrorException('No se pudieron consultar las evidencias');
    }

    const filas = (data as FilaEvidenciaLavado[] | null) ?? [];
    return Promise.all(
      filas.map(async (f) => {
        const urlFirmada = await this.generarUrlFirmada(f.archivo_url);
        return this.mapear(f, urlFirmada);
      }),
    );
  }

  async contarPorTipo(servicioId: string): Promise<{ fotos: number; videos: number }> {
    const { data, error } = await this.admin
      .from('evidencias_lavado')
      .select('tipo')
      .eq('servicio_id', servicioId);

    if (error) {
      this.logger.error(`Error al contar evidencias del servicio ${servicioId}: ${error.message}`);
      throw new InternalServerErrorException('No se pudieron consultar las evidencias');
    }

    const filas = (data as { tipo: string }[] | null) ?? [];
    return {
      fotos: filas.filter((f) => f.tipo === 'foto').length,
      videos: filas.filter((f) => f.tipo === 'video').length,
    };
  }

  async verificarConductorAsignado(
    servicioId: string,
    conductorUserId: string,
  ): Promise<VerificacionConductorServicio> {
    // 1. Obtener id del conductor en la tabla conductores a partir del user_id del JWT
    const { data: conductor, error: errorCond } = await this.admin
      .from('conductores')
      .select('id')
      .eq('user_id', conductorUserId)
      .maybeSingle();

    if (errorCond) {
      this.logger.error(`Error consultando conductor ${conductorUserId}: ${errorCond.message}`);
      throw new InternalServerErrorException('Error al validar credenciales del conductor');
    }

    if (!conductor) {
      return { asignado: false, conductorId: null, estado: null };
    }

    // 2. Consultar el servicio para validar asignación y estado
    const { data: servicio, error: errorSvc } = await this.admin
      .from('servicios')
      .select('id, estado, conductor_id')
      .eq('id', servicioId)
      .maybeSingle();

    if (errorSvc) {
      this.logger.error(`Error consultando servicio ${servicioId}: ${errorSvc.message}`);
      throw new InternalServerErrorException('Error al validar el servicio');
    }

    if (!servicio) {
      return { asignado: false, conductorId: conductor.id, estado: null };
    }

    const asignado = servicio.conductor_id === conductor.id;
    return {
      asignado,
      conductorId: conductor.id,
      estado: servicio.estado,
    };
  }

  async eliminarPorId(id: string): Promise<void> {
    const { error } = await this.admin.from('evidencias_lavado').delete().eq('id', id);
    if (error) {
      this.logger.error(`Error al eliminar evidencia de lavado ${id}: ${error.message}`);
      throw new InternalServerErrorException('No se pudo eliminar la evidencia de lavado');
    }
  }

  async eliminarPorServicio(servicioId: string): Promise<void> {
    const { error } = await this.admin.from('evidencias_lavado').delete().eq('servicio_id', servicioId);
    if (error) {
      this.logger.error(`Error al eliminar evidencias del servicio ${servicioId}: ${error.message}`);
      throw new InternalServerErrorException('No se pudieron eliminar las evidencias del servicio');
    }
  }

  private mapear(f: FilaEvidenciaLavado, urlFirmada?: string): EvidenciaLavadoGuardada {
    return {
      id: f.id,
      servicioId: f.servicio_id,
      tipo: f.tipo,
      archivoUrl: urlFirmada ?? f.archivo_url,
      archivoPath: f.archivo_url,
      nota: f.nota,
      subidoPor: f.subido_por,
      publicado: f.publicado,
      creadoAt: f.created_at,
    };
  }

  private async generarUrlFirmada(archivoPath: string): Promise<string> {
    if (!archivoPath) return archivoPath;

    // Rechazar secuencias de path traversal o URLs externas
    if (
      archivoPath.includes('..') ||
      archivoPath.includes('//') ||
      archivoPath.startsWith('http://') ||
      archivoPath.startsWith('https://')
    ) {
      return archivoPath;
    }

    if (!this.admin?.storage?.from) {
      return archivoPath;
    }

    try {
      const { data, error } = await this.admin.storage
        .from('evidencias_lavado')
        .createSignedUrl(archivoPath, 3600);

      if (!error && data?.signedUrl) {
        return data.signedUrl;
      }

      return archivoPath;
    } catch {
      return archivoPath;
    }
  }
}
