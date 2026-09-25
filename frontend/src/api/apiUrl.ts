const PUERTO_API = 3000;
const IPV4_O_LOCAL = /^(\d{1,3}(\.\d{1,3}){3}|localhost)$/;

// URL del backend. Si EXPO_PUBLIC_API_URL no está definida, se usa la IP del computador
// que Expo ya conoce (hostUri, p. ej. "172.20.10.2:8081"): al cambiar de red basta con
// reiniciar Expo. Con --tunnel no hay IP local, así que hay que definir la variable.
export function resolverApiUrl(configurada: string | undefined, hostUri: string | undefined): string {
  if (configurada) return configurada;
  const host = hostUri?.split(':')[0];
  if (host && IPV4_O_LOCAL.test(host)) return `http://${host}:${PUERTO_API}`;
  throw new Error(
    'No se pudo determinar la URL del backend: define EXPO_PUBLIC_API_URL en frontend/.env.local',
  );
}
