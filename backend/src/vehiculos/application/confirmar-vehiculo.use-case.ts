import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import type { DatosTarjetaPropiedad } from '../domain/tarjeta-propiedad.entity.js';
import { VehiculosRepositorio } from '../domain/vehiculos.gateway.js';

export interface ConfirmarVehiculoResult {
  id: string;
  mensaje: string;
}

export const CAMPOS_OBLIGATORIOS_TARJETA: { clave: keyof DatosTarjetaPropiedad; etiqueta: string }[] = [
  { clave: 'placa',                  etiqueta: 'Placa' },
  { clave: 'marca',                  etiqueta: 'Marca' },
  { clave: 'linea',                  etiqueta: 'Línea' },
  { clave: 'modelo',                 etiqueta: 'Modelo (Año)' },
  { clave: 'cilindraje',             etiqueta: 'Cilindrada (CC)' },
  { clave: 'color',                  etiqueta: 'Color' },
  { clave: 'servicio',               etiqueta: 'Servicio' },
  { clave: 'claseVehiculo',          etiqueta: 'Clase de Vehículo' },
  { clave: 'tipoCarroceria',         etiqueta: 'Tipo de Carrocería' },
  { clave: 'combustible',            etiqueta: 'Combustible' },
  { clave: 'capacidadPasajeros',     etiqueta: 'Capacidad Pasajeros' },
  { clave: 'licenciaTransito',       etiqueta: 'Licencia de Tránsito' },
  { clave: 'numeroMotor',            etiqueta: 'Número de Motor' },
  { clave: 'vin',                    etiqueta: 'VIN' },
  { clave: 'chasis',                 etiqueta: 'Número de Chasis' },
  { clave: 'propietarioNombres',     etiqueta: 'Propietario' },
  { clave: 'cedulaPropietario',      etiqueta: 'Identificación Propietario' },
  { clave: 'autoridadTransito',      etiqueta: 'Organismo de Tránsito' },
  { clave: 'fechaMatricula',         etiqueta: 'Fecha de Matrícula' },
  { clave: 'fechaExpedicion',        etiqueta: 'Fecha de Expedición' },
  { clave: 'declaracionImportacion', etiqueta: 'Declaración de Importación' },
  { clave: 'limitacionPropiedad',    etiqueta: 'Limitación a la Propiedad' },
  { clave: 'puertas',                etiqueta: 'Puertas' },
  { clave: 'potenciaHp',             etiqueta: 'Potencia HP' },
];

/**
 * Valida que no haya ningún campo no detectado o vacío en la tarjeta de propiedad.
 */
export function validarCamposCompletosTarjeta(datos: DatosTarjetaPropiedad): void {
  const faltantes = CAMPOS_OBLIGATORIOS_TARJETA.filter((campo) => {
    let val = datos[campo.clave];
    if (campo.clave === 'limitacionPropiedad' && (val === null || val === undefined || String(val).trim() === '')) {
      val = datos.restricciones;
    }
    return val === null || val === undefined || String(val).trim() === '';
  }).map((c) => c.etiqueta);

  if (faltantes.length > 0) {
    throw new BadRequestException(
      `No se puede guardar el vehículo con campos no detectados. Todos los campos de la tarjeta deben estar llenos. Faltan: ${faltantes.join(', ')}.`,
    );
  }
}

/**
 * Caso de uso: persiste el vehículo en la BD después de que el usuario
 * confirma los datos extraídos por OCR (solo lectura; sin edición manual).
 *
 * Validaciones de negocio:
 *  - Todos los campos de la tarjeta deben haber sido detectados (sin campos vacíos).
 *  - La placa no puede existir ya en el sistema (unicidad global).
 *  - Los datos se asocian al user_id del token (no del body).
 */
@Injectable()
export class ConfirmarVehiculoUseCase {
  private readonly logger = new Logger(ConfirmarVehiculoUseCase.name);

  constructor(private readonly repositorio: VehiculosRepositorio) {}

  async execute(
    userId: string,
    datos: DatosTarjetaPropiedad,
  ): Promise<ConfirmarVehiculoResult> {
    // 1. Validar que no existan campos no detectados
    validarCamposCompletosTarjeta(datos);

    // 2. Verificar unicidad de placa antes de intentar insertar
    if (datos.placa) {
      const existe = await this.repositorio.existePlaca(datos.placa);
      if (existe) {
        throw new ConflictException(
          `La placa ${datos.placa} ya se encuentra registrada en el sistema.`,
        );
      }
    }

    this.logger.log(
      `Registrando vehículo (placa=${datos.placa}) para el usuario ${userId}`,
    );
    const { id } = await this.repositorio.guardar(userId, datos);

    return {
      id,
      mensaje: 'Vehículo registrado exitosamente.',
    };
  }
}
