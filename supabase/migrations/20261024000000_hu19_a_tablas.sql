-- ============================================================
-- HU19 · MIGRACIÓN A de 5 (19-A) · tablas del reporte comparativo y sus candados   (EJECUTADA por Sofía el 2026-10-23)
--
-- Qué hace (todo nuevo; no modifica ninguna tabla, función, política ni trigger existente):
--   1. reportes_comparativos (uno por servicio), comparativo_angulos (una fila por ángulo evaluado) y comparativo_diferencias (lo que dijo la IA, inmutable,
--      y lo que quedó tras la auditoría del conductor). FK a servicios, inspecciones e inspeccion_fotos con ON DELETE CASCADE y SIN FK a auth.users
--      (regla HU33). Las FK hacia filas de HU15 (reporte_inicial_id, hallazgo_inicial_id) son SIN ACCIÓN DE BORRADO (NO ACTION): se comprueban al final de
--      la sentencia, así el borrado en cascada de un servicio funciona, y nunca generan un UPDATE sobre filas posiblemente terminales (design §2.7).
--   2. Candados (triggers SECURITY INVOKER, valen también con la llave de servicio): identidad inmutable, solo las columnas que cada estado permite,
--      el valor de la IA nunca cambia, horas del servidor, sin DELETE directo ni TRUNCATE. ÚNICA excepción acotada: poner en NULL los textos libres
--      (anonimizar_cuenta, HU33 y la migración C de HU19), incluso en estados terminales.
--   3. RLS activa y SIN políticas; ningún privilegio para anon ni authenticated; service_role solo SELECT, INSERT y UPDATE. Todo va por el backend
--      con vistas recortadas por rol (el cliente nunca ve borradores, confianza ni valores de la IA).
-- Qué NO toca: HU13, HU15, HU18 (esquema, funciones, triggers), cambiar_estado_servicio, anonimizar_cuenta, notificaciones.
-- SQLSTATE propios (clase «H19»): H1901 identidad/inmutables · H1902 definitivo, borrado o vaciado · H1903 estado/transición no permitidos
--   · H1904 cambio no permitido en ángulo o diferencia · H1909 ángulo/foto/hallazgo que no corresponde. (H1905–H1908 y H1910 los lanzan las funciones de la B.)
-- Guardia: se detiene si faltan las tablas o funciones de HU13, HU15 o HU18. Se puede repetir (if not exists / create or replace / drop trigger if exists).
-- Verificación: sql/A-verificar.sql · Reversa: sql/A-reversa.sql · Requisitos: RH19-29, RH19-38, RH19-81, RH19-83.
-- ============================================================
begin;

-- 0. Guardia ---------------------------------------------------------------------
do $$
begin
  if to_regclass('public.servicios') is null or to_regclass('public.inspecciones') is null or to_regclass('public.inspeccion_fotos') is null then
    raise exception 'Faltan servicios, inspecciones o inspeccion_fotos (HU13): no se continúa';
  end if;
  if to_regclass('public.inspeccion_excepciones') is null then
    raise exception 'Ejecuta primero la HU18 (falta inspeccion_excepciones)';
  end if;
  if to_regprocedure('public.hu18_comparativo_final(uuid, text[])') is null then
    raise exception 'Ejecuta primero la migración B de HU18 (falta hu18_comparativo_final)';
  end if;
  if to_regclass('public.reportes_estado_inicial') is null or to_regclass('public.reporte_hallazgos') is null then
    raise exception 'Ejecuta primero la HU15 (faltan reportes_estado_inicial o reporte_hallazgos)';
  end if;
end $$;

-- 1. Tablas -----------------------------------------------------------------------
create table if not exists public.reportes_comparativos (
  id                     uuid primary key default gen_random_uuid(),
  servicio_id            uuid not null references public.servicios(id) on delete cascade,
  inspeccion_inicial_id  uuid not null references public.inspecciones(id) on delete cascade,
  inspeccion_final_id    uuid not null references public.inspecciones(id) on delete cascade,
  -- Sin acción de borrado (NO ACTION): ver el encabezado. Nulo = el servicio no tiene reporte inicial aceptado (bypass del administrador).
  reporte_inicial_id     uuid references public.reportes_estado_inicial(id),
  sin_base_preexistentes boolean not null,
  estado                 text not null default 'generando'
                           check (estado in ('generando', 'borrador_ia', 'borrador_manual', 'confirmado_conductor',
                                             'validado_cliente', 'con_desacuerdo', 'resuelto_admin')),
  generado_por           text not null check (generado_por in ('ia', 'manual')),
  motivo_manual          text check (motivo_manual in ('ia_apagada', 'fallo_proveedor', 'tiempo_agotado', 'tope_excedido', 'salida_invalida')),
  analisis_parcial       boolean not null default false,
  -- Coordinación del análisis asíncrono (sin Redis): quién lo reclamó y cuántas veces, y el consumo.
  reclamado_at           timestamptz,
  intentos               integer not null default 0 check (intentos >= 0),
  llamadas               integer not null default 0 check (llamadas >= 0),
  tokens                 integer not null default 0 check (tokens >= 0),
  -- Trazabilidad de IA (sin respuesta cruda: solo su hash, por ángulo).
  proveedor              text,
  modelo                 text,
  version_prompt         text,
  -- Se fijan al confirmar el conductor (RH19-20 a RH19-22).
  angulos_exigidos       integer check (angulos_exigidos >= 0),
  angulos_comparables    integer check (angulos_comparables >= 0),
  angulos_con_cambios    integer check (angulos_con_cambios >= 0),
  porcentaje_ia          numeric(5, 2) check (porcentaje_ia between 0 and 100),
  porcentaje_final       numeric(5, 2) check (porcentaje_final between 0 and 100),
  -- Flujo humano. Todas las horas las pone la base (clock_timestamp() en los triggers).
  confirmado_por         uuid,
  confirmado_at          timestamptz,
  respondido_por         uuid,
  respondido_at          timestamptz,
  con_observaciones      boolean,
  comentario_cliente     text check (char_length(comentario_cliente) <= 500),
  escalado_at            timestamptz,
  resuelto_por           uuid,
  resuelto_at            timestamptz,
  motivo_resolucion      text check (char_length(motivo_resolucion) between 10 and 500),
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint reportes_comparativos_servicio_uq unique (servicio_id),
  constraint reportes_comparativos_origen_ck check ((generado_por = 'ia') = (motivo_manual is null)),
  -- Un solo sentido: sin reporte inicial aceptado SIEMPRE hay advertencia (design §2.1).
  constraint reportes_comparativos_base_ck check (reporte_inicial_id is not null or sin_base_preexistentes),
  constraint reportes_comparativos_porcentaje_ia_ck check (porcentaje_ia is null or generado_por = 'ia'),
  constraint reportes_comparativos_confirmado_ck
    check (estado in ('generando', 'borrador_ia', 'borrador_manual') or (confirmado_at is not null and confirmado_por is not null)),
  constraint reportes_comparativos_respondido_ck
    check (estado not in ('validado_cliente', 'con_desacuerdo', 'resuelto_admin') or (respondido_at is not null and respondido_por is not null)),
  constraint reportes_comparativos_escalado_ck
    check (estado not in ('con_desacuerdo', 'resuelto_admin') or escalado_at is not null),
  constraint reportes_comparativos_resuelto_ck
    check (estado <> 'resuelto_admin' or (resuelto_at is not null and resuelto_por is not null and motivo_resolucion is not null))
);
create index if not exists reportes_comparativos_generando_idx on public.reportes_comparativos (reclamado_at) where estado = 'generando';
create index if not exists reportes_comparativos_escalado_idx on public.reportes_comparativos (escalado_at) where estado = 'con_desacuerdo';
create index if not exists reportes_comparativos_inicial_idx on public.reportes_comparativos (reporte_inicial_id) where reporte_inicial_id is not null;

create table if not exists public.comparativo_angulos (
  id               uuid primary key default gen_random_uuid(),
  reporte_id       uuid not null references public.reportes_comparativos(id) on delete cascade,
  angulo           varchar(50) not null,
  -- Instantánea de hu18_comparativo_final al crear el reporte (RH19-02).
  resultado        text not null check (resultado in ('comparable', 'no_comparable', 'sin_base_inicial')),
  foto_inicial_id  uuid references public.inspeccion_fotos(id) on delete cascade,
  foto_final_id    uuid references public.inspeccion_fotos(id) on delete cascade,
  excepcion_motivo text check (excepcion_motivo in ('espacio_insuficiente', 'acceso_bloqueado', 'condiciones_inseguras', 'iluminacion_insuficiente', 'falla_del_dispositivo')),
  estado_ia        text not null default 'no_aplica' check (estado_ia in ('no_aplica', 'pendiente', 'analizado', 'fallido')),
  llamadas         integer not null default 0 check (llamadas >= 0),
  tokens           integer not null default 0 check (tokens >= 0),
  hash_respuesta   text,
  -- Solo el conductor la escribe: la IA no marca «igual» sola (RH19-36).
  marca            text not null default 'pendiente' check (marca in ('pendiente', 'igual', 'con_diferencias')),
  marcado_por      uuid,
  marcado_at       timestamptz,
  constraint comparativo_angulos_angulo_ck check (angulo ~ '^[a-z_]{1,50}$'),
  constraint comparativo_angulos_reporte_angulo_uq unique (reporte_id, angulo),
  constraint comparativo_angulos_comparable_ck check (resultado <> 'comparable' or (foto_inicial_id is not null and foto_final_id is not null)),
  constraint comparativo_angulos_ia_ck check (resultado = 'comparable' or estado_ia = 'no_aplica'),
  constraint comparativo_angulos_marca_ck check (resultado = 'comparable' or marca = 'pendiente'),
  constraint comparativo_angulos_marcado_ck check ((marca = 'pendiente') = (marcado_at is null and marcado_por is null))
);
create index if not exists comparativo_angulos_foto_inicial_idx on public.comparativo_angulos (foto_inicial_id) where foto_inicial_id is not null;
create index if not exists comparativo_angulos_foto_final_idx on public.comparativo_angulos (foto_final_id) where foto_final_id is not null;

create table if not exists public.comparativo_diferencias (
  id                   uuid primary key default gen_random_uuid(),
  reporte_id           uuid not null references public.reportes_comparativos(id) on delete cascade,
  angulo_id            uuid not null references public.comparativo_angulos(id) on delete cascade,
  origen               text not null check (origen in ('ia', 'conductor')),
  -- Lo que dijo la IA: INMUTABLE (RH19-29). Solo origen = 'ia'.
  tipo_ia              text check (tipo_ia in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura')),
  confianza            numeric(4, 3) check (confianza between 0 and 1),
  descripcion_ia       text check (char_length(descripcion_ia) <= 140),
  estado               text not null default 'propuesta'
                         check (estado in ('propuesta', 'confirmada', 'corregida', 'descartada', 'agregada_a_mano')),
  -- Lo que quedó tras la auditoría del conductor.
  tipo_final           text check (tipo_final in ('rayon', 'golpe', 'abolladura', 'pieza_faltante', 'alteracion_pintura')),
  -- Sin acción de borrado (NO ACTION): ver el encabezado. Lo fija el conductor; lo valida hu19_auditar_diferencia (H1909).
  hallazgo_inicial_id  uuid references public.reporte_hallazgos(id),
  categoria            text check (categoria in ('preexistente', 'alteracion_pintura', 'dano_nuevo')),
  comentario_conductor text check (char_length(comentario_conductor) <= 280),
  autor_id             uuid,
  corregido_por        uuid,
  corregido_at         timestamptz,
  marca_cliente        boolean not null default false,
  comentario_cliente   text check (char_length(comentario_cliente) <= 280),
  created_at           timestamptz not null default now(),
  constraint comparativo_diferencias_ia_ck check ((origen = 'ia') = (tipo_ia is not null) and (origen = 'ia') = (confianza is not null)),
  constraint comparativo_diferencias_mano_ck check ((estado = 'agregada_a_mano') <= (origen = 'conductor') and (estado <> 'propuesta' or origen = 'ia')),
  constraint comparativo_diferencias_conductor_ck check (origen = 'ia' or estado in ('agregada_a_mano', 'descartada')),
  constraint comparativo_diferencias_vigente_ck check (estado not in ('confirmada', 'corregida', 'agregada_a_mano') or tipo_final is not null),
  constraint comparativo_diferencias_categoria_ck check ((categoria is not null) = (estado in ('confirmada', 'corregida', 'agregada_a_mano'))),
  constraint comparativo_diferencias_propuesta_ck check (estado <> 'propuesta' or (tipo_final is null and hallazgo_inicial_id is null)),
  constraint comparativo_diferencias_confirmada_ck check (estado <> 'confirmada' or tipo_final = tipo_ia),
  constraint comparativo_diferencias_corregida_ck check (estado <> 'corregida' or tipo_final is distinct from tipo_ia),
  constraint comparativo_diferencias_enlace_ck check (hallazgo_inicial_id is null or estado in ('confirmada', 'corregida', 'agregada_a_mano')),
  constraint comparativo_diferencias_corregido_ck check ((corregido_por is null) = (corregido_at is null))
);
create index if not exists comparativo_diferencias_reporte_idx on public.comparativo_diferencias (reporte_id);
create index if not exists comparativo_diferencias_angulo_idx on public.comparativo_diferencias (angulo_id);
create index if not exists comparativo_diferencias_hallazgo_idx on public.comparativo_diferencias (hallazgo_inicial_id) where hallazgo_inicial_id is not null;

comment on table public.reportes_comparativos is 'HU19: reporte comparativo inicial vs. final (uno por servicio). Borrador hasta que el conductor lo confirma; el cliente lo valida o registra desacuerdo; el administrador resuelve.';
comment on table public.comparativo_diferencias is 'HU19: diferencias por ángulo. tipo_ia/confianza/descripcion_ia son lo que dijo la IA y NUNCA cambian; tipo_final/estado/categoria son lo que dejó el conductor.';
comment on column public.reportes_comparativos.reporte_inicial_id is 'HU19: reporte inicial ACEPTADO de HU15 (FK sin acción de borrado). Nulo = sin base de preexistentes.';
comment on column public.comparativo_diferencias.hallazgo_inicial_id is 'HU19: hallazgo del reporte inicial aceptado que el CONDUCTOR reconoce como el mismo (preexistente). La IA nunca lo fija.';

-- 2. Ayudante puro: columnas que cambian entre dos filas ---------------------------------
create or replace function public.hu19_columnas_cambiadas(p_old jsonb, p_new jsonb)
 returns text[]
 language sql
 immutable
 set search_path to 'public', 'pg_temp'
as $function$
  select coalesce(array_agg(n.key order by n.key), '{}'::text[])
    from jsonb_each(p_new) n
   where (p_old -> n.key) is distinct from n.value;
$function$;

-- 3. Candados de reportes_comparativos ---------------------------------------------------
create or replace function public.hu19_reporte_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  if new.estado not in ('generando', 'borrador_manual') then
    raise exception 'Un reporte comparativo nuevo nace generándose o en borrador manual' using errcode = 'H1903';
  end if;
  if not exists (select 1 from public.inspecciones i where i.id = new.inspeccion_inicial_id and i.servicio_id = new.servicio_id and i.tipo::text = 'inicial' and i.estado = 'cerrada')
     or not exists (select 1 from public.inspecciones i where i.id = new.inspeccion_final_id and i.servicio_id = new.servicio_id and i.tipo::text = 'final' and i.estado = 'cerrada') then
    raise exception 'Las inspecciones inicial y final del servicio deben estar cerradas' using errcode = 'H1901';
  end if;
  new.created_at := clock_timestamp();
  new.updated_at := new.created_at;
  return new;
end $function$;

create or replace function public.hu19_reporte_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_cambios text[] := array_remove(public.hu19_columnas_cambiadas(to_jsonb(old), to_jsonb(new)), 'updated_at');
  v_permitidas text[];
begin
  if v_cambios = '{}' then
    new.updated_at := old.updated_at;
    return new;
  end if;
  -- Identidad inmutable.
  if v_cambios && array['id', 'servicio_id', 'inspeccion_inicial_id', 'inspeccion_final_id', 'reporte_inicial_id', 'sin_base_preexistentes', 'created_at'] then
    raise exception 'Los datos de identidad del reporte comparativo no cambian' using errcode = 'H1901';
  end if;
  -- Excepción acotada (anonimización, HU33): poner en NULL el comentario del cliente, aun en un estado terminal.
  if v_cambios = array['comentario_cliente'] and new.comentario_cliente is null then
    return new;
  end if;
  if old.estado in ('validado_cliente', 'resuelto_admin') then
    raise exception 'El reporte comparativo ya es definitivo' using errcode = 'H1902';
  end if;
  if new.estado is distinct from old.estado then
    if not ((old.estado, new.estado) in (
         ('generando', 'borrador_ia'), ('generando', 'borrador_manual'),
         ('borrador_ia', 'confirmado_conductor'), ('borrador_manual', 'confirmado_conductor'),
         ('confirmado_conductor', 'validado_cliente'), ('confirmado_conductor', 'con_desacuerdo'),
         ('con_desacuerdo', 'resuelto_admin'))) then
      raise exception 'Transición de reporte comparativo no permitida (% a %)', old.estado, new.estado using errcode = 'H1903';
    end if;
  end if;
  -- Solo las columnas que el estado de partida permite cambiar.
  v_permitidas := case old.estado
    when 'generando' then array['estado', 'generado_por', 'motivo_manual', 'analisis_parcial', 'reclamado_at', 'intentos', 'llamadas', 'tokens',
                                'proveedor', 'modelo', 'version_prompt', 'porcentaje_ia']
    when 'borrador_ia' then array['estado', 'confirmado_por', 'confirmado_at', 'angulos_exigidos', 'angulos_comparables', 'angulos_con_cambios', 'porcentaje_final']
    when 'borrador_manual' then array['estado', 'confirmado_por', 'confirmado_at', 'angulos_exigidos', 'angulos_comparables', 'angulos_con_cambios', 'porcentaje_final']
    when 'confirmado_conductor' then array['estado', 'respondido_por', 'respondido_at', 'con_observaciones', 'comentario_cliente', 'escalado_at']
    when 'con_desacuerdo' then array['estado', 'resuelto_por', 'resuelto_at', 'motivo_resolucion']
    else array[]::text[] end;
  if not (v_cambios <@ v_permitidas) then
    raise exception 'Ese cambio no se permite con el reporte en estado %', old.estado using errcode = 'H1903';
  end if;
  -- Fuera de «generando» (donde el análisis avanza sin cambiar de estado), todo cambio es parte de una transición: así nadie escribe, por ejemplo, el
  -- comentario del cliente o la confirmación sin pasar de estado.
  if old.estado <> 'generando' and new.estado is not distinct from old.estado then
    raise exception 'Ese cambio solo se permite junto con el cambio de estado' using errcode = 'H1903';
  end if;
  -- Las horas las pone la base.
  if new.estado is distinct from old.estado then
    if new.estado = 'confirmado_conductor' then new.confirmado_at := clock_timestamp(); end if;
    if new.estado in ('validado_cliente', 'con_desacuerdo') then new.respondido_at := clock_timestamp(); end if;
    if new.estado = 'con_desacuerdo' then new.escalado_at := clock_timestamp(); end if;
    if new.estado = 'resuelto_admin' then new.resuelto_at := clock_timestamp(); end if;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $function$;

create or replace function public.hu19_reporte_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En la cascada desde el servicio o las inspecciones, esas filas ya no existen. Un DELETE directo, sí.
  if exists (select 1 from public.servicios s where s.id = old.servicio_id)
     and exists (select 1 from public.inspecciones i where i.id = old.inspeccion_inicial_id)
     and exists (select 1 from public.inspecciones i where i.id = old.inspeccion_final_id) then
    raise exception 'Los reportes comparativos no se borran' using errcode = 'H1902';
  end if;
  return old;
end $function$;

-- 4. Candados de comparativo_angulos -----------------------------------------------------
create or replace function public.hu19_angulo_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
begin
  select r.estado into v_estado from public.reportes_comparativos r where r.id = new.reporte_id;
  if v_estado is null or v_estado not in ('generando', 'borrador_manual') then
    raise exception 'Los ángulos solo se crean junto con el reporte' using errcode = 'H1904';
  end if;
  if new.marca <> 'pendiente' then
    raise exception 'Un ángulo nuevo nace sin marca' using errcode = 'H1904';
  end if;
  return new;
end $function$;

create or replace function public.hu19_angulo_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_cambios text[] := public.hu19_columnas_cambiadas(to_jsonb(old), to_jsonb(new));
  v_estado text;
  v_permitidas text[];
begin
  if v_cambios = '{}' then
    return new;
  end if;
  select r.estado into v_estado from public.reportes_comparativos r where r.id = old.reporte_id;
  v_permitidas := case
    when v_estado = 'generando' then array['estado_ia', 'llamadas', 'tokens', 'hash_respuesta']
    when v_estado in ('borrador_ia', 'borrador_manual') then array['marca', 'marcado_por', 'marcado_at']
    else array[]::text[] end;
  if not (v_cambios <@ v_permitidas) then
    raise exception 'Ese cambio no se permite en el ángulo con el reporte en estado %', coalesce(v_estado, 'inexistente') using errcode = 'H1904';
  end if;
  -- La marca y su hora (del servidor) van juntas.
  if new.marca is distinct from old.marca then
    if new.marca = 'pendiente' then
      new.marcado_por := null;
      new.marcado_at := null;
    else
      if new.marcado_por is null then
        raise exception 'Marcar un ángulo exige indicar quién lo marca' using errcode = 'H1904';
      end if;
      new.marcado_at := clock_timestamp();
    end if;
  end if;
  return new;
end $function$;

create or replace function public.hu19_angulo_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En la cascada desde el reporte o desde una de sus fotos (el orden de la cascada no está definido), alguna de esas filas ya no existe. Un DELETE directo, sí.
  if exists (select 1 from public.reportes_comparativos r where r.id = old.reporte_id)
     and (old.foto_inicial_id is null or exists (select 1 from public.inspeccion_fotos f where f.id = old.foto_inicial_id))
     and (old.foto_final_id is null or exists (select 1 from public.inspeccion_fotos f where f.id = old.foto_final_id)) then
    raise exception 'Los ángulos del reporte comparativo no se borran' using errcode = 'H1902';
  end if;
  return old;
end $function$;

-- 5. Candados de comparativo_diferencias -------------------------------------------------
create or replace function public.hu19_diferencia_antes_insert()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_estado text;
  v_resultado text;
begin
  select r.estado into v_estado from public.reportes_comparativos r where r.id = new.reporte_id;
  select a.resultado into v_resultado from public.comparativo_angulos a where a.id = new.angulo_id and a.reporte_id = new.reporte_id;
  if v_resultado is null or v_resultado <> 'comparable' then
    raise exception 'La diferencia debe estar en un ángulo comparable de este reporte' using errcode = 'H1909';
  end if;
  if not ((v_estado = 'generando' and new.origen = 'ia' and new.estado = 'propuesta')
          or (v_estado in ('borrador_ia', 'borrador_manual') and new.origen = 'conductor' and new.estado = 'agregada_a_mano')) then
    raise exception 'No se puede agregar esta diferencia con el reporte en estado %', coalesce(v_estado, 'inexistente') using errcode = 'H1904';
  end if;
  new.created_at := clock_timestamp();
  if new.origen = 'conductor' then
    new.corregido_at := new.created_at;
    new.corregido_por := new.autor_id;
  end if;
  return new;
end $function$;

create or replace function public.hu19_diferencia_antes_update()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
declare
  v_cambios text[] := public.hu19_columnas_cambiadas(to_jsonb(old), to_jsonb(new));
  v_estado text;
  v_permitidas text[];
begin
  if v_cambios = '{}' then
    return new;
  end if;
  -- Lo que dijo la IA y la identidad NUNCA cambian (RH19-29).
  if v_cambios && array['id', 'reporte_id', 'angulo_id', 'origen', 'tipo_ia', 'confianza', 'descripcion_ia', 'autor_id', 'created_at'] then
    raise exception 'El valor de la IA y los datos de identidad de la diferencia no cambian' using errcode = 'H1901';
  end if;
  -- Excepción acotada (anonimización, HU33): poner en NULL los textos libres, en cualquier estado.
  if v_cambios <@ array['comentario_conductor', 'comentario_cliente']
     and (not ('comentario_conductor' = any (v_cambios)) or new.comentario_conductor is null)
     and (not ('comentario_cliente' = any (v_cambios)) or new.comentario_cliente is null) then
    return new;
  end if;
  select r.estado into v_estado from public.reportes_comparativos r where r.id = old.reporte_id;
  v_permitidas := case
    when v_estado in ('borrador_ia', 'borrador_manual') then
      array['estado', 'tipo_final', 'hallazgo_inicial_id', 'categoria', 'comentario_conductor', 'corregido_por', 'corregido_at']
    when v_estado = 'confirmado_conductor' then array['marca_cliente', 'comentario_cliente']
    else array[]::text[] end;
  if not (v_cambios <@ v_permitidas) then
    raise exception 'Ese cambio no se permite en la diferencia con el reporte en estado %', coalesce(v_estado, 'inexistente') using errcode = 'H1904';
  end if;
  -- La auditoría del conductor lleva autor y hora del servidor.
  if v_estado in ('borrador_ia', 'borrador_manual') then
    if new.corregido_por is null then
      raise exception 'Auditar una diferencia exige indicar quién la audita' using errcode = 'H1904';
    end if;
    new.corregido_at := clock_timestamp();
  end if;
  return new;
end $function$;

create or replace function public.hu19_diferencia_antes_delete()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  -- En la cascada desde el reporte o el ángulo, esas filas ya no existen. Un DELETE directo, sí.
  if exists (select 1 from public.reportes_comparativos r where r.id = old.reporte_id)
     and exists (select 1 from public.comparativo_angulos a where a.id = old.angulo_id) then
    raise exception 'Las diferencias del reporte comparativo no se borran' using errcode = 'H1902';
  end if;
  return old;
end $function$;

create or replace function public.hu19_bloquear_truncate()
 returns trigger
 language plpgsql
 set search_path to 'public', 'pg_temp'
as $function$
begin
  raise exception 'No se puede vaciar %: es evidencia', tg_table_name using errcode = 'H1902';
end $function$;

-- 6. Triggers -----------------------------------------------------------------------------
drop trigger if exists hu19_reporte_ins on public.reportes_comparativos;
create trigger hu19_reporte_ins before insert on public.reportes_comparativos for each row execute function public.hu19_reporte_antes_insert();
drop trigger if exists hu19_reporte_upd on public.reportes_comparativos;
create trigger hu19_reporte_upd before update on public.reportes_comparativos for each row execute function public.hu19_reporte_antes_update();
drop trigger if exists hu19_reporte_del on public.reportes_comparativos;
create trigger hu19_reporte_del before delete on public.reportes_comparativos for each row execute function public.hu19_reporte_antes_delete();
drop trigger if exists hu19_reporte_trunc on public.reportes_comparativos;
create trigger hu19_reporte_trunc before truncate on public.reportes_comparativos for each statement execute function public.hu19_bloquear_truncate();

drop trigger if exists hu19_angulo_ins on public.comparativo_angulos;
create trigger hu19_angulo_ins before insert on public.comparativo_angulos for each row execute function public.hu19_angulo_antes_insert();
drop trigger if exists hu19_angulo_upd on public.comparativo_angulos;
create trigger hu19_angulo_upd before update on public.comparativo_angulos for each row execute function public.hu19_angulo_antes_update();
drop trigger if exists hu19_angulo_del on public.comparativo_angulos;
create trigger hu19_angulo_del before delete on public.comparativo_angulos for each row execute function public.hu19_angulo_antes_delete();
drop trigger if exists hu19_angulo_trunc on public.comparativo_angulos;
create trigger hu19_angulo_trunc before truncate on public.comparativo_angulos for each statement execute function public.hu19_bloquear_truncate();

drop trigger if exists hu19_diferencia_ins on public.comparativo_diferencias;
create trigger hu19_diferencia_ins before insert on public.comparativo_diferencias for each row execute function public.hu19_diferencia_antes_insert();
drop trigger if exists hu19_diferencia_upd on public.comparativo_diferencias;
create trigger hu19_diferencia_upd before update on public.comparativo_diferencias for each row execute function public.hu19_diferencia_antes_update();
drop trigger if exists hu19_diferencia_del on public.comparativo_diferencias;
create trigger hu19_diferencia_del before delete on public.comparativo_diferencias for each row execute function public.hu19_diferencia_antes_delete();
drop trigger if exists hu19_diferencia_trunc on public.comparativo_diferencias;
create trigger hu19_diferencia_trunc before truncate on public.comparativo_diferencias for each statement execute function public.hu19_bloquear_truncate();

-- 7. Permisos y RLS ------------------------------------------------------------------------
alter table public.reportes_comparativos enable row level security;   -- sin políticas
alter table public.comparativo_angulos enable row level security;     -- sin políticas
alter table public.comparativo_diferencias enable row level security; -- sin políticas
-- Supabase concede ALL por defecto en las tablas nuevas: se quita TODO y se vuelve a dar solo lo necesario (sin DELETE ni TRUNCATE para nadie).
revoke all on table public.reportes_comparativos from public, anon, authenticated, service_role;
revoke all on table public.comparativo_angulos from public, anon, authenticated, service_role;
revoke all on table public.comparativo_diferencias from public, anon, authenticated, service_role;
grant select, insert, update on table public.reportes_comparativos to service_role;
grant select, insert, update on table public.comparativo_angulos to service_role;
grant select, insert, update on table public.comparativo_diferencias to service_role;

-- Las funciones de trigger no se llaman a mano: se les quita el EXECUTE por defecto (los triggers siguen funcionando).
revoke execute on function public.hu19_reporte_antes_insert() from public, anon, authenticated;
revoke execute on function public.hu19_reporte_antes_update() from public, anon, authenticated;
revoke execute on function public.hu19_reporte_antes_delete() from public, anon, authenticated;
revoke execute on function public.hu19_angulo_antes_insert() from public, anon, authenticated;
revoke execute on function public.hu19_angulo_antes_update() from public, anon, authenticated;
revoke execute on function public.hu19_angulo_antes_delete() from public, anon, authenticated;
revoke execute on function public.hu19_diferencia_antes_insert() from public, anon, authenticated;
revoke execute on function public.hu19_diferencia_antes_update() from public, anon, authenticated;
revoke execute on function public.hu19_diferencia_antes_delete() from public, anon, authenticated;
revoke execute on function public.hu19_bloquear_truncate() from public, anon, authenticated;
-- El ayudante puro lo llaman los triggers como quien actualiza (service_role): solo ese rol.
revoke all on function public.hu19_columnas_cambiadas(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.hu19_columnas_cambiadas(jsonb, jsonb) to service_role;

notify pgrst, 'reload schema';

commit;
