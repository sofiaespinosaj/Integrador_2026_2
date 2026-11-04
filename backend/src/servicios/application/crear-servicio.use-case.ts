import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { REGLAS_SOLICITUD, esHoraRecogidaValida } from '../domain/reglas-solicitud.js';
import { validarCoberturaManizales } from '../domain/cobertura-manizales.js';
import { Reloj } from '../domain/reloj.js';
import type { ServicioCreado, ServicioGuardado, SolicitudNuevoServicio } from '../domain/servicio.js';
import {
  IdDuplicadoError,
  LavaderoNoDisponibleError,
  ServiciosRepositorio,
  TipoLavadoNoDisponibleError,
} from '../domain/servicios.repositorio.js';

const MSG_IDENTIDAD = 'Verifica tu identidad para solicitar un servicio';
const MSG_VEHICULO = 'No encontramos ese vehículo';
const MSG_TIPO = 'El tipo de lavado no existe o no está disponible';
const MSG_LAVADERO = 'El lavadero seleccionado no está disponible';
const MSG_HORA = 'La hora elegida ya no está disponible. Elige otra';
const MSG_ID_AJENO = 'No se pudo crear la solicitud. Intenta de nuevo';
const MSG_ERROR = 'No pudimos crear tu solicitud. Intenta de nuevo';

export interface ResultadoCrearServicio {
  servicio: ServicioCreado;
  // true → se creó ahora (201); false → ya existía del mismo cliente (200, reintento idempotente).
  creado: boolean;
}

// HU06 — Crea el servicio en estado «solicitado». Se ejecuta solo en el backend con la llave de servicio;
// el precio lo fija la base. Privacidad: los registros llevan solo identificadores, nunca la dirección,
// las coordenadas ni las indicaciones.
@Injectable()
export class CrearServicioUseCase {
  private readonly logger = new Logger(CrearServicioUseCase.name);

  constructor(
    private readonly repositorio: ServiciosRepositorio,
    private readonly reloj: Reloj,
  ) {}

  async execute(userId: string, solicitud: SolicitudNuevoServicio): Promise<ResultadoCrearServicio> {
    try {
      return await this.crear(userId, solicitud);
    } catch (error) {
      if (error instanceof HttpException) throw error;
      // Sin el mensaje del error: puede venir de la base. El repositorio ya registró el código.
      this.logger.error(`No se pudo procesar la solicitud ${solicitud.id}`);
      throw new InternalServerErrorException(MSG_ERROR);
    }
  }

  private async crear(userId: string, solicitud: SolicitudNuevoServicio): Promise<ResultadoCrearServicio> {
    // 1. Cliente de la sesión (por user_id del JWT) con la identidad verificada.
    const cliente = await this.repositorio.buscarClientePorUsuario(userId);
    if (!cliente || !cliente.identidadVerificada) throw new ForbiddenException(MSG_IDENTIDAD);

    // 2. Idempotencia primero: si el identificador ya existe y es de este cliente, se devuelve ese servicio
    //    sin aplicar ninguna otra regla (el reintento de la tercera solicitud o uno tardío no debe fallar).
    const existente = await this.repositorio.buscarPorId(solicitud.id);
    if (existente) return this.delExistente(existente, cliente.id);

    // 3. El identificador es nuevo: se aplican las reglas, en este orden.
    if (!(await this.repositorio.vehiculoEsDelCliente(solicitud.vehiculoId, cliente.id))) {
      // La misma respuesta para un vehículo ajeno y uno inexistente (no se revela de quién es).
      throw new NotFoundException(MSG_VEHICULO);
    }
    if (!(await this.repositorio.tipoLavadoActivo(solicitud.tipoLavadoId))) {
      throw new BadRequestException(MSG_TIPO);
    }
    if (solicitud.lavaderoId && this.repositorio.lavaderoActivo) {
      if (!(await this.repositorio.lavaderoActivo(solicitud.lavaderoId))) {
        throw new BadRequestException(MSG_LAVADERO);
      }
    }
    if (!esHoraRecogidaValida(new Date(solicitud.fechaHoraRecogida), this.reloj.ahora())) {
      throw new BadRequestException(MSG_HORA);
    }
    // HU14: Validación estricta de cobertura en Manizales
    validarCoberturaManizales(solicitud.latitud, solicitud.longitud);

    const activas = await this.repositorio.contarActivas(cliente.id);
    if (activas >= REGLAS_SOLICITUD.maxActivas) {
      throw new ConflictException(
        `Ya tienes ${REGLAS_SOLICITUD.maxActivas} solicitudes activas. Espera a que termine alguna para pedir otra`,
      );
    }

    // 4. Crear. Sin precio (lo fija el trigger) y con la entrega igual a la recogida (lo hace el repositorio).
    try {
      const guardado = await this.repositorio.crear({
        id: solicitud.id,
        clienteId: cliente.id,
        vehiculoId: solicitud.vehiculoId,
        tipoLavadoId: solicitud.tipoLavadoId,
        fechaHoraRecogida: solicitud.fechaHoraRecogida,
        direccion: solicitud.direccion,
        latitud: solicitud.latitud,
        longitud: solicitud.longitud,
        indicacionesAcceso: solicitud.indicacionesAcceso ?? null,
        notas: solicitud.notas ?? null,
        ...(solicitud.lavaderoId !== undefined ? { lavaderoId: solicitud.lavaderoId } : {}),
      });
      this.logger.log(`Solicitud ${guardado.id} creada para el cliente ${cliente.id}`);
      return { servicio: sinCliente(guardado), creado: true };
    } catch (error) {
      if (error instanceof IdDuplicadoError) {
        // Llegó otra solicitud igual entre la búsqueda y el INSERT: se resuelve como un reintento.
        const ahoraExiste = await this.repositorio.buscarPorId(solicitud.id);
        if (ahoraExiste) return this.delExistente(ahoraExiste, cliente.id);
      }
      if (error instanceof TipoLavadoNoDisponibleError) throw new BadRequestException(MSG_TIPO);
      if (error instanceof LavaderoNoDisponibleError) throw new BadRequestException(MSG_LAVADERO);
      throw error;
    }
  }

  private delExistente(existente: ServicioGuardado, clienteId: string): ResultadoCrearServicio {
    if (existente.clienteId !== clienteId) throw new ConflictException(MSG_ID_AJENO);
    return { servicio: sinCliente(existente), creado: false };
  }
}

function sinCliente(guardado: ServicioGuardado): ServicioCreado {
  const { clienteId: _clienteId, ...servicio } = guardado;
  return servicio;
}
