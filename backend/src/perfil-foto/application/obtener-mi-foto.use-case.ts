import { Injectable } from '@nestjs/common';
import { REGLAS_FOTO_PERFIL, SIN_FOTO, type ActorFotoPerfil, type EstadoFotoPerfil } from '../domain/reglas-foto-perfil.js';
import { exigirActor } from './exigir-actor.js';
import { AlmacenFotosPerfil, PerfilDeUsuario, RepositorioFotosPerfil } from './puertos.js';

// HU44 · T-05 · RF-01 — La foto del propio usuario: URL firmada de 300 s, o «sin foto».
@Injectable()
export class ObtenerMiFotoUseCase {
  constructor(
    private readonly perfiles: PerfilDeUsuario,
    private readonly repositorio: RepositorioFotosPerfil,
    private readonly almacen: AlmacenFotosPerfil,
  ) {}

  async execute(actor: ActorFotoPerfil): Promise<EstadoFotoPerfil> {
    await exigirActor(actor, this.perfiles);
    const fila = await this.repositorio.obtener(actor.userId);
    if (!fila) return SIN_FOTO;
    const segundos = REGLAS_FOTO_PERFIL.segundosUrlPropia;
    return { tieneFoto: true, url: await this.almacen.firmar(fila.ruta, segundos), expiraEnSegundos: segundos };
  }
}
