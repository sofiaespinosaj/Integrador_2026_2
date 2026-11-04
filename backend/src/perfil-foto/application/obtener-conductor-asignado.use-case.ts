import { Injectable, Logger } from '@nestjs/common';
import { ESTADOS_CON_CONDUCTOR_VISIBLE, nombreCompletoDe, type ConductorAsignadoVista } from '../domain/conductor-asignado.js';
import { ErrorFotoPerfil } from '../domain/errores-foto-perfil.js';
import { REGLAS_FOTO_PERFIL, usuarioDeRuta, type ActorFotoPerfil } from '../domain/reglas-foto-perfil.js';
import { debeMostrarResumen, type ResumenRegulatorio } from '../domain/resumen-regulatorio.js';
import {
  AlmacenFotosPerfil,
  ConfiguracionResumen,
  LecturaServicioConductor,
  LimitadorLecturas,
  RepositorioFotosPerfil,
  ResumenRegulatorioConductor,
} from './puertos.js';

// HU44 · T-15 · RF-05, RF-07 — El cliente ve la foto y el nombre completo de SU conductor asignado.
//  · solo el rol `cliente`, y solo de un servicio SUYO (lo comprueba la lectura); el id del conductor lo deduce el servidor del servicio;
//  · servicio inexistente, ajeno, sin conductor o fuera de los estados con conductor visible → el MISMO 404 (no revela si existe);
//  · la foto es opcional: sin foto, o si falla Storage o la base, el nombre se entrega igual con `fotoUrl: null` (nunca un 503 por la foto);
//  · URL firmada de 120 s; el servidor siempre lee el conductor ACTUAL del servicio (un cambio de conductor nunca muestra la foto del anterior);
//  · conductor anonimizado (HU33): su nombre es «Cuenta eliminada», su foto ya no existe y no se le calcula resumen.
@Injectable()
export class ObtenerConductorAsignadoUseCase {
  private readonly logger = new Logger(ObtenerConductorAsignadoUseCase.name);

  constructor(
    private readonly lectura: LecturaServicioConductor,
    private readonly repositorio: RepositorioFotosPerfil,
    private readonly almacen: AlmacenFotosPerfil,
    private readonly resumen: ResumenRegulatorioConductor,
    private readonly interruptor: ConfiguracionResumen,
    private readonly lecturas: LimitadorLecturas,
  ) {}

  async execute(actor: ActorFotoPerfil, servicioId: string): Promise<ConductorAsignadoVista> {
    if (!actor.userId || actor.rol !== 'cliente') throw new ErrorFotoPerfil('PROHIBIDO');
    const cupo = this.lecturas.intentar(actor.userId);
    if (!cupo.permitido) throw new ErrorFotoPerfil('DEMASIADAS_CONSULTAS', { esperaSegundos: cupo.esperaSegundos });

    const r = await this.lectura.buscar(servicioId, actor.userId);
    if (r.tipo === 'sin_perfil') throw new ErrorFotoPerfil('PROHIBIDO');
    if (r.tipo === 'no_encontrado' || !ESTADOS_CON_CONDUCTOR_VISIBLE.includes(r.estado)) throw new ErrorFotoPerfil('NO_ENCONTRADO');

    const { conductor } = r;
    return {
      conductor: {
        nombre: conductor.nombre ?? '',
        apellido: conductor.apellido ?? '',
        nombreCompleto: nombreCompletoDe(conductor.nombre, conductor.apellido),
        fotoUrl: await this.fotoDe(conductor.userId),
      },
      resumenRegulatorio: await this.resumenDe(conductor),
    };
  }

  // El resumen sale solo con el interruptor encendido (D-13), conductor `verificado` y cuenta no eliminada. Es accesorio: si falla, se entrega
  // sin resumen (nunca un error por esto).
  private async resumenDe(conductor: Parameters<typeof debeMostrarResumen>[1]): Promise<ResumenRegulatorio | null> {
    if (!debeMostrarResumen(this.interruptor.activo(), conductor)) return null;
    try {
      // null = la verificación no está completa: sin resumen.
      return (await this.resumen.obtener(conductor)) ?? null;
    } catch {
      this.logger.warn('No se pudo obtener el resumen de verificación del conductor; se entrega sin resumen');
      return null;
    }
  }

  private async fotoDe(userId: string | null): Promise<string | null> {
    if (!userId) return null;
    try {
      const fila = await this.repositorio.obtener(userId);
      // Defensa: la ruta debe ser de ESE conductor (el CHECK de la base ya lo exige).
      if (!fila || usuarioDeRuta(fila.ruta) !== userId.toLowerCase()) return null;
      return await this.almacen.firmar(fila.ruta, REGLAS_FOTO_PERFIL.segundosUrlTercero);
    } catch {
      this.logger.warn('No se pudo obtener la foto del conductor asignado; se entrega solo el nombre');
      return null;
    }
  }
}
