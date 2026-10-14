import {
  BadRequestException,
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { MSG_NO_ENCONTRADO } from '../application/acciones-servicio.js';
import { CancelacionRepositorio } from '../application/cancelacion.repositorio.js';
import {
  CODIGO_SERVICIO_YA_AVANZO,
  MSG_NO_SE_PUDO_CANCELAR,
  MSG_SERVICIO_YA_AVANZO,
  type CotizacionCancelacion,
  type LoVisto,
  type ResultadoCancelacion,
} from '../domain/cancelacion.js';
import { MSG_SOLICITUD_INVALIDA } from '../domain/mensajes-transicion.js';

interface ErrorRpc {
  code?: string;
}

type Json = Record<string, unknown>;

const esObjeto = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);

// Adaptador de la cancelación del cliente (HU29): llama a las funciones `cotizar_cancelacion_servicio` y
// `cancelar_servicio_cliente` con la llave de servicio (es lo único que puede ejecutarlas). La REGLA vive en la base; aquí
// solo se traduce. Privacidad: el registro lleva solo el código de la base, nunca el mensaje, los detalles ni los
// parámetros (la fila del servicio puede traer la dirección).
@Injectable()
export class SupabaseCancelacionRepositorio extends CancelacionRepositorio {
  private readonly logger = new Logger(SupabaseCancelacionRepositorio.name);
  private readonly admin: SupabaseClient;

  constructor(config: ConfigService) {
    super();
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  async cotizar(userId: string, servicioId: string): Promise<CotizacionCancelacion> {
    const { data, error } = await this.admin.rpc('cotizar_cancelacion_servicio', {
      p_servicio_id: servicioId,
      p_user_id: userId,
    });
    if (error) throw this.traducir(error as ErrorRpc);
    return this.leerCotizacion(data);
  }

  async cancelar(userId: string, servicioId: string, visto: LoVisto | null): Promise<ResultadoCancelacion> {
    const { data, error } = await this.admin.rpc('cancelar_servicio_cliente', {
      p_servicio_id: servicioId,
      p_user_id: userId,
      p_cotizo: visto !== null,
      p_aplica_visto: visto ? visto.aplicaCobro : null,
      p_monto_visto: visto ? visto.monto : null,
    });
    if (error) throw this.traducir(error as ErrorRpc);

    if (!esObjeto(data)) return this.inesperada();
    if (data.resultado === 'cambio_cotizacion') {
      return { tipo: 'cambio_cotizacion', cotizacion: this.leerCotizacion(data.cotizacion) };
    }
    if (data.resultado === 'cancelado' || data.resultado === 'idempotente') {
      const canceladoAt = this.fecha(data.canceladoAt);
      if (typeof data.aplicoCobro !== 'boolean' || !this.montoValido(data.monto) || canceladoAt === null) {
        return this.inesperada();
      }
      return {
        tipo: data.resultado,
        aplicoCobro: data.aplicoCobro,
        monto: data.monto,
        canceladoAt,
        conductorId: typeof data.conductorId === 'string' ? data.conductorId : null,
      };
    }
    return this.inesperada();
  }

  // Lista blanca: nada de `bajoUmbral` ni `umbralMinutos` sale hacia la app.
  private leerCotizacion(data: unknown): CotizacionCancelacion {
    if (!esObjeto(data)) return this.inesperada();
    const ahora = this.fecha(data.ahora);
    const limiteSinCobro = this.fecha(data.limiteSinCobro);
    if (
      typeof data.estadoPermiteCancelar !== 'boolean' ||
      typeof data.aplicaCobro !== 'boolean' ||
      !this.montoValido(data.monto) ||
      typeof data.minutosRestantes !== 'number' ||
      !Number.isFinite(data.minutosRestantes) ||
      typeof data.horaVencida !== 'boolean' ||
      typeof data.conductorAsignado !== 'boolean' ||
      ahora === null ||
      limiteSinCobro === null
    ) {
      return this.inesperada();
    }
    return {
      estadoPermiteCancelar: data.estadoPermiteCancelar,
      aplicaCobro: data.aplicaCobro,
      monto: data.monto,
      minutosRestantes: data.minutosRestantes,
      horaVencida: data.horaVencida,
      limiteSinCobro,
      conductorAsignado: data.conductorAsignado,
      ahora,
    };
  }

  // El monto es un número o `null` (tarifa sin definir); nunca texto.
  private montoValido(monto: unknown): monto is number | null {
    return monto === null || (typeof monto === 'number' && Number.isFinite(monto));
  }

  private fecha(valor: unknown): string | null {
    if (typeof valor !== 'string') return null;
    const ms = Date.parse(valor);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }

  private traducir(error: ErrorRpc): Error {
    switch (error.code) {
      case 'ES404':
        return new NotFoundException(MSG_NO_ENCONTRADO);
      case 'ES409':
        return new ConflictException({ message: MSG_SERVICIO_YA_AVANZO, code: CODIGO_SERVICIO_YA_AVANZO });
      case 'ES400':
        return new BadRequestException(MSG_SOLICITUD_INVALIDA);
      default:
        this.logger.error(`No se pudo cancelar el servicio (código ${error.code ?? 'desconocido'})`);
        return new InternalServerErrorException(MSG_NO_SE_PUDO_CANCELAR);
    }
  }

  private inesperada(): never {
    this.logger.error('Las funciones de cancelación devolvieron una respuesta inesperada');
    throw new InternalServerErrorException(MSG_NO_SE_PUDO_CANCELAR);
  }
}
