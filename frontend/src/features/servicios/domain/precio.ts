export const PRECIO_NO_DISPONIBLE = 'Precio no disponible';

// Un precio es válido solo si es un número finito y no negativo. Lo demás (ausente, NaN, texto…)
// puede llegar de un backend desactualizado y nunca debe pintarse como «NaN».
export function esPrecioValido(valor: unknown): valor is number {
  return typeof valor === 'number' && Number.isFinite(valor) && valor >= 0;
}

// Precio en pesos colombianos, sin decimales y con punto como separador de miles: 45000 → "$ 45.000".
// Se arma a mano (no con Intl) para que se vea igual en todos los celulares de Expo Go.
export function formatearCop(valor: unknown): string {
  if (!esPrecioValido(valor)) return PRECIO_NO_DISPONIBLE;
  const entero = String(Math.round(valor));
  return `$ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
