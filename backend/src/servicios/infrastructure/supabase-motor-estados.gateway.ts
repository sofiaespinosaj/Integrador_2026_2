import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  MotorEstadosGateway,
  type CambioDeEstado,
  type ResultadoCambioDeEstado,
} from '../application/motor-estados.gateway.js';
import { esEstadoServicio } from '../domain/matriz-transiciones.js';
import {
  MSG_CONDUCTOR,
  MSG_ESTADO_CAMBIO,
  MSG_MOTIVO_OBLIGATORIO,
  MSG_NO_SE_PUDO_CAMBIAR,
  MSG_INSPECCION_FINAL_NO_CERRADA,
  MSG_REPORTE_COMPARATIVO_NO_VALIDADO,
  MSG_REPORTE_NO_ACEPTADO,
  MSG_SERVICIO_NO_ENCONTRADO,
  MSG_SIN_PERMISO,
  MSG_SOLICITUD_INVALIDA,
  mensajeTransicionNoPermitida,
} from '../domain/mensajes-transicion.js';

interface ErrorRpc {
  code?: string;
  hint?: string | null;
}

const MSG_CONDUCTOR_NO_APTO = 'El conductor no puede atender este servicio';

// Adaptador del motor (HU09): llama a la función `cambiar_estado_servicio` con la llave de servicio (es lo único que
// puede ejecutarla). La base devuelve SQLSTATE propios de la clase «ES» (ver la migración 2); aquí se traducen a HTTP
// con mensajes en español. Privacidad: el registro lleva solo el código de la base, nunca el mensaje, los detalles ni los
// parámetros (la fila del servicio puede traer la dirección).
@Injectable()
export class SupabaseMotorEstadosGateway extends MotorEstadosGateway {
  private readonly logger = new Logger(SupabaseMotorEstadosGateway.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async cambiar(cambio: CambioDeEstado): Promise<ResultadoCambioDeEstado> {
    const { data, error } = await this.admin.rpc('cambiar_estado_servicio', {
      p_servicio_id: cambio.servicioId,
      p_estado_esperado: cambio.estadoEsperado,
      p_estado_destino: cambio.estadoDestino,
      p_actor: cambio.actorId,
      p_rol: cambio.rol,
      p_motivo: cambio.motivo,
      p_conductor_id: cambio.conductorId,
    });
    if (error) throw this.traducir(error as ErrorRpc, cambio);

    const respuesta = data as { resultado?: unknown; estado?: unknown } | null;
    if (
      (respuesta?.resultado !== 'cambiado' && respuesta?.resultado !== 'idempotente') ||
      !esEstadoServicio(respuesta.estado)
    ) {
      this.logger.error('La función cambiar_estado_servicio devolvió una respuesta inesperada');
      return this.fallar();
    }
    return { resultado: respuesta.resultado, estado: respuesta.estado };
  }

  private traducir(error: ErrorRpc, cambio: CambioDeEstado): Error {
    switch (error.code) {
      case 'ES404':
        return new NotFoundException(MSG_SERVICIO_NO_ENCONTRADO);
      case 'ES409':
        return new ConflictException(MSG_ESTADO_CAMBIO);
      case 'ES422':
        return new ConflictException(mensajeTransicionNoPermitida(cambio.estadoEsperado, cambio.estadoDestino));
      case 'ES423':
        return new ConflictException(MSG_CONDUCTOR[error.hint ?? ''] ?? MSG_CONDUCTOR_NO_APTO);
      case 'ES424': // HU15: el conductor no lleva el vehículo al lavadero sin un reporte aceptado (migración C)
        return new ConflictException(MSG_REPORTE_NO_ACEPTADO);
      case 'ES425': // HU18: el conductor no entrega el vehículo sin la inspección final cerrada (migración C)
        return new ConflictException(MSG_INSPECCION_FINAL_NO_CERRADA);
      case 'ES426': // HU19: el conductor no entrega el vehículo sin el reporte comparativo validado o resuelto (migración E)
        return new ConflictException(MSG_REPORTE_COMPARATIVO_NO_VALIDADO);
      case 'ES400':
        // Rol no válido, o un «admin» que no existe en `administradores`: se trata como falta de permiso.
        if (error.hint === 'rol') return new ForbiddenException(MSG_SIN_PERMISO);
        if (error.hint === 'motivo') return new BadRequestException(MSG_MOTIVO_OBLIGATORIO);
        return new BadRequestException(MSG_SOLICITUD_INVALIDA);
      default:
        this.logger.error(`No se pudo cambiar el estado del servicio (código ${error.code ?? 'desconocido'})`);
        return new InternalServerErrorException(MSG_NO_SE_PUDO_CAMBIAR);
    }
  }

  private fallar(): never {
    throw new InternalServerErrorException(MSG_NO_SE_PUDO_CAMBIAR);
  }
}
