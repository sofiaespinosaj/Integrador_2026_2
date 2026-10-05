import { isAxiosError } from 'axios';

// Código HTTP de la respuesta del servidor, o null si no hubo respuesta (sin conexión, tiempo agotado) o el
// error no viene de una petición. Así las pantallas distinguen un 404 o un 409 de un fallo de red.
export function estadoHttp(error: unknown): number | null {
  return isAxiosError(error) && error.response ? error.response.status : null;
}
