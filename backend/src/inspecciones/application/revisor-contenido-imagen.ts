// HU13 — Puerto de la revisión de CONTENIDO de la foto: ¿es un vehículo (o una parte: capó, rueda, tablero, asientos, baúl)?
// Complementa al validador de calidad, que solo mide nitidez, luz, resolución y orientación. Es una AYUDA, no un candado: un
// resultado «no es un vehículo» solo agrega una advertencia aceptable, y si la revisión no se pudo hacer (servicio apagado, caído,
// lento o con una respuesta ilegible) devuelve null y la foto sigue su curso como si no existiera.
export interface ResultadoContenido {
  esVehiculo: boolean;
}

export abstract class RevisorContenidoImagen {
  // Recibe el JPEG ya limpio de metadatos. No debe lanzar; null = no se pudo revisar.
  abstract revisar(jpeg: Buffer): Promise<ResultadoContenido | null>;
}

// Revisión apagada (sin llave configurada o desactivada): no revisa nada y no envía nada a nadie.
export class RevisorContenidoDesactivado extends RevisorContenidoImagen {
  revisar(): Promise<null> {
    return Promise.resolve(null);
  }
}
