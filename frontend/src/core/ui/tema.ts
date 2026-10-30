import type { TextStyle } from 'react-native';

// Paleta LavaCarTi: azules de agua y espuma.
export const colores = {
  azulProfundo: '#0B3D91',
  azul: '#1565C0',
  azulMedio: '#1E88E5',
  celeste: '#4FC3F7',
  espuma: '#E3F2FD',
  fondo: '#F3F8FE',
  blanco: '#FFFFFF',
  texto: '#0D1B2A',
  textoSuave: '#5B6B7F',
  borde: '#D6E4F5',
  error: '#C62828',
  errorFondo: '#FDECEA',
  info: '#0D47A1',
  infoFondo: '#E3F2FD',
  alerta: '#D97706',
  alertaFondo: '#FEF3C7',
  alertaBorde: '#F59E0B',
  alertaTexto: '#B45309',
  // HU21: estado del pago (aprobado / rechazado).
  exito: '#059669',
  exitoFondo: '#ECFDF5',
  exitoBorde: '#A7F3D0',
  exitoTexto: '#065F46',
  errorBorde: '#FECACA',
} as const;

export const degradado = [colores.azulProfundo, colores.azul, '#29B6F6'] as const;

export const radio = { campo: 14, tarjeta: 28, boton: 16 } as const;

// Tipografía. Fuente única: la del sistema (ninguna pantalla define fontFamily). La escala refleja los
// valores dominantes de la app (auditoría 2026-10-04): cuerpo 15 (el más usado junto a 14 y 13), sección 20
// y título 30 (los de Home y encabezado de FondoLavado), etiqueta y detalle 14, ayuda 12.
// Úsala con `...tipografia.seccion` dentro de un StyleSheet; no escribas tamaños a mano.
export const tipografia = {
  titulo: { fontSize: 30, fontWeight: '800' },
  seccion: { fontSize: 20, fontWeight: '700' },
  cuerpo: { fontSize: 15 },
  cuerpoFuerte: { fontSize: 15, fontWeight: '600' },
  etiqueta: { fontSize: 14, fontWeight: '600' },
  detalle: { fontSize: 14 },
  ayuda: { fontSize: 12 },
} as const satisfies Record<string, TextStyle>;
