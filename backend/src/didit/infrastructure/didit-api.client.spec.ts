import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { DiditApiClient } from './didit-api.client.js';
import type { ConfigService } from '@nestjs/config';
import { InternalServerErrorException } from '@nestjs/common';

describe('DiditApiClient', () => {
  let mockConfigService: Partial<ConfigService>;
  const globalFetch = global.fetch;

  beforeEach(() => {
    mockConfigService = {
      get: vi.fn((key: string) => {
        if (key === 'DIDIT_API_URL') return 'https://verification.didit.me';
        if (key === 'DIDIT_API_KEY') return 'test_api_key';
        if (key === 'DIDIT_WORKFLOW_ID') return '6312600d-9d04-4cc1-8971-67a15375a5c3';
        if (key === 'DIDIT_LICENSE_WORKFLOW_ID') return 'test-license-workflow-id';
        return '';
      }),
    };
  });

  afterEach(() => {
    global.fetch = globalFetch;
    vi.restoreAllMocks();
  });

  it('debe lanzar InternalServerErrorException si faltan las variables de entorno', async () => {
    const emptyConfig: Partial<ConfigService> = {
      get: vi.fn(() => ''),
    };
    const client = new DiditApiClient(emptyConfig as ConfigService);

    await expect(client.createSession('user_1')).rejects.toThrow(InternalServerErrorException);
    await expect(client.getSessionDecision('sess_1')).rejects.toThrow(InternalServerErrorException);
  });

  it('debe crear una sesión exitosamente cuando Didit API responde 200 OK', async () => {
    const client = new DiditApiClient(mockConfigService as ConfigService);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        session_id: 'sess_abc',
        url: 'https://verify.didit.me/u/6312600d-9d04-4cc1-8971-67a15375a5c3?session_id=sess_abc',
      }),
    } as any);

    const result = await client.createSession('usr_100');
    expect(result.session_id).toBe('sess_abc');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://verification.didit.me/v3/session/',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-api-key': 'test_api_key',
        }),
      }),
    );
  });

  it('debe crear una sesión de licencia exitosamente cuando Didit API responde 200 OK', async () => {
    const client = new DiditApiClient(mockConfigService as ConfigService);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        session_id: 'sess_lic_123',
        url: 'https://verify.didit.me/u/test-license-workflow-id?session_id=sess_lic_123',
      }),
    } as any);

    const result = await client.createLicenseSession('usr_conductor_1');
    expect(result.session_id).toBe('sess_lic_123');
    expect(result.workflow_id).toBe('test-license-workflow-id');
    expect(global.fetch).toHaveBeenCalledWith(
      'https://verification.didit.me/v3/session/',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-api-key': 'test_api_key',
        }),
        body: JSON.stringify({
          workflow_id: 'test-license-workflow-id',
          vendor_data: 'usr_conductor_1',
        }),
      }),
    );
  });

  it('debe lanzar excepción al crear sesión si la API de Didit o la red fallan', async () => {
    const client = new DiditApiClient(mockConfigService as ConfigService);
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('Internal Didit Error'),
    } as any);

    await expect(client.createSession('usr_100')).rejects.toThrow(InternalServerErrorException);
  });

  it('debe lanzar excepción al consultar la decisión si Didit falla o hay error de red (SIN aprobación falsa)', async () => {
    const client = new DiditApiClient(mockConfigService as ConfigService);

    // Caso 1: Error 500 de la API
    global.fetch = vi.fn().mockResolvedValueOnce({
      ok: false,
      status: 500,
      text: vi.fn().mockResolvedValue('Server Error'),
    } as any);

    await expect(client.getSessionDecision('sess_error')).rejects.toThrow(InternalServerErrorException);

    // Caso 2: Error de red/conexión (fetch rechaza la promesa)
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('Network failure'));

    await expect(client.getSessionDecision('sess_network_error')).rejects.toThrow(InternalServerErrorException);
  });

  it('debe retornar la decisión real dada por Didit API cuando la respuesta es exitosa', async () => {
    const client = new DiditApiClient(mockConfigService as ConfigService);
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({
        session_id: 'sess_ok',
        status: 'Approved',
        decision: 'Approved',
        extracted_data: {
          first_name: 'JUAN',
          last_name: 'PEREZ',
          document_number: '1098765432',
        },
      }),
    } as any);

    const res = await client.getSessionDecision('sess_ok');
    expect(res.decision).toBe('Approved');
    expect(res.extracted_data?.document_number).toBe('1098765432');
  });

  describe('deleteSession (retención, RF-20)', () => {
    it('llama a DELETE /v3/session/{id}/delete/ con la API key', async () => {
      const client = new DiditApiClient(mockConfigService as ConfigService);
      global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 200 } as any);
      await expect(client.deleteSession('sess_1')).resolves.toBeUndefined();
      expect(global.fetch).toHaveBeenCalledWith('https://verification.didit.me/v3/session/sess_1/delete/', {
        method: 'DELETE',
        headers: { 'x-api-key': 'test_api_key' },
      });
    });

    it('404 cuenta como borrada (la sesión ya no existe)', async () => {
      const client = new DiditApiClient(mockConfigService as ConfigService);
      global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 404 } as any);
      await expect(client.deleteSession('sess_1')).resolves.toBeUndefined();
    });

    it('otro error de Didit se lanza con el código HTTP', async () => {
      const client = new DiditApiClient(mockConfigService as ConfigService);
      global.fetch = vi.fn().mockResolvedValue({ ok: false, status: 500 } as any);
      await expect(client.deleteSession('sess_1')).rejects.toThrow('HTTP 500');
    });

    it('sin conexión se lanza un error corto', async () => {
      const client = new DiditApiClient(mockConfigService as ConfigService);
      global.fetch = vi.fn().mockRejectedValue(new Error('ECONNRESET'));
      await expect(client.deleteSession('sess_1')).rejects.toThrow('sin conexión con Didit');
    });
  });
});
