// HU45: comprueba contra Supabase real, con tokens de usuarios de la app, que
//  1. NADIE con sesión (cliente participante, conductor participante, otro usuario) ni un anónimo puede INSERTAR directo en `mensajes`
//     (migración B de HU45: no hay política INSERT; la API, con la llave de servicio, es el único escritor);
//  2. lo demás de `mensajes` sigue como estaba: el participante LEE sus mensajes, el receptor puede marcar `leido_at`, el remitente no
//     puede marcar los suyos y un no participante no ve nada;
//  3. el trigger de teléfonos sigue enmascarando (la API escribe con la llave de servicio y el trigger corre igual);
//  4. el tipo `chat` es aceptable en `aceptaciones_politica` (migración A): la versión ACTIVA se acepta con el token propio, una versión
//     que no existe o un tipo inventado se rechazan, y nadie puede aceptar a nombre de otra persona.
//
// Uso (desde backend/): npm run test:rls:hu45 -- --confirmo — requiere backend/.env con SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y
// SUPABASE_PUBLISHABLE_KEY (no se imprimen). Las migraciones A y B de HU45 y `legal:sync` (chat 1.0) deben estar ejecutados. NO llama a
// ningún servicio externo ni al backend.
//
// Misma regla de seguridad que test:hu45: solo conoce las cuentas que ÉL crea (hu45-<corrida>-<n>@example.com + marca hu45_prueba), no
// recibe correos, ids ni tokens, y relee el usuario antes de borrarlo. Escribe en la base compartida (cuentas, un servicio y mensajes de
// prueba que luego borra): lo ejecuta Sofía.
import { crearEntorno, exigirConfirmacion } from './hu45-entorno.mjs';

exigirConfirmacion(process.argv, 'test:rls:hu45');
const entorno = await crearEntorno();
const { admin, publico, CORRIDA, crearCuenta, sembrarServicio, limpiar, restos } = entorno;

const resultados = [];
const prueba = (nombre, ok, detalle = '') => {
  resultados.push(Boolean(ok));
  console.log(`${ok ? '✔ PASS' : '✘ FAIL'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
};
const titulo = (t) => console.log(`\n── ${t}`);
const codigo = (e) => (e ? `${e.code ?? e.statusCode ?? e.message ?? '?'}` : 'sin error');

// Un insert directo «no pasó» si hay error O si no quedó ninguna fila nueva (RLS puede devolver error o dejar 0 filas).
async function intentarInsertar(cliente, fila) {
  const { data, error } = await cliente.from('mensajes').insert(fila).select('id');
  return { error, filas: data?.length ?? 0 };
}
const contarMensajes = async (servicioId) => (await admin.from('mensajes').select('id', { count: 'exact', head: true }).eq('servicio_id', servicioId)).count ?? 0;

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    console.log(`\n⚠ Señal ${senal}: se limpia lo creado en esta corrida antes de salir…`);
    await limpiar().catch((e) => console.log(`   ⚠ La limpieza falló: ${e.message}`));
    process.exit(senal === 'SIGINT' ? 130 : 143);
  });
}

let fallo = null;
try {
  console.log(`--- HU45 · RLS de mensajes y tipo chat · corrida ${CORRIDA} ---`);

  titulo('Preparación');
  const { data: vigente, error: eVigente } = await admin.from('documentos_legales').select('version').eq('tipo', 'chat').eq('activo', true);
  if (eVigente) throw new Error(`No se pudo leer documentos_legales: ${eVigente.message}`);
  if (vigente?.length !== 1) throw new Error('No hay exactamente una versión activa del tipo chat: falta la migración A o legal:sync (T-18). No se tocó nada.');
  const VERSION = vigente[0].version;

  const C = await crearCuenta('cliente'); // participante (cliente)
  const D = await crearCuenta('conductor'); // participante (conductor)
  const X = await crearCuenta('cliente'); // no participa
  const S = await sembrarServicio(C, { estado: 'conductor_asignado', conductor: D });
  console.log(`   chat activo de prueba creado; aviso del chat vigente: ${VERSION}`);

  titulo('1. Nadie inserta directo en mensajes (migración B)');
  const fila = (remitente, texto) => ({ servicio_id: S, remitente_id: remitente.id, contenido: texto });
  for (const [etiqueta, cuenta, remitente] of [
    ['cliente participante', C, C],
    ['conductor participante', D, D],
    ['usuario que no participa', X, X],
  ]) {
    const r = await intentarInsertar(cuenta.cliente, fila(remitente, `intento directo de ${etiqueta}`));
    prueba(`1. ${etiqueta}: insert directo rechazado`, r.error !== null || r.filas === 0, `${codigo(r.error)}, filas ${r.filas}`);
  }
  const anonimo = await intentarInsertar(publico(), fila(C, 'intento anónimo'));
  prueba('1d. anónimo: insert directo rechazado', anonimo.error !== null || anonimo.filas === 0, `${codigo(anonimo.error)}, filas ${anonimo.filas}`);
  const suplantado = await intentarInsertar(D.cliente, fila(C, 'conductor firmando como el cliente'));
  prueba('1e. suplantar a otro remitente: rechazado', suplantado.error !== null || suplantado.filas === 0, `${codigo(suplantado.error)}, filas ${suplantado.filas}`);
  prueba('1f. y no quedó NINGÚN mensaje en la base', (await contarMensajes(S)) === 0, `mensajes ${await contarMensajes(S)}`);

  titulo('2. Lo demás de mensajes sigue igual');
  // La API escribe con la llave de servicio: se imita aquí con la misma llave.
  const { data: m1, error: e1 } = await admin.from('mensajes').insert({ servicio_id: S, remitente_id: D.id, contenido: 'mensaje del conductor (prueba HU45)' }).select('id').single();
  if (e1) throw new Error(`No se pudo sembrar el mensaje: ${e1.message}`);
  const { data: m2, error: e2 } = await admin.from('mensajes').insert({ servicio_id: S, remitente_id: C.id, contenido: 'mensaje del cliente (prueba HU45)' }).select('id').single();
  if (e2) throw new Error(`No se pudo sembrar el mensaje: ${e2.message}`);
  prueba('2. la llave de servicio SÍ escribe (es la vía de la API)', Boolean(m1?.id && m2?.id));

  let r = await C.cliente.from('mensajes').select('id').eq('servicio_id', S);
  prueba('2a. el cliente participante lee los mensajes de su servicio', !r.error && r.data?.length === 2, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  r = await D.cliente.from('mensajes').select('id').eq('servicio_id', S);
  prueba('2b. el conductor participante lee los mensajes de su servicio', !r.error && r.data?.length === 2, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  r = await X.cliente.from('mensajes').select('id').eq('servicio_id', S);
  prueba('2c. quien no participa NO ve ninguno', !r.error && (r.data?.length ?? 0) === 0, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  r = await publico().from('mensajes').select('id').eq('servicio_id', S);
  prueba('2d. un anónimo NO ve ninguno', (r.data?.length ?? 0) === 0, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);

  const ahora = new Date().toISOString();
  r = await C.cliente.from('mensajes').update({ leido_at: ahora }).eq('id', m1.id).select('id');
  prueba('2e. el receptor (cliente) puede marcar leído el mensaje del conductor', !r.error && r.data?.length === 1, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  r = await C.cliente.from('mensajes').update({ leido_at: ahora }).eq('id', m2.id).select('id');
  prueba('2f. el remitente NO puede marcar leído su propio mensaje', (r.data?.length ?? 0) === 0, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  r = await X.cliente.from('mensajes').update({ leido_at: ahora }).eq('id', m2.id).select('id');
  prueba('2g. quien no participa NO puede marcar leído', (r.data?.length ?? 0) === 0, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  r = await C.cliente.from('mensajes').update({ contenido: 'editado' }).eq('id', m1.id).select('id');
  const { data: intacto } = await admin.from('mensajes').select('contenido').eq('id', m1.id).single();
  // HALLAZGO INFORMATIVO (no cuenta como fallo de HU45; es de HU23): las políticas de UPDATE limitan FILAS, no columnas. Si esta línea
  // sale con ⚠, un receptor puede reescribir el contenido del mensaje del otro con su token, lo que afecta la integridad de la auditoría.
  console.log(
    intacto?.contenido === 'mensaje del conductor (prueba HU45)'
      ? '   ✔ (informativo) el contenido del mensaje ajeno no se pudo editar'
      : `   ⚠ HALLAZGO (fuera de HU45, del chat de HU23): un receptor PUDO editar el contenido de un mensaje ajeno con su token (${codigo(r.error)}). Conviene limitar el UPDATE a la columna leido_at.`,
  );

  titulo('3. El trigger de teléfonos sigue activo');
  const { data: m3, error: e3 } = await admin.from('mensajes').insert({ servicio_id: S, remitente_id: C.id, contenido: 'Llámame al 3112223344' }).select('contenido').single();
  prueba('3. un celular escrito se guarda enmascarado', !e3 && /\[teléfono oculto por seguridad\]/.test(m3?.contenido ?? '') && !/3112223344/.test(m3?.contenido ?? ''), `${codigo(e3)}, contenido: ${m3?.contenido ?? '—'}`);

  titulo('4. El tipo chat en aceptaciones_politica (migración A)');
  r = await C.cliente.from('aceptaciones_politica').insert({ user_id: C.id, tipo: 'chat', version: VERSION }).select('tipo, version');
  prueba('4. el cliente acepta la versión ACTIVA del chat con su propio token', !r.error && r.data?.length === 1, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  r = await X.cliente.from('aceptaciones_politica').insert({ user_id: X.id, tipo: 'chat', version: '0.0-no-existe' }).select('tipo');
  prueba('4a. una versión que no existe se rechaza', r.error !== null || (r.data?.length ?? 0) === 0, `${codigo(r.error)}`);
  r = await X.cliente.from('aceptaciones_politica').insert({ user_id: X.id, tipo: 'chat_inventado', version: VERSION }).select('tipo');
  prueba('4b. un tipo inventado se rechaza (el CHECK lo conoce solo con «chat»)', r.error !== null || (r.data?.length ?? 0) === 0, `${codigo(r.error)}`);
  r = await X.cliente.from('aceptaciones_politica').insert({ user_id: C.id, tipo: 'chat', version: VERSION }).select('tipo');
  prueba('4c. nadie acepta a nombre de otra persona', r.error !== null || (r.data?.length ?? 0) === 0, `${codigo(r.error)}`);
  r = await X.cliente.from('aceptaciones_politica').select('tipo').eq('user_id', C.id).eq('tipo', 'chat');
  prueba('4d. y nadie ve la aceptación de otra persona', (r.data?.length ?? 0) === 0, `${codigo(r.error)}, filas ${r.data?.length ?? '—'}`);
  const { count: aceptadasX } = await admin.from('aceptaciones_politica').select('user_id', { count: 'exact', head: true }).eq('user_id', X.id).eq('tipo', 'chat');
  prueba('4e. el usuario X no quedó con ninguna aceptación del chat', (aceptadasX ?? 0) === 0);
} catch (e) {
  fallo = e;
  console.log(`\n✘ ABORTADA: ${e.message}`);
} finally {
  titulo('Limpieza');
  try {
    await limpiar();
    const r = await restos();
    const total = Object.values(r).reduce((a, b) => a + b, 0);
    prueba('limpieza en 0: sin cuentas, aceptaciones, perfiles, servicios, vehículos ni mensajes de la corrida', total === 0, JSON.stringify(r));
  } catch (e) {
    prueba('limpieza', false, e.message);
  }
}

const fallos = resultados.filter((x) => !x).length;
console.log(`\n${fallo ? 'Corrida ABORTADA. ' : ''}${resultados.length - fallos}/${resultados.length} pruebas en verde${fallos ? `, ${fallos} FALLARON` : ''}.`);
process.exit(fallo || fallos > 0 ? 1 : 0);
