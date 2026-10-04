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

  abstract eliminar(vehiculoId: string, userId: string): Promise<boolean>;
}

export interface EncolarRuntResult {
  jobId: string;
  estado: string;
  mensaje: string;
}

export interface RuntJobStatusResult {
  jobId: string;
  estado: string;
  placa: string;
  cedula: string;
  resultado?: any;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Puerto de salida: interactúa con el microservicio RUNT (Playwright + EasyOCR + Redis).
 */
export abstract class RuntGateway {
  abstract consultarVehiculo(placa: string, cedula: string): Promise<EncolarRuntResult>;
  abstract consultarEstado(jobId: string): Promise<RuntJobStatusResult>;
  abstract cancelarVehiculo(jobId: string): Promise<boolean>;
}

