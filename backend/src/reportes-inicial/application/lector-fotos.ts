// HU15 · T09 — Puerto para LEER el contenido de una foto confirmada (la que se manda al detector). La implementación real (T15/T25) pide una URL
// firmada de vida corta al almacén privado de HU13 y la descarga con `fetch`; las pruebas usan una en memoria.
// Contrato: lanza si no se puede leer (el procesador lo trata como un fallo del intento, sin llamar al proveedor). La ruta es opaca
// (`<inspeccion_id>/<uuid>.jpg`) y NUNCA se registra. La foto ya está limpia (sin EXIF/GPS) y de lado largo ≤ 1600 px: HU13 la guardó así.
export abstract class LectorFotos {
  abstract leer(ruta: string): Promise<Buffer>;
}
