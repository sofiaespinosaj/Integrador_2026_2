import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  DatosTarjetaPropiedad,
  ResultadoOCRTarjeta,
} from '../domain/tarjeta-propiedad.entity.js';
import { TarjetaOCRGateway } from '../domain/vehiculos.gateway.js';

/** Forma de la respuesta del microservicio Python (snake_case) */
interface PythonTarjetaResponse {
  success: boolean;
  message: string;
  datos: {
    placa?: string | null;
    numero_motor?: string | null;
    chasis?: string | null;
    vin?: string | null;
    licencia_transito?: string | null;
    cedula_propietario?: string | null;
    marca?: string | null;
    linea?: string | null;
    modelo?: number | null;
    cilindraje?: string | null;
    color?: string | null;
    clase_vehiculo?: string | null;
    tipo_carroceria?: string | null;
    combustible?: string | null;
    servicio?: string | null;
    capacidad_pasajeros?: number | null;
    capacidad_carga?: string | null;
    numero_ejes?: number | null;
    propietario_nombres?: string | null;
    fecha_expedicion?: string | null;
    fecha_matricula?: string | null;
    autoridad_transito?: string | null;
    declaracion_importacion?: string | null;
    limitacion_propiedad?: string | null;
    puertas?: number | null;
    potencia_hp?: string | null;
    restricciones?: string | null;
    confianza_general?: number | null;
  } | null;
  raw_text?: string[];
  alertas?: string[];
}

@Injectable()
export class HttpTarjetaOCRGateway implements TarjetaOCRGateway {
  private readonly logger = new Logger(HttpTarjetaOCRGateway.name);
  private readonly ocrServiceUrl: string;

  constructor(configService: ConfigService) {
    this.ocrServiceUrl = configService
      .get<string>('OCR_SERVICE_URL', 'http://localhost:8000')
      .replace(/\/+$/, '');
  }

  async extraerDesdeTarjeta(
    fileBuffer: Buffer,
    filename: string,
    mimetype: string,
    lado?: string,
  ): Promise<ResultadoOCRTarjeta> {
    const targetUrl = `${this.ocrServiceUrl}/api/v1/extract-tarjeta`;

    try {
      const formData = new FormData();
      const blob = new Blob([new Uint8Array(fileBuffer)], { type: mimetype });
      formData.append('file', blob, filename);
      if (lado) {
        formData.append('lado', lado);
      }

      const response = await fetch(targetUrl, { method: 'POST', body: formData });

      if (!response.ok) {
        this.logger.error(
          `Error desde el microservicio OCR Tarjeta (${response.status})`,
        );
        throw new BadGatewayException(
          'El microservicio de OCR devolvió un error al procesar la tarjeta.',
        );
      }

      const result = (await response.json()) as PythonTarjetaResponse;

      let datos: DatosTarjetaPropiedad | null = null;
      if (result.datos) {
        const d = result.datos;
        datos = {
          placa:                   d.placa ?? null,
          numeroMotor:             d.numero_motor ?? null,
          chasis:                  d.chasis ?? null,
          vin:                     d.vin ?? null,
          licenciaTransito:        d.licencia_transito ?? null,
          cedulaPropietario:       d.cedula_propietario ?? null,
          marca:                   d.marca ?? null,
          linea:                   d.linea ?? null,
          modelo:                  d.modelo ?? null,
          cilindraje:              d.cilindraje ?? null,
          color:                   d.color ?? null,
          claseVehiculo:           d.clase_vehiculo ?? null,
          tipoCarroceria:          d.tipo_carroceria ?? null,
          combustible:             d.combustible ?? null,
          servicio:                d.servicio ?? null,
          capacidadPasajeros:      d.capacidad_pasajeros ?? null,
          capacidadCarga:          d.capacidad_carga ?? null,
          numeroEjes:              d.numero_ejes ?? null,
          propietarioNombres:      d.propietario_nombres ?? null,
          fechaExpedicion:         d.fecha_expedicion ?? null,
          fechaMatricula:          d.fecha_matricula ?? null,
          autoridadTransito:       d.autoridad_transito ?? null,
          declaracionImportacion:  d.declaracion_importacion ?? null,
          limitacionPropiedad:     d.limitacion_propiedad ?? d.restricciones ?? null,
          puertas:                 d.puertas ?? null,
          potenciaHp:              d.potencia_hp ?? null,
          restricciones:           d.limitacion_propiedad ?? d.restricciones ?? null,
          confianzaGeneral:        d.confianza_general ?? null,
        };
        this.logger.log(
          `OCR Tarjeta completado: placa=${datos.placa ?? 'N/A'}, confianza=${datos.confianzaGeneral ?? 'sin dato'}`,
        );
      }

      return {
        success: result.success,
        message: result.message,
        datos,
        rawText: result.raw_text,
        alertas: result.alertas,
      };
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      this.logger.error(
        `Fallo al contactar el microservicio OCR (${targetUrl}): ${(error as Error).message}`,
      );
      throw new BadGatewayException(
        'No se pudo conectar con el microservicio de OCR. Verifique que esté en ejecución.',
      );
    }
  }
}
