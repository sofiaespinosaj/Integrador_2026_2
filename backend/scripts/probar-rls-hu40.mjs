// HU40: Comprueba contra Supabase real que RLS y los triggers de seguridad rechazan lo indebido en:
// 1. datos_bancarios (aislamiento entre usuarios y bloqueo de auto-aprobación de estado_verificacion)
// 2. Storage bucket 'certificaciones-bancarias' (acceso privado, sin lectura anónima)
// 3. Triggers de candado operativo (conductores y lavaderos no pueden activarse sin cuenta aprobada)
//
// Uso (desde backend/): npm run test:rls:hu40 — requiere backend/.env con SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY y SUPABASE_PUBLISHABLE_KEY.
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
const codigo = (e) => (e ? `${e.code ?? e.message ?? '?'}` : 'sin error');

const stamp = Date.now();
const correos = [
  `hu40-cond-a-${stamp}@example.com`,
  `hu40-cond-b-${stamp}@example.com`,
  `hu40-lav-${stamp}@example.com`,
];
const ids = [];

try {
  console.log('--- Iniciando prueba de RLS y triggers de seguridad HU40 ---');

  for (let i = 0; i < correos.length; i++) {
    const email = correos[i];
    const role = i === 2 ? 'lavadero' : 'conductor';
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: 'Lavado2026!',
      email_confirm: true,
      app_metadata: { role },
    });
    if (error) throw error;
    ids.push(data.user.id);
  }

  const sesion = async (email) => {
    const c = publico();
    const { error } = await c.auth.signInWithPassword({ email, password: 'Lavado2026!' });
    if (error) throw error;
    return c;
  };

  const [idA, idB, idLav] = ids;
  const clienteA = await sesion(correos[0]);
  const clienteB = await sesion(correos[1]);
  const clienteLav = await sesion(correos[2]);

  // Insertar registro bancario inicial para A vía admin
  await admin.from('datos_bancarios').insert({
    usuario_id: idA,
    rol: 'conductor',
    titular_nombre: 'Conductor A Test',
    tipo_documento: 'CC',
    numero_documento: '1000000001',
    banco: 'Bancolombia',
    tipo_cuenta: 'Ahorros',
    numero_cuenta_enc: 'enc-test-1234',
    numero_cuenta_mascara: '••••1234',
    correo_notificacion: correos[0],
    estado_verificacion: 'pendiente',
  });

  // 1. Acceso anónimo denegado
  const { data: anonData, error: anonError } = await publico()
    .from('datos_bancarios')
    .select('*')
    .eq('usuario_id', idA);
  prueba(
    'Cliente anónimo sin sesión → lectura bloqueada o vacía por RLS',
    anonError !== null || (anonData?.length ?? 0) === 0,
    codigo(anonError),
  );

  // 2. Aislamiento: Conductor B no puede leer la cuenta de Conductor A
  const { data: bLeeA, error: bError } = await clienteB
    .from('datos_bancarios')
    .select('*')
    .eq('usuario_id', idA);
  prueba(
    'Conductor B intenta leer datos de Conductor A → bloqueado por RLS (0 registros)',
    bError !== null || (bLeeA?.length ?? 0) === 0,
  );

  // 3. Conductor A sí puede leer sus propios datos
  const { data: aLeeA } = await clienteA
    .from('datos_bancarios')
    .select('titular_nombre, numero_cuenta_mascara')
    .eq('usuario_id', idA);
  prueba(
    'Conductor A lee sus propios datos bancarios → permitido por RLS',
    (aLeeA?.length ?? 0) === 1 && aLeeA[0].numero_cuenta_mascara === '••••1234',
  );

  // 4. Conductor A NO puede auto-aprobarse su cuenta bancaria
  const { error: autoAprobacionError } = await clienteA
    .from('datos_bancarios')
    .update({ estado_verificacion: 'aprobado' })
    .eq('usuario_id', idA);
  const { data: trasAutoAprobacion } = await admin
    .from('datos_bancarios')
    .select('estado_verificacion')
    .eq('usuario_id', idA)
    .single();
  prueba(
    'Conductor intenta auto-aprobar su estado_verificacion → rechazado o impedido por trigger',
    autoAprobacionError !== null || trasAutoAprobacion?.estado_verificacion === 'pendiente',
    `estado actual: ${trasAutoAprobacion?.estado_verificacion}`,
  );

  // 5. Bucket 'certificaciones-bancarias' es privado y no expone listado público
  const { data: storageList, error: storageError } = await publico()
    .storage
    .from('certificaciones-bancarias')
    .list('');
  prueba(
    'Bucket certificaciones-bancarias es privado → listado anónimo bloqueado',
    storageError !== null || !storageList || storageList.length === 0,
  );

  // 6. Alta de conductor con estado_disponibilidad = 'inactivo' (sin cuenta bancaria aprobada)
  const cedulaPrueba = `${Math.floor(100000000 + Math.random() * 900000000)}`;
  const { data: condCreado, error: condError } = await admin
    .from('conductores')
    .insert({
      user_id: idB,
      nombre: 'Conductor',
      apellido: 'Prueba',
      cedula: cedulaPrueba,
      licencia_conduccion: cedulaPrueba,
      estado_verificacion: 'verificado',
      estado_disponibilidad: 'inactivo',
    })
    .select()
    .single();
  prueba(
    'Alta de conductor en estado inactivo sin datos bancarios → Permitido',
    condError === null && condCreado?.estado_disponibilidad === 'inactivo',
    codigo(condError),
  );

  // 7. Candado: Conductor B intenta ponerse 'disponible' sin datos bancarios aprobados
  const { error: errorDisponibilidad } = await clienteB
    .from('conductores')
    .update({ estado_disponibilidad: 'disponible' })
    .eq('user_id', idB);
  prueba(
    'Conductor intenta ponerse disponible sin cuenta aprobada → Bloqueado por trigger',
    errorDisponibilidad !== null,
    codigo(errorDisponibilidad),
  );

  // 8. Candado superado: Conductor B con cuenta bancaria aprobada puede ponerse 'disponible'
  await admin.from('datos_bancarios').insert({
    usuario_id: idB,
    rol: 'conductor',
    titular_nombre: 'Conductor B Test',
    tipo_documento: 'CC',
    numero_documento: cedulaPrueba,
    banco: 'Nequi',
    tipo_cuenta: 'Ahorros',
    numero_cuenta_enc: 'enc-test-5678',
    numero_cuenta_mascara: '••••5678',
    correo_notificacion: correos[1],
    certificacion_bancaria_path: 'conductores/test-cert.pdf',
    estado_verificacion: 'aprobado',
  });

  const { error: okDisponibilidad } = await clienteB
    .from('conductores')
    .update({ estado_disponibilidad: 'disponible' })
    .eq('user_id', idB);

  const { data: condComprobado } = await clienteB
    .from('conductores')
    .select('estado_disponibilidad')
    .eq('user_id', idB)
    .single();

  prueba(
    'Conductor con cuenta bancaria aprobada → Pasa a disponible y se comprueba en lectura',
    okDisponibilidad === null && condComprobado?.estado_disponibilidad === 'disponible',
    `estado leído: ${condComprobado?.estado_disponibilidad ?? 'ninguno'} (${codigo(okDisponibilidad)})`,
  );

  // 9. Candado Lavadero: Lavadero intenta activarse o ponerse visible en catálogo sin cuenta bancaria aprobada
  const nitPrueba = `900${Math.floor(100000 + Math.random() * 900000)}-1`;
  const { data: lavCreado, error: lavError } = await admin
    .from('lavaderos')
    .insert({
      usuario_id: idLav,
      nombre: 'Lavadero Test HU40',
      direccion: 'Calle 10 # 20 - 30',
      latitud: 5.068,
      longitud: -75.517,
      telefono: '3001234567',
      horarios: 'Lunes a Viernes 8am - 6pm',
      estado: 'inactivo',
      visible_en_catalogo: false,
      nit: nitPrueba,
    })
    .select()
    .single();

  const { error: errorActivacionLav } = await clienteLav
    .from('lavaderos')
    .update({ estado: 'activo', visible_en_catalogo: true })
    .eq('id', lavCreado?.id);

  prueba(
    'Lavadero intenta activarse sin cuenta aprobada → Bloqueado por trigger',
    errorActivacionLav !== null,
    codigo(errorActivacionLav),
  );

  // 10. Candado Lavadero superado: Con cuenta bancaria aprobada se puede activar
  await admin.from('datos_bancarios').insert({
    usuario_id: idLav,
    rol: 'lavadero',
    titular_nombre: 'Lavadero Test HU40',
    tipo_documento: 'NIT',
    numero_documento: nitPrueba,
    banco: 'Bancolombia',
    tipo_cuenta: 'Corriente',
    numero_cuenta_enc: 'enc-test-9999',
    numero_cuenta_mascara: '••••9999',
    correo_notificacion: correos[2],
    certificacion_bancaria_path: 'lavaderos/test-cert.pdf',
    estado_verificacion: 'aprobado',
  });

  const { error: okActivacionLav } = await clienteLav
    .from('lavaderos')
    .update({ estado: 'activo', visible_en_catalogo: true })
    .eq('id', lavCreado?.id);

  const { data: lavComprobado } = await clienteLav
    .from('lavaderos')
    .select('estado, visible_en_catalogo')
    .eq('id', lavCreado?.id)
    .single();

  prueba(
    'Lavadero con cuenta bancaria aprobada → Se activa en catálogo y se comprueba en lectura',
    okActivacionLav === null &&
      lavComprobado?.estado === 'activo' &&
      lavComprobado?.visible_en_catalogo === true,
    `estado: ${lavComprobado?.estado}, visible: ${lavComprobado?.visible_en_catalogo}`,
  );

  console.log('--- Fin de pruebas HU40 ---');
} catch (e) {
  console.error('Error durante la ejecución del script de RLS HU40:', e);
  resultados.push(false);
} finally {
  // Limpieza de datos temporales de prueba
  for (const id of ids) {
    await admin.from('lavaderos').delete().eq('usuario_id', id);
    await admin.from('conductores').delete().eq('user_id', id);
    await admin.from('datos_bancarios').delete().eq('usuario_id', id);
    await admin.auth.admin.deleteUser(id);
  }

  const exitosos = resultados.filter(Boolean).length;
  console.log(`\nResultado: ${exitosos}/${resultados.length} pruebas superadas.`);
  if (exitosos < resultados.length) {
    process.exit(1);
  }
}
