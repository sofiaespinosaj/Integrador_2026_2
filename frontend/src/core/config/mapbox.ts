/**
 * Configuración centralizada de Mapbox para la aplicación móvil (HU14).
 */

const TOKEN_FALLBACK =
  'pk.eyJ1IjoibGF2YWF1dG9zZmxhc2h3YXNoMSIsImEiOiJjbXY4ODVuZmYwZnBtMnhvbDFwcnYxc3kxIn0.v_tfYQR4IdfGZk5hZwd-Tg';

export const MAPBOX_CONFIG = {
  accessToken: process.env.EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN || TOKEN_FALLBACK,
  geocodingApiUrl: 'https://api.mapbox.com/geocoding/v5/mapbox.places',
  directionsApiUrl: 'https://api.mapbox.com/directions/v5/mapbox/driving',
  defaultCenter: {
    latitud: 5.0689,
    longitud: -75.5173,
  },
  defaultZoom: 15,
  debounceMs: 350,
  pais: 'co',
} as const;
