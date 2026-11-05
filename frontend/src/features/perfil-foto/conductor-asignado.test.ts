import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '@/core/api/client';
import { obtenerConductorAsignado } from './infrastructure/fotoPerfilApi';

vi.mock('@/core/api/client', () => ({
  api: { get: vi.fn(), put: vi.fn(), delete: vi.fn() },
  mensajeDeError: () => 'x',
}));

const mocked = (f: unknown) => f as ReturnType<typeof vi.fn>;
const SERVICIO = '3f2b8c1e-6d4a-4b8e-9c1d-2a7e5f0b9d41';
const OK = {
  conductor: { nombre: 'JUAN SEBASTIAN', apellido: 'MOLINA ESCOBAR', nombreCompleto: 'JUAN SEBASTIAN MOLINA ESCOBAR', fotoUrl: 'https://x.supabase.test/firmada?token=t' },
  resumenRegulatorio: null,
};
function errorHttp(status: number | null) {
  const e = new AxiosError('fallo');
  if (status !== null) e.response = { status, data: {}, headers: {}, statusText: '', config: {} as never };
  return e;
}
beforeEach(() => vi.clearAllMocks());

describe('HU44 · obtenerConductorAsignado (GET /servicios/:id/conductor)', () => {
  it('llama a la ruta del servicio y devuelve nombre completo y foto', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: OK });
    expect(await obtenerConductorAsignado(SERVICIO)).toEqual({ ...OK.conductor, resumen: null });
    expect(api.get).toHaveBeenCalledWith(`/servicios/${SERVICIO}/conductor`);
  });

  it('codifica el id en la ruta (nunca se concatena texto sin codificar)', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: OK });
    await obtenerConductorAsignado('a/b?x=1');
    expect(api.get).toHaveBeenCalledWith('/servicios/a%2Fb%3Fx%3D1/conductor');
  });

  it('sin foto → fotoUrl null', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: { conductor: { ...OK.conductor, fotoUrl: null } } });
    expect((await obtenerConductorAsignado(SERVICIO))?.fotoUrl).toBeNull();
  });

  it.each([['http://inseguro.test/f.jpg'], ['javascript:alert(1)'], [''], [42]])('una URL que no es https («%s») no se usa como foto', async (url) => {
    mocked(api.get).mockResolvedValueOnce({ data: { conductor: { ...OK.conductor, fotoUrl: url } } });
    expect((await obtenerConductorAsignado(SERVICIO))?.fotoUrl).toBeNull();
  });

  it('404 (sin conductor, estado sin conductor visible o servicio ajeno) → null, sin error', async () => {
    mocked(api.get).mockRejectedValueOnce(errorHttp(404));
    expect(await obtenerConductorAsignado(SERVICIO)).toBeNull();
  });

  it.each([[null], [401], [403], [500], [503]])('otro error (%s) se propaga para que se conserve lo que ya se tenía', async (estado) => {
    mocked(api.get).mockRejectedValueOnce(errorHttp(estado));
    await expect(obtenerConductorAsignado(SERVICIO)).rejects.toBeInstanceOf(AxiosError);
  });

  it.each([['sin cuerpo', undefined], ['sin conductor', {}], ['conductor sin nombreCompleto', { conductor: { fotoUrl: null } }]])(
    'una respuesta mal formada (%s) es un error, no datos inventados',
    async (_n, data) => {
      mocked(api.get).mockResolvedValueOnce({ data });
      await expect(obtenerConductorAsignado(SERVICIO)).rejects.toThrow('Respuesta no válida');
    },
  );

  it('nombre o apellido ausentes se entregan como cadena vacía (nunca undefined)', async () => {
    mocked(api.get).mockResolvedValueOnce({ data: { conductor: { nombreCompleto: 'ANA', fotoUrl: null } } });
    expect(await obtenerConductorAsignado(SERVICIO)).toEqual({ nombre: '', apellido: '', nombreCompleto: 'ANA', fotoUrl: null, resumen: null });
  });
});

// ---------------------------------------------------------------------------------------------- contratos de fuente
const SRC = resolve(__dirname, '..', '..');
const leer = (...partes: string[]) => readFileSync(join(SRC, ...partes), 'utf8');
const sinComentarios = (c: string) => c.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('HU44 · foto del conductor: contratos de fuente', () => {
  const mapa = leer('features', 'servicios', 'presentation', 'MapaSeguimientoCliente.tsx');
  const hook = sinComentarios(leer('features', 'perfil-foto', 'application', 'useConductorAsignado.ts'));
  const modal = sinComentarios(leer('features', 'perfil-foto', 'presentation', 'ModalConductor.tsx'));
  const avatar = sinComentarios(leer('features', 'perfil-foto', 'presentation', 'AvatarConductor.tsx'));

  it('la mini-tarjeta usa la foto del conductor y foto + nombre abren la ventana emergente', () => {
    expect(mapa).toContain('<AvatarConductor');
    expect(mapa).toContain('<ModalConductor');
    expect(mapa).toMatch(/<Pressable\s+style=\{styles\.zonaConductor\}/);
    expect(mapa).toContain('setModalConductor(true)');
    // el nombre y la foto están DENTRO de la misma zona táctil
    const zona = /<Pressable\s+style=\{styles\.zonaConductor\}[\s\S]*?<\/Pressable>/.exec(mapa)?.[0] ?? '';
    expect(zona).toContain('<AvatarConductor');
    expect(zona).toContain('styles.nombreConductor');
  });

  it('la zona táctil mide al menos 44 dp y tiene etiqueta de accesibilidad', () => {
    expect(mapa).toMatch(/zonaConductor:\s*\{[^}]*minHeight:\s*44/);
    expect(mapa).toMatch(/accessibilityLabel=\{`Ver a tu conductor/);
    expect(mapa).toContain('lado={44}');
  });

  it('el hook recibe el id del conductor del SEGUIMIENTO (cambio de conductor → se vacía lo anterior)', () => {
    expect(mapa).toContain('useConductorAsignado(servicioId, trackingData?.conductor?.id ?? null, estadoActual)');
    expect(hook).toContain('guardado.conductorId === conductorId');
  });

  it('al abrir la ventana se renueva la URL de la foto (vive 2 minutos)', () => {
    expect(mapa).toMatch(/onPress=\{\(\) => \{\s*conductorAsignado\.recargar\(\);\s*setModalConductor\(true\);/);
  });

  it('una imagen que falla pide una URL nueva UNA sola vez (sin bucles)', () => {
    expect(hook).toContain('reintentoImagen');
    expect(hook).toMatch(/if \(reintentoImagen\.current\) return;/);
    expect(avatar).toContain('onErrorImagen');
  });

  it('el marcador del mapa recibe la foto en el payload y la pone con el DOM, solo si es https', () => {
    expect(mapa).toContain('conductorFotoUrl: fotoConductorUrl');
    expect(mapa).toContain("document.createElement('img')");
    expect(mapa).toContain("indexOf('https://') === 0");
    expect(mapa).toMatch(/imgFoto\.onerror\s*=/);
    // la URL nunca se mezcla en innerHTML
    expect(mapa).not.toMatch(/innerHTML\s*=[^;]*conductorFotoUrl/);
    expect(mapa).not.toMatch(/innerHTML\s*=[^;]*fotoUrl/);
    expect(mapa).toContain('fotoConductorUrl]);'); // la foto está en las dependencias del efecto que actualiza el mapa
  });

  it('sin foto el marcador queda como antes (el vehículo)', () => {
    expect(mapa).toContain("iconEl.textContent = '🚗'");
  });

  it('la ventana emergente se cierra tocando fuera, con «Cerrar» y con Atrás, y no inventa un nombre', () => {
    expect(modal).toContain('onRequestClose={onCerrar}');
    expect(modal).toMatch(/Pressable style=\{styles\.fondo\} onPress=\{onCerrar\}/);
    expect(modal).toContain('texto="Cerrar"');
    expect(modal).toContain('accessibilityViewIsModal');
    expect(modal).toContain("nombreCompleto || 'Conductor asignado'");
  });

  it('la foto del conductor no se guarda en el disco del teléfono', () => {
    expect(avatar).toContain('cachePolicy="none"');
  });

  it('NO se agrega una tarjeta «Tu conductor» aparte en el detalle del servicio (D-10 revisada)', () => {
    const detalle = leer('app', '(app)', 'servicios', '[id]', 'index.tsx');
    expect(detalle).not.toMatch(/TarjetaConductorAsignado|ModalConductor|useConductorAsignado/);
  });

  it('sin textos del resumen regulatorio en la app (RF-09.2; llegan del servidor en E3)', () => {
    for (const c of [mapa, hook, modal, avatar]) expect(c).not.toMatch(/Antecedentes judiciales|Licencia vigente|0 multas|Verificado al aprobar/);
  });
});
