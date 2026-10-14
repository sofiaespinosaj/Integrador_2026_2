// Saludo e iniciales del encabezado de Inicio. Todo recibe datos que pueden faltar: nunca devuelve
// «undefined», «null» ni espacios sobrantes.
const palabras = (texto: string | null | undefined): string[] =>
  typeof texto === 'string' ? texto.trim().split(/\s+/).filter((p) => p !== '') : [];

// Primer nombre de pila: «María José» → «María». Sin nombre, cadena vacía.
export function primerNombre(nombres: string | null | undefined): string {
  return palabras(nombres)[0] ?? '';
}

// «¡Hola, María!»; sin nombre, «¡Hola!».
export function saludo(nombres: string | null | undefined): string {
  const nombre = primerNombre(nombres);
  return nombre ? `¡Hola, ${nombre}!` : '¡Hola!';
}

// Hasta dos iniciales en mayúscula (primer nombre y primer apellido). Sin ninguna, `null`: la pantalla
// muestra un ícono de persona. No hay foto de perfil en el sistema.
export function iniciales(nombres: string | null | undefined, apellidos?: string | null): string | null {
  const letras = [palabras(nombres)[0], palabras(apellidos)[0]]
    .filter((p): p is string => p !== undefined)
    .map((p) => Array.from(p)[0].toLocaleUpperCase('es'));
  return letras.length > 0 ? letras.join('') : null;
}
