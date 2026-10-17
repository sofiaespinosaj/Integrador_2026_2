import { parentPort } from 'node:worker_threads';
import { ValidadorCalidadJpegJs } from './validador-calidad-jpegjs.js';

// HU13 · T20 — Punto de entrada del hilo de trabajo (worker_threads). Recibe `{ id, jpeg, orientacion }`, valida con el MISMO
// ValidadorCalidadJpegJs que usa el hilo principal en las pruebas, y responde `{ id, resultado }` o `{ id, error }`.
// Decodificar con jpeg-js bloquea el hilo que lo ejecuta (115 a 238 ms, T19): por eso vive aquí y no en el servidor.
// `nest build` compila este archivo junto a ValidadorCalidadEnTrabajador, que lo abre por su ruta.
const puerto = parentPort;
if (!puerto) throw new Error('trabajador-calidad.worker.ts solo se ejecuta como worker_thread');

const validador = new ValidadorCalidadJpegJs();

puerto.on('message', (mensaje: { id: number; jpeg: Uint8Array; orientacion: 'apaisada' | 'vertical' | 'cualquiera' }) => {
  const { id, jpeg, orientacion } = mensaje;
  validador
    .validar(Buffer.from(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength), orientacion)
    .then((resultado) => {
      // Se copia el limpio a un búfer propio antes de transferirlo: un Buffer pequeño puede vivir en el *pool* compartido de Node.
      const limpio = resultado.limpio ? new Uint8Array(resultado.limpio) : null;
      puerto.postMessage({ id, resultado: { ...resultado, limpio } }, limpio ? [limpio.buffer] : []);
    })
    .catch((error: unknown) => {
      puerto.postMessage({ id, error: error instanceof Error ? error.message : 'Error desconocido' });
    });
});
