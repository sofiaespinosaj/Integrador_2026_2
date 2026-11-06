// HU45: prueba de punta a punta, por HTTP contra el backend, del aviso de privacidad y términos de uso del chat: el servidor exige
// que el cliente haya aceptado la versión vigente (tipo `chat`) para ENVIAR, para VER el historial y para MARCAR LEÍDO en un chat
// activo (403 con code AVISO_CHAT_PENDIENTE), y no se lo exige al conductor ni en los demás modos del chat.
//
// Uso (desde backend/, con un backend que ya tenga el build de HU45 y con `chat 1.0` publicada por legal:sync):
//   npm run test:hu45 -- --confirmo
//   HU45_API_URL=http://localhost:3100 npm run test:hu45 -- --confirmo      (otro puerto)
//
// Requiere backend/.env con SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y SUPABASE_PUBLISHABLE_KEY (no se imprimen). Las migraciones A y B de
// HU45 deben estar ejecutadas. NO llama a ningún servicio externo. NO cambia la política vigente ni publica versiones.
//
// Solo usa CUENTAS TEMPORALES que crea el propio script (correo hu45-<corrida>-<n>@example.com con la marca hu45_prueba) y las borra al
// terminar (también con SIGINT/SIGTERM), junto con sus servicios y mensajes; verifica «limpieza en 0». Escribe en la base compartida:
// lo ejecuta Sofía, con --confirmo.
import { cuerpoAvisoPendiente, mismoCuerpo } from './hu45-pruebas.mjs';
import { crearEntorno, exigirConfirmacion } from './hu45-entorno.mjs';

exigirConfirmacion(process.argv, 'test:hu45');
const API = (process.env.HU45_API_URL ?? 'http://localhost:3000').replace(/\/$/, '');
const entorno = await crearEntorno();
const { admin, CORRIDA, crearCuenta, sembrarServicio, limpiar, restos } = entorno;

const resultados = [];
const prueba = (nombre, ok, detalle = '') => {
  resultados.push(Boolean(ok));
  console.log(`${ok ? '✔ PASS' : '✘ FAIL'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
};
const titulo = (t) => console.log(`\n── ${t}`);

async function pedir(metodo, ruta, { token, cuerpo } = {}) {
  const opciones = {
    method: metodo,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(cuerpo !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    signal: AbortSignal.timeout(30_000),
  };
  if (cuerpo !== undefined) opciones.body = JSON.stringify(cuerpo);
  const res = await fetch(API + ruta, opciones);
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { status: res.status, body };
}
const ok = (r) => r.status === 200 || r.status === 201;
const sinCodigo = (r) => r.body && !('code' in r.body);

const mensajesDe = async (servicioId, remitenteId) => {
  const { data } = await admin.from('mensajes').select('id, remitente_id, leido_at, contenido').eq('servicio_id', servicioId);
  return (data ?? []).filter((m) => !remitenteId || m.remitente_id === remitenteId);
};
const filasChat = async (userId) => (await admin.from('aceptaciones_politica').select('version').eq('user_id', userId).eq('tipo', 'chat')).data ?? [];

for (const senal of ['SIGINT', 'SIGTERM']) {
  process.on(senal, async () => {
    console.log(`\n⚠ Señal ${senal}: se limpia lo creado en esta corrida antes de salir…`);
    await limpiar().catch((e) => console.log(`   ⚠ La limpieza falló: ${e.message}`));
    process.exit(senal === 'SIGINT' ? 130 : 143);
  });
}

let fallo = null;
try {
  console.log(`--- HU45 · aviso del chat · corrida ${CORRIDA} · API ${API} ---`);

  titulo('Preparación');
  const sinToken = await pedir('GET', '/servicios/00000000-0000-4000-8000-000000000000/chat/estado');
  if (sinToken.status === 404) throw new Error('El backend no responde en esa dirección o no tiene el chat. Levanta el contenedor y vuelve a intentar. No se tocó nada.');
  prueba('el backend responde y exige sesión (sin token → 401)', sinToken.status === 401, `estado ${sinToken.status}`);

  const publicado = await pedir('GET', '/legal/aviso-chat');
  if (publicado.status !== 200) throw new Error('No está publicada la versión vigente del aviso del chat (GET /legal/aviso-chat). Falta correr legal:sync (T-18). No se tocó nada.');
  const VERSION = publicado.body?.version;
  prueba('el aviso del chat está publicado (tipo chat) con una versión', publicado.body?.tipo === 'chat' && typeof VERSION === 'string', `versión ${VERSION}`);

  const C1 = await crearCuenta('cliente'); // el cliente del escenario principal: no ha aceptado el aviso
  const C2 = await crearCuenta('cliente'); // otro cliente: tampoco ha aceptado (aislamiento)
  const D = await crearCuenta('conductor');
  const X = await crearCuenta('cliente'); // cliente que NO participa en los servicios de C1
  const L = await crearCuenta('lavadero', { perfil: false });

  const S1 = await sembrarServicio(C1, { estado: 'conductor_asignado', conductor: D }); // chat ACTIVO
  const S2 = await sembrarServicio(C1, { estado: 'solicitado' }); // chat DESHABILITADO (sin conductor)
  const S3 = await sembrarServicio(C1, { estado: 'cancelado', conductor: D }); // chat SOLO LECTURA
  const S4 = await sembrarServicio(C2, { estado: 'conductor_asignado', conductor: D }); // chat activo de OTRO cliente
  const S5 = await sembrarServicio(C1, { estado: 'conductor_asignado', conductor: D }); // segundo chat activo de C1
  console.log('   cuentas (3 clientes, 1 conductor, 1 lavadero) y 5 servicios temporales creados');

  titulo('El aviso no es una política pendiente al iniciar sesión');
  let r = await pedir('GET', '/aceptaciones/pendientes', { token: C1.token });
  prueba('1. GET /aceptaciones/pendientes del cliente NO incluye «chat»', ok(r) && Array.isArray(r.body) && !r.body.some((p) => p.tipo === 'chat'), `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  r = await pedir('GET', '/aceptaciones/estado?tipo=chat', { token: C1.token });
  prueba('2. el estado del aviso del chat del cliente nuevo: aceptada = false', r.status === 200 && r.body?.aceptada === false && r.body?.versionVigente === VERSION && r.body?.aceptadoAt === null, `HTTP ${r.status}, ${JSON.stringify(r.body)}`);

  titulo('El conductor escribe antes de que el cliente acepte');
  r = await pedir('POST', `/servicios/${S1}/chat/mensajes`, { token: D.token, cuerpo: { contenido: 'Hola, ya voy en camino (prueba HU45)' } });
  prueba('3. el conductor envía sin que se le exija el aviso: 201 y se guarda', r.status === 201 && (await mensajesDe(S1, D.id)).length === 1, `HTTP ${r.status}`);
  r = await pedir('GET', `/servicios/${S1}/chat`, { token: D.token });
  prueba('3b. el conductor lee el historial como siempre: 200', r.status === 200 && Array.isArray(r.body?.mensajes), `HTTP ${r.status}`);

  titulo('Cliente SIN aceptar el aviso, chat activo (S1)');
  r = await pedir('POST', `/servicios/${S1}/chat/mensajes`, { token: C1.token, cuerpo: { contenido: 'Hola conductor (no debe guardarse)' } });
  prueba('4. enviar: 403 con el cuerpo EXACTO {statusCode, message, code}', r.status === 403 && mismoCuerpo(r.body, cuerpoAvisoPendiente('enviar mensajes')), `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  prueba('4b. y NO se guardó el mensaje del cliente', (await mensajesDe(S1, C1.id)).length === 0);

  r = await pedir('GET', `/servicios/${S1}/chat`, { token: C1.token });
  prueba('5. ver el historial: 403 con code AVISO_CHAT_PENDIENTE y sin mensajes en el cuerpo', r.status === 403 && mismoCuerpo(r.body, cuerpoAvisoPendiente('ver el chat')), `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  r = await pedir('PATCH', `/servicios/${S1}/chat/leido`, { token: C1.token });
  prueba('6. marcar leído: 403 con code AVISO_CHAT_PENDIENTE', r.status === 403 && mismoCuerpo(r.body, cuerpoAvisoPendiente('ver el chat')), `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  const delConductor = await mensajesDe(S1, D.id);
  prueba('6b. y el mensaje del conductor sigue SIN leer (el conductor no ve «leído» antes de tiempo)', delConductor.length === 1 && delConductor[0].leido_at === null);
  r = await pedir('GET', `/servicios/${S1}/chat/estado`, { token: C1.token });
  prueba('7. el estado del chat SIGUE respondiendo (la app necesita el modo)', r.status === 200 && r.body?.modo === 'activo', `HTTP ${r.status}, modo ${r.body?.modo ?? '—'}`);

  titulo('Otros modos y participantes: conservan sus errores de siempre, sin el código del aviso');
  r = await pedir('POST', `/servicios/${S2}/chat/mensajes`, { token: C1.token, cuerpo: { contenido: 'sin conductor' } });
  prueba('8. chat deshabilitado (sin conductor): 403 de modo, sin code', r.status === 403 && sinCodigo(r) && /se habilitará/.test(r.body?.message ?? ''), `HTTP ${r.status}, ${r.body?.message ?? '—'}`);
  r = await pedir('GET', `/servicios/${S2}/chat`, { token: C1.token });
  prueba('8b. leer un chat deshabilitado: 200 (sin exigir el aviso)', r.status === 200, `HTTP ${r.status}`);

  r = await pedir('POST', `/servicios/${S3}/chat/mensajes`, { token: C1.token, cuerpo: { contenido: 'cerrado' } });
  prueba('9. solo lectura: enviar da su 403 de modo, sin code', r.status === 403 && sinCodigo(r) && /solo lectura/.test(r.body?.message ?? ''), `HTTP ${r.status}, ${r.body?.message ?? '—'}`);
  r = await pedir('GET', `/servicios/${S3}/chat`, { token: C1.token });
  prueba('9b. solo lectura: leer el historial NO exige el aviso (200)', r.status === 200, `HTTP ${r.status}`);
  r = await pedir('PATCH', `/servicios/${S3}/chat/leido`, { token: C1.token });
  prueba('9c. solo lectura: marcar leído NO exige el aviso (200)', r.status === 200, `HTTP ${r.status}`);

  r = await pedir('POST', `/servicios/${S1}/chat/mensajes`, { token: X.token, cuerpo: { contenido: 'intruso' } });
  prueba('10. un cliente que no participa: 403 de participante, sin code', r.status === 403 && sinCodigo(r) && /participantes/.test(r.body?.message ?? ''), `HTTP ${r.status}, ${r.body?.message ?? '—'}`);
  r = await pedir('GET', `/servicios/${S1}/chat`, { token: X.token });
  prueba('10b. y no puede leer el historial: 403 sin code', r.status === 403 && sinCodigo(r), `HTTP ${r.status}`);

  titulo('Quién puede aceptar el aviso y con qué versión');
  for (const [etiqueta, cuenta] of [['conductor', D], ['lavadero', L]]) {
    r = await pedir('POST', '/aceptaciones', { token: cuenta.token, cuerpo: { tipo: 'chat', version: VERSION } });
    prueba(`11. ${etiqueta}: POST /aceptaciones { tipo: 'chat' } → 400 «no aplica»`, r.status === 400 && /no aplica/.test(r.body?.message ?? '') && (await filasChat(cuenta.id)).length === 0, `HTTP ${r.status}, ${r.body?.message ?? '—'}`);
  }
  r = await pedir('POST', '/aceptaciones', { token: C1.token, cuerpo: { tipo: 'chat', version: '0.0-hu45-no-vigente' } });
  prueba('12. versión que ya no es la vigente: 409 VERSION_NO_VIGENTE y no se registra nada', r.status === 409 && r.body?.code === 'VERSION_NO_VIGENTE' && (await filasChat(C1.id)).length === 0, `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  r = await pedir('POST', '/aceptaciones', { token: C1.token, cuerpo: { tipo: 'chat', version: '1 0;' } });
  prueba('12b. versión con formato inválido: 400', r.status === 400, `HTTP ${r.status}`);

  titulo('El cliente acepta');
  r = await pedir('POST', '/aceptaciones', { token: C1.token, cuerpo: { tipo: 'chat', version: VERSION } });
  prueba('13. POST /aceptaciones { tipo: chat, version } registra la versión vigente', ok(r) && r.body?.tipo === 'chat' && r.body?.version === VERSION, `HTTP ${r.status}, ${JSON.stringify(r.body)}`);
  r = await pedir('POST', '/aceptaciones', { token: C1.token, cuerpo: { tipo: 'chat', version: VERSION } });
  prueba('13b. aceptar otra vez (doble toque): no se duplica, una sola fila', ok(r) && (await filasChat(C1.id)).length === 1, `HTTP ${r.status}, filas ${(await filasChat(C1.id)).length}`);
  r = await pedir('GET', '/aceptaciones/estado?tipo=chat', { token: C1.token });
  prueba('13c. el estado pasa a aceptada = true con fecha', r.body?.aceptada === true && typeof r.body?.aceptadoAt === 'string' && !Number.isNaN(Date.parse(r.body.aceptadoAt)), `aceptadoAt ${r.body?.aceptadoAt ?? '—'}`);
  r = await pedir('GET', '/aceptaciones/pendientes', { token: C1.token });
  prueba('13d. y sigue sin haber documentos pendientes de registro', ok(r) && Array.isArray(r.body) && r.body.length === 0, `HTTP ${r.status}`);

  titulo('Cliente CON el aviso aceptado: todo funciona como antes');
  r = await pedir('POST', `/servicios/${S1}/chat/mensajes`, { token: C1.token, cuerpo: { contenido: 'Hola conductor, ¿a qué hora llegas? (prueba HU45)' } });
  prueba('14. enviar: 201 y se guarda', r.status === 201 && (await mensajesDe(S1, C1.id)).length === 1, `HTTP ${r.status}`);
  r = await pedir('GET', `/servicios/${S1}/chat`, { token: C1.token });
  prueba('15. ver el historial: 200 con los dos mensajes (el del conductor y el suyo)', r.status === 200 && Array.isArray(r.body?.mensajes) && r.body.mensajes.length === 2, `HTTP ${r.status}, mensajes ${r.body?.mensajes?.length ?? '—'}`);
  const despues = await mensajesDe(S1, D.id);
  prueba('15b. al ver el historial, el mensaje del conductor quedó leído', despues.length === 1 && despues[0].leido_at !== null);
  r = await pedir('PATCH', `/servicios/${S1}/chat/leido`, { token: C1.token });
  prueba('16. marcar leído: 200', r.status === 200, `HTTP ${r.status}`);
  r = await pedir('GET', `/servicios/${S5}/chat`, { token: C1.token });
  prueba('17. UNA aceptación sirve para todos sus servicios: el otro chat activo (S5) abre sin pedir el aviso', r.status === 200, `HTTP ${r.status}`);
  r = await pedir('POST', `/servicios/${S5}/chat/mensajes`, { token: C1.token, cuerpo: { contenido: 'segundo servicio (prueba HU45)' } });
  prueba('17b. y puede enviar en S5', r.status === 201, `HTTP ${r.status}`);

  titulo('La aceptación es de la cuenta, no de otra');
  r = await pedir('POST', `/servicios/${S4}/chat/mensajes`, { token: C2.token, cuerpo: { contenido: 'no debe guardarse' } });
  prueba('18. otro cliente que NO aceptó sigue bloqueado en su chat activo (S4): 403 AVISO_CHAT_PENDIENTE', r.status === 403 && mismoCuerpo(r.body, cuerpoAvisoPendiente('enviar mensajes')), `HTTP ${r.status}`);
  prueba('18b. y no se guardó nada de C2', (await mensajesDe(S4, C2.id)).length === 0);
  r = await pedir('POST', `/servicios/${S4}/chat/mensajes`, { token: D.token, cuerpo: { contenido: 'el conductor sí puede (prueba HU45)' } });
  prueba('18c. el conductor sigue pudiendo enviar en S4', r.status === 201, `HTTP ${r.status}`);

  titulo('El mensaje con teléfono se sigue enmascarando (HU23, sin cambios)');
  r = await pedir('POST', `/servicios/${S1}/chat/mensajes`, { token: C1.token, cuerpo: { contenido: 'Llámame al 3112223344' } });
  prueba('19. el teléfono se oculta al guardar', r.status === 201 && /\[teléfono oculto por seguridad\]/.test(r.body?.contenido ?? '') && !/3112223344/.test(r.body?.contenido ?? ''), `HTTP ${r.status}, ${r.body?.contenido ?? '—'}`);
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
