import { ConflictException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseEvidenciasLavadoRepositorio } from './supabase-evidencias-lavado.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

describe('SupabaseEvidenciasLavadoRepositorio', () => {
  let mockFrom: ReturnType<typeof vi.fn>;
  let mockStorageFrom: ReturnType<typeof vi.fn>;
  let mockCreateSignedUrl: ReturnType<typeof vi.fn>;
  let repo: SupabaseEvidenciasLavadoRepositorio;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom = vi.fn();
    mockCreateSignedUrl = vi.fn().mockResolvedValue({
      data: { signedUrl: 'https://test.supabase.co/storage/v1/object/sign/evidencias_lavado/signed-foto.jpg?token=abc' },
      error: null,
    });
    mockStorageFrom = vi.fn().mockReturnValue({
      createSignedUrl: mockCreateSignedUrl,
    });
    vi.mocked(createClient).mockReturnValue({
      from: mockFrom,
      storage: { from: mockStorageFrom },
    } as never);
    const config = {
      getOrThrow: vi.fn((key: string) => (key === 'SUPABASE_URL' ? 'https://test.supabase.co' : 'key-123')),
    } as unknown as ConfigService;
    repo = new SupabaseEvidenciasLavadoRepositorio(config);
  });

  describe('guardarVarias y guardarUna', () => {
    it('retorna array vacío si no se pasan evidencias a guardarVarias', async () => {
      const res = await repo.guardarVarias([]);
      expect(res).toEqual([]);
      expect(mockFrom).not.toHaveBeenCalled();
    });

    it('inserta y mapea evidencias correctamente en guardarVarias', async () => {
      const mockSelect = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'evi-1',
            servicio_id: 'srv-1',
            tipo: 'foto',
            archivo_url: 'https://storage.supabase.co/foto1.jpg',
            nota: 'Foto frontal',
            subido_por: 'user-1',
            publicado: true,
            created_at: '2026-10-17T18:00:00Z',
          },
        ],
        error: null,
      });
      const mockInsert = vi.fn().mockReturnValue({ select: mockSelect });
      mockFrom.mockReturnValue({ insert: mockInsert });

      const res = await repo.guardarVarias([
        {
          servicioId: 'srv-1',
          tipo: 'foto',
          archivoPath: 'https://storage.supabase.co/foto1.jpg',
          nota: 'Foto frontal',
          subidoPor: 'user-1',
        },
      ]);

      expect(mockFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(mockInsert).toHaveBeenCalledWith([
        {
          servicio_id: 'srv-1',
          tipo: 'foto',
          archivo_url: 'https://storage.supabase.co/foto1.jpg',
          nota: 'Foto frontal',
          subido_por: 'user-1',
          publicado: true,
        },
      ]);
      expect(res).toHaveLength(1);
      expect(res[0]).toEqual({
        id: 'evi-1',
        servicioId: 'srv-1',
        tipo: 'foto',
        archivoPath: 'https://storage.supabase.co/foto1.jpg',
        urlFirmada: 'https://storage.supabase.co/foto1.jpg',
        nota: 'Foto frontal',
        subidoPor: 'user-1',
        publicado: true,
        creadoAt: '2026-10-17T18:00:00Z',
      });
    });

    it('guardarUna inserta una única evidencia y la devuelve mapeada', async () => {
      const mockSelect = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'evi-99',
            servicio_id: 'srv-1',
            tipo: 'video',
            archivo_url: 'https://storage.supabase.co/video.mp4',
            nota: null,
            subido_por: 'user-1',
            publicado: true,
            created_at: '2026-10-17T18:00:00Z',
          },
        ],
        error: null,
      });
      mockFrom.mockReturnValue({ insert: vi.fn().mockReturnValue({ select: mockSelect }) });

      const res = await repo.guardarUna({
        servicioId: 'srv-1',
        tipo: 'video',
        archivoPath: 'https://storage.supabase.co/video.mp4',
        subidoPor: 'user-1',
      });

      expect(res.id).toBe('evi-99');
      expect(res.tipo).toBe('video');
      expect(res.archivoPath).toBe('https://storage.supabase.co/video.mp4');
    });

    it('lanza ConflictException si la base de datos responde con código 23505 (violación de unicidad en archivo_url)', async () => {
      const mockSelect = vi.fn().mockResolvedValue({
        data: null,
        error: { code: '23505', message: 'duplicate key value violates unique constraint "evidencias_lavado_archivo_url_uq"' },
      });
      mockFrom.mockReturnValue({ insert: vi.fn().mockReturnValue({ select: mockSelect }) });

      await expect(
        repo.guardarUna({
          servicioId: 'srv-1',
          tipo: 'foto',
          archivoPath: 'servicios/srv-1/dup.jpg',
          subidoPor: 'user-1',
        }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('listarPorServicio', () => {
    it('consulta y mapea evidencias generando URLs firmadas temporales (1 hora)', async () => {
      const mockOrder = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'evi-1',
            servicio_id: 'srv-1',
            tipo: 'foto',
            archivo_url: 'servicios/srv-1/12345.jpg',
            nota: 'Foto en bahía',
            subido_por: 'user-1',
            publicado: true,
            created_at: '2026-10-17T18:00:00Z',
          },
        ],
        error: null,
      });
      const mockEq = vi.fn().mockReturnValue({ order: mockOrder });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      mockFrom.mockReturnValue({ select: mockSelect });

      const res = await repo.listarPorServicio('srv-1');

      expect(mockFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(mockEq).toHaveBeenCalledWith('servicio_id', 'srv-1');
      expect(mockOrder).toHaveBeenCalledWith('created_at', { ascending: true });
      expect(mockStorageFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(mockCreateSignedUrl).toHaveBeenCalledWith('servicios/srv-1/12345.jpg', 3600);
      expect(res).toHaveLength(1);
      expect(res[0].urlFirmada).toContain('signed-foto.jpg?token=abc');
      expect(res[0].archivoPath).toBe('servicios/srv-1/12345.jpg');
    });
  });

  describe('contarPorTipo', () => {
    it('cuenta fotos y videos registrados para el servicio', async () => {
      const mockEq = vi.fn().mockResolvedValue({
        data: [{ tipo: 'foto' }, { tipo: 'foto' }, { tipo: 'video' }],
        error: null,
      });
      const mockSelect = vi.fn().mockReturnValue({ eq: mockEq });
      mockFrom.mockReturnValue({ select: mockSelect });

      const conteo = await repo.contarPorTipo('srv-1');

      expect(conteo).toEqual({
        fotos: 2,
        videos: 1,
      });
    });
  });

  describe('verificarConductorAsignado', () => {
    it('retorna asignado: false si el conductor no tiene registro en tabla conductores', async () => {
      const mockEq = vi.fn().mockReturnValue({
        maybeSingle: vi.fn().mockResolvedValue({ data: null, error: null }),
      });
      mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: mockEq }) });

      const res = await repo.verificarConductorAsignado('srv-1', 'user-anon');

      expect(res).toEqual({
        asignado: false,
        conductorId: null,
        estado: null,
      });
    });

    it('retorna asignado: false si el servicio no existe', async () => {
      mockFrom.mockImplementation((tabla: string) => {
        if (tabla === 'conductores') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: () => Promise.resolve({ data: { id: 'cond-1' }, error: null }) }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({ maybeSingle: () => Promise.resolve({ data: null, error: null }) }),
          }),
        };
      });

      const res = await repo.verificarConductorAsignado('srv-inexistente', 'user-1');

      expect(res).toEqual({
        asignado: false,
        conductorId: 'cond-1',
        estado: null,
      });
    });

    it('retorna asignado: false si el servicio está asignado a otro conductor (Anti-IDOR)', async () => {
      mockFrom.mockImplementation((tabla: string) => {
        if (tabla === 'conductores') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: () => Promise.resolve({ data: { id: 'cond-1' }, error: null }) }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { id: 'srv-1', estado: 'lavado_en_proceso', conductor_id: 'otro-cond-2' },
                  error: null,
                }),
            }),
          }),
        };
      });

      const res = await repo.verificarConductorAsignado('srv-1', 'user-1');

      expect(res).toEqual({
        asignado: false,
        conductorId: 'cond-1',
        estado: 'lavado_en_proceso',
      });
    });

    it('retorna asignado: true si el conductor asignado coincide con el token JWT', async () => {
      mockFrom.mockImplementation((tabla: string) => {
        if (tabla === 'conductores') {
          return {
            select: () => ({
              eq: () => ({ maybeSingle: () => Promise.resolve({ data: { id: 'cond-1' }, error: null }) }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: () =>
                Promise.resolve({
                  data: { id: 'srv-1', estado: 'lavado_en_proceso', conductor_id: 'cond-1' },
                  error: null,
                }),
            }),
          }),
        };
      });

      const res = await repo.verificarConductorAsignado('srv-1', 'user-1');

      expect(res).toEqual({
        asignado: true,
        conductorId: 'cond-1',
        estado: 'lavado_en_proceso',
      });
    });
  });
});
