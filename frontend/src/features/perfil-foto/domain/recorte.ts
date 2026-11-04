// HU44 · T-09 — Recorte central cuadrado de respaldo (R-13). En Android 13+ el selector de fotos del sistema puede ignorar
// `allowsEditing`/`aspect`: si la imagen llega NO cuadrada, la app la recorta ella misma al centro antes de subirla.
export interface RectanguloRecorte {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

const valida = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n > 0;

// null = ya es cuadrada (con 1 px de tolerancia por redondeos del recortador) o no se conocen las dimensiones.
export function recorteCentralCuadrado(ancho: number, alto: number): RectanguloRecorte | null {
  if (!valida(ancho) || !valida(alto)) return null;
  const a = Math.floor(ancho);
  const h = Math.floor(alto);
  if (Math.abs(a - h) <= 1) return null;
  const lado = Math.min(a, h);
  return { originX: Math.floor((a - lado) / 2), originY: Math.floor((h - lado) / 2), width: lado, height: lado };
}
