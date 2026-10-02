// Anchos de columna de las tablas de los documentos legales. Con columnas del mismo ancho, una
// columna larga (p. ej. «Por qué») se angosta y parte palabras, mientras otra con solo «✔» sobra.
// Cada columna parte de un ancho mínimo que cabe su palabra más larga y el espacio que sobra se
// reparte según cuánto texto lleva.
export interface NodoMarkdown {
  type: string;
  content?: string;
  children?: NodoMarkdown[];
}

export interface Columna {
  // Cuánto del espacio sobrante recibe (flexGrow).
  peso: number;
  // Ancho mínimo en px para que quepa su palabra más larga (flexBasis).
  minimo: number;
}

// Texto de las tablas: 14 px (ancho medio de un carácter ≈ 7,6 px) y 6 px de margen por lado.
export const TAMANO_TEXTO_TABLA = 14;
const PX_POR_CARACTER = 7.6;
const MARGEN_CELDA = 12;
const MIN = 4;
const MAX = 80;

const textoDe = (nodo: NodoMarkdown): string =>
  nodo.type === 'text' ? (nodo.content ?? '') : (nodo.children ?? []).map(textoDe).join('');

export function columnasDeTabla(tabla: NodoMarkdown): Columna[] {
  const largos: number[] = [];
  const palabras: number[] = [];
  const recorrer = (nodo: NodoMarkdown) => {
    if (nodo.type === 'tr') {
      (nodo.children ?? []).forEach((celda, i) => {
        const texto = textoDe(celda);
        largos[i] = Math.max(largos[i] ?? 0, texto.length);
        palabras[i] = Math.max(palabras[i] ?? 0, ...texto.split(/\s+/).map((p) => p.length));
      });
    } else {
      (nodo.children ?? []).forEach(recorrer);
    }
  };
  recorrer(tabla);
  // Peso: raíz cuadrada del texto más largo (entre MIN y MAX caracteres), para que una columna de
  // 80 caracteres sea más ancha que una de 8 pero no 10 veces más.
  return largos.map((largo, i) => ({
    peso: Math.sqrt(Math.min(Math.max(largo, MIN), MAX)),
    minimo: Math.ceil(palabras[i] * PX_POR_CARACTER + MARGEN_CELDA),
  }));
}
