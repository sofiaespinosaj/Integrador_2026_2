import { ForbiddenException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfiguracionFotoConductor, ConsultaFotosConductores } from './puertos.js';

// HU44 · RF-15 — «Foto obligatoria del conductor». ÚNICO lugar donde vive la regla; las otras HU solo llaman a estos dos métodos:
//  · `exigirParaPonerseEnLinea` (HU11, poner al conductor «disponible»);
//  · `conductoresAptos` (HU08, elegir a quién se le ofrece un servicio NUEVO).
// Con el interruptor apagado (FOTO_CONDUCTOR_OBLIGATORIA distinto de `true`) no hace nada y no consulta nada.
// NUNCA toca servicios ya asignados ni cambia el estado de nadie: solo decide si alguien PUEDE entrar a «disponible» o recibir una oferta nueva.
// Si no se puede comprobar la foto, se niega (falla cerrado): el conductor reintenta o el cron lo reintenta al minuto.
@Injectable()
export class FotoObligatoriaConductor {
  constructor(
    private readonly configuracion: ConfiguracionFotoConductor,
    private readonly consulta: ConsultaFotosConductores,
  ) {}

  activa(): boolean {
    return this.configuracion.obligatoria();
  }

  async exigirParaPonerseEnLinea(userId: string): Promise<void> {
    if (!this.activa()) return;
    let tiene: boolean;
    try {
      tiene = await this.consulta.userTieneFoto(userId);
    } catch {
      throw new ServiceUnavailableException('No pudimos comprobar tu foto de perfil. Inténtalo de nuevo');
    }
    if (!tiene) {
      throw new ForbiddenException({
        message: 'No puedes ponerte en línea: debes subir tu foto de perfil. Los clientes necesitan identificarte al entregarte su vehículo.',
        code: 'FOTO_CONDUCTOR_REQUERIDA',
      });
    }
  }

  // null = no hay filtro (interruptor apagado). Si no, el conjunto de `conductores.id` que SÍ tienen foto. Si la consulta falla, propaga el error.
  async conductoresAptos(conductorIds: string[]): Promise<Set<string> | null> {
    if (!this.activa()) return null;
    if (conductorIds.length === 0) return new Set();
    return this.consulta.conductoresConFoto(conductorIds);
  }
}
