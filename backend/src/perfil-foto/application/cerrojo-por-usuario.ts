// HU44 · T-05 — Una sola operación de foto a la vez POR USUARIO dentro del proceso (subir/quitar). Evita que el borrado de huérfanos de
// una subida elimine el archivo de otra que va en camino (B15). Hay una sola instancia del backend (igual que el limitador de HU13).
export class CerrojoPorUsuario {
  private readonly colas = new Map<string, Promise<unknown>>();

  async ejecutar<T>(userId: string, trabajo: () => Promise<T>): Promise<T> {
    const anterior = this.colas.get(userId) ?? Promise.resolve();
    const actual = anterior.then(trabajo, trabajo);
    const marca = actual.then(
      () => undefined,
      () => undefined,
    );
    this.colas.set(userId, marca);
    try {
      return await actual;
    } finally {
      // Si nadie más encoló detrás, se libera la entrada (la memoria no crece con cada usuario).
      if (this.colas.get(userId) === marca) this.colas.delete(userId);
    }
  }

  // Para pruebas: cuántos usuarios tienen trabajo pendiente.
  pendientes(): number {
    return this.colas.size;
  }
}
