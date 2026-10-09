import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  RuntGateway,
  type EncolarRuntResult,
  type RuntJobStatusResult,
} from '../domain/vehiculos.gateway.js';

@Injectable()
export class HttpRuntGateway implements RuntGateway {
  private readonly logger = new Logger(HttpRuntGateway.name);
  private readonly runtServiceUrl: string;
  private readonly runtApiKey: string;

  constructor(configService: ConfigService) {
    this.runtServiceUrl = configService
      .get<string>('RUNT_SERVICE_URL', 'http://localhost:8001')
      .replace(/\/+$/, '');
    this.runtApiKey = configService.get<string>(
      'RUNT_SERVICE_API_KEY',
      'lavacarti-internal-secret-key-2026',
    );
  }

  async consultarVehiculo(placa: string, cedula: string): Promise<EncolarRuntResult> {
    const targetUrl = `${this.runtServiceUrl}/runt/consultar`;
    this.logger.log(`Encolando consulta en microservicio RUNT (${targetUrl}) para Placa=${placa}, Cédula=${cedula}...`);

    try {
      const response = await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': this.runtApiKey,
        },
        body: JSON.stringify({ placa, cedula }),
      });

      if (!response.ok) {
        const errText = await response.text();
        this.logger.error(`Error al encolar consulta RUNT (${response.status}): ${errText}`);
        throw new BadGatewayException(`El microservicio RUNT rechazó la solicitud (${response.status}).`);
      }

      const data = await response.json();
      this.logger.log(`Consulta RUNT encolada con éxito: jobId=${data.job_id}, estado=${data.estado}`);
      return {
        jobId: data.job_id,
        estado: data.estado,
        mensaje: data.mensaje,
      };
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      this.logger.error(`Fallo al contactar el microservicio RUNT (${targetUrl}): ${(error as Error).message}`);
      throw new BadGatewayException('No se pudo conectar con el microservicio RUNT.');
    }
  }

  async consultarEstado(jobId: string): Promise<RuntJobStatusResult> {
    const targetUrl = `${this.runtServiceUrl}/runt/status/${jobId}`;

    try {
      const response = await fetch(targetUrl, {
        headers: {
          'X-API-Key': this.runtApiKey,
        },
      });
      if (!response.ok) {
        throw new BadGatewayException(`El microservicio RUNT respondió con error ${response.status}`);
      }

      const data = await response.json();
      return {
        jobId: data.job_id,
        estado: data.estado,
        placa: data.placa,
        cedula: data.cedula,
        resultado: data.resultado,
        error: data.error,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
      };
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      this.logger.error(`Fallo al consultar estado RUNT (${targetUrl}): ${(error as Error).message}`);
      throw new BadGatewayException('No se pudo consultar el estado del trabajo en el RUNT.');
    }
  }

  async cancelarVehiculo(jobId: string): Promise<boolean> {
    const targetUrl = `${this.runtServiceUrl}/runt/cancel/${jobId}`;

    try {
      const response = await fetch(targetUrl, { method: 'POST' });
      if (!response.ok) {
        return false;
      }
      const data = await response.json();
      return Boolean(data.cancelado);
    } catch (error) {
      this.logger.warn(`No se pudo cancelar el trabajo RUNT ${jobId}: ${(error as Error).message}`);
      return false;
    }
  }
}
