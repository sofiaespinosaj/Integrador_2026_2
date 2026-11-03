import { AlmacenFotosPerfil, RepositorioFotosPerfil } from './puertos.js';

// HU44 · T-05b — Borra la foto de perfil de una persona: todos los objetos bajo `<user_id>/` en el bucket y su fila en `fotos_perfil`.
// Lo usan «Quitar foto» (DELETE /perfil/foto) y la eliminación de cuenta (HU33, T-25): es el MISMO borrado.
//  · IDEMPOTENTE: sin foto no falla; repetirlo no falla.
//  · Primero el archivo, luego la fila: si Storage falla, la fila (y la foto) se conservan y el reintento termina el trabajo; si falla
//    la fila, el archivo ya no está y el reintento borra la fila. No depende de la fila para saber qué archivos borrar (lista el prefijo).
export class BorrarFotoPerfil {
  constructor(
    private readonly almacen: AlmacenFotosPerfil,
    private readonly repositorio: RepositorioFotosPerfil,
  ) {}

  async ejecutar(userId: string): Promise<void> {
    await this.almacen.borrarTodasMenos(userId, null);
    await this.repositorio.quitar(userId);
  }
}
