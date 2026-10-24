// HU15 · test:hu15 · Reglas de seguridad: NINGÚN camino del script puede borrar una cuenta real, y ningún administrador
// desechable puede quedar vivo con poder real.
//
// Toda la decisión vive aquí, en funciones pequeñas y sin red que se prueban aparte (hu15-seguridad.spec.ts):
//  - El script solo conoce las cuentas que ÉL crea. No recibe correos, ids ni tokens de fuera.
//  - Cada cuenta lleva un correo `hu15-<corrida>-<n>@example.com`, `app_metadata.hu15_prueba = <corrida>` y contraseña ALEATORIA.
//  - Antes de CUALQUIER borrado se vuelve a leer el usuario y se exigen las tres cosas a la vez (id creado en esta corrida,
//    prefijo y marca). Si algo falla, se lanza ErrorSeguridad y la corrida se aborta.
//  - REGISTRO PERSISTENTE (un archivo local con una línea por hecho): el script anota el correo ANTES de crear la cuenta y el
//    id justo después. Si una corrida muere sin pasar por el `finally` (kill, corte de red), la siguiente barre sus huérfanos,
//    pero SOLO si la cuenta cumple las tres a la vez: prefijo `hu15-` + dominio de prueba, la marca en app_metadata Y figura en
//    ese registro (y, si el registro conoce su id, coincide). Nunca por un correo escrito a mano ni sin marca.
//  - Al terminar se cuentan los administradores desechables que quedan (cualquier cuenta con la marca en `administradores`).

import { randomBytes } from 'node:crypto';

export const DOMINIO = 'example.com';
export const PREFIJO = 'hu15-';
export const MARCA = 'hu15_prueba';

export class ErrorSeguridad extends Error {
  constructor(mensaje) {
    super(`[seguridad test:hu15] ${mensaje}`);
    this.name = 'ErrorSeguridad';
  }
}

export const prefijoCorreo = (corrida) => `${PREFIJO}${corrida}-`;
export const correoDe = (corrida, n) => `${prefijoCorreo(corrida)}${n}@${DOMINIO}`;

// Contraseña aleatoria por cuenta (nunca fija). Solo se imprime la del cliente en --manual.
export const contrasenaAleatoria = () => `Hu15-${randomBytes(18).toString('base64url')}`;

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

// Prefijo `hu15-`, dominio de prueba y marca de CUALQUIER corrida. Es condición necesaria, NO suficiente, para tocar un huérfano.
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

// ¿Se puede borrar este usuario como huérfano de una corrida anterior? Las TRES cosas a la vez: marcado (prefijo, dominio y
// marca) Y presente en el registro Y, si el registro conoce su id, que coincida. Lanza ErrorSeguridad si no.
export function evaluarHuerfano({ usuario, registro }) {
  if (!esMarcadaPropia(usuario)) throw new ErrorSeguridad('el usuario no tiene el prefijo, el dominio y la marca de test:hu15');
  if (typeof usuario.id !== 'string' || usuario.id === '') throw new ErrorSeguridad('id vacío o inválido');
  if (!registro.contiene(usuario.email)) throw new ErrorSeguridad('la cuenta no figura en el registro de cuentas que crea este script');
  const idRegistrado = registro.idDe(usuario.email);
  if (idRegistrado !== null && idRegistrado !== usuario.id) throw new ErrorSeguridad('el id no coincide con el que anotó el registro');
  if (usuario.app_metadata[MARCA] !== registro.corridaDe(usuario.email)) throw new ErrorSeguridad('la marca no es la de la corrida anotada en el registro');
  return true;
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

// Administradores desechables vivos: toda fila de `administradores` cuyo usuario de Auth lleve la marca (de cualquier corrida).
// `admin` es el cliente de Supabase con la llave de servicio. Devuelve el conjunto de ids (el script exige que quede vacío).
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

// Cuentas desechables vivas, buscadas DIRECTAMENTE en Auth (no en el registro del directorio temporal): toda cuenta con el
// prefijo `hu15-`, el dominio de prueba Y la marca en app_metadata, de cualquier corrida. El script exige que no quede ninguna.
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

// ------------------------------------------------------------------------------------------ argumentos y paso de eliminación
// El script NO recibe correos, ids ni tokens: solo estas banderas. `--con-eliminacion` añade el paso que elimina una cuenta desechable con
// DELETE /cuenta (usa anonimizar_cuenta, función compartida de la HU33, que la migración D de la HU15 modifica).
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
  // En seco solo LISTA el paso (no escribe, no hace falta confirmar). En cualquier otro modo, sin --confirmo se niega.
  if (conEliminacion && modo !== '--prueba-en-seco' && !confirmado) throw new ErrorSeguridad('--con-eliminacion se niega sin --confirmo');
  return { modo, confirmado, conEliminacion, seco: modo === '--prueba-en-seco' };
}

// md5 (sin \r) del cuerpo de anonimizar_cuenta: el de la HU33 («viejo») y el de la migración D de la HU15 («nuevo»).
export const MD5_ANONIMIZAR_HU33 = '37b2d1cf778a4222445e05f3a69840a8';
export const MD5_ANONIMIZAR_HU15 = '3c000832dcf552bcc03964e0c754a449';
// HU19 (migración C) extiende anonimizar_cuenta SIN quitar nada de la migración D de HU15: su cuerpo es el de HU15-D más los UPDATE de HU19. Si la base ya tiene
// la de HU19, la migración D de HU15 sigue aplicada (el paso de eliminación de este script puede correr).
export const MD5_ANONIMIZAR_HU19 = 'fc42536a878f76cf4f600656282f1131';

export function estadoDeMigracionD(md5) {
  if (md5 === MD5_ANONIMIZAR_HU15 || md5 === MD5_ANONIMIZAR_HU19) return 'aplicada';
  if (md5 === MD5_ANONIMIZAR_HU33) return 'sin_aplicar';
  return 'desconocida';
}

// El paso de eliminación SOLO corre con la migración D aplicada: lanza ErrorSeguridad en cualquier otro caso (sin aplicar, desconocida, ausente).
export function exigirMigracionD(md5) {
  const estado = estadoDeMigracionD(typeof md5 === 'string' ? md5.trim().toLowerCase() : '');
  if (estado === 'aplicada') return true;
  if (estado === 'sin_aplicar') throw new ErrorSeguridad('la migración D no está aplicada (anonimizar_cuenta sigue siendo la de la HU33): el paso de eliminación se niega');
  throw new ErrorSeguridad('no se pudo confirmar la migración D (falta el md5 de anonimizar_cuenta o es otro): el paso de eliminación se niega');
}
