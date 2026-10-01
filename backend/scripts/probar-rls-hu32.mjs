// HU32, T25: comprueba contra Supabase real que RLS rechaza lo que debe en aceptaciones_politica y
// documentos_legales. Crea dos cuentas y un documento inactivo temporales y los borra al terminar.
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

const stamp = Date.now();
const correos = [`hu32-rls-a-${stamp}@example.com`, `hu32-rls-b-${stamp}@example.com`];
const ids = [];
let inactiva = false;
try {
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
  const contar = async (userId) => (await admin.from('aceptaciones_politica').select('*', { count: 'exact', head: true }).eq('user_id', userId)).count;

  // Una versión que existe pero está inactiva (el caso del historial tras un cambio de versión).
  const { error: eIn } = await admin.from('documentos_legales').insert({ tipo: 'terminos', version: '0.5', slug: 'hu32-rls-prueba', titulo: 'prueba RLS', contenido_md: 'x', vigente_desde: new Date().toISOString(), activo: false });
  if (eIn) throw eIn;
  inactiva = true;

  const { data: activas } = await admin.from('documentos_legales').select('tipo, version').eq('activo', true).in('tipo', ['terminos', 'privacidad']);
  const vigente = (t) => activas.find((d) => d.tipo === t).version;

  // CA-12: solo se acepta la versión vigente.
  let r = await a.from('aceptaciones_politica').insert({ user_id: idA, tipo: 'terminos', version: '0.5' });
  prueba('versión INACTIVA que existe (terminos 0.5) → rechazada', r.error !== null && (await contar(idA)) === 0, `código ${codigo(r.error)}`);
  r = await a.from('aceptaciones_politica').insert({ user_id: idA, tipo: 'privacidad', version: '9.9' });
  prueba('versión que NO existe (privacidad 9.9) → rechazada', r.error !== null && (await contar(idA)) === 0, `código ${codigo(r.error)}`);
  r = await a.from('aceptaciones_politica').insert({ user_id: idA, tipo: 'aviso', version: '1.2' });
  prueba('el aviso de privacidad no se acepta (aviso 1.2) → rechazado', r.error !== null && (await contar(idA)) === 0, `código ${codigo(r.error)}`);
  r = await a.from('aceptaciones_politica').insert({ user_id: idA, tipo: 'terminos', version: vigente('terminos') });
  prueba(`versión VIGENTE (terminos ${vigente('terminos')}) → aceptada`, r.error === null && (await contar(idA)) === 1, `código ${codigo(r.error)}`);

  // Solo a nombre propio.
  r = await a.from('aceptaciones_politica').insert({ user_id: idB, tipo: 'privacidad', version: vigente('privacidad') });
  prueba('aceptar a nombre de OTRA persona → rechazado', r.error !== null && (await contar(idB)) === 0, `código ${codigo(r.error)}`);

  // Sin sesión.
  r = await publico().from('aceptaciones_politica').insert({ user_id: idA, tipo: 'privacidad', version: vigente('privacidad') });
  prueba('sin sesión (clave pública sola) → rechazado', r.error !== null && (await contar(idA)) === 1, `código ${codigo(r.error)}`);

  // La prueba de la aceptación no se puede alterar ni borrar.
  r = await a.from('aceptaciones_politica').update({ version: '0.5' }).eq('user_id', idA).select();
  const { data: tras } = await admin.from('aceptaciones_politica').select('version').eq('user_id', idA);
  prueba('modificar la propia aceptación → no cambia nada', (r.data?.length ?? 0) === 0 && tras.length === 1 && tras[0].version === vigente('terminos'), `filas afectadas ${r.data?.length ?? 0}, código ${codigo(r.error)}`);
  r = await a.from('aceptaciones_politica').delete().eq('user_id', idA).select();
  prueba('borrar la propia aceptación → no se borra', (r.data?.length ?? 0) === 0 && (await contar(idA)) === 1, `filas afectadas ${r.data?.length ?? 0}, código ${codigo(r.error)}`);

  // Lectura: solo las propias.
  r = await b.from('aceptaciones_politica').select('*').eq('user_id', idA);
  prueba('leer las aceptaciones de OTRA persona → ninguna', !r.error && r.data.length === 0, `filas ${r.data?.length ?? '?'}`);
  r = await a.from('aceptaciones_politica').select('tipo, version').eq('user_id', idA);
  prueba('leer las propias → las ve', !r.error && r.data.length === 1, `filas ${r.data?.length ?? '?'}`);

  // Documentos legales: lectura pública solo de lo activo; sin escritura con la clave pública.
  r = await publico().from('documentos_legales').select('tipo, version, activo');
  prueba('documentos_legales sin sesión: solo ve versiones activas', !r.error && r.data.length > 0 && r.data.every((d) => d.activo === true) && !r.data.some((d) => d.version === '0.5'), `${r.data?.length ?? 0} filas, todas activas`);
  r = await a.from('documentos_legales').insert({ tipo: 'servicio', version: '8.8', slug: 'x', titulo: 'x', contenido_md: 'x', vigente_desde: new Date().toISOString(), activo: true });
  prueba('un usuario NO puede publicar un documento', r.error !== null, `código ${codigo(r.error)}`);
  r = await a.from('documentos_legales').update({ contenido_md: 'alterado' }).eq('tipo', 'terminos').eq('activo', true).select();
  prueba('un usuario NO puede alterar el texto de un documento', (r.data?.length ?? 0) === 0, `filas afectadas ${r.data?.length ?? 0}, código ${codigo(r.error)}`);
  r = await a.from('documentos_legales').update({ activo: false }).eq('tipo', 'servicio').select();
  prueba('un usuario NO puede desactivar un documento', (r.data?.length ?? 0) === 0, `filas afectadas ${r.data?.length ?? 0}, código ${codigo(r.error)}`);
  const { data: sigue } = await admin.from('documentos_legales').select('activo').eq('tipo', 'servicio').eq('activo', true);
  prueba('los documentos activos siguen intactos', sigue.length === 1);
} finally {
  if (inactiva) await admin.from('documentos_legales').delete().eq('slug', 'hu32-rls-prueba');
  for (const id of ids) await admin.auth.admin.deleteUser(id);
  const { count: restantes } = await admin.from('aceptaciones_politica').select('*', { count: 'exact', head: true }).in('user_id', ids);
  const { count: temp } = await admin.from('documentos_legales').select('*', { count: 'exact', head: true }).eq('slug', 'hu32-rls-prueba');
  console.log(`limpieza: cuentas borradas, aceptaciones restantes ${restantes}, documento temporal restante ${temp}`);
}
const fallos = resultados.filter((x) => !x).length;
console.log(`\n${resultados.length - fallos}/${resultados.length} comprobaciones correctas`);
process.exit(fallos ? 1 : 0);
