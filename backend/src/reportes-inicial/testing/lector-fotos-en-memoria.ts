import { LectorFotos } from '../application/lector-fotos.js';

// HU15 · T09 — Lector de fotos EN MEMORIA para las pruebas: devuelve un JPEG falso (bytes sin significado) para cualquier ruta, o lanza el error
// que se le indique. Solo para pruebas; no se importa desde código de producción.
export class LectorFotosEnMemoria extends LectorFotos {
  private fallo: unknown = null;
  // Rutas pedidas, en orden (para comprobar qué se leyó).
  readonly lecturas: string[] = [];

  // Fuerza que `leer` lance `error` (null lo quita).
  fallarEn(error: unknown): void {
    this.fallo = error;
  }

  async leer(ruta: string): Promise<Buffer> {
    this.lecturas.push(ruta);
    if (this.fallo !== null) throw this.fallo;
    return Buffer.from('jpeg-falso');
  }
}
