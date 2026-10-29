// Teléfono de contacto: se escribe como la persona quiera («300 123-4567») y se manda sin separadores; vacío = quitarlo.
// Misma regla que el backend (7 a 15 dígitos, «+» opcional).
export const normalizarTelefono = (texto: string): string => texto.replace(/[\s\-().]/g, '');

export const telefonoValido = (texto: string): boolean => /^(\+?[0-9]{7,15})?$/.test(normalizarTelefono(texto));

export const MSG_TELEFONO = 'Ingresa un número de teléfono válido (de 7 a 15 dígitos).';
