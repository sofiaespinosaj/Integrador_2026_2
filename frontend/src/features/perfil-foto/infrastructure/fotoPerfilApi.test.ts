import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { MENSAJE_SIN_CONEXION, mensajeFotoPerfil, obtenerMiFoto, quitarMiFoto, subirMiFoto } from './fotoPerfilApi';

vi.mock('@/core/api/client', () => ({
  api: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
  mensajeDeError: (e: unknown) => (e instanceof Error ? e.message : 'Ocurrió un error inesperado. Intenta de nuevo'),
}));

const mocked = (f: unknown) => f as ReturnType<typeof vi.fn>;
const CON_FOTO = { tieneFoto: true, url: 'https://x.supabase.test/firmada?token=t', expiraEnSegundos: 300 };
const SIN_FOTO = { tieneFoto: false, url: null, expiraEnSegundos: 0 };

function errorHttp(status: number | null, data?: unknown) {
  const e = new AxiosError('fallo');
  if (status !== null) e.response = { status, data, headers: {}, statusText: '', config: {} as never };
  return e;
}
// En Node, FormData convierte el objeto de archivo de React Native en texto: se sustituye por uno que lo guarda tal cual.
class FormularioFalso {
  readonly partes: [string, unknown][] = [];
  append(clave: string, valor: unknown) {
    this.partes.push([clave, valor]);
  }
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('FormData', FormularioFalso);
});

describe('fotoPerfilApi', () => {
  it('obtenerMiFoto llama a GET /perfil/foto', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: CON_FOTO });
    expect(await obtenerMiFoto()).toEqual(CON_FOTO);
    expect(api.get).toHaveBeenCalledWith('/perfil/foto');
  });

  it('sin foto: url null y 0 segundos', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: SIN_FOTO });
    expect(await obtenerMiFoto()).toEqual(SIN_FOTO);
  });

  it('subirMiFoto envía multipart PUT /perfil/foto con el campo `file` como image/jpeg y sin transformar el cuerpo', async () => {
    mocked(api.put).mockResolvedValueOnce({ data: CON_FOTO });
    expect(await subirMiFoto('file:///preparada.jpg')).toEqual(CON_FOTO);
    const [ruta, cuerpo, opciones] = mocked(api.put).mock.calls[0] as [string, FormularioFalso, { headers: Record<string, string>; transformRequest: (d: unknown) => unknown; timeout: number }];
    expect(ruta).toBe('/perfil/foto');
    expect(cuerpo).toBeInstanceOf(FormularioFalso);
    expect(cuerpo.partes.map(([k]) => k)).toEqual(['file']);
    expect(cuerpo.partes[0][1]).toMatchObject({ uri: 'file:///preparada.jpg', type: 'image/jpeg' });
    expect(opciones.headers['Content-Type']).toBe('multipart/form-data');
    expect(opciones.transformRequest('x')).toBe('x');
    expect(opciones.timeout).toBeGreaterThanOrEqual(30_000);
  });

  it('quitarMiFoto llama a DELETE /perfil/foto y devuelve «sin foto»', async () => {
    mocked(api.delete).mockResolvedValueOnce({ data: SIN_FOTO });
    expect(await quitarMiFoto()).toEqual(SIN_FOTO);
    expect(api.delete).toHaveBeenCalledWith('/perfil/foto');
  });

  describe('respuestas que no tienen la forma esperada se tratan como error (no se pinta una URL inventada)', () => {
    it.each([
      ['sin cuerpo', undefined],
      ['tieneFoto no booleano', { tieneFoto: 'sí', url: 'https://x' }],
      ['con foto pero sin URL', { tieneFoto: true, url: null }],
      ['con foto y URL vacía', { tieneFoto: true, url: '' }],
    ])('%s', async (_n, data) => {
      mocked(api.get).mockResolvedValueOnce({ data });
      await expect(obtenerMiFoto()).rejects.toThrow('Respuesta no válida');
    });
    it('sin foto, ignora una URL que llegue de más', async () => {
      mocked(api.get).mockResolvedValueOnce({ data: { tieneFoto: false, url: 'https://x', expiraEnSegundos: 5 } });
      expect((await obtenerMiFoto()).url).toBeNull();
    });
  });
});

describe('mensajeFotoPerfil', () => {
  it('sin respuesta del servidor → «Sin conexión…» (B7)', () => {
    expect(mensajeFotoPerfil(errorHttp(null))).toBe(MENSAJE_SIN_CONEXION);
  });
  it.each([
    [400, 'La foto debe ser una imagen JPEG'],
    [413, 'La foto es muy pesada. Elige otra o vuelve a tomarla'],
    [422, 'La foto está girada. Vuelve a tomarla'],
    [429, 'Hiciste muchos cambios de foto. Intenta de nuevo más tarde'],
    [503, 'No pudimos guardar tu foto. Inténtalo de nuevo'],
  ])('%i → el mensaje en español de la API', (estado, mensaje) => {
    expect(mensajeFotoPerfil(errorHttp(estado, { statusCode: estado, message: mensaje, code: 'X' }))).toBe(mensaje);
  });
  it('un error HTTP sin mensaje → texto genérico, nunca detalles técnicos', () => {
    expect(mensajeFotoPerfil(errorHttp(500, '<html>boom</html>'))).toBe('No pudimos completar la operación. Inténtalo de nuevo.');
    expect(mensajeFotoPerfil(errorHttp(500, { message: ['uno', 'dos'] }))).toBe('No pudimos completar la operación. Inténtalo de nuevo.');
  });
  it('un error que no es de red (p. ej. al preparar la foto) conserva su mensaje; lo desconocido es genérico', () => {
    expect(mensajeFotoPerfil(new Error('No pudimos preparar la foto. Elige otra o vuelve a tomarla.'))).toBe('No pudimos preparar la foto. Elige otra o vuelve a tomarla.');
    expect(mensajeFotoPerfil('texto raro')).toBe('No pudimos completar la operación. Inténtalo de nuevo.');
  });
});
