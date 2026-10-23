// HU26: orígenes permitidos del panel web (lista blanca, separados por coma). Nunca `*`.
export function origenesPermitidos(valor: string | undefined): string[] {
  return (valor ?? '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter((o) => o !== '' && o !== '*');
}
