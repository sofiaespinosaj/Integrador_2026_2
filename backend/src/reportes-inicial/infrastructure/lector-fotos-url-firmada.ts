import { AlmacenFotos } from '../../inspecciones/application/almacen-fotos.js';
import { LectorFotos } from '../application/lector-fotos.js';

// HU15 · T16b · RH15-54, RH15-55 — Lee el JPEG de una foto confirmada para mandarlo al detector. Pide al almacén PRIVADO de HU13 una URL firmada de vida
// corta (60 s) y la descarga con `fetch` (sin dependencias nuevas). La foto ya está limpia (sin EXIF/GPS) y de lado largo ≤ 1600 px: HU13 la guardó así,
// así que aquí no se vuelve a procesar. No sigue redirecciones, limita el tamaño y el tiempo, y cualquier fallo sale como un error GENÉRICO: ni la URL
// firmada (lleva un token) ni la ruta del objeto (lleva un id) llegan a un mensaje ni a un registro.
export type PeticionFoto = (url: string, init: { method: 'GET'; redirect: 'error'; signal: AbortSignal }) => Promise<
  Pick<Response, 'ok' | 'status' | 'arrayBuffer'> & { headers: Pick<Headers, 'get'> }
>;

const VIGENCIA_SEGUNDOS = 60;
// Una foto de 1600 px pesa unos cientos de KB; este tope solo corta lo absurdo.
const MAX_BYTES_POR_DEFECTO = 8 * 1024 * 1024;
const TIMEOUT_POR_DEFECTO_MS = 30_000;

const noLeida = () => new Error('FOTO_NO_LEIDA');

export class LectorFotosUrlFirmada extends LectorFotos {
  constructor(
    private readonly almacen: AlmacenFotos,
    private readonly peticion: PeticionFoto = (url, init) => fetch(url, init),
    private readonly maxBytes: number = MAX_BYTES_POR_DEFECTO,
    private readonly timeoutMs: number = TIMEOUT_POR_DEFECTO_MS,
  ) {
    super();
  }

  async leer(ruta: string): Promise<Buffer> {
    const controlador = new AbortController();
    const temporizador = setTimeout(() => controlador.abort(), this.timeoutMs);
    try {
      const url = await this.almacen.firmar(ruta, VIGENCIA_SEGUNDOS);
      const respuesta = await this.peticion(url, { method: 'GET', redirect: 'error', signal: controlador.signal });
      if (!respuesta.ok) throw noLeida();
      // Si anuncia más de lo permitido, ni se lee.
      const anunciado = Number(respuesta.headers.get('content-length'));
      if (Number.isFinite(anunciado) && anunciado > this.maxBytes) throw noLeida();
      const bytes = Buffer.from(await respuesta.arrayBuffer());
      if (bytes.length === 0 || bytes.length > this.maxBytes) throw noLeida();
      return bytes;
    } catch {
      // El error original puede traer la URL firmada o la ruta: no sale.
      throw noLeida();
    } finally {
      clearTimeout(temporizador);
    }
  }
}
