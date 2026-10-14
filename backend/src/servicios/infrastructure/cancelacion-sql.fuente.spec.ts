import { readFileSync } from 'node:fs';
import { ESTADOS_CANCELABLES } from '../domain/cancelacion.js';

// HU29 · Contrato de fuente entre las migraciones y el backend. La REGLA vive en la base (`cancelacion_evaluar`); el backend
// solo la traduce. Estas pruebas leen los archivos (sin base) para que las dos mitades no se desincronicen y para fijar las
// decisiones de diseño que no se pueden olvidar: hora de la base con now(), bloqueo de fila, permisos y cero cifras de tarifa.
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const sinComentariosSql = (sql: string) => sql.replace(/--.*$/gm, '');
const sinComentariosTs = (ts: string) => ts.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

const RAIZ = '../../../../supabase/migrations/';
const M1 = sinComentariosSql(leer(`${RAIZ}20261011000000_hu29_a_parametros_y_monto.sql`));
const M2 = sinComentariosSql(leer(`${RAIZ}20261011000100_hu29_b_cancelacion.sql`));

// Todas las listas «in ('solicitado', …)» de la migración 2 con los estados cancelables.
const listasDeEstados = (sql: string) =>
  [...sql.matchAll(/in\s*\(([^)]*'solicitado'[^)]*)\)/gi)].map((m) =>
    [...m[1].matchAll(/'([a-z_]+)'/g)].map((x) => x[1]),
  );

describe('migración 2 (cancelación) y dominio del backend', () => {
  it('la lista de estados cancelables de la base es la MISMA que ESTADOS_CANCELABLES (en el mismo orden)', () => {
    const listas = listasDeEstados(M2);
    expect(listas.length).toBeGreaterThanOrEqual(2); // la regla y el WHERE del UPDATE
    for (const lista of listas) expect(lista).toEqual([...ESTADOS_CANCELABLES]);
  });

  it('decide con now() (hora de la base, fija en la transacción) y NUNCA con clock_timestamp() ni con una hora recibida', () => {
    expect(M2).toMatch(/now\(\)/);
    expect(M2).not.toMatch(/clock_timestamp\s*\(/i);
    expect(M2).not.toMatch(/p_ahora\s+timestamptz\s+default/i);
  });

  it('el borde exacto NO cobra: compara con «<» contra make_interval(mins => umbral)', () => {
    expect(M2).toMatch(/v_bajo\s*:=\s*v_faltan\s*<\s*make_interval\(mins\s*=>\s*v_umbral\)/i);
    expect(M2).not.toMatch(/v_faltan\s*<=\s*make_interval/i);
  });

  it('solo cobra con conductor asignado y en un estado cancelable', () => {
    expect(M2).toMatch(/v_aplica\s*:=\s*v_permite\s+and\s+p_conductor\s+is\s+not\s+null\s+and\s+v_bajo/i);
  });

  it('bloquea la fila (for update) ANTES de decidir y de escribir', () => {
    const bloqueo = M2.search(/for update/i);
    const evaluar = M2.indexOf('v_eval := public.cancelacion_evaluar');
    const escribir = M2.search(/\n\s*update servicios/i);
    expect(bloqueo).toBeGreaterThan(0);
    expect(bloqueo).toBeLessThan(evaluar);
    expect(evaluar).toBeLessThan(escribir);
  });

  it('el UPDATE lleva el estado en el WHERE (cero filas → ES409) y guarda cobro y monto', () => {
    expect(M2).toMatch(/where id = p_servicio_id\s+and estado in \(/i);
    expect(M2).toMatch(/cobro_desplazamiento\s*=\s*v_aplica/);
    expect(M2).toMatch(/monto_cobro_desplazamiento\s*=\s*v_monto/);
    expect(M2).toMatch(/v_filas\s*<>\s*1/);
  });

  it('fija las variables motor.* del historial con rol «cliente» y las limpia', () => {
    for (const v of ['motor.servicio', 'motor.actor', 'motor.rol', 'motor.motivo']) {
      expect(M2.split(`'${v}'`).length - 1).toBe(2); // fijar y limpiar
    }
    expect(M2).toMatch(/set_config\('motor\.rol',\s*'cliente'/);
  });

  it('los tres códigos del motivo usan el umbral de la configuración, no «2h» escrito', () => {
    for (const codigo of ['cobro:bajo_umbral', 'sin_cobro:sin_conductor', 'sin_cobro:sobre_umbral']) {
      expect(M2).toContain(`'${codigo}'`);
    }
    expect(M2).not.toMatch(/2h|2 h/);
  });

  it('las dos funciones públicas son SECURITY DEFINER con search_path = public, pg_temp', () => {
    expect((M2.match(/security definer/gi) ?? []).length).toBe(2);
    expect((M2.match(/set search_path to 'public', 'pg_temp'/g) ?? []).length).toBe(3); // incluye la auxiliar
  });

  it('EXECUTE solo para service_role; la auxiliar para nadie', () => {
    expect(M2).toMatch(
      /revoke all on function public\.cotizar_cancelacion_servicio\(uuid, uuid\) from public, anon, authenticated;/,
    );
    expect(M2).toMatch(/grant execute on function public\.cotizar_cancelacion_servicio\(uuid, uuid\) to service_role;/);
    expect(M2).toMatch(
      /revoke all on function public\.cancelar_servicio_cliente\(uuid, uuid, boolean, boolean, numeric\) from public, anon, authenticated;/,
    );
    expect(M2).toMatch(
      /grant execute on function public\.cancelar_servicio_cliente\(uuid, uuid, boolean, boolean, numeric\) to service_role;/,
    );
    expect(M2).toMatch(/revoke all on function public\.cancelacion_evaluar\([^)]*\)\s+from public, anon, authenticated, service_role;/);
    expect(M2).not.toMatch(/grant\s+execute[^;]*\bto\s+(authenticated|anon|public)\b/i);
  });

  it('no toca los objetos de la HU09 (ni su definición ni sus permisos)', () => {
    for (const objeto of ['proteger_campos_servicio', 'cambiar_estado_servicio', 'registrar_cambio_estado', 'transiciones_estado']) {
      expect(M2).not.toMatch(new RegExp(`(create|alter|drop)[^;]*${objeto}`, 'i'));
    }
    expect(M2).not.toMatch(/\bcancelar_servicio\(uuid\)/); // la RPC vieja la cierra la migración 3, no esta
  });
});

describe('migración 1 (parámetros y monto)', () => {
  it('tabla de una sola fila con RLS activa, SIN políticas, y service_role solo con SELECT', () => {
    expect(M1).toMatch(/id\s+boolean\s+primary key default true check \(id\)/i);
    expect(M1).toMatch(/enable row level security/i);
    expect(M1).not.toMatch(/create policy/i);
    expect(M1).toMatch(/grant select on table public\.parametros_cancelacion to service_role;/);
    expect(M1).not.toMatch(/grant\s+(insert|update|delete|all)[^;]*parametros_cancelacion/i);
  });

  it('el umbral es positivo y la tarifa es NULL o mayor que 0 (nunca 0)', () => {
    expect(M1).toMatch(/umbral_minutos\s+integer\s+not null check \(umbral_minutos > 0\)/i);
    expect(M1).toMatch(/tarifa_desplazamiento\s+numeric\s+check \(tarifa_desplazamiento > 0\)/i);
    expect(M1).not.toMatch(/tarifa_desplazamiento\s+numeric[^,]*not null/i);
  });

  it('se siembra solo el umbral: la tarifa queda sin definir (NULL), sin inventar ninguna cifra', () => {
    expect(M1).toMatch(/insert into public\.parametros_cancelacion \(id, umbral_minutos\) values \(true, 120\)/);
  });

  it('el monto cobrado es nulo o positivo y solo con cobro; un trigger propio lo protege de la app', () => {
    expect(M1).toMatch(/monto_cobro_desplazamiento is null or monto_cobro_desplazamiento > 0/);
    expect(M1).toMatch(/monto_cobro_desplazamiento is null or cobro_desplazamiento/);
    expect(M1).toMatch(/create trigger servicios_proteger_monto/);
    expect(M1).toMatch(/es_usuario_app\(\)/);
    expect(M1).toMatch(/set search_path to 'public', 'pg_temp'/);
  });

  it('no modifica proteger_campos_servicio', () => {
    expect(M1).not.toMatch(/(create|alter|drop)[^;]*proteger_campos_servicio/i);
  });
});

describe('sin cifras de tarifa en pesos en el código de la HU29', () => {
  const ARCHIVOS = [
    '../domain/cancelacion.ts',
    '../application/cotizar-cancelacion.use-case.ts',
    '../application/cancelar-servicio.use-case.ts',
    '../application/cancelacion.repositorio.ts',
    '../application/notificador-cancelacion.ts',
    './supabase-cancelacion.repositorio.ts',
    './notificador-cancelacion-registro.ts',
    '../presentation/cancelacion-servicio.controller.ts',
    '../presentation/dto/cancelar-servicio.dto.ts',
  ];

  it.each(ARCHIVOS)('%s no escribe una tarifa en pesos', (archivo) => {
    const codigo = sinComentariosTs(leer(archivo));
    expect(codigo).not.toMatch(/\$\s?\d{1,3}([.,]\d{3})+/);
    expect(codigo).not.toMatch(/tarifa\w*\s*[:=]\s*\d{3,}/i);
  });

  it('las migraciones no siembran ningún valor de tarifa', () => {
    expect(M1 + M2).not.toMatch(/tarifa_desplazamiento\s*=\s*\d/);
  });
});
