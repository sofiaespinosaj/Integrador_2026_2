// HU44 · test:hu44 y test:rls:hu44 · Ayudas SIN RED, con prueba aparte (hu44-pruebas.spec.ts).
//  · Seguridad (como RNF-04 de HU33): los scripts solo conocen las cuentas que ELLOS crean en esta corrida (correo hu44-<corrida>-<n>@example.com
//    y app_metadata.hu44_prueba). Antes de borrar nada se relee el usuario y se exigen las tres cosas a la vez. NO reciben correos, ids ni tokens.
//  · JPEG armados a mano, solo con ESTRUCTURA (el backend de fotos de perfil valida firma, tamaño y EXIF; no decodifica píxeles).

export const DOMINIO = 'example.com';
export const PREFIJO = 'hu44-';

export class ErrorSeguridad extends Error {
  constructor(mensaje) {
    super(`[seguridad HU44] ${mensaje}`);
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
  if (usuario.app_metadata?.hu44_prueba !== corrida) throw new ErrorSeguridad('falta la marca hu44_prueba de esta corrida');
  return true;
}

// Barrido de restos de una corrida anterior caída: prefijo `hu44-`, dominio de prueba Y marca hu44_prueba (de cualquier corrida).
export function esRestoPropio(usuario) {
  const correo = typeof usuario?.email === 'string' ? usuario.email : '';
  return correo.startsWith(PREFIJO) && correo.endsWith(`@${DOMINIO}`) && typeof usuario?.app_metadata?.hu44_prueba === 'string';
}

// ---------------------------------------------------------------------------------------------- JPEG a mano
const u16 = (n) => Buffer.from([(n >> 8) & 255, n & 255]);
const segmento = (marcador, carga) => Buffer.concat([Buffer.from([0xff, marcador]), u16(carga.length + 2), carga]);

// APP1 «Exif» con orientación y, opcionalmente, una sub-IFD de GPS (little endian).
function exif({ orientacion = 1, gps = false } = {}) {
  const w16 = (n) => Buffer.from([n & 255, n >> 8]);
  const w32 = (n) => Buffer.from([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24]);
  const entradas = [];
  const cuantas = 1 + (gps ? 1 : 0);
  const tamanoIfd0 = 2 + cuantas * 12 + 4;
  entradas.push(Buffer.concat([w16(0x0112), w16(3), w32(1), w16(orientacion), Buffer.from([0, 0])]));
  if (gps) entradas.push(Buffer.concat([w16(0x8825), w16(4), w32(1), w32(8 + tamanoIfd0)]));
  const ifd0 = Buffer.concat([w16(cuantas), ...entradas, w32(0)]);
  const ifdGps = gps ? Buffer.concat([w16(1), Buffer.concat([w16(1), w16(2), w32(2), Buffer.from('N\0\0\0')]), w32(0)]) : Buffer.alloc(0);
  const tiff = Buffer.concat([Buffer.from('II'), w16(42), w32(8), ifd0, ifdGps]);
  return segmento(0xe1, Buffer.concat([Buffer.from('Exif\0\0'), tiff]));
}

// JPEG con la ESTRUCTURA correcta (firma, DQT, SOF0, DHT, SOS, datos, EOI) y, a elección, EXIF con GPS, orientación, cola pegada
// después del fin de imagen y relleno para llegar a un peso.
export function jpegDePrueba({ ancho = 400, alto = 400, orientacion = null, gps = false, cola = null, pesoMinimo = 0 } = {}) {
  const dqt = segmento(0xdb, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 1)]));
  const sof = segmento(0xc0, Buffer.from([8, alto >> 8, alto & 255, ancho >> 8, ancho & 255, 1, 1, 0x11, 0]));
  const dht = segmento(0xc4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([0])]));
  const sos = segmento(0xda, Buffer.from([1, 1, 0, 0, 63, 0]));
  const partes = [Buffer.from([0xff, 0xd8])];
  if (orientacion !== null || gps) partes.push(exif({ orientacion: orientacion ?? 1, gps }));
  partes.push(dqt, sof, dht, sos, Buffer.from([0x12, 0x34, 0x56]), Buffer.from([0xff, 0xd9]));
  let jpeg = Buffer.concat(partes);
  if (cola) jpeg = Buffer.concat([jpeg, Buffer.from(cola)]);
  if (pesoMinimo > jpeg.length) jpeg = Buffer.concat([jpeg, Buffer.alloc(pesoMinimo - jpeg.length, 0x41)]);
  return jpeg;
}

// Un PNG (firma de PNG) para probar que el servidor decide por la FIRMA y no por el nombre ni el tipo declarado.
export const pngFalso = () => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);

export const DOS_MB = 2 * 1024 * 1024;

// ---------------------------------------------------------------------------------------------- soporte: retirar una foto indebida
// Argumentos de `npm run soporte:foto-hu44 -- --usuario <uuid> --motivo "<texto>" [--confirmo]`. Sin --confirmo solo MUESTRA qué haría.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function analizarArgumentosRetiro(argv) {
  let usuario = null;
  let motivo = null;
  let confirmo = false;
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--confirmo') confirmo = true;
    else if (a === '--usuario' || a === '--motivo') {
      const valor = argv[i + 1];
      if (typeof valor !== 'string' || valor.startsWith('--')) return { ok: false, error: `Falta el valor de ${a}` };
      if (a === '--usuario') usuario = valor;
      else motivo = valor;
      i += 1;
    } else return { ok: false, error: `Argumento no permitido: ${a}` };
  }
  if (usuario === null || !UUID.test(usuario)) return { ok: false, error: 'Falta --usuario con el id (uuid) de la cuenta' };
  if (motivo === null || motivo.trim().length < 10) return { ok: false, error: 'Falta --motivo (mínimo 10 caracteres): queda en el registro del retiro' };
  return { ok: true, usuario: usuario.toLowerCase(), motivo: motivo.trim().slice(0, 200), confirmo };
}
