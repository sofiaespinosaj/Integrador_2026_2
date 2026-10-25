// HU19 · test:hu19 · Reglas de seguridad: el script se niega a correr sin --confirmo, contra una base distinta de la esperada o con
// cuentas que no sean desechables, y NINGÚN camino suyo puede borrar una cuenta real ni dejar un administrador desechable vivo.
//
// Toda la decisión vive aquí, en funciones pequeñas y sin red que se prueban aparte (hu19-seguridad.spec.ts):
//  - El script solo conoce las cuentas que ÉL crea. No recibe correos, ids ni tokens de fuera.
//  - Cada cuenta lleva un correo `hu19-<corrida>-<n>@example.com`, `app_metadata.hu19_prueba = <corrida>` y contraseña ALEATORIA.
//  - Antes de CUALQUIER borrado se vuelve a leer el usuario y se exigen las tres cosas a la vez (id creado en esta corrida,
//    prefijo y marca). Si algo falla, se lanza ErrorSeguridad y la corrida se aborta.
//  - REGISTRO PERSISTENTE (un archivo local con una línea por hecho): el correo se anota ANTES de crear la cuenta y el id justo después.
//    Si una corrida muere sin pasar por el `finally`, la siguiente la barre, pero SOLO si prefijo + dominio + marca + registro coinciden.
//  - Al terminar se cuentan, directamente en Auth, las cuentas y los administradores desechables que quedan.

import { randomBytes } from 'node:crypto';

export const DOMINIO = 'example.com';
export const PREFIJO = 'hu19-';
export const MARCA = 'hu19_prueba';

// La base compartida contra la que se prueba (host del proyecto de Supabase). Cualquier otra se rechaza antes de crear el cliente.
export const BASE_ESPERADA = 'qtzpdrhbfhlpjihljgop.supabase.co';

export class ErrorSeguridad extends Error {
  constructor(mensaje) {
    super(`[seguridad test:hu19] ${mensaje}`);
    this.name = 'ErrorSeguridad';
  }
}

export const prefijoCorreo = (corrida) => `${PREFIJO}${corrida}-`;
export const correoDe = (corrida, n) => `${prefijoCorreo(corrida)}${n}@${DOMINIO}`;

// Contraseña aleatoria por cuenta (nunca fija ni impresa).
export const contrasenaAleatoria = () => `Hu18-${randomBytes(18).toString('base64url')}`;

// ¿La URL de Supabase es la de la base esperada? Exige https y el host EXACTO. Lanza ErrorSeguridad si no. Pura: sin red.
export function evaluarBase(url) {
  let direccion;
  try {
    direccion = new URL(String(url));
  } catch {
    throw new ErrorSeguridad('SUPABASE_URL falta o no es una URL válida');
  }
  if (direccion.protocol !== 'https:') throw new ErrorSeguridad('SUPABASE_URL debe ser https');
  if (direccion.host !== BASE_ESPERADA) throw new ErrorSeguridad('SUPABASE_URL apunta a una base distinta de la esperada: no se hace nada');
  return true;
}

// ------------------------------------------------------------------------------------------------ argumentos
// El script NO recibe correos, ids ni tokens: solo estas banderas. Sin --confirmo se niega todo lo que escriba (no hay confirmación
// interactiva). `--con-eliminacion` añade el paso que elimina cuentas desechables con DELETE /cuenta.
export const MODOS = ['--limpiar', '--prueba-en-seco'];
export const BANDERAS = ['--confirmo', '--con-eliminacion'];

export function evaluarArgumentos(argv) {
  const modos = argv.filter((a) => MODOS.includes(a));
  const desconocidos = argv.filter((a) => !MODOS.includes(a) && !BANDERAS.includes(a));
  if (desconocidos.length > 0) throw new ErrorSeguridad('argumento no permitido (el script no recibe correos, ids ni tokens)');
  if (modos.length > 1) throw new ErrorSeguridad('solo se admite UN modo');
  const modo = modos[0] ?? '--completo';
  const confirmado = argv.includes('--confirmo');
  const conEliminacion = argv.includes('--con-eliminacion');
  if (conEliminacion && modo === '--limpiar') throw new ErrorSeguridad('--con-eliminacion no se combina con --limpiar');
  // En seco solo LEE y LISTA el paso de eliminación. En cualquier otro modo, sin --confirmo se niega.
  if (modo !== '--prueba-en-seco' && !confirmado) throw new ErrorSeguridad('el script se niega sin --confirmo');
  return { modo, confirmado, conEliminacion, seco: modo === '--prueba-en-seco' };
}

// ------------------------------------------------------------------------------------------------ cuentas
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
  if (usuario.app_metadata?.[MARCA] !== corrida) throw new ErrorSeguridad(`falta la marca ${MARCA} de esta corrida`);
  return true;
}

// Prefijo `hu19-`, dominio de prueba y marca de CUALQUIER corrida. Es condición necesaria, NO suficiente, para tocar un huérfano.
export function esMarcadaPropia(usuario) {
  const correo = typeof usuario?.email === 'string' ? usuario.email : '';
  return correo.startsWith(PREFIJO) && correo.endsWith(`@${DOMINIO}`) && typeof usuario?.app_metadata?.[MARCA] === 'string';
}

// ----------------------------------------------------------------------------------------------------- registro
// Un hecho por línea (JSON): {"t":"intencion","corrida","email"} · {"t":"id","email","id"} · {"t":"limpia","email"}.
// Se parsea con tolerancia: una línea rota se ignora (el archivo puede haber quedado a medias por una caída).
export function crearRegistro(texto = '') {
  const entradas = new Map();
  for (const linea of String(texto).split('\n')) {
    if (!linea.trim()) continue;
    let hecho;
    try {
      hecho = JSON.parse(linea);
    } catch {
      continue;
    }
    if (typeof hecho?.email !== 'string') continue;
    if (hecho.t === 'intencion') entradas.set(hecho.email, { corrida: String(hecho.corrida ?? ''), id: null, limpia: false });
    else if (hecho.t === 'id' && entradas.has(hecho.email)) entradas.get(hecho.email).id = String(hecho.id);
    else if (hecho.t === 'limpia' && entradas.has(hecho.email)) entradas.get(hecho.email).limpia = true;
  }
  return {
    contiene: (email) => entradas.has(email),
    idDe: (email) => entradas.get(email)?.id ?? null,
    corridaDe: (email) => entradas.get(email)?.corrida ?? null,
    pendientes: () => [...entradas].filter(([, v]) => !v.limpia).map(([email, v]) => ({ email, ...v })),
    total: () => entradas.size,
  };
}

export const lineaIntencion = (corrida, email) => `${JSON.stringify({ t: 'intencion', corrida, email })}\n`;
export const lineaId = (email, id) => `${JSON.stringify({ t: 'id', email, id })}\n`;
export const lineaLimpia = (email) => `${JSON.stringify({ t: 'limpia', email })}\n`;

// ¿Se puede borrar este usuario como huérfano de una corrida anterior? Las TRES cosas a la vez: marcado (prefijo, dominio y marca) Y
// presente en el registro Y, si el registro conoce su id, que coincida. Lanza ErrorSeguridad si no.
export function evaluarHuerfano({ usuario, registro }) {
  if (!esMarcadaPropia(usuario)) throw new ErrorSeguridad('el usuario no tiene el prefijo, el dominio y la marca de test:hu19');
  if (typeof usuario.id !== 'string' || usuario.id === '') throw new ErrorSeguridad('id vacío o inválido');
  if (!registro.contiene(usuario.email)) throw new ErrorSeguridad('la cuenta no figura en el registro de cuentas que crea este script');
  const idRegistrado = registro.idDe(usuario.email);
  if (idRegistrado !== null && idRegistrado !== usuario.id) throw new ErrorSeguridad('el id no coincide con el que anotó el registro');
  if (usuario.app_metadata[MARCA] !== registro.corridaDe(usuario.email)) throw new ErrorSeguridad('la marca no es la de la corrida anotada en el registro');
  return true;
}

// Id (sub) de un access token, sin verificar la firma: sirve para comprobar que el token a usar es el de la cuenta de prueba.
export function subDelToken(token) {
  try {
    const carga = JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8'));
    return typeof carga.sub === 'string' ? carga.sub : null;
  } catch {
    return null;
  }
}

// Administradores desechables vivos: toda fila de `administradores` cuyo usuario de Auth lleve la marca (de cualquier corrida).
export async function adminsDesechablesRestantes({ admin }) {
  const { data, error } = await admin.from('administradores').select('user_id');
  if (error) throw new ErrorSeguridad(`no se pudo leer administradores (${error.code ?? 'sin código'})`);
  const vivos = [];
  for (const fila of data ?? []) {
    const { data: leido } = await admin.auth.admin.getUserById(fila.user_id);
    if (esMarcadaPropia(leido?.user)) vivos.push(fila.user_id);
  }
  return vivos;
}

// Cuentas desechables vivas, buscadas DIRECTAMENTE en Auth: prefijo `hu19-`, dominio de prueba Y marca, de cualquier corrida.
export async function cuentasDesechablesRestantes({ admin }) {
  const vivas = [];
  for (let pagina = 1; pagina <= 50; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new ErrorSeguridad(`no se pudo listar los usuarios (${error.code ?? 'sin código'})`);
    for (const u of data.users) if (esMarcadaPropia(u)) vivas.push({ id: u.id, email: u.email });
    if (data.users.length < 200) return vivas;
  }
  throw new ErrorSeguridad('hay más de 10 000 usuarios: no se pudo terminar de contar');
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

// ------------------------------------------------------------------------------------------------ entorno de la IA
// test:hu19 se corre SIN la IA abierta a todos: con «*» en COMPARATIVO_IA_CLIENTES_PERMITIDOS el backend podría mandar las fotos de prueba a un proveedor
// externo. Una lista de ids concretos o vacía es aceptable (las cuentas desechables no figuran en ella). Pura: sin red.
export function evaluarEntornoIa(env) {
  const lista = String(env?.COMPARATIVO_IA_CLIENTES_PERMITIDOS ?? '')
    .split(',')
    .map((e) => e.trim());
  if (lista.includes('*')) {
    throw new ErrorSeguridad('COMPARATIVO_IA_CLIENTES_PERMITIDOS contiene «*»: test:hu19 se corre SIN la IA abierta a todos (quita el «*» de backend/.env y reinicia el backend)');
  }
  return true;
}
