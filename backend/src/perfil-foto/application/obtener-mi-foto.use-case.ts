import { Injectable } from '@nestjs/common';
import { REGLAS_FOTO_PERFIL, SIN_FOTO, type ActorFotoPerfil, type EstadoFotoPerfil } from '../domain/reglas-foto-perfil.js';
import { exigirActor } from './exigir-actor.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { AlmacenFotosPerfil, LimitadorLecturas, PerfilDeUsuario, RepositorioFotosPerfil } from './puertos.js';

// HU44 · T-05 · RF-01 — La foto del propio usuario: URL firmada de 300 s, o «sin foto».
@Injectable()
export class ObtenerMiFotoUseCase {
  constructor(
    private readonly perfiles: PerfilDeUsuario,
    private readonly repositorio: RepositorioFotosPerfil,
    private readonly almacen: AlmacenFotosPerfil,
    private readonly lecturas: LimitadorLecturas,
  ) {}

  async execute(actor: ActorFotoPerfil): Promise<EstadoFotoPerfil> {
    await exigirActor(actor, this.perfiles);
    const cupo = this.lecturas.intentar(actor.userId);
    if (!cupo.permitido) throw new ErrorFotoPerfil('DEMASIADAS_CONSULTAS', { esperaSegundos: cupo.esperaSegundos });
    const fila = await this.repositorio.obtener(actor.userId);
    if (!fila) return SIN_FOTO;
    const segundos = REGLAS_FOTO_PERFIL.segundosUrlPropia;
    return { tieneFoto: true, url: await this.almacen.firmar(fila.ruta, segundos), expiraEnSegundos: segundos };
  }
}
