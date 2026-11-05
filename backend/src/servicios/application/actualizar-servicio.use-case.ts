import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { evaluarEdicion, limiteEdicion, MSG_NO_EDITABLE } from '../domain/reglas-acciones.js';
import { esHoraRecogidaValida } from '../domain/reglas-solicitud.js';
import { Reloj } from '../domain/reloj.js';
import type { CambiosServicio, ServicioDetalle } from '../domain/servicio.js';
import { ServiciosRepositorio } from '../domain/servicios.repositorio.js';
import { conAcciones, MSG_NO_ENCONTRADO, MSG_SIN_CAMBIOS } from './acciones-servicio.js';

const MSG_IDENTIDAD = 'Verifica tu identidad para solicitar un servicio';
const MSG_HORA = 'La hora elegida ya no está disponible. Elige otra';

// HU06 (ampliación) — Edita dirección, fecha y hora o indicaciones de un servicio. Solo en «solicitado» y con
// 2 h o más hasta la recogida ACTUAL (así no se elude la regla de cancelación moviendo la hora). Exige la
// identidad verificada, como al crear. Privacidad: nada de lo escrito va a los registros.
@Injectable()
export class ActualizarServicioUseCase {
  constructor(
    private readonly repositorio: ServiciosRepositorio,
    private readonly reloj: Reloj,
  ) {}

  async execute(userId: string, id: string, cambios: CambiosServicio): Promise<ServicioDetalle> {
    if (Object.values(cambios).every((valor) => valor === undefined)) throw new BadRequestException(MSG_SIN_CAMBIOS);

    // 1. Cliente de la sesión con la identidad verificada.
    const cliente = await this.repositorio.buscarClientePorUsuario(userId);
    if (!cliente || !cliente.identidadVerificada) throw new ForbiddenException(MSG_IDENTIDAD);

    // 2. El servicio es del cliente (uno ajeno y uno inexistente dan el mismo 404).
    const servicio = await this.repositorio.buscarDetalle(id, cliente.id);
    if (!servicio) throw new NotFoundException(MSG_NO_ENCONTRADO);

    // 3. ¿Se puede editar? (estado y plazo, con el reloj del servidor).
    const ahora = this.reloj.ahora();
    if (!evaluarEdicion(servicio, ahora).permitido) throw new ConflictException(MSG_NO_EDITABLE);

    // 4. La hora nueva cumple las mismas reglas que al crear.
    if (cambios.fechaHoraRecogida !== undefined && !esHoraRecogidaValida(new Date(cambios.fechaHoraRecogida), ahora)) {
      throw new BadRequestException(MSG_HORA);
    }

    // 5. UPDATE atómico: el estado y el plazo se vuelven a comprobar en el WHERE. Cero filas = cambió
    //    algo entre la lectura y la escritura.
    const actualizado = await this.repositorio.actualizar({
      id,
      clienteId: cliente.id,
      limiteEdicion: limiteEdicion(ahora),
      cambios: {
        ...cambios,
        // Indicaciones vacías = borrarlas.
        ...(cambios.indicacionesAcceso !== undefined && { indicacionesAcceso: cambios.indicacionesAcceso || null }),
        ...(cambios.notas !== undefined && { notas: cambios.notas || null }),
      },
    });
    if (!actualizado) throw new ConflictException(MSG_NO_EDITABLE);

    return conAcciones(actualizado, ahora);
  }
}
