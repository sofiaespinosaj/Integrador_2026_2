import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { analizarJpeg } from '../../inspecciones/infrastructure/analizador-jpeg.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { REGLAS_FOTO_PERFIL, type ActorFotoPerfil, type EstadoFotoPerfil } from '../domain/reglas-foto-perfil.js';
import { CerrojoPorUsuario } from './cerrojo-por-usuario.js';
import { exigirActor } from './exigir-actor.js';
import { AlmacenFotosPerfil, LimitadorCambios, PerfilDeUsuario, RepositorioFotosPerfil } from './puertos.js';

// HU44 · T-05 · RF-02, RF-03, RF-04 — Cambia la foto de perfil. El servidor NO confía en la app: decide por la FIRMA del archivo
// (analizarJpeg, de HU13, sin modificarlo), quita EXIF/XMP/IPTC y lo posterior al fin de imagen, y guarda exactamente los bytes limpios.
//
// Orden y compensación (diseño §4):
//  1. actor y perfil → 2. validar y limpiar → 3. cupo (solo cuentan los cambios válidos) → 4. subir el archivo nuevo → 5. guardar la fila
//     (si falla: se borra el archivo nuevo y la foto anterior queda intacta, B16) → 6. borrar los demás archivos del usuario
//     (el anterior, o huérfanos de un fallo viejo); si esto falla NO rompe el cambio: se limpia en el siguiente cambio o al quitar/eliminar.
@Injectable()
export class CambiarMiFotoUseCase {
  private readonly logger = new Logger(CambiarMiFotoUseCase.name);

  constructor(
    private readonly perfiles: PerfilDeUsuario,
    private readonly repositorio: RepositorioFotosPerfil,
    private readonly almacen: AlmacenFotosPerfil,
    private readonly limitador: LimitadorCambios,
    private readonly cerrojo: CerrojoPorUsuario,
  ) {}

  async execute(actor: ActorFotoPerfil, archivo: Buffer | undefined): Promise<EstadoFotoPerfil> {
    const rol = await exigirActor(actor, this.perfiles);

    if (!archivo || archivo.length === 0) throw new ErrorFotoPerfil('FALTA_ARCHIVO');
    if (archivo.length > REGLAS_FOTO_PERFIL.maxBytes) throw new ErrorFotoPerfil('FOTO_MUY_GRANDE');

    const analisis = analizarJpeg(archivo);
    if (!analisis.ok) throw new ErrorFotoPerfil(analisis.codigo);
    const { ancho, alto } = analisis;
    const { ladoMin, ladoMax } = REGLAS_FOTO_PERFIL;
    if (ancho < ladoMin || alto < ladoMin || ancho > ladoMax || alto > ladoMax) throw new ErrorFotoPerfil('FOTO_FUERA_DE_LIMITES');

    // El cupo solo cuenta los cambios que pasaron la validación (RF-04.4: los intentos rechazados no cuentan); se comprueba antes de tocar el
    // almacenamiento. La validación es barata (≤ 2 MB, sin decodificar píxeles).
    const cupo = this.limitador.intentar(actor.userId);
    if (!cupo.permitido) throw new ErrorFotoPerfil('DEMASIADAS_OPERACIONES', { esperaSegundos: cupo.esperaSegundos });

    return this.cerrojo.ejecutar(actor.userId, async () => {
      const ruta = `${actor.userId.toLowerCase()}/${randomUUID()}.jpg`;
      await this.almacen.subir(ruta, analisis.limpio);

      try {
        await this.repositorio.guardar(actor.userId, rol, ruta);
      } catch (error) {
        await this.almacen.borrarRuta(ruta).catch(() => this.logger.warn('No se pudo borrar un archivo nuevo tras un fallo al guardar'));
        throw error;
      }

      await this.almacen
        .borrarTodasMenos(actor.userId, ruta)
        .catch(() => this.logger.warn('No se pudieron borrar archivos anteriores de una foto de perfil'));

      const segundos = REGLAS_FOTO_PERFIL.segundosUrlPropia;
      return { tieneFoto: true, url: await this.almacen.firmar(ruta, segundos), expiraEnSegundos: segundos };
    });
  }
}
