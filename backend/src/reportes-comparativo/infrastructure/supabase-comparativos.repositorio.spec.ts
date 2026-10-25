import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { ErrorComparativo } from '../application/errores-comparativo.js';
import { SupabaseComparativosRepositorio } from './supabase-comparativos.repositorio.js';

// Todo con un cliente de Supabase SIMULADO: ni red ni base.
const UUID_A = '11111111-1111-4111-8111-111111111111';
const UUID_B = '22222222-2222-4222-8222-222222222222';

interface Programa {
  rpc?: Record<string, { data?: unknown; error?: unknown }>;
  tablas?: Record<string, { data?: unknown; error?: unknown }>;
}

function admin(programa: Programa = {}) {
  const llamadasRpc: Array<{ funcion: string; parametros: Record<string, unknown> }> = [];
  const consultas: Array<{ tabla: string; filtros: string[] }> = [];
  const cliente = {
    rpc: async (funcion: string, parametros: Record<string, unknown>) => {
      llamadasRpc.push({ funcion, parametros });
      const r = programa.rpc?.[funcion] ?? { data: null };
      return { data: r.data ?? null, error: r.error ?? null };
    },
    from: (tabla: string) => {
      const registro = { tabla, filtros: [] as string[] };
      consultas.push(registro);
      const resultado = () => programa.tablas?.[tabla] ?? { data: null };
      const q: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'order', 'limit']) q[m] = (...a: unknown[]) => (registro.filtros.push(`${m}:${a.join(',')}`), q);
      q.or = (f: string) => (registro.filtros.push(`or:${f}`), q);
      q.maybeSingle = async () => ({ data: resultado().data ?? null, error: resultado().error ?? null });
      // oxlint-disable-next-line unicorn/no-thenable -- PostgREST devuelve un constructor de consultas que se puede esperar con await
      q.then = (res: (v: unknown) => unknown) => res({ data: resultado().data ?? null, error: resultado().error ?? null });
      return q;
    },
  };
  return { cliente, llamadasRpc, consultas };
}

function repo(programa: Programa = {}, ahora = () => new Date('2026-10-23T10:00:00Z')) {
  const a = admin(programa);
  const logger = { error: vi.fn() };
  return { ...a, logger, r: new SupabaseComparativosRepositorio(a.cliente as never, ahora, logger) };
}

const filaReporte = {
  id: UUID_A, servicio_id: UUID_B, estado: 'confirmado_conductor', generado_por: 'ia', motivo_manual: null, analisis_parcial: true, sin_base_preexistentes: false,
  reporte_inicial_id: UUID_B, intentos: 1, llamadas: 5, tokens: 9000, proveedor: 'p', modelo: 'm', version_prompt: 'comparativo-v1', angulos_exigidos: 11,
  angulos_comparables: 9, angulos_con_cambios: 2, porcentaje_ia: '66.70', porcentaje_final: 77.8, confirmado_at: '2026-10-23T09:00:00Z', respondido_at: null,
  con_observaciones: null, comentario_cliente: null, escalado_at: null, resuelto_at: null, motivo_resolucion: null, created_at: '2026-10-23T08:00:00Z',
};

describe('lecturas', () => {
  it('lee el reporte con numeric como número o texto y fechas como Date', async () => {
    const { r } = repo({ tablas: { reportes_comparativos: { data: filaReporte } } });
    const x = await r.obtenerReporte(UUID_A);
    expect(x).toMatchObject({ id: UUID_A, estado: 'confirmado_conductor', porcentajeIa: 66.7, porcentajeFinal: 77.8, analisisParcial: true, angulosExigidos: 11 });
    expect(x!.confirmadoAt).toEqual(new Date('2026-10-23T09:00:00Z'));
    expect(x!.respondidoAt).toBeNull();
  });

  it('un reporte inexistente es nulo; una fila con forma rara es 503, no un TypeError', async () => {
    expect(await repo({ tablas: { reportes_comparativos: { data: null } } }).r.obtenerReporte(UUID_A)).toBeNull();
    for (const mala of [{ ...filaReporte, estado: 'raro' }, { ...filaReporte, generado_por: 'x' }, { ...filaReporte, tokens: 'muchos' }, 'texto']) {
      const e = await repo({ tablas: { reportes_comparativos: { data: mala } } }).r.obtenerReporte(UUID_A).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ErrorComparativo);
      expect((e as ErrorComparativo).code).toBe('NO_DISPONIBLE');
    }
  });

  it('el servicio trae los usuarios del conductor y del cliente', async () => {
    const { r } = repo({ tablas: { servicios: { data: { id: UUID_A, estado: 'en_camino_regreso', conductor_id: 'c1', cliente_id: 'cl1' } }, conductores: { data: { user_id: 'u-cond' } }, clientes: { data: { user_id: 'u-cli' } } } });
    expect(await r.obtenerServicio(UUID_A)).toEqual({ id: UUID_A, estado: 'en_camino_regreso', clienteId: 'cl1', conductorUserId: 'u-cond', clienteUserId: 'u-cli' });
  });

  it('una foto solo se resuelve si el id y el reporte son UUID (el id va dentro de un filtro)', async () => {
    const { r, consultas } = repo({ tablas: { comparativo_angulos: { data: [{ id: 'a' }] }, inspeccion_fotos: { data: { foto_url: 'ruta/x.jpg' } } } });
    expect(await r.rutaDeFotoDelReporte(UUID_A, 'a),foto_final_id.is.null,(x')).toBeNull();
    expect(await r.rutaDeFotoDelReporte('no-uuid', UUID_B)).toBeNull();
    expect(consultas).toHaveLength(0);
    expect(await r.rutaDeFotoDelReporte(UUID_A, UUID_B)).toBe('ruta/x.jpg');
  });

  it('una foto que no es de ningún ángulo del reporte es nula', async () => {
    const { r } = repo({ tablas: { comparativo_angulos: { data: [] } } });
    expect(await r.rutaDeFotoDelReporte(UUID_A, UUID_B)).toBeNull();
  });

  it('el barrido de «generando» usa el corte del vencimiento con la hora del servidor', async () => {
    const { r, consultas } = repo({ tablas: { reportes_comparativos: { data: [{ id: UUID_A }] } } });
    expect(await r.listarGenerandoReclamables(300)).toEqual([UUID_A]);
    expect(consultas[0]!.filtros).toContain('or:reclamado_at.is.null,reclamado_at.lt.2026-10-23T09:55:00.000Z');
  });
});

describe('escrituras por funciones de la base', () => {
  it('crear: manda el servicio, la lista de ángulos y si la IA aplica; «sin comparación» no tiene id', async () => {
    const a = repo({ rpc: { hu19_crear_reporte: { data: { id: UUID_A, estado: 'generando', creado: true, sin_comparacion: false } } } });
    expect(await a.r.crearReporte(UUID_B, ['frontal', 'capo'], true)).toEqual({ reporteId: UUID_A, creado: true, sinComparacion: false });
    expect(a.llamadasRpc[0]).toEqual({ funcion: 'hu19_crear_reporte', parametros: { p_servicio_id: UUID_B, p_angulos: ['frontal', 'capo'], p_ia_activa: true } });
    const b = repo({ rpc: { hu19_crear_reporte: { data: { id: null, estado: null, creado: false, sin_comparacion: true } } } });
    expect(await b.r.crearReporte(UUID_B, [], false)).toEqual({ reporteId: null, creado: false, sinComparacion: true });
  });

  it('cada operación llama a su función con los nombres de parámetros de la migración B', async () => {
    const { r, llamadasRpc } = repo({
      rpc: {
        hu19_reclamar_reporte: { data: { reclamado: true, intentos: 1 } },
        hu19_registrar_angulo: { data: { repetido: false, diferencias: 1 } },
        hu19_terminar_analisis: { data: { estado: 'borrador_ia', repetida: false } },
        hu19_auditar_diferencia: { data: { estado: 'confirmada', categoria: 'preexistente', marca: 'con_diferencias' } },
        hu19_agregar_diferencia: { data: { id: UUID_B, categoria: 'dano_nuevo' } },
        hu19_marcar_angulo: { data: { marca: 'igual', repetida: false } },
        hu19_marcar_angulos_sin_diferencias: { data: { marcados: 7 } },
        hu19_confirmar_reporte: { data: { estado: 'confirmado_conductor', repetida: false, porcentaje: 77.8, exigidos: 11, comparables: 9, con_cambios: 2 } },
      },
    });
    expect(await r.reclamarReporte(UUID_A, 3, 300)).toEqual({ reclamado: true, intentos: 1 });
    expect(await r.registrarAngulo(UUID_A, 'frontal', [{ tipo: 'rayon', confianza: 0.8, descripcion: 'x' }], { llamadas: 1, tokens: 10 }, 'hash')).toEqual({ repetido: false });
    await r.liberarReclamo(UUID_A);
    await r.sumarConsumo(UUID_A, { llamadas: 1, tokens: 5 });
    await r.fallarAngulo(UUID_A, 'capo', { llamadas: 1, tokens: 2 });
    expect(await r.terminarAnalisis(UUID_A, { proveedor: 'p', modelo: 'm', versionPrompt: 'v', motivoManual: null })).toEqual({ estado: 'borrador_ia', repetida: false });
    expect(await r.auditarDiferencia(UUID_B, 'u1', 'confirmar', { hallazgoInicialId: UUID_A })).toEqual({ estado: 'confirmada', categoria: 'preexistente', marca: 'con_diferencias' });
    expect(await r.agregarDiferencia(UUID_A, 'capo', 'u1', { tipo: 'rayon' })).toEqual({ id: UUID_B, categoria: 'dano_nuevo' });
    expect(await r.marcarAngulo(UUID_A, 'trasera', 'u1', 'igual')).toEqual({ marca: 'igual', repetida: false });
    expect(await r.marcarAngulosSinDiferencias(UUID_A, 'u1')).toEqual({ marcados: 7 });
    expect(await r.confirmarReporte(UUID_A, 'u1')).toEqual({ repetida: false, porcentaje: 77.8, exigidos: 11, comparables: 9, conCambios: 2 });

    const por = Object.fromEntries(llamadasRpc.map((l) => [l.funcion, l.parametros]));
    expect(por.hu19_reclamar_reporte).toEqual({ p_reporte_id: UUID_A, p_max_intentos: 3, p_lease_segundos: 300 });
    expect(por.hu19_registrar_angulo).toEqual({ p_reporte_id: UUID_A, p_angulo: 'frontal', p_diferencias: [{ tipo: 'rayon', confianza: 0.8, descripcion: 'x' }], p_llamadas: 1, p_tokens: 10, p_hash: 'hash' });
    expect(por.hu19_liberar_reclamo).toEqual({ p_reporte_id: UUID_A });
    expect(por.hu19_sumar_consumo).toEqual({ p_reporte_id: UUID_A, p_llamadas: 1, p_tokens: 5 });
    expect(por.hu19_fallar_angulo).toEqual({ p_reporte_id: UUID_A, p_angulo: 'capo', p_llamadas: 1, p_tokens: 2 });
    expect(por.hu19_terminar_analisis).toEqual({ p_reporte_id: UUID_A, p_proveedor: 'p', p_modelo: 'm', p_version_prompt: 'v', p_motivo_manual: null });
    expect(por.hu19_auditar_diferencia).toEqual({ p_diferencia_id: UUID_B, p_usuario: 'u1', p_accion: 'confirmar', p_tipo_final: null, p_hallazgo_inicial_id: UUID_A, p_comentario: null });
    expect(por.hu19_agregar_diferencia).toEqual({ p_reporte_id: UUID_A, p_angulo: 'capo', p_usuario: 'u1', p_tipo: 'rayon', p_hallazgo_inicial_id: null, p_comentario: null });
    expect(por.hu19_marcar_angulo).toEqual({ p_reporte_id: UUID_A, p_angulo: 'trasera', p_usuario: 'u1', p_marca: 'igual' });
    expect(por.hu19_marcar_angulos_sin_diferencias).toEqual({ p_reporte_id: UUID_A, p_usuario: 'u1' });
    expect(por.hu19_confirmar_reporte).toEqual({ p_reporte_id: UUID_A, p_usuario: 'u1' });
  });

  it('responder y resolver llaman a hu19_responder_reporte y hu19_resolver_desacuerdo con sus parámetros exactos', async () => {
    const { r, llamadasRpc } = repo({
      rpc: {
        hu19_responder_reporte: { data: { estado: 'validado_cliente', repetida: false, con_observaciones: true, marcas: 2 } },
        hu19_resolver_desacuerdo: { data: { estado: 'resuelto_admin', repetida: false } },
      },
    });
    expect(await r.responderReporte(UUID_A, 'u-cli', 'validar', 'Observación', [{ diferenciaId: UUID_B, comentario: 'no coincide' }, { diferenciaId: UUID_A, comentario: null }]))
      .toEqual({ estado: 'validado_cliente', repetida: false, conObservaciones: true, marcas: 2 });
    expect(await r.resolverDesacuerdo(UUID_A, 'u-adm', 'Motivo suficiente')).toEqual({ estado: 'resuelto_admin', repetida: false });
    const por = Object.fromEntries(llamadasRpc.map((l) => [l.funcion, l.parametros]));
    expect(por.hu19_responder_reporte).toEqual({
      p_reporte_id: UUID_A, p_usuario: 'u-cli', p_decision: 'validar', p_comentario: 'Observación',
      p_marcas: [{ diferencia_id: UUID_B, comentario: 'no coincide' }, { diferencia_id: UUID_A, comentario: null }],
    });
    expect(por.hu19_resolver_desacuerdo).toEqual({ p_reporte_id: UUID_A, p_admin: 'u-adm', p_motivo: 'Motivo suficiente' });
  });

  it('una respuesta repetida no cuenta marcas; una respuesta con forma rara es 503', async () => {
    const { r } = repo({ rpc: { hu19_responder_reporte: { data: { estado: 'con_desacuerdo', repetida: true, con_observaciones: true } } } });
    expect(await r.responderReporte(UUID_A, 'u', 'desacuerdo', 'x', [])).toEqual({ estado: 'con_desacuerdo', repetida: true, conObservaciones: true, marcas: 0 });
    for (const data of [null, { repetida: 'sí' }, { estado: 'inventado', repetida: false }]) {
      const e = await repo({ rpc: { hu19_responder_reporte: { data }, hu19_resolver_desacuerdo: { data } } }).r.responderReporte(UUID_A, 'u', 'validar', null, []).catch((x: unknown) => x);
      expect(e).toBeInstanceOf(ErrorComparativo);
      expect((e as ErrorComparativo).code).toBe('NO_DISPONIBLE');
    }
  });

  it('los errores de la base se traducen: H1906 con hint «comentario» o «motivo», H1910 y H1908', async () => {
    const falla = (code: string, hint?: string) => repo({ rpc: { hu19_responder_reporte: { error: { code, hint, message: 'texto crudo de la base' } }, hu19_resolver_desacuerdo: { error: { code, hint, message: 'texto crudo de la base' } } } }).r;
    const codigo = async (p: Promise<unknown>) => ((await p.catch((x: unknown) => x)) as ErrorComparativo).code;
    expect(await codigo(falla('H1906', 'comentario').responderReporte(UUID_A, 'u', 'desacuerdo', null, []))).toBe('DESACUERDO_SIN_COMENTARIO');
    expect(await codigo(falla('H1906', 'motivo').resolverDesacuerdo(UUID_A, 'a', 'corto'))).toBe('MOTIVO_CORTO');
    expect(await codigo(falla('H1910').responderReporte(UUID_A, 'u', 'validar', null, []))).toBe('DECISION_YA_REGISTRADA');
    expect(await codigo(falla('H1908').responderReporte(UUID_A, 'u', 'validar', null, []))).toBe('REPORTE_NO_ENCONTRADO');
    expect(await codigo(falla('H1909').responderReporte(UUID_A, 'u', 'validar', null, []))).toBe('ANGULO_NO_CORRESPONDE');
  });

  it('las métricas del administrador: hu19_metricas_servicio mapeada a camelCase; sin reporte, nulo; forma rara, 503', async () => {
    const data = {
      reporte_id: UUID_A, estado: 'resuelto_admin', segundos_hasta_respuesta: 600, segundos_hasta_resolucion: null,
      diferencias: { propuestas_ia: 3, confirmadas: 1, corregidas: 1, descartadas: 1, agregadas_a_mano: 2, preexistentes: 1, danos_nuevos: 2, alteraciones_pintura: 1, marcadas_por_cliente: 1 },
    };
    const { r, llamadasRpc } = repo({ rpc: { hu19_metricas_servicio: { data } } });
    expect(await r.metricasServicio(UUID_B)).toEqual({
      segundosHastaRespuesta: 600,
      segundosHastaResolucion: null,
      diferencias: { propuestasIa: 3, confirmadas: 1, corregidas: 1, descartadas: 1, agregadasAMano: 2, preexistentes: 1, danosNuevos: 2, alteracionesPintura: 1, marcadasPorCliente: 1 },
    });
    expect(llamadasRpc[0]).toEqual({ funcion: 'hu19_metricas_servicio', parametros: { p_servicio_id: UUID_B } });
    expect(await repo({ rpc: { hu19_metricas_servicio: { data: { reporte_id: null } } } }).r.metricasServicio(UUID_B)).toBeNull();
    for (const mala of [null, 'x', { reporte_id: UUID_A }]) {
      const e = await repo({ rpc: { hu19_metricas_servicio: { data: mala } } }).r.metricasServicio(UUID_B).catch((x: unknown) => x);
      expect((e as ErrorComparativo).code).toBe('NO_DISPONIBLE');
    }
  });

  it('la señal de cobro: una fila de hu19_senal_cobro, con fechas como Date; sin reporte, «sin_reporte»', async () => {
    const fila = { servicio_id: UUID_A, reporte_estado: 'resuelto_admin', reporte_resuelto_at: '2026-10-26T10:00:00Z', vehiculo_entregado_at: '2026-10-26T11:00:00Z', entregado_por_rol: 'admin', entregado_por_bypass: true, cobro_habilitado: true };
    const { r, llamadasRpc } = repo({ rpc: { hu19_senal_cobro: { data: [fila] } } });
    expect(await r.obtenerSenalCobro(UUID_A)).toEqual({
      servicioId: UUID_A, reporteEstado: 'resuelto_admin', reporteResueltoAt: new Date('2026-10-26T10:00:00Z'), vehiculoEntregadoAt: new Date('2026-10-26T11:00:00Z'),
      entregadoPorRol: 'admin', entregadoPorBypass: true, cobroHabilitado: true,
    });
    expect(llamadasRpc[0]).toEqual({ funcion: 'hu19_senal_cobro', parametros: { p_servicio_id: UUID_A } });
    const sin = repo({ rpc: { hu19_senal_cobro: { data: [{ servicio_id: UUID_A, reporte_estado: 'sin_reporte', reporte_resuelto_at: null, vehiculo_entregado_at: null, entregado_por_rol: null, entregado_por_bypass: null, cobro_habilitado: false }] } } }).r;
    expect(await sin.obtenerSenalCobro(UUID_A)).toEqual({
      servicioId: UUID_A, reporteEstado: 'sin_reporte', reporteResueltoAt: null, vehiculoEntregadoAt: null, entregadoPorRol: null, entregadoPorBypass: null, cobroHabilitado: false,
    });
  });

  it('una señal con forma rara (sin filas, estado inventado, cobro no booleano) es 503', async () => {
    for (const data of [[], null, [{ reporte_estado: 'inventado', cobro_habilitado: false }], [{ reporte_estado: 'sin_reporte', cobro_habilitado: 'sí' }]]) {
      const e = await repo({ rpc: { hu19_senal_cobro: { data } } }).r.obtenerSenalCobro(UUID_A).catch((x: unknown) => x);
      expect((e as ErrorComparativo).code).toBe('NO_DISPONIBLE');
    }
  });

  it('una confirmación repetida no trae el detalle', async () => {
    const { r } = repo({ rpc: { hu19_confirmar_reporte: { data: { estado: 'confirmado_conductor', repetida: true, porcentaje: 90 } } } });
    expect(await r.confirmarReporte(UUID_A, 'u1')).toEqual({ repetida: true, porcentaje: 90 });
  });

  it('las lecturas por función devuelven su forma, y una respuesta rota es 503', async () => {
    const { r } = repo({
      rpc: {
        hu19_sugerir_preexistentes: { data: [{ angulo: 'frontal', hallazgo_id: UUID_A, tipo: 'rayon', no_coincide: true }] },
        hu19_pares_reporte: { data: [{ angulo: 'frontal', foto_inicial_id: UUID_A, foto_final_id: UUID_B, ruta_inicial: 'i.jpg', ruta_final: 'f.jpg' }] },
        hu19_pendientes_de_creacion: { data: [{ servicio_id: UUID_A, cliente_id: UUID_B }] },
      },
    });
    expect(await r.sugerirPreexistentes(UUID_A)).toEqual([{ angulo: 'frontal', hallazgoId: UUID_A, tipo: 'rayon', noCoincide: true }]);
    expect(await r.paresDelReporte(UUID_A)).toEqual([{ angulo: 'frontal', fotoInicialId: UUID_A, fotoFinalId: UUID_B, rutaInicial: 'i.jpg', rutaFinal: 'f.jpg' }]);
    expect(await r.pendientesDeCreacion(5)).toEqual([{ servicioId: UUID_A, clienteId: UUID_B }]);
    const rota = repo({ rpc: { hu19_pares_reporte: { data: 'no es una lista' } } });
    await expect(rota.r.paresDelReporte(UUID_A)).rejects.toMatchObject({ code: 'NO_DISPONIBLE' });
  });
});

describe('errores', () => {
  it('traduce el SQLSTATE de la base y NO registra nada si es un error conocido', async () => {
    const { r, logger } = repo({ rpc: { hu19_confirmar_reporte: { error: { code: 'H1905', hint: JSON.stringify({ propuestas: 1, angulos_sin_marca: ['capo'] }), message: 'texto de la base' } } } });
    const e = await r.confirmarReporte(UUID_A, 'u1').catch((x: unknown) => x);
    expect((e as ErrorComparativo).code).toBe('QUEDAN_SIN_AUDITAR');
    expect((e as ErrorComparativo).getResponse()).toMatchObject({ propuestas: 1, angulosSinMarca: ['capo'] });
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('un error desconocido es 503 y el registro lleva solo la operación y el código, nunca el mensaje ni los ids', async () => {
    const { r, logger } = repo({ rpc: { hu19_marcar_angulo: { error: { code: 'XX000', message: `fallo con ${UUID_A} y ruta/secreta.jpg` } } } });
    const e = await r.marcarAngulo(UUID_A, 'capo', 'u1', 'igual').catch((x: unknown) => x);
    expect((e as ErrorComparativo).code).toBe('NO_DISPONIBLE');
    expect(logger.error).toHaveBeenCalledExactlyOnceWith('Comparativo: marcarAngulo falló (código XX000)');
  });

  it('H1908 (usuario ajeno) sale como «no existe»: mismo código que un reporte inexistente', async () => {
    const { r } = repo({ rpc: { hu19_auditar_diferencia: { error: { code: 'H1908' } } } });
    await expect(r.auditarDiferencia(UUID_B, 'ajeno', 'descartar', {})).rejects.toMatchObject({ code: 'REPORTE_NO_ENCONTRADO' });
  });
});

describe('el repositorio no borra nada', () => {
  it('ningún método usa delete ni escribe tablas directamente: todo pasa por las funciones hu19_*', () => {
    const codigo = readFileSync(join(import.meta.dirname, 'supabase-comparativos.repositorio.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    expect(codigo).not.toMatch(/\.(delete|insert|update|upsert)\s*\(/);
  });
});
