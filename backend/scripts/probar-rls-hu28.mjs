// HU28, T01: comprueba contra Supabase real que, para el tipo `servicio` (política de servicio y cancelación),
// RLS impide que un cliente registre una aceptación a nombre de otro usuario o de una versión inactiva o
// inexistente, y que modifique o borre la suya (la evidencia de la aceptación no se puede alterar), y que
// solo ve las suyas. Crea dos cuentas cliente y UNA versión INACTIVA temporal del documento `servicio`, y los
// borra al terminar (las aceptaciones de las cuentas temporales se borran en cascada con la cuenta).
// Del documento activo real solo se LEE su versión; nunca se modifica.
// Uso (desde backend/): npm run test:rls   — necesita backend/.env con las tres claves de Supabase.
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

const stamp = Date.now();
const TIPO = 'servicio';
const SLUG_TEMPORAL = `hu28-rls-inactiva-${stamp}`;
const VERSION_INACTIVA = `hu28-rls-${String(stamp).slice(-8)}`; // la columna admite hasta 20 caracteres
const VERSION_INEXISTENTE = 'hu28-no-existe';
const correos = [`hu28-rls-a-${stamp}@example.com`, `hu28-rls-b-${stamp}@example.com`];

const ids = [];
let versionTemporalCreada = false;
let versionActivaAntes = null;
try {
  // La versión activa real (solo se lee): es la que un cliente SÍ puede aceptar.
  const { data: activas, error: eActiva } = await admin.from('documentos_legales').select('version').eq('tipo', TIPO).eq('activo', true);
  if (eActiva) throw eActiva;
  if (activas.length !== 1) throw new Error(`Se esperaba exactamente una versión activa de «${TIPO}» y hay ${activas.length}`);
  versionActivaAntes = activas[0].version;

  for (const email of correos) {
    const { data, error } = await admin.auth.admin.createUser({ email, password: 'Lavado2026', email_confirm: true, app_metadata: { role: 'cliente' } });
    if (error) throw error;
    ids.push(data.user.id);
  }
  const sesion = async (email) => {
    const c = publico();
    const { error } = await c.auth.signInWithPassword({ email, password: 'Lavado2026' });
    if (error) throw error;
    return c;
  };
  const a = await sesion(correos[0]);
  const b = await sesion(correos[1]);
  const [idA, idB] = ids;
  const contar = async (userId) => (await admin.from('aceptaciones_politica').select('*', { count: 'exact', head: true }).eq('user_id', userId).eq('tipo', TIPO)).count;
  const versionesDe = async (userId) => ((await admin.from('aceptaciones_politica').select('version').eq('user_id', userId).eq('tipo', TIPO)).data ?? []).map((x) => x.version);

  // Una versión que existe pero está INACTIVA (el caso de una política anterior tras un cambio de versión).
  const { error: eIn } = await admin.from('documentos_legales').insert({
    tipo: TIPO,
    version: VERSION_INACTIVA,
    slug: SLUG_TEMPORAL,
    titulo: 'prueba RLS HU28',
    contenido_md: 'x',
    vigente_desde: new Date().toISOString(),
    activo: false,
  });
  if (eIn) throw eIn;
  versionTemporalCreada = true;

  // --- Lo que NO debe poder hacer (antes de aceptar nada) ---
  let r = await a.from('aceptaciones_politica').insert({ user_id: idA, tipo: TIPO, version: VERSION_INACTIVA });
  prueba('A NO puede aceptar una versión INACTIVA de la política de servicio', r.error?.code === '42501' && (await contar(idA)) === 0, `código ${codigo(r.error)}`);
  r = await a.from('aceptaciones_politica').insert({ user_id: idA, tipo: TIPO, version: VERSION_INEXISTENTE });
  prueba('A NO puede aceptar una versión que NO existe', r.error !== null && (await contar(idA)) === 0, `código ${codigo(r.error)}`);
  r = await a.from('aceptaciones_politica').insert({ user_id: idB, tipo: TIPO, version: versionActivaAntes });
  prueba('A NO puede registrar una aceptación a nombre de B (versión vigente)', r.error?.code === '42501' && (await contar(idB)) === 0, `código ${codigo(r.error)}`);
  r = await publico().from('aceptaciones_politica').insert({ user_id: idA, tipo: TIPO, version: versionActivaAntes });
  prueba('sin sesión (llave pública sola) NO se puede registrar una aceptación', r.error !== null && (await contar(idA)) === 0, `código ${codigo(r.error)}`);

  // --- Lo que SÍ debe poder: aceptar la versión vigente con su token ---
  r = await a.from('aceptaciones_politica').insert({ user_id: idA, tipo: TIPO, version: versionActivaAntes });
  prueba(`A registra su aceptación de la versión vigente (${versionActivaAntes}) con su token`, r.error === null && (await contar(idA)) === 1, `código ${codigo(r.error)}`);

  // Como lo hace el backend (POST /aceptaciones): aceptar dos veces no duplica ni falla.
  r = await a.from('aceptaciones_politica').upsert([{ user_id: idA, tipo: TIPO, version: versionActivaAntes }], { onConflict: 'user_id,tipo,version', ignoreDuplicates: true });
  prueba('aceptar de nuevo la misma versión (como el backend) no duplica ni falla', r.error === null && (await contar(idA)) === 1, `código ${codigo(r.error)}, aceptaciones ${await contar(idA)}`);

  // --- La evidencia no se puede alterar ---
  r = await a.from('aceptaciones_politica').update({ version: VERSION_INACTIVA }).eq('user_id', idA).eq('tipo', TIPO).select();
  const trasEditar = await versionesDe(idA);
  prueba('A NO puede modificar su aceptación registrada', filas(r) === 0 && trasEditar.length === 1 && trasEditar[0] === versionActivaAntes, `filas afectadas ${filas(r)}, código ${codigo(r.error)}, versión guardada ${trasEditar[0] ?? '—'}`);
  r = await a.from('aceptaciones_politica').delete().eq('user_id', idA).eq('tipo', TIPO).select();
  prueba('A NO puede borrar su aceptación registrada', filas(r) === 0 && (await contar(idA)) === 1, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await b.from('aceptaciones_politica').update({ version: VERSION_INACTIVA }).eq('user_id', idA).eq('tipo', TIPO).select();
  prueba('B NO puede modificar la aceptación de A', filas(r) === 0 && (await versionesDe(idA))[0] === versionActivaAntes, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);
  r = await b.from('aceptaciones_politica').delete().eq('user_id', idA).eq('tipo', TIPO).select();
  prueba('B NO puede borrar la aceptación de A', filas(r) === 0 && (await contar(idA)) === 1, `filas afectadas ${filas(r)}, código ${codigo(r.error)}`);

  // --- Lectura: solo las propias ---
  r = await b.from('aceptaciones_politica').select('*').eq('user_id', idA).eq('tipo', TIPO);
  prueba('B NO ve las aceptaciones de A', !r.error && filas(r) === 0, `filas ${filas(r)}`);
  r = await a.from('aceptaciones_politica').select('tipo, version, aceptado_at').eq('user_id', idA).eq('tipo', TIPO);
  prueba('A ve su propia aceptación, con versión, fecha y hora', !r.error && filas(r) === 1 && r.data[0].version === versionActivaAntes && !!r.data[0].aceptado_at, `filas ${filas(r)}, aceptado_at ${r.data?.[0]?.aceptado_at ?? '—'}`);
  r = await publico().from('aceptaciones_politica').select('*').eq('user_id', idA).eq('tipo', TIPO);
  prueba('sin sesión (llave pública sola) NO se leen aceptaciones', filas(r) === 0, `filas ${filas(r)}, código ${codigo(r.error)}`);

  // --- Lo único real que se tocó: nada. La versión activa sigue siendo la misma ---
  const { data: despues } = await admin.from('documentos_legales').select('version').eq('tipo', TIPO).eq('activo', true);
  prueba('el documento activo real no cambió', despues?.length === 1 && despues[0].version === versionActivaAntes, `activa ${despues?.[0]?.version ?? '—'} (antes ${versionActivaAntes})`);
} finally {
  // Orden: cuentas (las aceptaciones se borran en cascada) y, al final, la versión temporal.
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  if (versionTemporalCreada) await admin.from('documentos_legales').delete().eq('tipo', TIPO).eq('version', VERSION_INACTIVA);

  let cuentasRestantes = 0;
  for (const id of ids) if ((await admin.auth.admin.getUserById(id)).data?.user) cuentasRestantes++;
  const restos = {
    aceptaciones: ids.length ? (await admin.from('aceptaciones_politica').select('*', { count: 'exact', head: true }).in('user_id', ids)).count : 0,
    versionesTemporales: (await admin.from('documentos_legales').select('*', { count: 'exact', head: true }).eq('tipo', TIPO).eq('version', VERSION_INACTIVA)).count,
    cuentasAuth: cuentasRestantes,
  };
  console.log(`limpieza (conteos finales): aceptaciones ${restos.aceptaciones}, versiones temporales ${restos.versionesTemporales}, cuentas de Auth ${restos.cuentasAuth}`);
  prueba('limpieza completa: no queda ninguna aceptación, versión ni cuenta temporal', Object.values(restos).every((n) => n === 0));
}
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} comprobaciones correctas`);
process.exit(fallos ? 1 : 0);
