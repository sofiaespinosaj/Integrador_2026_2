import { ForbiddenException } from '@nestjs/common';
import { CODIGO_AVISO_CHAT_PENDIENTE } from '../../legal/domain/codigos.js';

// 403 con código estable (HU45): la app lo distingue de otros 403 y muestra el aviso del chat.
export function avisoChatPendiente(accion: 'enviar mensajes' | 'ver el chat'): ForbiddenException {
  return new ForbiddenException({
    message: `Debes aceptar el aviso de privacidad y términos de uso del chat para ${accion}`,
    code: CODIGO_AVISO_CHAT_PENDIENTE,
  });
}
