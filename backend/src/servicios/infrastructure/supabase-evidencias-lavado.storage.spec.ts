import { InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient } from '@supabase/supabase-js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SupabaseEvidenciasLavadoRepositorio } from './supabase-evidencias-lavado.repositorio.js';

vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn() }));

// HU16 · FASE 1 (rojo): el repositorio usa el Service Role para confirmar el objeto físico y limpiarlo.
describe('SupabaseEvidenciasLavadoRepositorio · Storage y contrato de lectura', () => {
  let mockFrom: ReturnType<typeof vi.fn>;
  let mockList: ReturnType<typeof vi.fn>;
  let mockRemove: ReturnType<typeof vi.fn>;
  let mockStorageFrom: ReturnType<typeof vi.fn>;
  let repo: SupabaseEvidenciasLavadoRepositorio;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFrom = vi.fn();
    mockList = vi.fn();
    mockRemove = vi.fn().mockResolvedValue({ data: [], error: null });
    mockStorageFrom = vi.fn().mockReturnValue({
      list: mockList,
      remove: mockRemove,
      createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://firmada.test/x?token=1' }, error: null }),
    });
    vi.mocked(createClient).mockReturnValue({ from: mockFrom, storage: { from: mockStorageFrom } } as never);
    const config = {
      getOrThrow: vi.fn((k: string) => (k === 'SUPABASE_URL' ? 'https://test.supabase.co' : 'service-key')),
    } as unknown as ConfigService;
    repo = new SupabaseEvidenciasLavadoRepositorio(config);
  });

  describe('verificarObjetoEnStorage', () => {
    it('devuelve existencia, tamaño y MIME del objeto leyendo el bucket evidencias_lavado', async () => {
      mockList.mockResolvedValue({
        data: [{ name: 'a.jpg', metadata: { size: 2048, mimetype: 'image/jpeg' } }],
        error: null,
      });
      const res = await repo.verificarObjetoEnStorage('servicios/srv-1/a.jpg');
      expect(mockStorageFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(mockList).toHaveBeenCalledWith('servicios/srv-1', { search: 'a.jpg', limit: 100 });
      expect(res).toEqual({ existe: true, tamano: 2048, mime: 'image/jpeg' });
    });

    it('devuelve existe:false si el archivo no está en la carpeta', async () => {
      mockList.mockResolvedValue({ data: [{ name: 'otro.jpg', metadata: { size: 1, mimetype: 'image/jpeg' } }], error: null });
      expect(await repo.verificarObjetoEnStorage('servicios/srv-1/a.jpg')).toEqual({ existe: false });
    });

    it('no coincide por prefijo de búsqueda: a.jpg no confirma a.jpg.exe', async () => {
      mockList.mockResolvedValue({ data: [{ name: 'a.jpg.exe', metadata: { size: 1, mimetype: 'image/jpeg' } }], error: null });
      expect(await repo.verificarObjetoEnStorage('servicios/srv-1/a.jpg')).toEqual({ existe: false });
    });

    it('lanza error de servidor si Storage falla (no asume que existe)', async () => {
      mockList.mockResolvedValue({ data: null, error: { message: 'boom' } });
      await expect(repo.verificarObjetoEnStorage('servicios/srv-1/a.jpg')).rejects.toBeInstanceOf(InternalServerErrorException);
    });

    it.each(['https://evil.com/x.jpg', 'servicios/OTRO/../x.jpg', 'servicios//x.jpg'])(
      'rechaza %s sin consultar Storage',
      async (ruta) => {
        expect(await repo.verificarObjetoEnStorage(ruta)).toEqual({ existe: false });
        expect(mockList).not.toHaveBeenCalled();
      },
    );
  });

  describe('eliminarObjetoStorage', () => {
    it('borra el objeto del bucket con el Service Role', async () => {
      await repo.eliminarObjetoStorage('servicios/srv-1/a.jpg');
      expect(mockStorageFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(mockRemove).toHaveBeenCalledWith(['servicios/srv-1/a.jpg']);
    });

    it('lanza error si Storage no pudo borrar', async () => {
      mockRemove.mockResolvedValue({ data: null, error: { message: 'boom' } });
      await expect(repo.eliminarObjetoStorage('servicios/srv-1/a.jpg')).rejects.toBeInstanceOf(InternalServerErrorException);
    });

    it('se niega a borrar rutas sospechosas', async () => {
      await expect(repo.eliminarObjetoStorage('servicios/OTRO/../x.jpg')).rejects.toBeInstanceOf(InternalServerErrorException);
      expect(mockRemove).not.toHaveBeenCalled();
    });
  });

  describe('existeRutaRegistrada', () => {
    const cadena = (data: unknown[]) => {
      const limit = vi.fn().mockResolvedValue({ data, error: null });
      const eq = vi.fn().mockReturnValue({ limit });
      mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue({ eq }) });
      return { eq, limit };
    };

    it('devuelve true si ya hay una fila con esa ruta', async () => {
      const { eq } = cadena([{ id: 'ev-1' }]);
      expect(await repo.existeRutaRegistrada('servicios/srv-1/a.jpg')).toBe(true);
      expect(mockFrom).toHaveBeenCalledWith('evidencias_lavado');
      expect(eq).toHaveBeenCalledWith('archivo_url', 'servicios/srv-1/a.jpg');
    });

    it('devuelve false si no hay filas', async () => {
      cadena([]);
      expect(await repo.existeRutaRegistrada('servicios/srv-1/a.jpg')).toBe(false);
    });
  });

  describe('contrato de lectura: ruta canónica vs URL efímera', () => {
    it('listarPorServicio devuelve archivoPath y urlFirmada, y ya no expone archivoUrl', async () => {
      const order = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'ev-1',
            servicio_id: 'srv-1',
            tipo: 'foto',
            archivo_url: 'servicios/srv-1/a.jpg',
            nota: null,
            subido_por: 'u-1',
            publicado: true,
            created_at: '2026-10-19T10:00:00Z',
          },
        ],
        error: null,
      });
      mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ order }) }) });

      const [item] = await repo.listarPorServicio('srv-1');

      expect(item.archivoPath).toBe('servicios/srv-1/a.jpg');
      expect(item.urlFirmada).toBe('https://firmada.test/x?token=1');
      expect('archivoUrl' in item).toBe(false);
    });

    it.each([
      ['ruta de otro servicio', 'servicios/OTRO-ID/x.jpg'],
      ['ruta con path traversal', 'servicios/srv-1/../x.jpg'],
      ['URL externa', 'https://evil.com/x.jpg'],
      ['ruta de bucket verificaciones', 'verificaciones/abc/foto.jpg'],
    ])('se niega a firmar %s y devuelve la ruta original sin firmar', async (_, ruta) => {
      const order = vi.fn().mockResolvedValue({
        data: [
          {
            id: 'ev-1',
            servicio_id: 'srv-1',
            tipo: 'foto',
            archivo_url: ruta,
            nota: null,
            subido_por: 'u-1',
            publicado: true,
            created_at: '2026-10-19T10:00:00Z',
          },
        ],
        error: null,
      });
      mockFrom.mockReturnValue({ select: vi.fn().mockReturnValue({ eq: vi.fn().mockReturnValue({ order }) }) });

      const [item] = await repo.listarPorServicio('srv-1');

      expect(item.archivoPath).toBe(ruta);
      expect(item.urlFirmada).toBe(ruta);
    });
  });
});
