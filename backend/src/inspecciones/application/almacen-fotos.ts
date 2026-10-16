// HU13 · T21 — Puerto del almacén de fotos (bucket PRIVADO inspecciones-fotos; la implementación con Supabase Storage llega en T28).
// Contrato: los métodos lanzan ErrorInspeccion('ALMACENAMIENTO_NO_DISPONIBLE') si Storage falla (nunca el error crudo, que podría
// traer rutas). Las rutas son opacas: `<inspeccion_id>/<uuid>.jpg`, sin placa ni nombre.
export abstract class AlmacenFotos {
  abstract subir(ruta: string, contenido: Buffer): Promise<void>;
  abstract borrar(ruta: string): Promise<void>;
  // URL firmada de vida corta (RF-35).
  abstract firmar(ruta: string, segundos: number): Promise<string>;
}
