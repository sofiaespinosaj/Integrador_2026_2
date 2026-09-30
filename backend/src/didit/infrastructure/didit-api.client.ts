import { Injectable, InternalServerErrorException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { DiditCreateSessionResponse, DiditSessionDecisionResponse } from '../domain/didit.types.js';

@Injectable()
export class DiditApiClient {
  private readonly logger = new Logger(DiditApiClient.name);
  private readonly apiUrl: string;
  private readonly apiKey: string;
  private readonly workflowId: string;

  constructor(config: ConfigService) {
    this.apiUrl = (config.get<string>('DIDIT_API_URL') || 'https://verification.didit.me').replace(/\/+$/, '');
    this.apiKey = config.get<string>('DIDIT_API_KEY') || '';
    this.workflowId = config.get<string>('DIDIT_WORKFLOW_ID') || '';
  }

  private ensureConfigured(): void {
    if (!this.apiKey || !this.workflowId) {
      this.logger.error('DIDIT_API_KEY o DIDIT_WORKFLOW_ID no están configurados en las variables de entorno.');
      throw new InternalServerErrorException(
        'Configuración de Didit incompleta en el servidor. DIDIT_API_KEY o DIDIT_WORKFLOW_ID faltantes.',
      );
    }
  }

  /**
   * Crea una nueva sesión de verificación en Didit.
   */
  async createSession(userId: string): Promise<DiditCreateSessionResponse> {
    this.ensureConfigured();

    const endpoint = `${this.apiUrl}/v3/session/`;
    this.logger.log(`Creando sesión Didit para usuario ${userId} en ${endpoint}`);

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify({
          workflow_id: this.workflowId,
          vendor_data: userId,
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        this.logger.error(`Error de Didit API al crear sesión (${response.status}): ${errorText}`);
        throw new InternalServerErrorException(`Error de Didit API al crear sesión (${response.status}): ${errorText}`);
      }

      const data = (await response.json()) as DiditCreateSessionResponse;
      return {
        session_id: data.session_id,
        url: data.url || `https://verify.didit.me/u/${this.workflowId}?session_id=${data.session_id}`,
        workflow_id: this.workflowId,
        vendor_data: userId,
      };
    } catch (error) {
      if (error instanceof InternalServerErrorException) {
        throw error;
      }
      this.logger.error(`Falló la conexión con Didit API al crear sesión: ${error}`);
      throw new InternalServerErrorException(`Falló la conexión con la API de Didit al crear sesión.`);
    }
  }

  /**
   * Consulta la decisión y datos extraídos de una sesión en Didit API.
   */
  async getSessionDecision(sessionId: string): Promise<DiditSessionDecisionResponse> {
    this.ensureConfigured();

    const endpoint = `${this.apiUrl}/v3/session/${sessionId}/decision`;
    this.logger.log(`Consultando decisión de sesión Didit ${sessionId} en ${endpoint}`);

    try {
      const response = await fetch(endpoint, {
        method: 'GET',
        headers: {
          'x-api-key': this.apiKey,
          'Content-Type': 'application/json',
        },
      });

      if (!response.ok) {
        const errorBody = await response.text();
        this.logger.error(`Didit API devolvió código ${response.status} para sesión ${sessionId}: ${errorBody}`);
        throw new InternalServerErrorException(
          `Didit API devolvió error (${response.status}) al consultar la sesión ${sessionId}.`,
        );
      }

      const data = (await response.json()) as DiditSessionDecisionResponse;
      this.logger.log(`[DiditApiClient] Respuesta JSON de Didit API (${sessionId}): ${JSON.stringify(data)}`);
      return data;
    } catch (error) {
      if (error instanceof InternalServerErrorException) {
        throw error;
      }
      this.logger.error(`Error al consultar decisión en Didit: ${error}`);
      throw new InternalServerErrorException(
        `Error de conexión al consultar el estado de verificación en Didit API.`,
      );
    }
  }
}
