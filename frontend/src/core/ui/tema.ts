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
