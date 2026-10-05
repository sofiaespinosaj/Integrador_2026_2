import { Injectable } from '@nestjs/common';
import { ListarVehiculosUseCase } from '../../vehiculos/application/listar-vehiculos.use-case.js';
import type { VehiculoSeleccionable } from '../domain/vehiculo-seleccionable.js';

// Reutiliza el listado de HU03 y deja solo lo necesario para elegir el vehículo:
// el resto de los datos (cédula del propietario, VIN, motor, SOAT…) no sale del backend.
@Injectable()
export class ListarVehiculosSeleccionablesUseCase {
  constructor(private readonly listarVehiculos: ListarVehiculosUseCase) {}

  async execute(userId: string): Promise<VehiculoSeleccionable[]> {
    const vehiculos = await this.listarVehiculos.execute(userId);
    return vehiculos.map(({ id, placa, marca, linea, modelo, color }) => ({
      id,
      placa,
      marca,
      linea,
      modelo,
      color,
    }));
  }
}
