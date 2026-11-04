// HU44 · T-09 — Nombre completo de una persona para pantalla. Recibe datos que pueden faltar: nunca devuelve «undefined», «null» ni
// espacios sobrantes. Las iniciales se toman de `features/home/domain/saludo.ts` (no se copian).
const limpio = (texto: string | null | undefined): string => (typeof texto === 'string' ? texto.trim().replace(/\s+/g, ' ') : '');

// «María José» + «Pérez Gómez» → «María José Pérez Gómez»; sin ninguno, cadena vacía.
export function nombreCompleto(nombre: string | null | undefined, apellido: string | null | undefined): string {
  return [limpio(nombre), limpio(apellido)].filter((p) => p !== '').join(' ');
}
