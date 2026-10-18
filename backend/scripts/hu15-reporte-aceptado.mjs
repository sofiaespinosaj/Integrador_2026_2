// HU15 · T22 — Ayudantes que comparten los scripts de integración que necesitan llevar un servicio más allá de «inspeccion_inicial» (test:hu09):
// desde la HU15 el conductor no pasa a «en_camino_lavadero» sin un reporte de estado inicial ACEPTADO por el cliente, así que hay que dejarlo
// aceptado por el camino REAL (la API y la base, no por atajos): inspección inicial cerrada con fotos SINTÉTICAS, reporte manual (IA apagada),
// envío del conductor y aceptación del cliente.
//
// Nada de esto toca cuentas: recibe las cuentas desechables que creó el script que lo llama y anota en `rastro.inspecciones` lo que crea para que
// ese script lo limpie (objetos de Storage incluidos). Las dependencias llegan por parámetro (no hay estado global ni variables de entorno).

import { randomUUID } from 'node:crypto';

export const BUCKET = 'inspecciones-fotos';
export const OBLIGATORIOS = [
  'frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo',
  'rueda_delantera_izquierda', 'rueda_delantera_derecha', 'rueda_trasera_izquierda', 'rueda_trasera_derecha', 'tablero',
];

const pausa = (ms) => new Promise((ok) => setTimeout(ok, ms));

// JPEG sintético (ruido generado por código, 640×360), el mismo tipo de relleno que usa test:hu15. Nunca una foto real.
export function fotoDeRelleno(jpeg, semilla = 7) {
  let a = semilla >>> 0;
  const aleatorio = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const ancho = 640;
  const alto = 360;
  const datos = Buffer.alloc(ancho * alto * 4);
  for (let p = 0; p < datos.length; p += 4) {
    const v = 30 + Math.floor(aleatorio() * 195);
    datos[p] = v;
    datos[p + 1] = v;
    datos[p + 2] = v;
    datos[p + 3] = 255;
  }
  return jpeg.encode({ data: datos, width: ancho, height: alto }, 80).data;
}

// Quita del bucket los objetos de las inspecciones de PRUEBA: las de los servicios dados y las anotadas. Solo carpetas cuyo nombre es el id de una
// inspección de este conjunto; nunca lista la raíz del bucket.
export async function borrarObjetosDeInspecciones({ admin, servicios, inspecciones, nota }) {
  const lista = new Set(inspecciones);
  if (servicios.size > 0) {
    const { data } = await admin.from('inspecciones').select('id').in('servicio_id', [...servicios]);
    for (const i of data ?? []) lista.add(i.id);
  }
  for (const inspeccionId of lista) {
    const { data } = await admin.storage.from(BUCKET).list(inspeccionId, { limit: 1000 });
    const rutas = (data ?? []).filter((o) => o.id).map((o) => `${inspeccionId}/${o.name}`);
    if (rutas.length > 0) {
      const { error } = await admin.storage.from(BUCKET).remove(rutas);
      if (error) nota(`⚠ no se pudieron borrar objetos de ${inspeccionId}: ${error.message}`);
    }
  }
}

export async function contarObjetos({ admin, inspecciones }) {
  let n = 0;
  for (const id of inspecciones) {
    const { data } = await admin.storage.from(BUCKET).list(id, { limit: 1000 });
    n += (data ?? []).filter((o) => o.id).length;
  }
  return n;
}

async function subirObjeto(admin, ruta, bytes) {
  let ultimo = null;
  for (let intento = 1; intento <= 3; intento++) {
    ({ error: ultimo } = await admin.storage.from(BUCKET).upload(ruta, bytes, { contentType: 'image/jpeg', upsert: false }));
    if (!ultimo) return;
    await pausa(1500 * intento);
  }
  throw new Error(`No se pudo subir el objeto de prueba (${ultimo.message})`);
}

// Deja el reporte de `servicioId` ACEPTADO. El servicio debe estar en «inspeccion_inicial» y asignado a `conductor`; `cliente` es su dueño.
// `http_(metodo, ruta, { token, cuerpo })` devuelve { status, body }. Lanza Error con el paso y el HTTP si algo no sale como en la app.
export async function dejarReporteAceptado({ admin, http_, jpeg, rastro, nota = () => {}, cliente, conductor, servicioId }) {
  const exigir = (ok, paso, r) => {
    if (!ok) throw new Error(`${paso}: HTTP ${r?.status} ${JSON.stringify(r?.body)?.slice(0, 200)}`);
  };
  const base = `/servicios/${servicioId}`;

  const abierta = await http_('POST', `${base}/inspeccion`, { token: conductor.token, cuerpo: {} });
  exigir(abierta.status === 200, 'No se pudo abrir la inspección', abierta);
  const { data: insp } = await admin.from('inspecciones').select('id').eq('servicio_id', servicioId).eq('tipo', 'inicial').maybeSingle();
  if (!insp) throw new Error('La inspección abierta no figura en la base');
  rastro.inspecciones.push(insp.id);

  const bytes = fotoDeRelleno(jpeg);
  for (const angulo of OBLIGATORIOS) {
    const ruta = `${insp.id}/${randomUUID()}.jpg`;
    await subirObjeto(admin, ruta, bytes);
    const { data, error } = await admin.rpc('hu13_registrar_toma', {
      p_inspeccion_id: insp.id, p_angulo: angulo, p_clave_toma: randomUUID(), p_ruta: ruta, p_metricas: null, p_aceptable: true, p_problemas: [], p_max_intentos: 8,
    });
    if (error) throw new Error(`hu13_registrar_toma falló para ${angulo}: ${error.code}`);
    const confirmada = await http_('POST', `${base}/inspeccion/fotos/${data.foto.id}/confirmar`, { token: conductor.token, cuerpo: {} });
    exigir(confirmada.status === 200, `No se pudo confirmar ${angulo}`, confirmada);
  }
  const cierre = await http_('POST', `${base}/inspeccion/cerrar`, { token: conductor.token, cuerpo: {} });
  exigir(cierre.status === 200, 'No se pudo cerrar la inspección', cierre);

  const creado = await http_('POST', `${base}/reporte-inicial`, { token: conductor.token, cuerpo: {} });
  exigir(creado.status === 201 || creado.status === 200, 'No se pudo crear el reporte', creado);
  const { data: reporte } = await admin.from('reportes_estado_inicial').select('id, estado').eq('servicio_id', servicioId).neq('estado', 'reemplazado').maybeSingle();
  if (reporte?.estado !== 'borrador_manual') throw new Error(`El reporte nació «${reporte?.estado}» y no «borrador_manual»: ¿está encendida la IA (DANOS_IA_ACTIVA)? Esta prueba espera la IA apagada`);

  const enviado = await http_('POST', `${base}/reporte-inicial/enviar`, { token: conductor.token, cuerpo: {} });
  exigir(enviado.status === 200, 'No se pudo enviar el reporte', enviado);
  const aceptado = await http_('POST', `${base}/reporte-inicial/responder`, { token: cliente.token, cuerpo: { aceptar: true } });
  exigir(aceptado.status === 200 && aceptado.body?.resultado === 'aceptado', 'No se pudo aceptar el reporte', aceptado);
  nota(`Reporte aceptado por el camino real (${OBLIGATORIOS.length} fotos sintéticas, inspección cerrada, envío y aceptación del cliente).`);
  return { inspeccionId: insp.id, reporteId: reporte.id };
}
