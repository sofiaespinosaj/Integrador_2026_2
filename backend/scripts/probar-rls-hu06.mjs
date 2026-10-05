// HU06, T10: comprueba contra Supabase real que un cliente NO puede crear, cambiar ni borrar servicios con su
// token (solo el backend, con la llave de servicio), que solo ve los suyos, que el trigger deja el precio del
// catálogo aunque no se envíe o se envíe otro, que el historial se crea solo y que la llave foránea de
// vehiculo_id protege el borrado de vehículos. Crea dos cuentas cliente, sus filas en clientes, un vehículo,
// seis servicios (dos de las pruebas de lectura y cuatro de editar y cancelar) y un tipo de lavado inactivo temporales, y los borra al terminar.
// Los cambios y borrados de prueba se hacen SOLO contra filas temporales; del catálogo real solo se LEE.
// Uso (desde backend/): npm run test:rls   — necesita backend/.env con las tres claves de Supabase.
import { randomInt, randomUUID } from 'node:crypto';
process.loadEnvFile('.env');
const { createClient } = await import('@supabase/supabase-js');
const SIN = { persistSession: false, autoRefreshToken: false };
const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });

const resultados = [];
const prueba = (nombre, ok, detalle = '') => {
  resultados.push(ok);
  console.log(`${ok ? '✔' : '✘'} ${nombre}${detalle ? ' — ' + detalle : ''}`);
};
const codigo = (e) => (e ? `${e.code ?? '?'}` : 'sin error');
const filas = (r) => r.data?.length ?? 0;

// cedula, correo y placa son únicos en la base: valores aleatorios para no chocar con datos reales.
const stamp = Date.now();
const letras = () => Array.from({ length: 3 }, () => String.fromCharCode(65 + randomInt(26))).join('');
const nuevaPlaca = () => `${letras()}${String(randomInt(1000)).padStart(3, '0')}`;
const correos = [`hu06-rls-a-${stamp}@example.com`, `hu06-rls-b-${stamp}@example.com`];
const NOMBRE_INACTIVO = `hu06-rls-inactivo-${stamp}`;
const DIRECCION = 'DIRECCION DE PRUEBA RLS HU06';

const userIds = [];
const clienteIds = [];
const servicioIds = [];
let vehiculoId = null;
try {
  for (const email of correos) {
    const { data, error } = await admin.auth.admin.createUser({ email, password: 'Lavado2026', email_confirm: true, app_metadata: { role: 'cliente' } });
    if (error) throw error;
    userIds.push(data.user.id);
  }
  const sesion = async (email) => {
    const c = publico();
    const { error } = await c.auth.signInWithPassword({ email, password: 'Lavado2026' });
    if (error) throw error;
    return c;
  };
  const a = await sesion(correos[0]);
  const b = await sesion(correos[1]);

  for (const [i, userId] of userIds.entries()) {
    const { data, error } = await admin
      .from('clientes')
      .insert({
        user_id: userId,
        nombre: 'PruebaRLS',
        apellido: `HU06-${i}`,
        cedula: String(9_000_000_000 + randomInt(999_999_999)),
        correo: correos[i],
        rostro_verificado: false,
      })
      .select('id')
      .single();
    if (error) throw error;
    clienteIds.push(data.id);
  }
  const [clienteA, clienteB] = clienteIds;

  const { data: veh, error: eVeh } = await admin.from('vehiculos').insert({ cliente_id: clienteA, placa: nuevaPlaca() }).select('id').single();
  if (eVeh) throw eVeh;
  vehiculoId = veh.id;

  // Del catálogo real solo se LEE un tipo activo (para comparar el precio).
  const { data: tipoReal, error: eTipo } = await admin.from('tipos_lavado').select('id, precio_base').eq('activo', true).limit(1).single();
  if (eTipo) throw eTipo;
  const precioCatalogo = Number(tipoReal.precio_base);

  // Un tipo inactivo temporal (para probar el rechazo del trigger de precio).
  const { data: inactivo, error: eIn } = await admin
    .from('tipos_lavado')
    .insert({ id: randomUUID(), nombre: NOMBRE_INACTIVO, descripcion: 'prueba RLS', precio_base: 12345, activo: false })
    .select('id')
    .single();
  if (eIn) throw eIn;

  // Cuerpo de un servicio de prueba. NUNCA incluye precio salvo en la prueba que lo manda a propósito.
  const servicio = (extra = {}) => ({
    cliente_id: clienteA,
    vehiculo_id: vehiculoId,
    tipo_lavado_id: tipoReal.id,
    fecha_hora_recogida: '2030-01-01T15:00:00Z',
    direccion_recogida: DIRECCION,
    latitud_recogida: 0,
    longitud_recogida: 0,
    direccion_entrega: DIRECCION,
    latitud_entrega: 0,
    longitud_entrega: 0,
    ...extra,
  });
  const totalDe = async (clienteId) => (await admin.from('servicios').select('*', { count: 'exact', head: true }).eq('cliente_id', clienteId)).count;
  const historialDe = async (servicioId) => (await admin.from('historial_estados').select('estado, cambiado_por').eq('servicio_id', servicioId)).data ?? [];

  // --- El backend (llave de servicio) sí crea: el trigger fija el precio del catálogo ---
  const s1 = randomUUID();
  let r = await admin.from('servicios').insert(servicio({ id: s1 })).select('id, precio, estado').single();
  if (!r.error) servicioIds.push(s1);
  prueba(
    'INSERT con la llave de servicio OMITIENDO precio funciona y queda con el precio del catálogo',
    !r.error && Number(r.data.precio) === precioCatalogo && r.data.estado === 'solicitado',
    `precio ${r.data?.precio ?? '—'} (catálogo ${precioCatalogo}), estado ${r.data?.estado ?? '—'}, código ${codigo(r.error)}`,
  );
  const s2 = randomUUID();
  r = await admin.from('servicios').insert(servicio({ id: s2, precio: 1 })).select('id, precio').single();
  if (!r.error) servicioIds.push(s2);
  prueba(
    'INSERT mandando un precio DISTINTO termina con el precio del catálogo',
    !r.error && Number(r.data.precio) === precioCatalogo,
    `precio guardado ${r.data?.precio ?? '—'} (se mandó 1; catálogo ${precioCatalogo})`,
  );
  const sInactivo = randomUUID();
  r = await admin.from('servicios').insert(servicio({ id: sInactivo, tipo_lavado_id: inactivo.id })).select('id');
  const existeInactivo = (await admin.from('servicios').select('*', { count: 'exact', head: true }).eq('id', sInactivo)).count;
  prueba(
    'un tipo de lavado INACTIVO falla con «El tipo de lavado no existe o no está activo» y no crea nada',
    r.error !== null && /no existe o no est[aá] activo/i.test(r.error.message ?? '') && existeInactivo === 0,
    `código ${codigo(r.error)}, filas creadas ${existeInactivo}`,
  );

  // --- Historial ---
  const h1 = await historialDe(s1);
  prueba(
    'el historial tiene un registro «solicitado» con cambiado_por nulo (creado por el trigger)',
    h1.length === 1 && h1[0].estado === 'solicitado' && h1[0].cambiado_por === null,
    `registros ${h1.length}, estado ${h1[0]?.estado ?? '—'}, cambiado_por ${h1[0]?.cambiado_por ?? 'nulo'}`,
  );
  r = await admin.from('servicios').insert(servicio({ id: s1 }));
  prueba('un id repetido falla con 23505 y no duplica el historial', r.error?.code === '23505' && (await historialDe(s1)).length === 1, `código ${codigo(r.error)}`);

  // --- Con el token del cliente: no puede crear, cambiar ni borrar; solo ve lo suyo ---
  const antes = await totalDe(clienteA);
  r = await a.from('servicios').insert(servicio({ id: randomUUID() }));
  prueba('A NO puede insertar un servicio propio con su token', r.error?.code === '42501' && (await totalDe(clienteA)) === antes, `código ${codigo(r.error)}`);
  r = await a.from('servicios').insert(servicio({ id: randomUUID(), precio: 1 }));
  prueba('A NO puede insertar un servicio mandando un precio', r.error?.code === '42501' && (await totalDe(clienteA)) === antes, `código ${codigo(r.error)}`);
  r = await b.from('servicios').insert(servicio({ id: randomUUID() }));
  prueba('B NO puede insertar un servicio a nombre de A', r.error?.code === '42501' && (await totalDe(clienteA)) === antes, `código ${codigo(r.error)}`);
  r = await b.from('servicios').insert(servicio({ id: randomUUID(), cliente_id: clienteB }));
  prueba('B NO puede insertar un servicio propio con su token', r.error?.code === '42501' && (await totalDe(clienteB)) === 0, `código ${codigo(r.error)}`);

  r = await a.from('servicios').update({ indicaciones_acceso: 'ALTERADO' }).eq('id', s1).select();
  const trasEdicion = (await admin.from('servicios').select('indicaciones_acceso').eq('id', s1).single()).data;
  prueba('A NO puede modificar su servicio con su token', filas(r) === 0 && trasEdicion.indicaciones_acceso !== 'ALTERADO', `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await a.from('servicios').update({ estado: 'cancelado' }).eq('id', s1).select();
  const trasEstado = (await admin.from('servicios').select('estado').eq('id', s1).single()).data;
  prueba('A NO puede cancelar su servicio por la API', filas(r) === 0 && trasEstado.estado === 'solicitado', `filas afectadas ${filas(r)}, estado ${trasEstado.estado}`);
  r = await b.from('servicios').update({ indicaciones_acceso: 'ALTERADO' }).eq('id', s1).select();
  prueba('B NO puede modificar el servicio de A', filas(r) === 0, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await a.from('servicios').delete().eq('id', s1).select();
  prueba('A NO puede borrar su servicio con su token', filas(r) === 0 && (await totalDe(clienteA)) === antes, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await b.from('servicios').delete().eq('id', s1).select();
  prueba('B NO puede borrar el servicio de A', filas(r) === 0, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);

  r = await a.from('servicios').select('id');
  const verA = new Set((r.data ?? []).map((s) => s.id));
  prueba('A ve exactamente sus servicios (y ninguno ajeno)', !r.error && verA.size === 2 && verA.has(s1) && verA.has(s2), `ve ${verA.size}`);
  r = await b.from('servicios').select('id');
  prueba('B no ve ningún servicio de A', !r.error && !(r.data ?? []).some((s) => servicioIds.includes(s.id)), `ve ${filas(r)}`);
  r = await publico().from('servicios').select('id');
  prueba('sin sesión (llave pública sola) no se leen servicios', !(r.data ?? []).some((s) => servicioIds.includes(s.id)), `filas ${filas(r)}, código ${codigo(r.error)}`);

  // --- Historial: lectura de los participantes; ninguna escritura por token ---
  r = await a.from('historial_estados').select('estado').eq('servicio_id', s1);
  prueba('A lee el historial de su servicio', !r.error && filas(r) === 1, `filas ${filas(r)}`);
  r = await b.from('historial_estados').select('estado').eq('servicio_id', s1);
  prueba('B NO lee el historial del servicio de A', !r.error && filas(r) === 0, `filas ${filas(r)}`);
  r = await a.from('historial_estados').insert({ servicio_id: s1, estado: 'cancelado' });
  prueba('A NO puede escribir en el historial', r.error?.code === '42501' && (await historialDe(s1)).length === 1, `código ${codigo(r.error)}`);
  r = await a.from('historial_estados').update({ estado: 'cancelado' }).eq('servicio_id', s1).select();
  prueba('A NO puede modificar el historial', filas(r) === 0 && (await historialDe(s1))[0].estado === 'solicitado', `filas afectadas ${filas(r)}`);
  r = await a.from('historial_estados').delete().eq('servicio_id', s1).select();
  prueba('A NO puede borrar el historial', filas(r) === 0 && (await historialDe(s1)).length === 1, `filas afectadas ${filas(r)}`);
  // --- Editar y cancelar desde el backend (HU06, ampliación): UPDATE atómico con la llave de servicio ---
  // Son los mismos UPDATE que hace SupabaseServiciosRepositorio; aquí se prueban contra la base real, sobre
  // filas temporales creadas por este script. e1 se edita, e2 se cancela, e3 es de B (ajeno para A).
  const [e1, e2, e3, e4] = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
  for (const [id, clienteId] of [[e1, clienteA], [e2, clienteA], [e3, clienteB]]) {
    const ins = await admin.from('servicios').insert(servicio({ id, cliente_id: clienteId }));
    if (!ins.error) servicioIds.push(id);
    else throw ins.error;
  }
  const antesE1 = (await admin.from('servicios').select('updated_at, precio, estado').eq('id', e1).single()).data;
  const LIMITE = '2029-01-01T00:00:00.000Z';
  const DIRECCION_2 = `${DIRECCION} (editada)`;

  // Editar: WHERE id, cliente, estado «solicitado» y plazo; NO se manda precio, estado ni updated_at.
  r = await admin
    .from('servicios')
    .update({
      direccion_recogida: DIRECCION_2,
      latitud_recogida: 1,
      longitud_recogida: 2,
      direccion_entrega: DIRECCION_2,
      latitud_entrega: 1,
      longitud_entrega: 2,
      fecha_hora_recogida: '2030-01-02T15:00:00Z',
      indicaciones_acceso: 'EDITADO POR EL BACKEND',
    })
    .eq('id', e1)
    .eq('cliente_id', clienteA)
    .eq('estado', 'solicitado')
    .gte('fecha_hora_recogida', LIMITE)
    .select('direccion_recogida, direccion_entrega, precio, estado, indicaciones_acceso, updated_at')
    .maybeSingle();
  prueba(
    'el UPDATE de editar con la llave de servicio FUNCIONA (proteger_campos_servicio no lo bloquea) con entrega = recogida',
    !r.error && r.data?.direccion_recogida === DIRECCION_2 && r.data?.direccion_entrega === DIRECCION_2 && r.data?.indicaciones_acceso === 'EDITADO POR EL BACKEND',
    `código ${codigo(r.error)}, filas ${r.data ? 1 : 0}`,
  );
  prueba(
    'editar no cambia el precio ni el estado',
    Number(r.data?.precio) === Number(antesE1.precio) && Number(r.data?.precio) === precioCatalogo && r.data?.estado === 'solicitado',
    `precio ${r.data?.precio ?? '—'}, estado ${r.data?.estado ?? '—'}`,
  );
  prueba(
    'updated_at cambia solo (trigger servicios_updated_at) sin que el backend lo escriba',
    !!r.data && new Date(r.data.updated_at).getTime() > new Date(antesE1.updated_at).getTime(),
    `antes ${antesE1.updated_at}, después ${r.data?.updated_at ?? '—'}`,
  );

  // El UPDATE condicionado no toca lo que no cumple el WHERE.
  r = await admin.from('servicios').update({ indicaciones_acceso: 'NO DEBE PASAR' }).eq('id', e1).eq('cliente_id', clienteB).eq('estado', 'solicitado').select('id');
  prueba('editar con el cliente equivocado (el servicio es de otro) no afecta ninguna fila', !r.error && filas(r) === 0, `filas ${filas(r)}, código ${codigo(r.error)}`);
  r = await admin.from('servicios').update({ indicaciones_acceso: 'NO DEBE PASAR' }).eq('id', e1).eq('cliente_id', clienteA).eq('estado', 'cancelado').select('id');
  prueba('editar exigiendo otro estado no afecta ninguna fila', !r.error && filas(r) === 0, `filas ${filas(r)}, código ${codigo(r.error)}`);
  r = await admin.from('servicios').update({ indicaciones_acceso: 'NO DEBE PASAR' }).eq('id', e1).eq('cliente_id', clienteA).eq('estado', 'solicitado').gte('fecha_hora_recogida', '2031-01-01T00:00:00.000Z').select('id');
  prueba('editar con el plazo vencido (límite posterior a la recogida) no afecta ninguna fila', !r.error && filas(r) === 0, `filas ${filas(r)}, código ${codigo(r.error)}`);
  const trasNegativas = (await admin.from('servicios').select('indicaciones_acceso').eq('id', e1).single()).data;
  prueba('tras los intentos condicionados el servicio conserva la edición válida', trasNegativas.indicaciones_acceso === 'EDITADO POR EL BACKEND');

  // Con su token, A sigue sin poder cambiar el servicio que el backend acaba de editar.
  r = await a.from('servicios').update({ indicaciones_acceso: 'ALTERADO' }).eq('id', e1).select();
  prueba('A sigue sin poder modificar su servicio con su token tras la edición del backend', filas(r) === 0, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);

  // Cancelar: estado, hora y actor (cancelado_por = el usuario de la sesión), solo si sigue en «solicitado».
  const ahoraIso = new Date().toISOString();
  r = await admin
    .from('servicios')
    .update({ estado: 'cancelado', cancelado_at: ahoraIso, cancelado_por: userIds[0] })
    .eq('id', e2)
    .eq('cliente_id', clienteA)
    .eq('estado', 'solicitado')
    .select('estado, cancelado_at, cancelado_por, precio')
    .maybeSingle();
  prueba(
    'el UPDATE de cancelar con la llave de servicio FUNCIONA y deja estado, hora y actor',
    !r.error && r.data?.estado === 'cancelado' && r.data?.cancelado_por === userIds[0] && !!r.data?.cancelado_at,
    `código ${codigo(r.error)}, estado ${r.data?.estado ?? '—'}, actor ${r.data?.cancelado_por === userIds[0] ? 'el usuario' : (r.data?.cancelado_por ?? '—')}`,
  );
  const h2 = await historialDe(e2);
  prueba(
    'el historial recibe «cancelado» con cambiado_por nulo (llave de servicio, D-11) además del «solicitado» inicial',
    h2.length === 2 && h2.some((x) => x.estado === 'solicitado') && h2.some((x) => x.estado === 'cancelado' && x.cambiado_por === null),
    `registros ${h2.length}: ${h2.map((x) => `${x.estado}/${x.cambiado_por ?? 'nulo'}`).join(', ')}`,
  );
  r = await admin.from('servicios').update({ estado: 'cancelado', cancelado_at: ahoraIso, cancelado_por: userIds[0] }).eq('id', e2).eq('cliente_id', clienteA).eq('estado', 'solicitado').select('id');
  prueba('cancelar de nuevo (ya cancelado) no afecta ninguna fila y no duplica el historial', !r.error && filas(r) === 0 && (await historialDe(e2)).length === 2, `filas ${filas(r)}, registros ${(await historialDe(e2)).length}`);
  r = await admin.from('servicios').update({ estado: 'cancelado', cancelado_at: ahoraIso, cancelado_por: userIds[0] }).eq('id', e3).eq('cliente_id', clienteA).eq('estado', 'solicitado').select('id');
  const estadoE3 = (await admin.from('servicios').select('estado').eq('id', e3).single()).data.estado;
  prueba('cancelar con el cliente equivocado no toca el servicio de otro', !r.error && filas(r) === 0 && estadoE3 === 'solicitado', `filas ${filas(r)}, estado ${estadoE3}`);
  r = await a.from('servicios').select('estado').eq('id', e2);
  prueba('A ve su servicio cancelado (lo lee por la política de lectura)', !r.error && r.data?.[0]?.estado === 'cancelado', `estado ${r.data?.[0]?.estado ?? '—'}`);
  r = await a.from('servicios').update({ estado: 'solicitado', cancelado_at: null, cancelado_por: null }).eq('id', e2).select();
  prueba('A NO puede deshacer la cancelación con su token', filas(r) === 0 && (await admin.from('servicios').select('estado').eq('id', e2).single()).data.estado === 'cancelado', `filas afectadas ${filas(r)}`);

  // --- Comprobación INFORMATIVA (no hace fallar la corrida): cancelar_servicio con el token del cliente ---
  // Documenta el riesgo de la HU29: la función tiene EXECUTE para «authenticated», así que un cliente puede
  // cancelar su servicio directo por la API de Supabase, saltándose el bloqueo de 2 h del backend. Se prueba sobre
  // un servicio temporal de A cuya recogida queda en 1 hora (menos de 2 h). NO se cambia nada de la función.
  const enUnaHora = new Date(Date.now() + 60 * 60 * 1000).toISOString();
  const insE4 = await admin.from('servicios').insert(servicio({ id: e4, fecha_hora_recogida: enUnaHora }));
  if (insE4.error) throw insE4.error;
  servicioIds.push(e4);
  const rpc = await a.rpc('cancelar_servicio', { p_servicio_id: e4 });
  const trasRpc = (await admin.from('servicios').select('estado, cobro_desplazamiento, cancelado_por').eq('id', e4).single()).data;
  const hE4 = await historialDe(e4);
  console.log(
    `   INFORMATIVO → cancelar_servicio con el token de A sobre un servicio con recogida en 1 h: ${
      rpc.error
        ? `la base lo RECHAZÓ (código ${codigo(rpc.error)}, mensaje «${(rpc.error.message ?? '').slice(0, 120)}»); estado ${trasRpc.estado}`
        : `la base lo PERMITIÓ: estado ${trasRpc.estado}, cobro_desplazamiento ${trasRpc.cobro_desplazamiento}, cancelado_por ${trasRpc.cancelado_por === userIds[0] ? 'el usuario' : (trasRpc.cancelado_por ?? 'nulo')}, historial ${hE4.map((x) => `${x.estado}/${x.cambiado_por ? 'usuario' : 'nulo'}`).join(', ')}`
    }`,
  );

  // Al final: si la llave faltara, esta prueba borra el vehículo temporal y no debe afectar a las demás.
  // --- Llave foránea de vehiculo_id (migración 20261005000200) ---
  const fantasma = randomUUID();
  r = await admin.from('servicios').insert(servicio({ id: fantasma, vehiculo_id: randomUUID() })).select('id');
  const existeFantasma = (await admin.from('servicios').select('*', { count: 'exact', head: true }).eq('id', fantasma)).count;
  prueba('un servicio con un vehículo que no existe es rechazado por la llave foránea (23503)', r.error?.code === '23503' && existeFantasma === 0, `código ${codigo(r.error)}, filas creadas ${existeFantasma}`);

  // RF-31: qué devuelve supabase-js al borrar un vehículo que tiene servicios (fila temporal).
  r = await admin.from('vehiculos').delete().eq('id', vehiculoId).select('id');
  const sigueVehiculo = (await admin.from('vehiculos').select('*', { count: 'exact', head: true }).eq('id', vehiculoId)).count;
  console.log(`   RF-31 → al borrar un vehículo con servicios, supabase-js devuelve: código «${codigo(r.error)}»${r.error ? `, mensaje «${(r.error.message ?? '').slice(0, 140)}»` : ' (sin error: la llave NO está aplicada)'}`);
  prueba('borrar un vehículo con servicios falla con el código 23503 y el vehículo sigue', r.error?.code === '23503' && sigueVehiculo === 1, `código ${codigo(r.error)}, el vehículo ${sigueVehiculo === 1 ? 'sigue' : 'FUE BORRADO'}`);

} finally {
  // Orden: servicios (el historial se borra en cascada), vehículo, filas de clientes, tipos de lavado temporales
  // y, al final, las cuentas de Auth (clientes.user_id no tiene ON DELETE CASCADE).
  if (clienteIds.length) await admin.from('servicios').delete().in('cliente_id', clienteIds);
  if (servicioIds.length) await admin.from('servicios').delete().in('id', servicioIds);
  if (clienteIds.length) await admin.from('vehiculos').delete().in('cliente_id', clienteIds);
  if (vehiculoId) await admin.from('vehiculos').delete().eq('id', vehiculoId);
  if (clienteIds.length) await admin.from('clientes').delete().in('id', clienteIds);
  await admin.from('tipos_lavado').delete().eq('nombre', NOMBRE_INACTIVO);
  for (const id of userIds) await admin.auth.admin.deleteUser(id);

  const cuenta = async (tabla, col, valores) => (valores.length ? (await admin.from(tabla).select('*', { count: 'exact', head: true }).in(col, valores)).count : 0);
  let cuentasRestantes = 0;
  for (const id of userIds) if ((await admin.auth.admin.getUserById(id)).data?.user) cuentasRestantes++;
  const restos = {
    servicios: (await cuenta('servicios', 'cliente_id', clienteIds)) + (await cuenta('servicios', 'id', servicioIds)),
    historial: await cuenta('historial_estados', 'servicio_id', servicioIds),
    vehiculos: (await cuenta('vehiculos', 'cliente_id', clienteIds)) + (vehiculoId ? (await admin.from('vehiculos').select('*', { count: 'exact', head: true }).eq('id', vehiculoId)).count : 0),
    clientes: await cuenta('clientes', 'id', clienteIds),
    tiposTemporales: (await admin.from('tipos_lavado').select('*', { count: 'exact', head: true }).eq('nombre', NOMBRE_INACTIVO)).count,
    cuentasAuth: cuentasRestantes,
  };
  console.log(
    `limpieza (conteos finales): servicios ${restos.servicios}, historial ${restos.historial}, vehículos ${restos.vehiculos}, clientes ${restos.clientes}, tipos temporales ${restos.tiposTemporales}, cuentas de Auth ${restos.cuentasAuth}`,
  );
  prueba('limpieza completa: no queda ninguna fila ni cuenta temporal', Object.values(restos).every((n) => n === 0));
}
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} comprobaciones correctas`);
process.exit(fallos ? 1 : 0);
