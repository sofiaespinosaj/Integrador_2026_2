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
} as const;

export const degradado = [colores.azulProfundo, colores.azul, '#29B6F6'] as const;

export const radio = { campo: 14, tarjeta: 28, boton: 16 } as const;

// Tipografía. Fuente única: la del sistema (ninguna pantalla define fontFamily). La escala sale de lo
// que ya usan FondoLavado (título 24), CampoTexto (etiqueta 14, texto 16, ayuda 12) y los tamaños más
// repetidos de la app (14, 16, 18). Úsala con `...tipografia.seccion` dentro de un StyleSheet; no escribas tamaños a mano.
export const tipografia = {
  titulo: { fontSize: 24, fontWeight: '700' },
  seccion: { fontSize: 18, fontWeight: '700' },
  cuerpo: { fontSize: 16 },
  cuerpoFuerte: { fontSize: 16, fontWeight: '600' },
  etiqueta: { fontSize: 14, fontWeight: '600' },
  detalle: { fontSize: 14 },
  ayuda: { fontSize: 12 },
} as const satisfies Record<string, TextStyle>;
