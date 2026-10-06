// HU33 · test:hu33 · Reglas de seguridad (RNF-04): NINGÚN camino del script puede borrar una cuenta real.
//
// Toda la decisión vive aquí, en funciones pequeñas y sin red que se prueban aparte (hu33-seguridad.spec.ts):
//  - El script solo conoce las cuentas que ÉL crea en esta corrida. No recibe correos, ids ni tokens de fuera.
//  - Cada cuenta lleva un correo `hu33-<corrida>-<n>@example.com` y `app_metadata.hu33_prueba = <corrida>`.
//  - Antes de CUALQUIER borrado o llamada a DELETE /cuenta se vuelve a leer el usuario y se exigen las tres cosas a la vez:
//    el id está en el conjunto creado en esta corrida, el correo tiene el prefijo y la marca coincide. Si algo falla, se
//    lanza ErrorSeguridad y la corrida entera se aborta sin borrar nada más.
//  - El barrido de restos de corridas anteriores (por una caída) solo toca cuentas con el prefijo `hu33-` Y la marca.

export const DOMINIO = 'example.com';
export const PREFIJO = 'hu33-';

export class ErrorSeguridad extends Error {
  constructor(mensaje) {
    super(`[seguridad test:hu33] ${mensaje}`);
    this.name = 'ErrorSeguridad';
  }
}

export const prefijoCorreo = (corrida) => `${PREFIJO}${corrida}-`;
export const correoDe = (corrida, n) => `${prefijoCorreo(corrida)}${n}@${DOMINIO}`;

// ¿Es esta una cuenta de prueba creada en ESTA corrida? Lanza ErrorSeguridad si no. Pura: sin red.
export function evaluarCuentaDePrueba({ id, usuario, creadas, corrida }) {
  if (typeof id !== 'string' || id === '') throw new ErrorSeguridad('id vacío o inválido');
  if (typeof corrida !== 'string' || corrida === '') throw new ErrorSeguridad('corrida vacía');
  if (!creadas.has(id)) throw new ErrorSeguridad('el id no está entre las cuentas que creó esta corrida');
  if (!usuario || usuario.id !== id) throw new ErrorSeguridad('el usuario leído no corresponde al id');
  const correo = typeof usuario.email === 'string' ? usuario.email : '';
  if (!correo.startsWith(prefijoCorreo(corrida)) || !correo.endsWith(`@${DOMINIO}`)) {
    throw new ErrorSeguridad('el correo no tiene el prefijo de esta corrida');
  }
  if (usuario.app_metadata?.hu33_prueba !== corrida) throw new ErrorSeguridad('falta la marca hu33_prueba de esta corrida');
  return true;
}

// Para el barrido de restos de corridas anteriores: prefijo `hu33-`, dominio de prueba Y marca hu33_prueba (de cualquier corrida).
export function esRestoPropio(usuario) {
  const correo = typeof usuario?.email === 'string' ? usuario.email : '';
  return correo.startsWith(PREFIJO) && correo.endsWith(`@${DOMINIO}`) && typeof usuario?.app_metadata?.hu33_prueba === 'string';
}

// Id (sub) de un access token, sin verificar la firma: sirve para comprobar que el token que se va a usar es el de la
// cuenta de prueba que se cree usar.
export function subDelToken(token) {
  try {
    const carga = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    return typeof carga.sub === 'string' ? carga.sub : null;
  } catch {
    return null;
  }
}

// Guardia de la corrida. `admin` es el cliente de Supabase con la llave de servicio.
export function crearGuardia({ admin, corrida }) {
  const creadas = new Set();
  return {
    corrida,
    creadas,
    registrar(id) {
      creadas.add(id);
    },
    // Relee el usuario y lo evalúa. Devuelve el usuario si es de prueba; si no, lanza ErrorSeguridad.
    async cuentaDePrueba(id) {
      const { data, error } = await admin.auth.admin.getUserById(id);
      if (error || !data?.user) throw new ErrorSeguridad('no se pudo leer el usuario para comprobarlo');
      evaluarCuentaDePrueba({ id, usuario: data.user, creadas, corrida });
      return data.user;
    },
    // Además comprueba que el token sea el de esa cuenta.
    async tokenDeCuentaDePrueba(id, token) {
      await this.cuentaDePrueba(id);
      if (subDelToken(token) !== id) throw new ErrorSeguridad('el token no pertenece a la cuenta de prueba');
      return true;
    },
  };
}
