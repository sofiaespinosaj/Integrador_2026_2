import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  Optional,
} from '@nestjs/common';
import {
  buscarTransicion,
  esAsignacion,
  ROLES_MOTOR,
  validarMotivo,
  MOTIVO_MAX,
  type EstadoServicio,
  type RolMotor,
} from '../domain/matriz-transiciones.js';
import {
  MSG_CONDUCTOR_SOLO_AL_ASIGNAR,
  MSG_FALTA_CONDUCTOR,
  MSG_MOTIVO_LARGO,
  MSG_MOTIVO_OBLIGATORIO,
  MSG_SIN_PERMISO,
  MSG_SOLICITUD_INVALIDA,
  mensajeTransicionNoPermitida,
} from '../domain/mensajes-transicion.js';
import { MotorEstadosGateway, type ResultadoCambioDeEstado } from './motor-estados.gateway.js';
import { PRECONDICIONES_TRANSICION, type PrecondicionTransicion } from './precondiciones-transicion.js';

// Lo que llega al caso de uso. El controlador saca `actorId` y `rol` del JWT; `sistema` solo lo usa código interno
// (HU22), nunca HTTP.
export interface SolicitudTransicion {
  servicioId: string;
  estadoEsperado: EstadoServicio;
  estadoDestino: EstadoServicio;
  rol: RolMotor;
  actorId: string | null;
  motivo?: string | null;
  conductorId?: string | null;
}

// HU09 — Única puerta para cambiar el estado de un servicio desde el backend. Pre-valida lo que la matriz del backend ve
// imposible (mismos mensajes que la base, sin gastar una ida y vuelta), corre las precondiciones enchufadas y llama a la
// función de la base, que sigue siendo la autoridad (matriz, vínculo del conductor, comparar-y-cambiar).
@Injectable()
export class CambiarEstadoServicioUseCase {
  private readonly logger = new Logger(CambiarEstadoServicioUseCase.name);

  constructor(
    private readonly motor: MotorEstadosGateway,
    @Optional() @Inject(PRECONDICIONES_TRANSICION) private readonly precondiciones: readonly PrecondicionTransicion[] = [],
  ) {}

  async execute(solicitud: SolicitudTransicion): Promise<ResultadoCambioDeEstado> {
    try {
      return await this.ejecutar(solicitud);
    } catch (error) {
      this.registrarRechazo(solicitud, error);
      throw error;
    }
  }

  private async ejecutar(s: SolicitudTransicion): Promise<ResultadoCambioDeEstado> {
    if (!(ROLES_MOTOR as readonly string[]).includes(s.rol)) throw new ForbiddenException(MSG_SIN_PERMISO);
    // El actor es obligatorio salvo para `sistema`, que no tiene uuid. Sale del JWT: no viene del cliente.
    if (s.rol !== 'sistema' && !s.actorId) throw new BadRequestException(MSG_SOLICITUD_INVALIDA);

    const asignacion = esAsignacion(s.estadoEsperado, s.estadoDestino);
    let motivo: string | null = null;

    // Mismo estado de origen y destino: no es una transición; la base responde «idempotente» o conflicto.
    if (s.estadoEsperado !== s.estadoDestino) {
      const transicion = buscarTransicion(s.estadoEsperado, s.estadoDestino, s.rol);
      if (!transicion) {
        throw new ConflictException(mensajeTransicionNoPermitida(s.estadoEsperado, s.estadoDestino));
      }
      const m = validarMotivo(s.motivo, transicion.requiereMotivo);
      if (!m.valido) {
        const largo = (s.motivo ?? '').trim().length > MOTIVO_MAX;
        throw new BadRequestException(largo ? MSG_MOTIVO_LARGO : MSG_MOTIVO_OBLIGATORIO);
      }
      motivo = m.motivo;
      if (asignacion && !s.conductorId) throw new BadRequestException(MSG_FALTA_CONDUCTOR);
      if (!asignacion && s.conductorId) throw new BadRequestException(MSG_CONDUCTOR_SOLO_AL_ASIGNAR);

      for (const precondicion of this.precondiciones.filter((p) => p.destino === s.estadoDestino)) {
        await precondicion.verificar({
          servicioId: s.servicioId,
          origen: s.estadoEsperado,
          destino: s.estadoDestino,
          rol: s.rol,
          actorId: s.actorId,
        });
      }
    }

    return this.motor.cambiar({
      servicioId: s.servicioId,
      estadoEsperado: s.estadoEsperado,
      estadoDestino: s.estadoDestino,
      actorId: s.actorId,
      rol: s.rol,
      motivo,
      conductorId: asignacion ? (s.conductorId ?? null) : null,
    });
  }

  // Solo identificadores internos y códigos: nunca el motivo (texto libre del admin), direcciones, nombres, correos
  // ni teléfonos.
  private registrarRechazo(s: SolicitudTransicion, error: unknown): void {
    const codigo = error instanceof HttpException ? error.getStatus() : 'error';
    this.logger.warn(
      `Transición rechazada servicio=${s.servicioId} origen=${s.estadoEsperado} destino=${s.estadoDestino} rol=${s.rol} codigo=${codigo}`,
    );
  }
}
