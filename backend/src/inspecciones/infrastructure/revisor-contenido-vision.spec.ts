import { RevisorContenidoDesactivado } from '../application/revisor-contenido-imagen.js';
import { RevisorContenidoVision } from './revisor-contenido-vision.js';

// HU13 · revisión de contenido con visión. Sin red: la petición se simula. Lo que importa: cómo se arma la llamada (llave solo en la
// cabecera, imagen como data URL), cómo se lee la respuesta (también con texto alrededor del JSON) y que CUALQUIER fallo devuelve null
// (la foto sigue su curso) sin escribir la llave, la foto ni la respuesta en los registros.
const LLAVE = 'llave-secreta-de-prueba';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
const CONFIG = { baseUrl: 'https://proveedor.example/openai/v1/', modelo: 'modelo-vision', llave: LLAVE, timeoutMs: 200 };

type Respuesta = { ok: boolean; status: number; json: () => Promise<unknown> };
const ok = (contenido: unknown): Respuesta => ({ ok: true, status: 200, json: () => Promise.resolve({ choices: [{ message: { content: contenido } }] }) });

function escenario(responder: (url: string, init: RequestInit) => Promise<Respuesta>) {
  const llamadas: Array<{ url: string; init: RequestInit }> = [];
  const registros: string[] = [];
  const revisor = new RevisorContenidoVision(
    CONFIG,
    (url, init) => {
      llamadas.push({ url, init });
      return responder(url, init);
    },
    { warn: (m: string) => void registros.push(String(m)) },
  );
  return { revisor, llamadas, registros };
}

describe('RevisorContenidoVision · la llamada', () => {
  it('manda la imagen como data URL a {baseUrl}/chat/completions con la llave solo en la cabecera', async () => {
    const { revisor, llamadas } = escenario(() => Promise.resolve(ok('{"vehicle": true}')));
    await revisor.revisar(JPEG);
    expect(llamadas).toHaveLength(1);
    expect(llamadas[0].url).toBe('https://proveedor.example/openai/v1/chat/completions');
    const cabeceras = llamadas[0].init.headers as Record<string, string>;
    expect(cabeceras.authorization).toBe(`Bearer ${LLAVE}`);
    const cuerpo = JSON.parse(llamadas[0].init.body as string);
    expect(JSON.stringify(cuerpo)).not.toContain(LLAVE);
    expect(cuerpo.model).toBe('modelo-vision');
    expect(cuerpo.temperature).toBe(0);
    const partes = cuerpo.messages[0].content as Array<{ type: string; image_url?: { url: string } }>;
    expect(partes.find((p) => p.type === 'image_url')?.image_url?.url).toBe(`data:image/jpeg;base64,${JPEG.toString('base64')}`);
  });
});

describe('RevisorContenidoVision · la respuesta', () => {
  it.each([
    ['{"vehicle": true}', true],
    ['{"vehicle": false}', false],
    ['```json\n{"vehicle":true}\n```', true],
    ['Claro. {"vehicle": false} Es un teclado.', false],
    ['{"VEHICLE": TRUE}', true],
  ])('lee %j → esVehiculo %s', async (texto, esperado) => {
    const { revisor } = escenario(() => Promise.resolve(ok(texto)));
    expect(await revisor.revisar(JPEG)).toEqual({ esVehiculo: esperado });
  });

  it.each([['sin JSON'], ['{"otra": 1}'], [''], [42], [null], [undefined]])('una respuesta ilegible (%j) → null y se registra solo el código', async (contenido) => {
    const { revisor, registros } = escenario(() => Promise.resolve(ok(contenido)));
    expect(await revisor.revisar(JPEG)).toBeNull();
    expect(registros).toEqual(['VISION_RESPUESTA_ILEGIBLE']);
  });

  it('sin la lista de opciones esperada → null', async () => {
    const { revisor } = escenario(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({}) }));
    expect(await revisor.revisar(JPEG)).toBeNull();
  });
});

describe('RevisorContenidoVision · fallos del servicio (nunca lanzan)', () => {
  it.each([401, 429, 500, 503])('HTTP %s → null y se registra solo el código', async (status) => {
    const { revisor, registros } = escenario(() => Promise.resolve({ ok: false, status, json: () => Promise.resolve({ error: 'no debe verse' }) }));
    expect(await revisor.revisar(JPEG)).toBeNull();
    expect(registros).toEqual([`VISION_NO_DISPONIBLE http=${status}`]);
  });

  it('un error de red → null', async () => {
    const { revisor, registros } = escenario(() => Promise.reject(new Error(`fetch failed con ${LLAVE}`)));
    expect(await revisor.revisar(JPEG)).toBeNull();
    expect(registros).toEqual(['VISION_NO_DISPONIBLE']);
  });

  it('pasado el tiempo máximo se cancela la petición y devuelve null', async () => {
    const { revisor } = escenario(
      (_url, init) =>
        new Promise((_resolver, rechazar) => {
          init.signal?.addEventListener('abort', () => rechazar(new Error('abortada')));
        }),
    );
    const t0 = Date.now();
    expect(await revisor.revisar(JPEG)).toBeNull();
    expect(Date.now() - t0).toBeLessThan(2_000);
  });

  it('un JSON roto en la respuesta → null', async () => {
    const { revisor } = escenario(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.reject(new SyntaxError('x')) }));
    expect(await revisor.revisar(JPEG)).toBeNull();
  });

  it('en ningún caso la llave ni el contenido de la foto aparecen en los registros', async () => {
    const { revisor, registros } = escenario(() => Promise.reject(new Error(`falló con ${LLAVE} y ${JPEG.toString('base64')}`)));
    await revisor.revisar(JPEG);
    const todo = registros.join(' ');
    expect(todo).not.toContain(LLAVE);
    expect(todo).not.toContain(JPEG.toString('base64'));
  });
});

describe('RevisorContenidoDesactivado', () => {
  it('no revisa nada: devuelve null', async () => {
    expect(await new RevisorContenidoDesactivado().revisar()).toBeNull();
  });
});
