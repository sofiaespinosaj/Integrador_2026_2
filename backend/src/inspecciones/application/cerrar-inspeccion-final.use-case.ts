import { Logger } from '@nestjs/common';
import { OBLIGATORIOS_FINAL, OPCIONALES_FINAL } from '../domain/angulos-exigidos.js';
import { LIMITES_EXCEPCIONES } from '../domain/excepciones.js';
import { VERSION_PLANTILLA } from '../domain/plantilla-angulos.js';
import { puedeCapturar } from '../domain/reglas-captura.js';
import { CONTEXTO_INSPECCION } from '../domain/tipo-inspeccion.js';
import { cargarServicioAutorizado, exigir, type Actor } from './acceso.js';
import { cargarVistaFinal } from './cargar-vista-final.js';
import { ErrorInspeccion } from './errores-inspeccion.js';
import { InspeccionesRepositorio } from './inspecciones.repositorio.js';

// HU18 · RH18-31 a RH18-37, RH18-44, RH18-49 — Cierra la inspección FINAL: cada ángulo exigido con una toma CONFIRMADA o una excepción
// activa, dentro del tope de excepciones efectivas. No hay IA ni aprobación de nadie (D2, D6): el conductor cierra con sus excepciones.
//  · idempotente: cerrar lo ya cerrado responde 200 (repetida) aunque el servicio ya haya avanzado de estado;
//  · quién cierra sale del TOKEN, y la hora y la versión de la plantilla las fija la base (hu18_cerrar_inspeccion_final);
//  · la respuesta temprana lista lo que falta o el tope; la función de la base lo vuelve a comprobar con la inspección bloqueada (carrera);
//  · al cerrar se registra UN log con el código del evento y el número de excepciones (sin rutas, URLs ni datos personales, RH18-37).
// Cerrar la final NO entrega el vehículo: eso lo decide la transición a `vehiculo_entregado` (candado ES425, T24/T25).
// No es @Injectable porque recibe un logger con valor por defecto: el módulo lo construye con una fábrica (como SubirTomaUseCase).
export interface ResultadoCerrarFinal {
  cerrada: true;
  repetida: boolean;
  excepciones: number;
}

export class CerrarInspeccionFinalUseCase {
  constructor(
    private readonly repositorio: InspeccionesRepositorio,
    private readonly logger: Pick<Logger, 'log'> = new Logger(CerrarInspeccionFinalUseCase.name),
  ) {}

  async execute(actor: Actor, servicioId: string): Promise<ResultadoCerrarFinal> {
    const servicio = await cargarServicioAutorizado(this.repositorio, actor, servicioId, true);
    const inspeccion = await this.repositorio.obtenerInspeccion(servicioId, 'final');

    if (inspeccion?.estado === 'cerrada') {
      const activas = (await this.repositorio.listarExcepciones(inspeccion.id)).filter((e) => e.estado === 'activa').length;
      return { cerrada: true, repetida: true, excepciones: activas };
    }
    exigir(puedeCapturar(servicio.estado, inspeccion?.estado ?? null, CONTEXTO_INSPECCION.final.estadoServicioCaptura), 'final');
    if (!inspeccion) throw new ErrorInspeccion('FALTAN_ANGULOS', { faltan: [...OBLIGATORIOS_FINAL] });

    const vista = await cargarVistaFinal(this.repositorio, servicioId, inspeccion);
    if (vista.faltan.length > 0) throw new ErrorInspeccion('FALTAN_ANGULOS', { faltan: vista.faltan });
    if (vista.excepcionesActivas > LIMITES_EXCEPCIONES.maxActivas) throw new ErrorInspeccion('TOPE_EXCEPCIONES', { max: LIMITES_EXCEPCIONES.maxActivas });

    const resultado = await this.repositorio.cerrarInspeccionFinal({
      inspeccionId: inspeccion.id,
      actorUserId: actor.userId,
      obligatorios: OBLIGATORIOS_FINAL,
      opcionales: OPCIONALES_FINAL,
      version: VERSION_PLANTILLA,
      maxActivas: LIMITES_EXCEPCIONES.maxActivas,
    });
    if (!resultado.cerrada) throw new ErrorInspeccion('FALTAN_ANGULOS', { faltan: resultado.faltan });

    if (!resultado.repetida) this.logger.log(`INSPECCION_FINAL_CERRADA inspeccion=${inspeccion.id} excepciones=${resultado.excepciones}`);
    return { cerrada: true, repetida: resultado.repetida, excepciones: resultado.excepciones };
  }
}
