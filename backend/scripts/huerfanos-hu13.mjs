// HU13 · T35 · lógica pura (sin red) de la limpieza de objetos huérfanos del bucket inspecciones-fotos.
// Un objeto es huérfano si NINGUNA fila de inspeccion_fotos lo referencia en foto_url (por ejemplo, tras borrar un servicio: la
// cascada borra las filas pero NO los objetos de Storage). Solo se consideran rutas con la forma opaca `<uuid>/<uuid>.jpg`.

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const RUTA_OPACA = new RegExp(`^${UUID}/${UUID}\\.jpg$`, 'i');

export const esRutaOpaca = (ruta) => typeof ruta === 'string' && RUTA_OPACA.test(ruta);

// `objetos`: rutas completas presentes en el bucket. `rutasConFila`: foto_url de TODAS las filas de inspeccion_fotos.
// Devuelve { huerfanos, ignorados }: `ignorados` son objetos con una forma que NO es la opaca (no se tocan nunca).
export function objetosHuerfanos(objetos, rutasConFila) {
  const conFila = new Set(rutasConFila.map((r) => String(r).toLowerCase()));
  const huerfanos = [];
  const ignorados = [];
  for (const ruta of objetos) {
    if (!esRutaOpaca(ruta)) ignorados.push(ruta);
    else if (!conFila.has(ruta.toLowerCase())) huerfanos.push(ruta);
  }
  return { huerfanos, ignorados };
}
