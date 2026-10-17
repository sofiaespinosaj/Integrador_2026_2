// HU15 — Ayudantes PUROS de crear-servicio-prueba-hu15.mjs (sin red, sin base, sin disco): leer y validar el entorno, marcar el servicio como de prueba,
// y planear las fotos con las reglas de HU13 ANTES de subir nada. Se prueban en servicio-prueba-hu15.spec.ts.

export class ErrorServicioPrueba extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = 'ErrorServicioPrueba';
  }
}

// El texto con el que empiezan las direcciones de los servicios de prueba. limpiar-reportes-de-prueba.sql los reconoce por este prefijo.
export const PREFIJO_MARCA = 'Servicio de prueba HU15';
// Reglas de HU13: JPEG, lado largo ≤ 1600 px (la app lo reduce antes de subir) y a lo sumo 5 MB (límite del bucket «inspecciones-fotos»).
export const LADO_LARGO_MAX = 1600;
export const MAX_BYTES_FOTO = 5 * 1024 * 1024;

const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PLACA = /^[A-Z]{3}\d{3}$/;
const NOMBRE_CARPETA = /^[A-Za-z0-9][A-Za-z0-9._-]{0,59}$/;
const ARCHIVO_DE_TOMA = /^([A-Za-z0-9_]+)\.(jpe?g)$/i;

// Las cuentas, la placa y el backend salen SOLO del entorno. Devuelve valores normalizados; los errores nombran variables, nunca valores.
export function leerEntorno(env) {
  const texto = (nombre) => (typeof env[nombre] === 'string' ? env[nombre].trim() : '');
  const faltan = ['HU15_CLIENTE_CORREO', 'HU15_CONDUCTOR_CORREO', 'HU15_PLACA'].filter((n) => texto(n) === '');
  if (faltan.length > 0) throw new ErrorServicioPrueba(`Faltan variables de entorno: ${faltan.join(', ')}.`);

  const clienteCorreo = texto('HU15_CLIENTE_CORREO').toLowerCase();
  const conductorCorreo = texto('HU15_CONDUCTOR_CORREO').toLowerCase();
  const placa = texto('HU15_PLACA').toUpperCase();
  const problemas = [];
  if (!CORREO.test(clienteCorreo)) problemas.push('HU15_CLIENTE_CORREO no parece un correo');
  if (!CORREO.test(conductorCorreo)) problemas.push('HU15_CONDUCTOR_CORREO no parece un correo');
  if (!PLACA.test(placa)) problemas.push('HU15_PLACA debe ser tres letras y tres números, sin guion');
  if (clienteCorreo === conductorCorreo) problemas.push('el cliente y el conductor deben ser cuentas distintas');

  // El script pide una sesión del conductor y la usa contra el backend: solo contra un backend LOCAL.
  const crudo = texto('HU15_API_URL') || 'http://localhost:3000';
  let api = null;
  try {
    const u = new URL(crudo);
    if (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.username === '' && u.password === '' && (u.pathname === '/' || u.pathname === '')) api = `${u.protocol}//${u.host}`;
  } catch {
    api = null;
  }
  if (api === null) problemas.push('HU15_API_URL debe ser http://localhost:<puerto> o http://127.0.0.1:<puerto>');

  if (problemas.length > 0) throw new ErrorServicioPrueba(`Entorno no válido: ${problemas.join('; ')}.`);
  return { clienteCorreo, conductorCorreo, placa, api };
}

export function marcaDeServicio(nombreCarpeta) {
  if (typeof nombreCarpeta !== 'string' || !NOMBRE_CARPETA.test(nombreCarpeta)) throw new ErrorServicioPrueba('El nombre de la carpeta de fotos solo admite letras, números, punto, guion y guion bajo (hasta 60).');
  return `${PREFIJO_MARCA} · fotos de ${nombreCarpeta}`;
}

// El nombre del archivo ES la toma de HU13 (frontal.jpg → «frontal»).
export function nombreDeToma(archivo) {
  const m = typeof archivo === 'string' ? ARCHIVO_DE_TOMA.exec(archivo) : null;
  if (!m) throw new ErrorServicioPrueba('Un archivo no tiene un nombre de toma válido (letras, números y guion bajo, con extensión .jpg o .jpeg).');
  return m[1].toLowerCase();
}

// Las reglas de HU13 sobre las fotos, ANTES de crear nada: cada nombre es una toma de la plantilla, sin repetidas; JPEG válido, sin girar, hasta 5 MB y de lado largo ≤ 1600 px;
// y están las obligatorias. `analizar` es el analizador de HU13 (se le pasa desde fuera). Devuelve las fotos en el orden de la plantilla, con los bytes LIMPIOS (sin EXIF).
export function planearFotos({ archivos, plantilla, analizar }) {
  const orden = new Map(plantilla.map((t) => [t.id, t.orden]));
  const vistas = new Set();
  const fotos = [];
  for (const archivo of archivos) {
    const angulo = nombreDeToma(archivo.nombre);
    if (!orden.has(angulo)) throw new ErrorServicioPrueba(`La toma «${angulo}» no existe en la plantilla de HU13.`);
    if (vistas.has(angulo)) throw new ErrorServicioPrueba(`Hay dos archivos para la toma «${angulo}».`);
    vistas.add(angulo);
    if (archivo.bytes.length === 0 || archivo.bytes.length > MAX_BYTES_FOTO) throw new ErrorServicioPrueba(`La foto de «${angulo}» pesa más de 5 MB (tamaño máximo del bucket) o está vacía.`);
    const analisis = analizar(archivo.bytes);
    if (!analisis.ok) throw new ErrorServicioPrueba(`La foto de «${angulo}» no es válida (${analisis.codigo}).`);
    if ((analisis.orientacionExif ?? 1) !== 1) throw new ErrorServicioPrueba(`La foto de «${angulo}» está girada (orientación EXIF): HU13 la rechaza.`);
    if (Math.max(analisis.ancho, analisis.alto) > LADO_LARGO_MAX) throw new ErrorServicioPrueba(`La foto de «${angulo}» tiene un lado largo de más de ${LADO_LARGO_MAX} px (máximo de HU13: ${LADO_LARGO_MAX} px).`);
    fotos.push({ angulo, limpio: analisis.limpio, ancho: analisis.ancho, alto: analisis.alto });
  }
  const faltan = plantilla.filter((t) => t.obligatorio && !vistas.has(t.id)).map((t) => t.id);
  if (faltan.length > 0) throw new ErrorServicioPrueba(`Faltan tomas obligatorias: ${faltan.join(', ')}.`);
  fotos.sort((a, b) => orden.get(a.angulo) - orden.get(b.angulo));
  const opcionalesFaltantes = [...plantilla].sort((a, b) => a.orden - b.orden).filter((t) => !t.obligatorio && !vistas.has(t.id)).map((t) => t.id);
  return { fotos, opcionalesFaltantes };
}

// La sesión que se obtuvo tiene que ser de la cuenta que se pidió (sin distinguir mayúsculas ni espacios).
export function correoCoincide(esperado, obtenido) {
  if (typeof esperado !== 'string' || typeof obtenido !== 'string') return false;
  const a = esperado.trim().toLowerCase();
  const b = obtenido.trim().toLowerCase();
  return a !== '' && a === b;
}
