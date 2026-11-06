// HU45 · Entorno compartido de test:hu45 y test:rls:hu45: cuentas y servicios de prueba, y su limpieza.
//
// REGLA de seguridad (como HU33 y HU44): solo conoce las cuentas que ÉL crea en esta corrida (correo hu45-<corrida>-<n>@example.com y
// app_metadata.hu45_prueba). No recibe correos, ids ni tokens de fuera. Antes de borrar una cuenta relee el usuario y exige id + prefijo +
// marca (hu45-pruebas.mjs, con prueba sin red). NO llama a ningún servicio externo. ESCRIBE en la base compartida: lo ejecuta Sofía.
import { randomUUID } from 'node:crypto';
import { DOCUMENTOS_DE_REGISTRO, ErrorSeguridad, correoDe, esRestoPropio, evaluarCuentaDePrueba } from './hu45-pruebas.mjs';

const SIN = { persistSession: false, autoRefreshToken: false };
// Distinta en cada corrida: las cuentas son temporales (hu45-…@example.com) y se borran al terminar.
const PASSWORD = `Hu45-${randomUUID()}`;
const NINGUNO = ['00000000-0000-0000-0000-000000000000'];

export async function crearEntorno() {
  process.loadEnvFile('.env');
  const { createClient } = await import('@supabase/supabase-js');
  const admin = createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: SIN });
  const publico = () => createClient(process.env.SUPABASE_URL, process.env.SUPABASE_PUBLISHABLE_KEY, { auth: SIN });
  const CORRIDA = randomUUID().replace(/-/g, '').slice(0, 8);

  const rastro = { cuentas: [], clientes: [], conductores: [], vehiculos: [], servicios: [] };
  const creadas = new Set();
  let n = 0;

  async function ins(tabla, fila) {
    const { data, error } = await admin.from(tabla).insert(fila).select('id').single();
    if (error) throw new Error(`No se pudo sembrar ${tabla}: ${error.code} ${error.message}`);
    return data.id;
  }

  // true = la cuenta existe y es de ESTA corrida (se puede borrar). false = ya no existe y es un id que la corrida creó.
  // Cualquier otra cosa lanza ErrorSeguridad y se aborta sin borrar más.
  async function guardia(id) {
    const { data, error } = await admin.auth.admin.getUserById(id);
    if (!error && data?.user) {
      evaluarCuentaDePrueba({ id, usuario: data.user, creadas, corrida: CORRIDA });
      return true;
    }
    if (creadas.has(id) && (error?.code === 'user_not_found' || (!error && !data?.user))) return false;
    throw new ErrorSeguridad('no se pudo leer el usuario para comprobarlo');
  }

  // rol: 'cliente' | 'conductor' | 'lavadero'. perfil: true = fila de clientes/conductores. Deja al día los documentos del registro
  // del rol (con el token de la propia cuenta, por RLS): sin ellos el guard de políticas respondería 403 antes de llegar al chat.
  async function crearCuenta(rol, { perfil = true } = {}) {
    n += 1;
    const email = correoDe(CORRIDA, n);
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
      app_metadata: { hu45_prueba: CORRIDA, role: rol },
    });
    if (error) throw error;
    const cuenta = { id: data.user.id, email, rol, token: '', cliente: null, clienteId: null, conductorId: null };
    creadas.add(cuenta.id);
    rastro.cuentas.push(cuenta);

    const propio = publico();
    const { data: sesion, error: eSesion } = await propio.auth.signInWithPassword({ email, password: PASSWORD });
    if (eSesion) throw eSesion;
    cuenta.token = sesion.session.access_token;
    cuenta.cliente = propio;

    const base = {
      nombre: 'PruebaHU45',
      apellido: `Apellido${n}`,
      cedula: String(9_300_000_000 + n * 7 + Math.floor(Math.random() * 100_000)),
      rostro_verificado: true,
      rostro_verificado_at: new Date().toISOString(),
    };
    if (perfil && rol === 'cliente') {
      cuenta.clienteId = await ins('clientes', { user_id: cuenta.id, correo: email, telefono: `3${String(200_000_000 + n)}`, ...base });
      rastro.clientes.push(cuenta.clienteId);
    }
    if (perfil && rol === 'conductor') {
      cuenta.conductorId = await ins('conductores', {
        user_id: cuenta.id,
        licencia_conduccion: `HU45L${CORRIDA}${n}`,
        vencimiento_licencia: '2030-01-01',
        estado_verificacion: 'verificado',
        estado_disponibilidad: 'inactivo',
        ...base,
      });
      rastro.conductores.push(cuenta.conductorId);
    }
    for (const tipo of DOCUMENTOS_DE_REGISTRO[rol] ?? []) {
      const { data: doc, error: eDoc } = await admin.from('documentos_legales').select('version').eq('tipo', tipo).eq('activo', true).single();
      if (eDoc) throw new Error(`No hay versión vigente de «${tipo}»: ${eDoc.message}`);
      const { error: eA } = await propio.from('aceptaciones_politica').insert({ user_id: cuenta.id, tipo, version: doc.version });
      if (eA) throw eA;
    }
    return cuenta;
  }

  // Servicio de prueba de un cliente, con el estado y el conductor que se pidan (el cambio lo hace la llave de servicio).
  let tipoLavadoId = null;
  const vehiculoDe = new Map();
  const aleatorio = (tope) => Math.floor(Math.random() * tope);
  async function sembrarServicio(cliente, { estado = 'solicitado', conductor = null } = {}) {
    if (!tipoLavadoId) {
      const { data: tipo, error } = await admin.from('tipos_lavado').select('id').eq('activo', true).limit(1).single();
      if (error) throw error;
      tipoLavadoId = tipo.id;
    }
    if (!vehiculoDe.has(cliente.clienteId)) {
      const letra = () => String.fromCharCode(65 + aleatorio(26));
      const idV = await ins('vehiculos', {
        cliente_id: cliente.clienteId,
        placa: `H${letra()}${letra()}${String(100 + aleatorio(899))}`,
        marca: 'RENAULT',
        linea: 'LOGAN',
        color: 'BLANCO',
        numero_motor: `MOT${aleatorio(1_000_000)}`,
        chasis: `CHA${aleatorio(1_000_000)}`,
        licencia_transito: `LT${aleatorio(1_000_000)}`,
        propietario_nombres: 'PROPIETARIO HU45',
        cedula_propietario: String(9_400_000_000 + aleatorio(99_999_999)).slice(0, 12),
      });
      rastro.vehiculos.push(idV);
      vehiculoDe.set(cliente.clienteId, idV);
    }
    const id = await ins('servicios', {
      cliente_id: cliente.clienteId,
      vehiculo_id: vehiculoDe.get(cliente.clienteId),
      tipo_lavado_id: tipoLavadoId,
      fecha_hora_recogida: '2030-01-01T15:00:00Z',
      direccion_recogida: `Calle HU45 ${CORRIDA} # 1-23 (prueba)`,
      latitud_recogida: 5.0703,
      longitud_recogida: -75.5138,
      direccion_entrega: `Calle HU45 ${CORRIDA} # 1-23 (prueba)`,
      latitud_entrega: 5.0703,
      longitud_entrega: -75.5138,
      indicaciones_acceso: 'Portería torre 2 (HU45)',
    });
    rastro.servicios.push(id);
    if (estado !== 'solicitado' || conductor) {
      const cambios = { estado };
      if (conductor) cambios.conductor_id = conductor.conductorId;
      if (estado === 'cancelado') {
        cambios.cancelado_at = new Date().toISOString();
        cambios.cancelado_por = cliente.id;
      }
      const { error } = await admin.from('servicios').update(cambios).eq('id', id);
      if (error) throw new Error(`No se pudo llevar el servicio a «${estado}»: ${error.code} ${error.message}`);
    }
    return id;
  }

  async function limpiar() {
    // Primero lo que cuelga de los servicios de ESTA corrida (los mensajes caen en cascada con el servicio).
    if (rastro.servicios.length) {
      await admin.from('pagos').delete().in('servicio_id', rastro.servicios);
      await admin.from('ubicaciones_conductor').delete().in('servicio_id', rastro.servicios);
      await admin.from('servicios').delete().in('id', rastro.servicios);
    }
    if (rastro.vehiculos.length) await admin.from('vehiculos').delete().in('id', rastro.vehiculos);
    for (const c of rastro.cuentas) {
      await guardia(c.id); // lanza ErrorSeguridad si algo no cuadra: se aborta sin borrar más
      await admin.from('aceptaciones_politica').delete().eq('user_id', c.id);
      await admin.from('estado_cuenta').delete().eq('user_id', c.id);
    }
    if (rastro.clientes.length) await admin.from('clientes').delete().in('id', rastro.clientes);
    if (rastro.conductores.length) await admin.from('conductores').delete().in('id', rastro.conductores);
    for (const c of rastro.cuentas) {
      if (await guardia(c.id)) await admin.auth.admin.deleteUser(c.id);
    }
    // Barrido de restos de una corrida anterior caída: solo prefijo hu45- + dominio de prueba + marca.
    const { data } = await admin.auth.admin.listUsers({ page: 1, perPage: 200 });
    for (const u of data?.users ?? []) {
      if (!esRestoPropio(u) || creadas.has(u.id)) continue;
      await admin.from('aceptaciones_politica').delete().eq('user_id', u.id);
      await admin.from('estado_cuenta').delete().eq('user_id', u.id);
      await admin.from('clientes').delete().eq('user_id', u.id);
      await admin.from('conductores').delete().eq('user_id', u.id);
      await admin.auth.admin.deleteUser(u.id);
    }
  }

  // Cuenta lo que debería haber quedado en cero tras limpiar().
  async function restos() {
    const contar = async (tabla, columna, valores) => {
      const { count } = await admin.from(tabla).select(columna, { count: 'exact', head: true }).in(columna, valores.length ? valores : NINGUNO);
      return count ?? 0;
    };
    let cuentas = 0;
    let aceptaciones = 0;
    for (const c of rastro.cuentas) {
      const { data } = await admin.auth.admin.getUserById(c.id);
      if (data?.user) cuentas += 1;
      const { count } = await admin.from('aceptaciones_politica').select('user_id', { count: 'exact', head: true }).eq('user_id', c.id);
      aceptaciones += count ?? 0;
    }
    return {
      cuentas,
      aceptaciones,
      clientes: await contar('clientes', 'id', rastro.clientes),
      conductores: await contar('conductores', 'id', rastro.conductores),
      servicios: await contar('servicios', 'id', rastro.servicios),
      vehiculos: await contar('vehiculos', 'id', rastro.vehiculos),
      mensajes: await contar('mensajes', 'servicio_id', rastro.servicios),
    };
  }

  return { admin, publico, CORRIDA, rastro, crearCuenta, sembrarServicio, limpiar, restos };
}

// Argumentos: solo --confirmo. Estos scripts ESCRIBEN en la base compartida (cuentas, servicios y mensajes de prueba que luego borran).
export function exigirConfirmacion(argv, comando) {
  const desconocidos = argv.slice(2).filter((a) => a !== '--confirmo');
  if (desconocidos.length > 0) {
    console.error('Argumento no permitido. Solo se admite --confirmo: el script no recibe correos, ids ni tokens.');
    process.exit(2);
  }
  if (!argv.includes('--confirmo')) {
    console.error(`${comando} ESCRIBE en la base compartida (cuentas, servicios y mensajes de prueba que luego borra). Ejecútalo con --confirmo cuando lo hayas decidido.`);
    process.exit(2);
  }
}
