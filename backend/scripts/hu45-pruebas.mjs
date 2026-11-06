// HU45 · test:hu45 y test:rls:hu45 · Ayudas SIN RED, con prueba aparte (hu45-pruebas.spec.ts).
//  · Seguridad (como RNF-04 de HU33 y HU44): los scripts solo conocen las cuentas que ELLOS crean en esta corrida (correo
//    hu45-<corrida>-<n>@example.com y app_metadata.hu45_prueba). Antes de borrar nada se relee el usuario y se exigen las tres
//    cosas a la vez. NO reciben correos, ids ni tokens.

export const DOMINIO = 'example.com';
export const PREFIJO = 'hu45-';

export class ErrorSeguridad extends Error {
  constructor(mensaje) {
    super(`[seguridad HU45] ${mensaje}`);
    this.name = 'ErrorSeguridad';
  }
}

export const prefijoCorreo = (corrida) => `${PREFIJO}${corrida}-`;
export const correoDe = (corrida, n) => `${prefijoCorreo(corrida)}${n}@${DOMINIO}`;

// ¿Es esta una cuenta de prueba creada en ESTA corrida? Lanza ErrorSeguridad si no.
export function evaluarCuentaDePrueba({ id, usuario, creadas, corrida }) {
  if (typeof id !== 'string' || id === '') throw new ErrorSeguridad('id vacío o inválido');
  if (typeof corrida !== 'string' || corrida === '') throw new ErrorSeguridad('corrida vacía');
  if (!creadas.has(id)) throw new ErrorSeguridad('el id no está entre las cuentas que creó esta corrida');
  if (!usuario || usuario.id !== id) throw new ErrorSeguridad('el usuario leído no corresponde al id');
  const correo = typeof usuario.email === 'string' ? usuario.email : '';
  if (!correo.startsWith(prefijoCorreo(corrida)) || !correo.endsWith(`@${DOMINIO}`)) {
    throw new ErrorSeguridad('el correo no tiene el prefijo de esta corrida');
  }
  if (usuario.app_metadata?.hu45_prueba !== corrida) throw new ErrorSeguridad('falta la marca hu45_prueba de esta corrida');
  return true;
}

// Barrido de restos de una corrida anterior caída: prefijo `hu45-`, dominio de prueba Y marca hu45_prueba (de cualquier corrida).
export function esRestoPropio(usuario) {
  const correo = typeof usuario?.email === 'string' ? usuario.email : '';
  return correo.startsWith(PREFIJO) && correo.endsWith(`@${DOMINIO}`) && typeof usuario?.app_metadata?.hu45_prueba === 'string';
}

// Documentos que el guard de políticas exige al registrarse según el rol (DOCUMENTOS_REGISTRO del backend): sin ellos
// cualquier ruta del chat responde 403 «Debes aceptar la nueva versión de nuestras políticas» antes de llegar al aviso.
export const DOCUMENTOS_DE_REGISTRO = {
  cliente: ['terminos', 'privacidad'],
  conductor: ['terminos_conductor', 'privacidad', 'antecedentes'],
  lavadero: ['terminos', 'privacidad'],
};

// Cuerpo EXACTO que el backend responde cuando el cliente no aceptó el aviso (RF-06.1 y RF-07).
export function cuerpoAvisoPendiente(accion) {
  return {
    statusCode: 403,
    message: `Debes aceptar el aviso de privacidad y términos de uso del chat para ${accion}`,
    code: 'AVISO_CHAT_PENDIENTE',
  };
}

// Compara dos objetos por su JSON con las llaves ordenadas (el orden de las llaves no importa, las llaves sí).
export function mismoCuerpo(a, b) {
  const ordenar = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((k) => [k, ordenar(x[k])])) : x);
  return JSON.stringify(ordenar(a)) === JSON.stringify(ordenar(b));
}
