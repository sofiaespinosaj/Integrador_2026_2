import { Injectable } from '@nestjs/common';
import { AlmacenFotos } from '../../inspecciones/application/almacen-fotos.js';
import { LIMITES_INSPECCION } from '../../inspecciones/domain/umbrales-calidad.js';
import { cargarServicioAutorizado, type Actor } from './acceso.js';
import { ErrorReporte } from './errores-reporte.js';
import { ReportesRepositorio } from './reportes.repositorio.js';

// HU15 · T11 · RH15-49 — URL firmada de vida corta (180 s, la misma de HU13) para ver UNA foto del reporte. Es la única forma en que el cliente ve
// las fotos: por el backend, con la llave de servicio, sin URL públicas ni políticas nuevas en la base. El conductor y el administrador la
// piden siempre; el cliente, solo cuando algún reporte de esa inspección ya se le envió (no ve ni los borradores). La foto debe ser una toma
// CONFIRMADA de la inspección de ESTE servicio; si no, el mismo 404 que una inexistente, para cualquier rol. La respuesta trae solo la URL y su
// vigencia, nunca la ruta del objeto, y la URL no se guarda ni se registra.
@Injectable()
export class ObtenerUrlFotoReporteUseCase {
  constructor(
    private readonly repositorio: ReportesRepositorio,
    private readonly almacen: AlmacenFotos,
  ) {}

  async execute(actor: Actor, servicioId: string, fotoId: string): Promise<{ url: string; expiraEnSegundos: number }> {
    await cargarServicioAutorizado(this.repositorio, actor, servicioId, 'lectura');
    const inspeccion = await this.repositorio.obtenerInspeccionInicial(servicioId);
    if (!inspeccion) throw new ErrorReporte('REPORTE_NO_ENCONTRADO');
    const foto = await this.repositorio.obtenerFoto(fotoId);
    if (!foto || foto.inspeccionId !== inspeccion.id || foto.estado !== 'confirmada') throw new ErrorReporte('REPORTE_NO_ENCONTRADO');

    if (actor.rol === 'cliente') {
      const versiones = await this.repositorio.listarReportesDeInspeccion(inspeccion.id);
      if (!versiones.some((v) => v.enviadoAt !== null)) throw new ErrorReporte('REPORTE_NO_ENCONTRADO');
    }

    try {
      const url = await this.almacen.firmar(foto.ruta, LIMITES_INSPECCION.vigenciaUrlSegundos);
      return { url, expiraEnSegundos: LIMITES_INSPECCION.vigenciaUrlSegundos };
    } catch {
      // El error crudo de Storage puede traer la ruta: no sale.
      throw new ErrorReporte('NO_DISPONIBLE');
    }
  }
}
