import type { DatosTarjetaPropiedad, ResultadoOCRTarjeta, VehiculoRegistrado } from './tarjeta-propiedad.entity.js';

/**
 * Puerto de salida: extrae datos de la Tarjeta de Propiedad
 * enviando la imagen al microservicio de OCR en Python.
 */
export abstract class TarjetaOCRGateway {
  abstract extraerDesdeTarjeta(
    fileBuffer: Buffer,
    filename: string,
    mimetype: string,
    lado?: string,
  ): Promise<ResultadoOCRTarjeta>;
}

/**
 * Puerto de salida: persiste y consulta los datos del vehículo en Supabase.
 */
export abstract class VehiculosRepositorio {
  abstract guardar(
    userId: string,
    datos: DatosTarjetaPropiedad,
  ): Promise<{ id: string }>;

  abstract existePlaca(placa: string): Promise<boolean>;

  abstract listarPorUsuario(userId: string): Promise<VehiculoRegistrado[]>;

  abstract actualizar(
    vehiculoId: string,
    userId: string,
    datos: DatosTarjetaPropiedad,
  ): Promise<{ id: string }>;
}

