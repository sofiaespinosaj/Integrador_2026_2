import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ChatRepositorio } from '../domain/chat.repositorio.js';
import { ConsultaAvisoChat } from '../domain/consulta-aviso-chat.js';
import type { Mensaje } from '../domain/mensaje.js';
import {
  determinarModoChat,
  sanitizarPrivacidadContenido,
} from '../domain/reglas-chat.js';
import { avisoChatPendiente } from './aviso-chat.js';

@Injectable()
export class EnviarMensajeUseCase {
  constructor(
    private readonly repositorio: ChatRepositorio,
    private readonly aviso: ConsultaAvisoChat,
  ) {}

  async execute(
    servicioId: string,
    remitenteId: string,
    rolUsuario: string,
    contenido: string,
  ): Promise<Mensaje> {
    const textoLimpio = (contenido ?? '').trim();
    if (!textoLimpio) {
      throw new BadRequestException('El mensaje no puede estar vacío');
    }
    if (textoLimpio.length > 1000) {
      throw new BadRequestException('El mensaje no puede exceder 1000 caracteres');
    }

    const servicio = await this.repositorio.obtenerServicioParaChat(servicioId);
    if (!servicio) {
      throw new NotFoundException('Servicio no encontrado');
    }

    // Comprobar que sea participante
    const esCliente = servicio.clienteUserId === remitenteId;
    const esConductor = servicio.conductorUserId === remitenteId;
    if (!esCliente && !esConductor) {
      throw new ForbiddenException('Solo los participantes del servicio pueden enviar mensajes');
    }

    // Comprobar el modo del chat según el estado del servicio
    const modo = determinarModoChat(servicio.estado);
    if (modo === 'deshabilitado') {
      throw new ForbiddenException('El chat se habilitará cuando se asigne un conductor al servicio');
    }
    if (modo === 'solo_lectura') {
      throw new ForbiddenException('El servicio ha finalizado. El chat se encuentra en modo solo lectura');
    }

    // HU45: el cliente debe haber aceptado la versión vigente del aviso del chat (el conductor no). Aquí el modo es
    // `activo`; se evalúa después de existencia, participación y modo para conservar esos errores.
    if (esCliente && !(await this.aviso.clienteAceptoVigente(remitenteId))) {
      throw avisoChatPendiente('enviar mensajes');
    }

    // Criterio de Aceptación: números de teléfono personales no se exponen
    const contenidoSanitizado = sanitizarPrivacidadContenido(textoLimpio);

    return this.repositorio.guardarMensaje({
      servicioId,
      remitenteId,
      contenido: contenidoSanitizado,
    });
  }
}
