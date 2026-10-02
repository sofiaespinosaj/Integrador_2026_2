const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

// «30 de septiembre de 2026» en hora de Colombia (UTC-5, sin horario de verano). Sin Intl, que en
// Hermes depende de los datos de idioma del teléfono. Si no es una fecha, se muestra tal cual.
export function fechaLegible(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const d = new Date(ms - 5 * 60 * 60 * 1000);
  return `${d.getUTCDate()} de ${MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`;
}
