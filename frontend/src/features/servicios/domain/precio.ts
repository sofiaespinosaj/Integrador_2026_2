// Precio en pesos colombianos, sin decimales y con punto como separador de miles: 45000 → "$ 45.000".
// Se arma a mano (no con Intl) para que se vea igual en todos los celulares de Expo Go.
export function formatearCop(valor: number): string {
  const entero = String(Math.round(valor));
  return `$ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}
