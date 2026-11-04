import { Injectable } from '@nestjs/common';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { SIN_FOTO, type ActorFotoPerfil, type EstadoFotoPerfil } from '../domain/reglas-foto-perfil.js';
import { BorrarFotoPerfil } from './borrar-foto-perfil.js';
import { CerrojoPorUsuario } from './cerrojo-por-usuario.js';
import { exigirActor } from './exigir-actor.js';
import { LimitadorCambios, PerfilDeUsuario } from './puertos.js';

// HU44 · T-05b · RF-13 — «Quitar foto». Idempotente; comparte el contador de ritmo con «cambiar».
// RF-15: un CONDUCTOR no puede quitarla (solo cambiarla), con o sin el interruptor de «foto obligatoria»; el servidor lo decide, no la app.
// La eliminación de cuenta (HU33) no pasa por aquí: usa BorrarFotoPerfil directamente.
@Injectable()
export class QuitarMiFotoUseCase {
  constructor(
    private readonly perfiles: PerfilDeUsuario,
    private readonly limitador: LimitadorCambios,
    private readonly cerrojo: CerrojoPorUsuario,
    private readonly borrar: BorrarFotoPerfil,
  ) {}

  async execute(actor: ActorFotoPerfil): Promise<EstadoFotoPerfil> {
    const rol = await exigirActor(actor, this.perfiles);
    if (rol === 'conductor') throw new ErrorFotoPerfil('CONDUCTOR_NO_PUEDE_QUITAR');
    const cupo = this.limitador.intentar(actor.userId);
    if (!cupo.permitido) throw new ErrorFotoPerfil('DEMASIADAS_OPERACIONES', { esperaSegundos: cupo.esperaSegundos });
    await this.cerrojo.ejecutar(actor.userId, () => this.borrar.ejecutar(actor.userId));
    return SIN_FOTO;
  }
}
