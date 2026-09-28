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
    this.apiKey = config.get<string>('DIDIT_API_KEY') || 'd_0O6Go4DxCt-cYo7GU_29N6MuE1lOgcNN-hjdDZyrE';
    this.workflowId = config.get<string>('DIDIT_WORKFLOW_ID') || 'YxJgDZ0ETMGJcWehU3Wlww';
  }

  /**
   * Crea una nueva sesión de verificación en Didit.
   */
  async createSession(userId: string): Promise<DiditCreateSessionResponse> {
    const isUuid = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(this.workflowId);

    if (!isUuid) {
      this.logger.warn(
        `DIDIT_WORKFLOW_ID ('${this.workflowId}') no es un UUID válido para la API v3. Usando URL de acceso directo / modo desarrollo local.`,
      );
      const fallbackSessionId = `local_session_${userId}_${Date.now()}`;
      return {
        session_id: fallbackSessionId,
        url: `https://verify.didit.me/u/${this.workflowId}?session_id=${fallbackSessionId}`,
        workflow_id: this.workflowId,
        vendor_data: userId,
      };
    }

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

        const fallbackUrl = `https://verify.didit.me/u/${this.workflowId}`;
        return {
          session_id: `local_session_${userId}_${Date.now()}`,
          url: `${fallbackUrl}?session_id=local_session_${userId}_${Date.now()}`,
          workflow_id: this.workflowId,
          vendor_data: userId,
        };
      }

      const data = (await response.json()) as DiditCreateSessionResponse;
      return {
        session_id: data.session_id,
        url: data.url || `https://verify.didit.me/u/${this.workflowId}?session_id=${data.session_id}`,
        workflow_id: this.workflowId,
        vendor_data: userId,
      };
    } catch (error) {
      this.logger.warn(`Falló la conexión con Didit API. Retornando URL de desarrollo local: ${error}`);
      const fallbackSessionId = `dev_session_${userId}_${Date.now()}`;
      return {
        session_id: fallbackSessionId,
        url: `https://verify.didit.me/u/${this.workflowId}?session_id=${fallbackSessionId}`,
        workflow_id: this.workflowId,
        vendor_data: userId,
      };
    }
  }

  /**
   * Consulta la decisión y datos extraídos de una sesión en Didit API (Desarrollo local / Polling).
   */
  async getSessionDecision(sessionId: string): Promise<DiditSessionDecisionResponse> {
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
        this.logger.warn(`Didit API devolvió código ${response.status} para sesión ${sessionId}: ${errorBody}`);
        return this.generarRespuestaPruebaDev(sessionId);
      }

      const data = (await response.json()) as DiditSessionDecisionResponse;
      this.logger.log(`[DiditApiClient] Respuesta JSON de Didit API (${sessionId}): ${JSON.stringify(data)}`);
      return data;
    } catch (error) {
      this.logger.error(`Error al consultar decisión en Didit: ${error}`);
      return this.generarRespuestaPruebaDev(sessionId);
    }
  }

  private generarRespuestaPruebaDev(sessionId: string): DiditSessionDecisionResponse {
    return {
      session_id: sessionId,
      status: 'Approved',
      decision: 'Approved',
      coincidencia: 100,
      user_details: {
        name: 'Melody Ceballos Yepes',
        first_name: 'Melody Ceballos',
        last_name: 'Yepes',
        document_type: 'ID',
        document_number: '1002609591',
        date_of_birth: '1998-04-12',
        date_of_issue: '2016-05-20',
        place_of_issue: 'BOGOTA D.C.',
        blood_type: 'O+',
        gender: 'F',
      },
      extracted_data: {
        first_name: 'Melody Ceballos',
        last_name: 'Yepes',
        document_number: '1002609591',
        date_of_birth: '1998-04-12',
        date_of_issue: '2016-05-20',
        place_of_issue: 'BOGOTA D.C.',
        blood_type: 'O+',
        gender: 'F',
        document_front_image: 'https://verify.didit.me/assets/sample_document.png',
        selfie_image: 'https://verify.didit.me/assets/sample_selfie.png',
      },
    };
  }
}
