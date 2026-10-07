// Punto de extensión: contador de notificaciones pendientes. Hoy no existe fuente, así que la campana no recibe
// el dato y no pinta ningún indicador. Solo un número entero mayor que 0 lo enciende (tope «9+»).
export function indicadorNotificaciones(pendientes?: number | null): string | null {
  if (typeof pendientes !== 'number' || !Number.isInteger(pendientes) || pendientes <= 0) return null;
  return pendientes > 9 ? '9+' : String(pendientes);
}
