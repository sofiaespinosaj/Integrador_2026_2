// HU05, T08: comprueba contra Supabase real que RLS protege los vehículos de cada cliente y el catálogo.
// Crea dos cuentas cliente, sus filas en clientes, un vehículo y un tipo de lavado inactivo temporales,
// y los borra al terminar.
// Uso (desde backend/): npm run test:rls   — necesita backend/.env con las tres claves de Supabase.
import { randomInt } from 'node:crypto';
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
const correos = [`hu05-rls-a-${stamp}@example.com`, `hu05-rls-b-${stamp}@example.com`];
const NOMBRE_INACTIVO = `hu05-rls-inactivo-${stamp}`;
const NOMBRE_INSERTADO = `hu05-rls-insertado-${stamp}`;

const userIds = [];
const clienteIds = [];
let vehiculoId = null;
let tipoInactivoCreado = false;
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
        apellido: `HU05-${i}`,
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
  const existe = async () => (await admin.from('vehiculos').select('*', { count: 'exact', head: true }).eq('id', vehiculoId)).count;
  const totalDe = async (clienteId) => (await admin.from('vehiculos').select('*', { count: 'exact', head: true }).eq('cliente_id', clienteId)).count;

  // --- vehiculos: lectura solo de lo propio (RF-19) ---
  let r = await a.from('vehiculos').select('id').eq('id', vehiculoId);
  prueba('cliente A lee su propio vehículo', !r.error && filas(r) === 1, `filas ${filas(r)}, código ${codigo(r.error)}`);
  r = await a.from('vehiculos').select('id');
  prueba('cliente A, sin filtro, ve exactamente sus vehículos', !r.error && r.data.every((v) => v.id === vehiculoId) && filas(r) === 1, `filas ${filas(r)}`);
  r = await b.from('vehiculos').select('id').eq('id', vehiculoId);
  prueba('cliente B NO lee el vehículo de A (por id)', !r.error && filas(r) === 0, `filas ${filas(r)}, código ${codigo(r.error)}`);
  r = await b.from('vehiculos').select('id');
  prueba('cliente B, sin filtro, no ve ningún vehículo de A', !r.error && !r.data.some((v) => v.id === vehiculoId), `filas ${filas(r)}`);
  r = await publico().from('vehiculos').select('id').eq('id', vehiculoId);
  prueba('sin sesión (llave pública sola) no lee vehículos', filas(r) === 0, `filas ${filas(r)}, código ${codigo(r.error)}`);

  // --- vehiculos: sin escritura directa por token ---
  r = await a.from('vehiculos').insert({ cliente_id: clienteA, placa: nuevaPlaca() });
  prueba('A NO puede insertar un vehículo propio con su token', r.error !== null && (await totalDe(clienteA)) === 1, `código ${codigo(r.error)}`);
  r = await b.from('vehiculos').insert({ cliente_id: clienteA, placa: nuevaPlaca() });
  prueba('B NO puede insertar un vehículo a nombre de A', r.error !== null && (await totalDe(clienteA)) === 1, `código ${codigo(r.error)}`);
  r = await b.from('vehiculos').insert({ cliente_id: clienteB, placa: nuevaPlaca() });
  prueba('B NO puede insertar un vehículo propio con su token', r.error !== null && (await totalDe(clienteB)) === 0, `código ${codigo(r.error)}`);
  r = await a.from('vehiculos').update({ color: 'ALTERADO' }).eq('id', vehiculoId).select();
  const { data: trasUpdate } = await admin.from('vehiculos').select('color').eq('id', vehiculoId).single();
  prueba('A NO puede modificar su vehículo con su token', filas(r) === 0 && trasUpdate.color !== 'ALTERADO', `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await b.from('vehiculos').update({ color: 'ALTERADO' }).eq('id', vehiculoId).select();
  prueba('B NO puede modificar el vehículo de A', filas(r) === 0, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await a.from('vehiculos').delete().eq('id', vehiculoId).select();
  prueba('A NO puede borrar su vehículo con su token', filas(r) === 0 && (await existe()) === 1, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await b.from('vehiculos').delete().eq('id', vehiculoId).select();
  prueba('B NO puede borrar el vehículo de A', filas(r) === 0 && (await existe()) === 1, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);

  // --- tipos_lavado: lectura pública solo de activos; sin escritura por usuarios ---
  // Regla: los cambios y borrados de prueba se hacen SOLO contra la fila temporal (inactiva, invisible
  // para los clientes). Contra los tipos reales solo hay intentos sin efecto (update al mismo valor).
  const { data: activosAntes } = await admin.from('tipos_lavado').select('id, nombre, precio_base, activo').eq('activo', true);
  const { data: temporal, error: eIn } = await admin.from('tipos_lavado').insert({ id: crypto.randomUUID(), nombre: NOMBRE_INACTIVO, descripcion: 'prueba RLS', precio_base: 1, activo: false }).select('id').single();
  if (eIn) throw eIn;
  tipoInactivoCreado = true;

  r = await publico().from('tipos_lavado').select('nombre, activo');
  prueba('tipos_lavado sin sesión: solo ve activos y no el inactivo', !r.error && filas(r) > 0 && r.data.every((t) => t.activo === true) && !r.data.some((t) => t.nombre === NOMBRE_INACTIVO), `${filas(r)} filas, todas activas`);
  r = await a.from('tipos_lavado').select('nombre, activo');
  prueba('tipos_lavado con sesión de cliente: solo ve activos', !r.error && filas(r) === activosAntes.length && r.data.every((t) => t.activo === true) && !r.data.some((t) => t.nombre === NOMBRE_INACTIVO), `${filas(r)} filas`);
  // Crear: si la política estuviera rota, lo creado es inactivo y de nombre propio (se borra al final).
  r = await a.from('tipos_lavado').insert({ nombre: NOMBRE_INSERTADO, precio_base: 1, activo: false });
  prueba('un cliente NO puede crear un tipo de lavado', r.error !== null, `código ${codigo(r.error)}`);
  // Cambiar y borrar con cambios reales: SOLO sobre la fila temporal.
  r = await a.from('tipos_lavado').update({ precio_base: 2 }).eq('id', temporal.id).select();
  const { data: trasTemp } = await admin.from('tipos_lavado').select('precio_base').eq('id', temporal.id).single();
  prueba('un cliente NO puede cambiar el precio (fila temporal)', filas(r) === 0 && Number(trasTemp.precio_base) === 1, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await a.from('tipos_lavado').update({ activo: true }).eq('id', temporal.id).select();
  const { data: trasAct } = await admin.from('tipos_lavado').select('activo').eq('id', temporal.id).single();
  prueba('un cliente NO puede activar un tipo (fila temporal)', filas(r) === 0 && trasAct.activo === false, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await a.from('tipos_lavado').delete().eq('id', temporal.id).select();
  const { count: sigueTemp } = await admin.from('tipos_lavado').select('*', { count: 'exact', head: true }).eq('id', temporal.id);
  prueba('un cliente NO puede borrar un tipo (fila temporal)', filas(r) === 0 && sigueTemp === 1, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  // Tipos reales: solo intentos sin efecto (se escribe el mismo valor que ya tienen); nunca borrados.
  const objetivo = activosAntes[0];
  r = await a.from('tipos_lavado').update({ precio_base: objetivo.precio_base }).eq('id', objetivo.id).select();
  prueba('un cliente NO puede actualizar un tipo real (intento sin efecto: mismo precio)', filas(r) === 0, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await a.from('tipos_lavado').update({ activo: true }).eq('id', objetivo.id).select();
  prueba('un cliente NO puede actualizar un tipo real (intento sin efecto: mismo estado)', filas(r) === 0, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  const { data: activosDespues } = await admin.from('tipos_lavado').select('id, precio_base, activo').eq('activo', true);
  const igual = activosDespues.length === activosAntes.length && activosAntes.every((t) => activosDespues.some((d) => d.id === t.id && Number(d.precio_base) === Number(t.precio_base)));
  prueba('el catálogo activo sigue intacto (mismos tipos y precios)', igual, `${activosDespues.length} activos`);
} finally {
  // Orden: vehículo, filas de clientes, tipos de lavado temporales y, al final, las cuentas de Auth
  // (clientes.user_id no tiene ON DELETE CASCADE).
  if (clienteIds.length) await admin.from('vehiculos').delete().in('cliente_id', clienteIds);
  if (vehiculoId) await admin.from('vehiculos').delete().eq('id', vehiculoId);
  if (clienteIds.length) await admin.from('clientes').delete().in('id', clienteIds);
  await admin.from('tipos_lavado').delete().in('nombre', [NOMBRE_INACTIVO, NOMBRE_INSERTADO]);
  for (const id of userIds) await admin.auth.admin.deleteUser(id);

  const cuenta = async (tabla, col, valores) => (valores.length ? (await admin.from(tabla).select('*', { count: 'exact', head: true }).in(col, valores)).count : 0);
  let cuentasRestantes = 0;
  for (const id of userIds) if ((await admin.auth.admin.getUserById(id)).data?.user) cuentasRestantes++;
  const restos = {
    vehiculos: (vehiculoId ? (await admin.from('vehiculos').select('*', { count: 'exact', head: true }).eq('id', vehiculoId)).count : 0) + (await cuenta('vehiculos', 'cliente_id', clienteIds)),
    clientes: await cuenta('clientes', 'id', clienteIds),
    tiposTemporales: (await admin.from('tipos_lavado').select('*', { count: 'exact', head: true }).in('nombre', [NOMBRE_INACTIVO, NOMBRE_INSERTADO])).count,
    cuentasAuth: cuentasRestantes,
  };
  console.log(`limpieza (conteos finales): vehículos ${restos.vehiculos}, clientes ${restos.clientes}, tipos temporales ${restos.tiposTemporales}, cuentas de Auth ${restos.cuentasAuth}`);
  prueba('limpieza completa: no queda ninguna fila ni cuenta temporal', Object.values(restos).every((n) => n === 0));
}
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} comprobaciones correctas`);
process.exit(fallos ? 1 : 0);
