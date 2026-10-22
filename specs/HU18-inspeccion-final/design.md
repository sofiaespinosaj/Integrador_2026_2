# HU18 — Diseño (Fase 2)

**Versión:** 2 (2026-10-21)

### Registro de cambios

| Versión | Cambios |
|---|---|
| 1 | Primera versión del diseño. |
| 2 | Aprobada con ajustes. (A) **D21**: se aprueba el trigger `hu18_inspeccion_final_antes_update`, condicionado a verificar en el código las rutas que actualizan `inspecciones`; la verificación (§2.6) encontró una ruta legítima (`anonimizar_cuenta`) y el trigger la exceptúa de forma explícita y acotada. Casos `E60`–`E63` en `prueba-ejecutable.sql`. Columnas `*_at` (`retirada_at`, `cerrada_at`) y `p_angulos` como parámetro, confirmados. (B) El tope cuenta solo las excepciones activas **efectivas** de forma unificada en SQL de registro, SQL de cierre, respuesta temprana y vista (§3.2, §3.3, §5.6, §5.7); caso de prueba E17. (C) La migración C ya no falla por servicios en `en_camino_regreso`: la compuerta es la consulta previa de solo lectura y `C-verificar.sql` solo informa (§9). (D) Evidencia de `hu13_cerrar_inspeccion` con archivo y línea (§3.6); corrección: se añade una guardia para que el tope sea menor que el número de obligatorias. (E) Verificación de módulos y ausencia de ciclos (§5.9). (F) El botón de entrega falla cerrado si no se puede comprobar la final (§6.1 a §6.3). Nuevos hallazgos en §11. |
| 2.1 | Ajustes surgidos al escribir las migraciones A y B (T05–T08), sin cambiar decisiones: (1) `H1810` para las operaciones no permitidas que lanzan los triggers de la migración A; (2) las funciones `hu18_registrar_excepcion`, `hu18_retirar_excepcion` y `hu18_cerrar_inspeccion_final` exigen `p_actor` no nulo; (3) la migración A **se detiene** si `inspecciones` tiene `updated_at` (en lugar de restarlo en silencio en el trigger de D21); (4) las columnas de kilometraje de `inspecciones` (`kilometraje_ia`, `kilometraje_confirmado`) existen en la BD y quedan fuera de alcance; (5) `hu18_comparativo_final` es `STABLE` y la prueba comprueba sus 6 columnas. |
| 2.2 | Endurecimiento de la migración B aprobado por Sofía: normalización de las listas `NULL` y ángulo `NULL` en `hu18_registrar_excepcion` y `hu18_cerrar_inspeccion_final` (nota al inicio de §3); caso `E12c` en la prueba ejecutable. |

Parte de [requirements.md](requirements.md) v3 (D1–D21, RH18-01 a RH18-103, CA-1 a CA-41) y de [diagnostico.md](diagnostico.md). Todo lo que sigue cita el requisito o la decisión que lo origina. **Ningún SQL de este documento se ha ejecutado**; los archivos de migración que salgan de él llevarán el encabezado «NO EJECUTADA — la ejecuta Sofía».

## 0. Resumen de decisiones de diseño

| # | Decisión | Origen |
|---|---|---|
| 1 | La inspección final es una fila de `inspecciones` con `tipo='final'`; las tomas son `inspeccion_fotos` sin cambios. **No se modifica ningún objeto SQL de HU13 ni de HU15** (§2.4 lo demuestra leyendo los SQL). | D3, D11, RH18-62 |
| 2 | Tabla nueva `inspeccion_excepciones` (activa\|retirada, nunca se borra) con candados propios de inmutabilidad y RLS de solo lectura para conductor asignado y admin. | D6, D15, D16 |
| 3 | Tres funciones `hu18_*` `SECURITY DEFINER` (registrar, retirar, cerrar) y una de lectura para HU19. El cierre **llama a `hu13_cerrar_inspeccion` sin modificarla**. | D5, D11, D12 |
| 4 | Candado `ES425` como un bloque nuevo en `cambiar_estado_servicio`, colocado justo después del bloque ES424. Resto del cuerpo literal; guardia por md5. | D4 |
| 5 | Rutas propias `servicios/:id/inspeccion-final/*`. Las rutas de la inicial no cambian. La parametrización por tipo se limita a lo que es idéntico (subir, confirmar, descartar, URL), con valor por defecto igual al actual. | D3, RH18-06, RH18-61 |
| 6 | El tope (3, provisional) y los motivos viven en **un solo archivo** del backend y se pasan a la base como parámetros, igual que `p_max_intentos` de HU13; una prueba compara los motivos con el `CHECK` de la migración. | D15, RH18-47 |
| 7 | Sin conexión: la app conserva la última vista y las operaciones de cierre y excepción fallan con el error de red, sin cola. No se añade ninguna dependencia. | D18 |
| 8 | Para HU19: función de solo lectura `hu18_comparativo_final(servicio, angulos)`; cero filas si la final no está cerrada. | D12, D17, D20 |
| 9 | Trigger de inmutabilidad total de la final cerrada con **una excepción acotada** para `anonimizar_cuenta` (solo poner en NULL `correcciones_cliente` y `observaciones_conductor`). | D11, D21 |
| 10 | El tope cuenta solo excepciones activas **efectivas**, con el mismo criterio en el SQL de registro, el SQL de cierre, la respuesta temprana y la vista. | D15 |
| 11 | El botón de entrega **falla cerrado**: si no se puede comprobar la final, queda deshabilitado. | D4, RH18-56 |

## 1. Arquitectura y secuencia

### 1.1 Piezas

```
App (conductor)                     Backend (NestJS, llave de servicio)            Base de datos (Supabase)
────────────────                    ───────────────────────────────────            ────────────────────────
app/inspeccion-final/[id].tsx  ──►  InspeccionFinalController                      inspecciones (tipo='final')
 CapturaAngulo + GuiaFotoInicial    ├ Abrir/Obtener (vista final)                  inspeccion_fotos  (HU13)
 RevisionToma, ListaAngulos         ├ SubirToma/Confirmar/Descartar/URL (tipo)     inspeccion_excepciones (nueva)
 SelectorExcepcion                  ├ RegistrarExcepcion / RetirarExcepcion  ───►  hu18_registrar_excepcion / retirar
 ResumenInspeccionFinal             ├ CerrarInspeccionFinal                  ───►  hu18_cerrar_inspeccion_final ─► hu13_cerrar_inspeccion
 Botón de entrega (bloqueado)       └ ObtenerFotoInicialGuia (URL 180 s)           Storage: bucket inspecciones-fotos (privado)
        │                          CambiarEstadoServicioUseCase                    cambiar_estado_servicio (ES424 + ES425)
        └─ POST /servicios/:id/transicion ─► PrecondicionInspeccionFinalCerrada ─► historial_estados
```

### 1.2 Secuencia: apertura → captura → excepción → cierre → candado ES425 → entrega

```mermaid
sequenceDiagram
  autonumber
  actor C as Conductor (app)
  participant B as Backend
  participant DB as Base de datos
  participant S as Storage (inspecciones-fotos)
  Note over C,DB: Servicio en en_camino_regreso (D3, RH18-02)
  C->>B: POST /servicios/:id/inspeccion-final
  B->>DB: upsert inspecciones (servicio_id, tipo='final') [idempotente]
  B-->>C: vista final (ángulos, exigidos, excepciones, tope)
  loop por ángulo
    C->>B: GET .../angulos/:angulo/foto-inicial
    B->>S: firmar foto inicial vigente confirmada (180 s)
    B-->>C: {disponible, url}  (miniatura al lado de la cámara, D7)
    C->>B: POST .../fotos (JPEG + claveToma)
    B->>B: validar calidad (HU13)
    B->>S: subir versión limpia
    B->>DB: hu13_registrar_toma(...)
    C->>B: POST .../fotos/:fotoId/confirmar
  end
  opt ángulo exigido que no se puede fotografiar (RH18-40)
    C->>B: POST .../excepciones {angulo, motivo de lista cerrada}
    B->>DB: hu18_registrar_excepcion(... p_max_activas=3)
    DB-->>B: ok | H1805 tope | H1803/H1804 no permitida
  end
  C->>B: POST .../cerrar
  B->>DB: hu18_cerrar_inspeccion_final(...)
  DB->>DB: bloquea inspección, calcula exigidos, tope, faltantes
  DB->>DB: retira excepciones sustituidas por toma confirmada
  DB->>DB: hu13_cerrar_inspeccion(... ángulos con foto ...)
  DB-->>B: {cerrada:true, excepciones:n}
  B-->>C: 200 (log: INSPECCION_FINAL_CERRADA excepciones=n)
  C->>B: POST /servicios/:id/transicion (en_camino_regreso → vehiculo_entregado)
  B->>B: PrecondicionInspeccionFinalCerrada (capa 1)
  B->>DB: cambiar_estado_servicio(...)
  DB->>DB: bloque ES425 (capa 2): final cerrada? sí → UPDATE
  DB-->>B: cambiado
  Note over C,DB: Sin final cerrada: 409 en backend o ES425 en base. El admin entrega con motivo (D4); HU19 ve cero filas (D20)
```

## 2. Modelo de datos

### 2.1 Entidades

```mermaid
erDiagram
  servicios ||--o{ inspecciones : "ya existe (HU13), tipo inicial|final"
  inspecciones ||--o{ inspeccion_fotos : "ya existe (HU13)"
  inspecciones ||--o{ inspeccion_excepciones : "inspeccion_id (cascade) NUEVA"
```

### 2.2 Tabla `inspeccion_excepciones` (RH18-40 a RH18-43, RH18-47 a RH18-49)

| Columna | Tipo | Restricción | Origen |
|---|---|---|---|
| `id` | `uuid` | PK, default `gen_random_uuid()` | — |
| `inspeccion_id` | `uuid` | NOT NULL, FK a `inspecciones(id)` **ON DELETE CASCADE** | D11 |
| `angulo` | `varchar(50)` | NOT NULL, `CHECK (angulo ~ '^[a-z_]{1,50}$')`. Sin `CHECK` contra la plantilla: la valida el backend, como `inspeccion_fotos.angulo` | RH18-84 |
| `motivo` | `text` | NOT NULL, `CHECK (motivo in ('espacio_insuficiente','acceso_bloqueado','condiciones_inseguras','iluminacion_insuficiente','falla_del_dispositivo'))` | D6, CA-39 |
| `estado` | `text` | NOT NULL default `'activa'`, `CHECK (estado in ('activa','retirada'))` | D16 |
| `creada_por` | `uuid` | NOT NULL, **sin FK a `auth.users`** (regla HU33: el uuid puede quedar huérfano al anonimizar) | RH18-86 |
| `created_at` | `timestamptz` | NOT NULL, la fija el trigger con `clock_timestamp()` | RH18-36 |
| `retirada_por` | `uuid` | nulo mientras `activa`; sin FK | D16 |
| `retirada_at` | `timestamptz` | nulo mientras `activa`; la fija el trigger | D16 |

Restricciones adicionales:

- `CHECK ((estado = 'activa') = (retirada_por is null and retirada_at is null))`.
- **Índice único parcial** `inspeccion_excepciones_activa_uq` sobre `(inspeccion_id, angulo) WHERE estado = 'activa'` (D16).
- Índice `inspeccion_excepciones_inspeccion_idx` sobre `(inspeccion_id)`.
- Sin texto libre: ninguna columna admite texto fuera de la lista (D6). Por eso `anonimizar_cuenta` **no cambia** (RH18-86).
- Nunca se borra una fila (D16): solo pasa de `activa` a `retirada`.

### 2.3 Candados (triggers `SECURITY INVOKER`, `search_path = public, pg_temp`, valen también con la llave de servicio)

Equivalentes a los de HU13 para fotos. Prefijo `hu18_`.

| Trigger | Regla |
|---|---|
| `hu18_excepcion_antes_insert` | La inspección debe existir, ser `tipo = 'final'` y estar `en_curso` (si no, error). La fila nueva entra `activa`, sin datos de retiro; `created_at := clock_timestamp()`. |
| `hu18_excepcion_antes_update` | `id`, `inspeccion_id`, `angulo`, `motivo`, `creada_por` y `created_at` nunca cambian. Única transición permitida: `activa → retirada`, con `retirada_por` obligatorio y la inspección `en_curso`; `retirada_at := clock_timestamp()`. Una `retirada` no cambia. |
| `hu18_excepcion_antes_delete` | Solo si la inspección ya no existe (cascada del borrado del servicio, HU33); un `DELETE` directo falla (D16). |
| `hu18_excepcion_trunc` (por sentencia) | Bloquea `TRUNCATE`. |
| `hu18_inspeccion_final_antes_update` (sobre `inspecciones`; **aprobado, D21**) | Si `old.tipo = 'final'` y `old.estado = 'cerrada'`, **cualquier** cambio de la fila falla (`H1809`), salvo la excepción acotada de §2.6: una actualización que solo ponga en NULL `correcciones_cliente` y/u `observaciones_conductor` (la de `anonimizar_cuenta`) o que no cambie ningún valor. Cierra el hueco de §2.4. |

### 2.4 Qué se puede decir de los triggers existentes de HU13 que no distinguen tipo (verificado leyendo los SQL)

Evidencia (archivos `20261013000000…` a `…0300_hu13_*.sql` y `20261016000100_hu15_b_*.sql`):

| Objeto | Qué comprueba | ¿Distingue tipo o estado del servicio? | ¿Hay que tocarlo? |
|---|---|---|---|
| `hu13_inspeccion_antes_insert` | La fila nueva nace `en_curso` y sin datos de cierre. | No | **No**: una final nace igual. |
| `hu13_inspeccion_antes_update` | `servicio_id` y `tipo` no cambian; cerrar exige `cerrada_por` y fija `cerrada_at`; una cerrada no cambia sus columnas HU13. | No | **No**. |
| `hu13_inspeccion_antes_delete` / `hu13_bloquear_truncate` | Solo borrado por cascada. | No | **No**. |
| `hu13_foto_antes_insert/update/delete` | Miran únicamente `inspecciones.estado` de la inspección de la foto. | No | **No**: valen igual para las tomas finales. |
| `hu13_registrar_toma(p_inspeccion_id, …)` | Bloquea la inspección por `id`; idempotencia por `clave_toma`; tope de intentos. | No (opera por `inspeccion_id`) | **No**. |
| `hu13_cerrar_inspeccion(p_inspeccion_id, p_actor, p_obligatorios, p_version)` | Exige una toma `confirmada` por cada ángulo de `p_obligatorios` y cierra. | No (opera por `inspeccion_id`) | **No**: el cierre de la final la **invoca** con la lista ya filtrada (§3.3). |
| Políticas HU13-C (`conductor_asignado_ve_*`, `admin_ve_*`) | `es_conductor_de(servicio_id)` o `es_admin()`. | No | **No**: cubren las filas `final`; el cliente sigue sin política (RH18-81). |
| `hu15_crear_reporte` | Exige `tipo <> 'inicial'` → `H1507`. | Sí, **a favor** | **No**: la final nunca genera reporte inicial. |
| Triggers de hallazgos HU15 | Unen por `reportes_estado_inicial.inspeccion_id`. | Solo de la inicial | **No**. |

**Conclusión:** ningún objeto SQL de HU13 ni de HU15 se modifica (RH18-60, RH18-62). **Hueco encontrado:** `hu13_inspeccion_antes_update` solo protege las columnas de HU13; las de IA, km y aceptación (`reporte_ia`, `correcciones_cliente`, `aceptado_cliente_at` …) siguen editables aun con la inspección cerrada. Para la final eso contradice D11. La solución es un trigger **nuevo** (`hu18_inspeccion_final_antes_update`, §2.3) que no modifica el de HU13; **aprobado como D21**, con la excepción acotada que la verificación de §2.6 hizo necesaria.

### 2.5 Permisos y RLS (RH18-81, RH18-82)

```sql
alter table public.inspeccion_excepciones enable row level security;
revoke all on table public.inspeccion_excepciones from public, anon, authenticated, service_role;
grant select, insert, update on table public.inspeccion_excepciones to service_role;  -- sin DELETE ni TRUNCATE
grant select on table public.inspeccion_excepciones to authenticated;                 -- RLS filtra

create policy conductor_asignado_ve_excepciones on public.inspeccion_excepciones
  for select to authenticated
  using (exists (select 1 from public.inspecciones i
                  where i.id = inspeccion_excepciones.inspeccion_id
                    and public.es_conductor_de(i.servicio_id)));
create policy admin_ve_excepciones on public.inspeccion_excepciones
  for select to authenticated
  using (public.es_admin());
```

| Rol | Lee | Escribe |
|---|---|---|
| Conductor asignado | Sí, por RLS y por el backend | **Solo por el backend** (llave de servicio) |
| Admin | Sí (solo lectura) | No |
| Cliente | **No**: no hay política (CA-14) | No |
| `service_role` (backend) | Sí | `INSERT` y `UPDATE`; sin `DELETE` ni `TRUNCATE`, y los triggers lo impiden aunque se concediera |

### 2.6 Rutas que actualizan `inspecciones` y excepción del trigger (D21, RH18-67, RH18-68)

Búsqueda hecha el 2026-10-21 sobre `supabase/`, `specs/`, `backend/src` y `backend/scripts` (`update … inspecciones`, `.from('inspecciones')`, `anonimizar_cuenta`, jobs).

| Ruta | Evidencia (archivo:línea) | Qué escribe | ¿Alcanza una final cerrada? | Tratamiento |
|---|---|---|---|---|
| `anonimizar_cuenta`, rama **cliente** (cuerpo vigente de HU15-D) | `supabase/migrations/20261016000300_hu15_d_anonimizar.sql:91-92`: `update inspecciones i set correcciones_cliente = null from servicios s where s.id = i.servicio_id and s.cliente_id = v_cliente` | `correcciones_cliente := NULL`, **sin filtro** de tipo, estado ni valor | **Sí** (todas las inspecciones de los servicios del cliente) | **Exceptuada** (columna → NULL) |
| `anonimizar_cuenta`, rama **conductor** | `20261016000300_hu15_d_anonimizar.sql:118-119`: `update inspecciones i set observaciones_conductor = null from servicios s where s.id = i.servicio_id and s.conductor_id = v_conductor` | `observaciones_conductor := NULL`, sin filtro | **Sí** | **Exceptuada** (columna → NULL) |
| Mismas dos sentencias en la versión original de HU33 (que restaura `D-reversa.sql`) | `20261006000000_hu33_a_cuenta.sql:408-409` y `:429-430`; `specs/HU15-reporte-estado-inicial/sql/D-reversa.sql:66` y `:87` | Igual | Sí | Cubierta por la misma excepción |
| `hu13_cerrar_inspeccion` | `20261013000100_hu13_b_candados.sql:313`: `update inspecciones i set estado = 'cerrada', cerrada_por = p_actor, version_plantilla = p_version` | Cierre | No: ocurre con la inspección `en_curso` (`old.estado <> 'cerrada'`) | Sin cambio |
| Backend `abrirInspeccion` | `backend/src/inspecciones/infrastructure/supabase-inspecciones.repositorio.ts:123`: `upsert(… { ignoreDuplicates: true })` | `ON CONFLICT DO NOTHING`: no actualiza | No | Sin cambio |
| Backend HU15 | `backend/src/reportes-inicial/infrastructure/supabase-reportes.repositorio.ts:216`: solo `select` | — | No | Sin cambio |
| Backend `cuenta`, `retencion` | Sin escritura sobre `inspecciones` (`supabase-cuenta.repository.ts:99` y `supabase-retencion.repository.ts:39-71` actualizan otras tablas) | — | No | Sin cambio |
| Jobs de base de datos | No hay ninguno que toque `inspecciones` (las únicas menciones de «cron» en migraciones son un comentario de HU08 y un texto de HU15-A) | — | No | Sin cambio |
| Scripts de prueba | `backend/scripts/probar-flujo-hu13.mjs:778-791` (actualizan una inspección **inicial** de prueba) | Pruebas de HU13 | No (es inicial) | Sin cambio |

**Conclusión:** la única ruta legítima que actualiza una inspección final cerrada es `anonimizar_cuenta`, y solo pone en NULL dos columnas de texto libre. Una regla general («toda actualización falla») la rompería: la eliminación de la cuenta de un cliente con un servicio entregado fallaría. Por eso el trigger la exceptúa **de forma explícita y acotada** (qué columnas, bajo qué condición), no en general.

```sql
create or replace function public.hu18_inspeccion_final_antes_update()
 returns trigger language plpgsql set search_path to 'public','pg_temp'
as $function$
begin
  if old.tipo::text = 'final' and old.estado = 'cerrada' then
    -- Única excepción (D21): anonimizar_cuenta. Nada cambia salvo correcciones_cliente y/u observaciones_conductor, y solo hacia NULL.
    -- Una actualización sin cambios reales también pasa (anonimizar_cuenta actualiza todas las filas sin filtrar por valor).
    if (to_jsonb(new) - 'correcciones_cliente' - 'observaciones_conductor')
         = (to_jsonb(old) - 'correcciones_cliente' - 'observaciones_conductor')
       and (new.correcciones_cliente is null or new.correcciones_cliente is not distinct from old.correcciones_cliente)
       and (new.observaciones_conductor is null or new.observaciones_conductor is not distinct from old.observaciones_conductor) then
      return new;
    end if;
    raise exception 'La inspección final está cerrada y no se puede modificar' using errcode = 'H1809';
  end if;
  return new;
end $function$;
```

Notas: (a) el trigger **no modifica** `hu13_inspeccion_antes_update`; ambos corren antes del `UPDATE`, en orden alfabético de nombre, y el de HU13 sigue protegiendo el cierre; (b) **`inspecciones` no tiene `updated_at`** (las columnas conocidas son las del diagnóstico de HU13, §88: `tipo`, `kilometraje_ia`, `reporte_ia`, `nivel_confianza`, `requiere_revision_humana`, `observaciones_conductor`, `kilometraje_confirmado`, `confirmado_conductor_at`, `correcciones_cliente`, `aceptado_cliente_at`, `porcentaje_coincidencia`, más las de HU13). En lugar de restarla en silencio, la migración A **se detiene** si apareciera esa columna, para que la excepción siga siendo exactamente dos columnas; `00-previas-solo-lectura.sql` lista las columnas reales antes de ejecutar nada; (c) el trigger solo mira `old.tipo = 'final'`: **no cambia nada de la inspección inicial** (CA-16); (d) `DELETE` no pasa por este trigger: la cascada de borrado de servicio sigue funcionando (CA-13).

**Pruebas de este punto** (en `sql/prueba-ejecutable.sql`, dentro de `BEGIN … ROLLBACK`; ver §10):

| Caso | Qué comprueba |
|---|---|
| `E60` | **`anonimizar_cuenta` sobre una cuenta cuyo servicio tiene una final cerrada NO falla**, deja en NULL `correcciones_cliente`/`observaciones_conductor` de la final y esta sigue `cerrada`, con sus fotos y excepciones. Usa una cuenta de prueba (patrón de `crear-servicio-prueba-inspeccion.sql`): deja `estado_cuenta` en `eliminando`, crea la solicitud y llama a la función. Sin cuenta de prueba, el caso dice «omitida» (como `C01`–`C03` de HU15). |
| `E61` | Las dos sentencias de HU15-D (`:91` y `:118`) ejecutadas verbatim sobre una final cerrada pasan. |
| `E62` | `UPDATE … set version_plantilla = 2` sobre una final cerrada falla. |
| `E63` | Poner **texto** en `correcciones_cliente` u `observaciones_conductor` de una final cerrada falla; sobre una **inicial** cerrada sigue pasando (no regresión). |

## 3. Funciones SQL (`hu18_`)

Todas: `SECURITY DEFINER`, `set search_path to 'public','pg_temp'`, `revoke all … from public, anon, authenticated`, `grant execute … to service_role`. Misma convención de SQLSTATE propios que HU13/HU15 (clase `H18`).

**Nota (v2.2, endurecimiento aprobado por Sofía):** las funciones que reciben listas de ángulos (`hu18_registrar_excepcion` y `hu18_cerrar_inspeccion_final`) normalizan al inicio `p_obligatorios := coalesce(p_obligatorios, '{}')` y `p_opcionales := coalesce(p_opcionales, '{}')`. Sin esto, un `NULL` en `p_opcionales` hacía que `p_angulo = any(NULL)` diera `NULL` y el `if not (...)` de «ángulo exigido» no se disparara (un opcional con foto inicial se habría aceptado sin estar en la lista). Con la normalización: un opcional sin lista de opcionales falla con `H1803`; sin obligatorias el tope no es válido (`P0001`); un ángulo `NULL` también falla con `H1803` (`p_angulo is null or not (...)`). `hu18_retirar_excepcion` no recibe listas y no cambia. Caso de prueba: `E12c`.

| SQLSTATE | Significado | HTTP (§5.5) |
|---|---|---|
| `P0002` | Inspección inexistente o que no es `final` (mismo código que HU13) | 404 `NO_ENCONTRADO` |
| `H1802` | Inspección final cerrada | 409 `INSPECCION_CERRADA` |
| `H1803` | Ángulo no exigido | 409 `EXCEPCION_NO_PERMITIDA` |
| `H1804` | El ángulo ya tiene una toma confirmada | 409 `EXCEPCION_NO_PERMITIDA` |
| `H1805` | Se supera el tope de excepciones activas (`hint` = tope) | 409 `TOPE_EXCEPCIONES` |
| `H1806` | La excepción no existe en esa inspección | 404 `NO_ENCONTRADO` |
| `H1807` | Motivo fuera de la lista | 400 `MOTIVO_NO_VALIDO` |
| `H1808` | Ya hay una excepción activa distinta para ese ángulo | 409 `EXCEPCION_YA_REGISTRADA` |
| `H1809` | La final cerrada no admite ese cambio (trigger D21) | 409 `INSPECCION_CERRADA` |
| `H1810` | Operación no permitida sobre una excepción (no es una inspección final, datos fijos, transición no permitida, `DELETE` directo; lo lanzan los triggers de la migración A) | 503 `NO_DISPONIBLE` (no debería ocurrir por la API: las funciones validan antes) |

### 3.1 Cómo se calcula «ángulo exigido» (RH18-32, RH18-34, D5, D17)

La plantilla v1 vive en el backend (`plantilla-angulos.ts`). El backend pasa **dos listas**: `p_obligatorios` (ids con `obligatorio = true`) y `p_opcionales` (el resto). La función calcula en la base:

```
base_inicial := ángulos con una toma `confirmada` en la inspección `inicial` CERRADA del mismo servicio
exigidos     := p_obligatorios  ∪  { a ∈ p_opcionales : a ∈ base_inicial }
```

Sin inspección inicial cerrada (D17): `base_inicial` es vacío, así que los exigidos son solo las 10 obligatorias. Calcularlo dentro de la base evita confiar en el backend para una condición que depende de otra inspección. Un ángulo solo puede recibir una excepción si pertenece a `exigidos`.

### 3.2 `hu18_registrar_excepcion` (RH18-40 a RH18-42, RH18-48)

```sql
create or replace function public.hu18_registrar_excepcion(
  p_inspeccion_id uuid, p_angulo text, p_motivo text, p_actor uuid,
  p_obligatorios text[], p_opcionales text[], p_max_activas integer
) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare
  v_estado text; v_tipo text; v_servicio uuid; v_exc public.inspeccion_excepciones; v_activas integer;
begin
  -- El tope debe ser menor que el número de obligatorias: así una final nunca cierra sin fotos (§3.6, caso de lista parcial).
  if p_max_activas is null or p_max_activas < 1 or p_max_activas >= coalesce(cardinality(p_obligatorios), 0) then
    raise exception 'p_max_activas no es válido';
  end if;
  select i.estado, i.tipo::text, i.servicio_id into v_estado, v_tipo, v_servicio
    from inspecciones i where i.id = p_inspeccion_id for update;               -- serializa registros y cierres
  if v_estado is null or v_tipo <> 'final' then raise exception 'inspeccion_no_existe' using errcode = 'P0002'; end if;
  if v_estado <> 'en_curso' then raise exception 'inspeccion_cerrada' using errcode = 'H1802'; end if;
  if p_motivo is null or p_motivo not in ('espacio_insuficiente','acceso_bloqueado','condiciones_inseguras',
       'iluminacion_insuficiente','falla_del_dispositivo') then raise exception 'motivo_no_valido' using errcode = 'H1807'; end if;
  if not (p_angulo = any (p_obligatorios)
          or (p_angulo = any (p_opcionales) and exists (
                select 1 from inspecciones ini join inspeccion_fotos f on f.inspeccion_id = ini.id
                 where ini.servicio_id = v_servicio and ini.tipo::text = 'inicial' and ini.estado = 'cerrada'
                   and f.angulo = p_angulo and f.estado = 'confirmada'))) then
    raise exception 'angulo_no_exigido' using errcode = 'H1803';
  end if;
  if exists (select 1 from inspeccion_fotos f where f.inspeccion_id = p_inspeccion_id
              and f.angulo = p_angulo and f.estado = 'confirmada') then
    raise exception 'angulo_con_toma_confirmada' using errcode = 'H1804';
  end if;
  select * into v_exc from inspeccion_excepciones e
   where e.inspeccion_id = p_inspeccion_id and e.angulo = p_angulo and e.estado = 'activa';
  if found then
    if v_exc.motivo = p_motivo then return jsonb_build_object('repetida', true, 'excepcion', to_jsonb(v_exc)); end if;
    raise exception 'excepcion_ya_registrada' using errcode = 'H1808';
  end if;
  -- Efectivas (criterio unificado, D15): solo las activas de ángulos SIN toma confirmada; las demás ya fueron sustituidas por una foto.
  select count(*) into v_activas from inspeccion_excepciones e
   where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa'
     and not exists (select 1 from inspeccion_fotos f where f.inspeccion_id = p_inspeccion_id and f.angulo = e.angulo and f.estado = 'confirmada');
  if v_activas >= p_max_activas then raise exception 'tope_excepciones' using errcode = 'H1805', hint = p_max_activas::text; end if;
  insert into inspeccion_excepciones (inspeccion_id, angulo, motivo, creada_por)
  values (p_inspeccion_id, p_angulo, p_motivo, p_actor) returning * into v_exc;
  return jsonb_build_object('repetida', false, 'excepcion', to_jsonb(v_exc));
end $function$;
```

**Criterio único de conteo (D15, RH18-48):** el tope cuenta las excepciones `activa` cuyo ángulo **no** tiene una toma `confirmada`. Es el mismo criterio en cuatro sitios: este SQL, el SQL de cierre (§3.3), la respuesta temprana de `RegistrarExcepcion` (§5.6) y el campo `excepcionesActivas` de la vista (§5.7). Así, tras registrar una excepción y luego confirmar una toma en ese ángulo, se puede registrar otra sin superar el tope (caso `E17`). Idempotente por (ángulo, motivo). El bloqueo `FOR UPDATE` de la fila de `inspecciones` serializa dos registros simultáneos: el segundo ve el recuento actualizado (CA-30).

### 3.3 `hu18_cerrar_inspeccion_final` (RH18-32 a RH18-37, RH18-48, RH18-49, D5, D11, D15)

**Decisión: función propia que invoca a `hu13_cerrar_inspeccion`, no la modifica.** Argumentos: la de HU13 exige una toma confirmada por cada ángulo de su lista y no conoce excepciones; añadirle un parámetro obligaría a cambiar un objeto de HU13 (con su prueba de no regresión) y a repetir su firma en el backend. Llamarla con la lista ya filtrada (los exigidos **sin** excepción activa) reutiliza su cierre, su descarte de tomas pendientes y su idempotencia sin tocarla. Ambas corren en la misma transacción y bloquean la misma fila.

```sql
create or replace function public.hu18_cerrar_inspeccion_final(
  p_inspeccion_id uuid, p_actor uuid, p_obligatorios text[], p_opcionales text[],
  p_version integer, p_max_activas integer
) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare
  v_estado text; v_tipo text; v_servicio uuid;
  v_exigidos text[]; v_con_foto text[]; v_activas_efectivas integer; v_faltan text[]; v_res jsonb; v_a integer;
begin
  -- Mismo criterio que el registro: el tope siempre menor que las obligatorias (hu13_cerrar_inspeccion cierra con una lista vacía, §3.6).
  if p_max_activas is null or p_max_activas < 1 or p_max_activas >= coalesce(cardinality(p_obligatorios), 0) then
    raise exception 'p_max_activas no es válido';
  end if;
  select i.estado, i.tipo::text, i.servicio_id into v_estado, v_tipo, v_servicio
    from inspecciones i where i.id = p_inspeccion_id for update;
  if v_estado is null or v_tipo <> 'final' then raise exception 'inspeccion_no_existe' using errcode = 'P0002'; end if;
  if v_estado = 'cerrada' then return jsonb_build_object('cerrada', true, 'repetida', true); end if;   -- idempotente

  v_exigidos := p_obligatorios || coalesce((select array_agg(o order by ord) from unnest(p_opcionales) with ordinality u(o, ord)
       where exists (select 1 from inspecciones ini join inspeccion_fotos f on f.inspeccion_id = ini.id
                      where ini.servicio_id = v_servicio and ini.tipo::text = 'inicial' and ini.estado = 'cerrada'
                        and f.angulo = u.o and f.estado = 'confirmada')), '{}');

  -- Excepciones activas que cuentan: las de ángulos que NO terminaron con toma confirmada (las otras fueron sustituidas).
  select count(*) into v_activas_efectivas from inspeccion_excepciones e
   where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa'
     and not exists (select 1 from inspeccion_fotos f where f.inspeccion_id = p_inspeccion_id and f.angulo = e.angulo and f.estado = 'confirmada');
  if v_activas_efectivas > p_max_activas then raise exception 'tope_excepciones' using errcode = 'H1805', hint = p_max_activas::text; end if;

  select coalesce(array_agg(x order by ord), '{}') into v_faltan from unnest(v_exigidos) with ordinality u(x, ord)
   where not exists (select 1 from inspeccion_fotos f where f.inspeccion_id = p_inspeccion_id and f.angulo = x and f.estado = 'confirmada')
     and not exists (select 1 from inspeccion_excepciones e where e.inspeccion_id = p_inspeccion_id and e.angulo = x and e.estado = 'activa');
  if cardinality(v_faltan) > 0 then return jsonb_build_object('cerrada', false, 'faltan', to_jsonb(v_faltan)); end if;

  -- Sustitución (D16): una excepción activa en un ángulo con toma confirmada pasa a retirada (actor = quien cierra).
  update inspeccion_excepciones e set estado = 'retirada', retirada_por = p_actor
   where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa'
     and exists (select 1 from inspeccion_fotos f where f.inspeccion_id = p_inspeccion_id and f.angulo = e.angulo and f.estado = 'confirmada');

  select coalesce(array_agg(x order by ord), '{}') into v_con_foto from unnest(v_exigidos) with ordinality u(x, ord)
   where not exists (select 1 from inspeccion_excepciones e where e.inspeccion_id = p_inspeccion_id and e.angulo = x and e.estado = 'activa');
  v_res := public.hu13_cerrar_inspeccion(p_inspeccion_id, p_actor, v_con_foto, p_version);   -- HU13, sin modificar
  if coalesce((v_res->>'cerrada')::boolean, false) is not true then return v_res; end if;
  select count(*) into v_a from inspeccion_excepciones e where e.inspeccion_id = p_inspeccion_id and e.estado = 'activa';
  return jsonb_build_object('cerrada', true, 'repetida', false, 'excepciones', v_a);
end $function$;
```

Propiedades: bloqueo de fila (CA-12); tope comprobado de nuevo al cerrar **con el mismo criterio de excepciones efectivas** (CA-31); «no cierra con todo en excepciones» sale de aplicar el tope a las 10 obligatorias (CA-32); la sustitución ocurre **antes** de cerrar porque el candado de excepciones exige la inspección `en_curso`; las comprobaciones previas no escriben nada, así que un cierre fallido no deja efectos; las tomas `subida` las descarta `hu13_cerrar_inspeccion`; idempotente sobre una inspección cerrada.

### 3.4 `hu18_retirar_excepcion` (RH18-43, CA-33)

```sql
create or replace function public.hu18_retirar_excepcion(p_inspeccion_id uuid, p_excepcion_id uuid, p_actor uuid)
returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $function$
declare v_estado text; v_tipo text; v_exc public.inspeccion_excepciones;
begin
  select i.estado, i.tipo::text into v_estado, v_tipo from inspecciones i where i.id = p_inspeccion_id for update;
  if v_estado is null or v_tipo <> 'final' then raise exception 'inspeccion_no_existe' using errcode = 'P0002'; end if;
  select * into v_exc from inspeccion_excepciones e where e.id = p_excepcion_id and e.inspeccion_id = p_inspeccion_id;
  if not found then raise exception 'excepcion_no_existe' using errcode = 'H1806'; end if;
  if v_exc.estado = 'retirada' then return jsonb_build_object('repetida', true); end if;
  if v_estado <> 'en_curso' then raise exception 'inspeccion_cerrada' using errcode = 'H1802'; end if;
  update inspeccion_excepciones e set estado = 'retirada', retirada_por = p_actor where e.id = p_excepcion_id;
  return jsonb_build_object('repetida', false);
end $function$;
```

### 3.5 Lectura para HU19 (RH18-70 a RH18-74, D12, D17, D20)

Una **función** y no una vista: una vista corre con los permisos del dueño y no recibe parámetros; la función se concede solo a `service_role`. Recibe la lista de ángulos de la plantilla (el SQL no la conoce).

```sql
create or replace function public.hu18_comparativo_final(p_servicio_id uuid, p_angulos text[])
returns table (servicio_id uuid, angulo text, foto_inicial_id uuid, foto_final_id uuid, excepcion_motivo text, resultado text)
language sql stable security definer set search_path to 'public','pg_temp' as $function$
  with fin as (select i.id from inspecciones i where i.servicio_id = p_servicio_id and i.tipo::text = 'final' and i.estado = 'cerrada'),
       ini as (select i.id from inspecciones i where i.servicio_id = p_servicio_id and i.tipo::text = 'inicial' and i.estado = 'cerrada')
  select p_servicio_id, a.angulo,
         fi.id, ff.id, ex.motivo,
         case when fi.id is null then 'sin_base_inicial'
              when ex.id is not null then 'no_comparable'
              when ff.id is not null then 'comparable'
              else 'no_comparable' end
    from fin
    cross join unnest(p_angulos) as a(angulo)
    left join lateral (select f.id from inspeccion_fotos f join ini on f.inspeccion_id = ini.id
                        where f.angulo = a.angulo and f.estado = 'confirmada' limit 1) fi on true
    left join lateral (select f.id from inspeccion_fotos f where f.inspeccion_id = fin.id
                        and f.angulo = a.angulo and f.estado = 'confirmada' limit 1) ff on true
    left join lateral (select e.id, e.motivo from inspeccion_excepciones e where e.inspeccion_id = fin.id
                        and e.angulo = a.angulo and e.estado = 'activa' limit 1) ex on true
   order by array_position(p_angulos, a.angulo);
$function$;
```

- **Quién la ejecuta:** solo `service_role` (el backend de HU19); el admin la usa a través de un endpoint de HU19.
- **Final no cerrada o inexistente** (incluido el bypass del admin, D20): `fin` queda vacío y la función **devuelve cero filas**, sin error (CA-37).
- **Sin inicial cerrada** (D17): `fi.id` es nulo en todas las filas → `sin_base_inicial` (CA-35).
- Por ángulo: `sin_base_inicial` > `no_comparable` (excepción) > `comparable`. El `else` solo se alcanza con una final cerrada de forma manual y fuera del flujo.

### 3.6 Evidencia: lo que `hu13_cerrar_inspeccion` hace de verdad (archivo `supabase/migrations/20261013000100_hu13_b_candados.sql`)

| Supuesto de §3.3 | Evidencia (línea) | ¿Coincide? |
|---|---|---|
| (i) **Firma exacta** | `:282-287`: `hu13_cerrar_inspeccion(p_inspeccion_id uuid, p_actor uuid, p_obligatorios text[], p_version integer) returns jsonb`. Permisos: `:321-322` (`revoke … from public, anon, authenticated; grant execute … to service_role`). | **Sí.** La llamada de §3.3 usa el mismo orden `(p_inspeccion_id, p_actor, lista, p_version)`. Una función `SECURITY DEFINER` dueña de la base puede llamarla. |
| (ii) **Clave `'cerrada'` del jsonb** | `:300` `{'cerrada': true, 'repetida': true}` (ya cerrada); `:308` `{'cerrada': false, 'faltan': [...]}`; `:316` `{'cerrada': true, 'repetida': false}`. | **Sí.** `(v_res->>'cerrada')::boolean` es la comprobación correcta; la clave existe en los tres retornos. |
| (iii) **Descarta las tomas `subida`** | `:311-312`: `update inspeccion_fotos f set estado = 'descartada' where f.inspeccion_id = p_inspeccion_id and f.estado = 'subida'`, **después** de comprobar los faltantes (`:303-309`) y antes de cerrar. | **Sí.** El descarte ocurre solo si el cierre procede. |
| (iv-a) **`p_version`** | `:313`: se guarda en `inspecciones.version_plantilla`. La migración A impone `check (version_plantilla is null or version_plantilla >= 1)` (`20261013000000_hu13_a_esquema_inspeccion.sql:52-55`). No hay otra validación. | **Sí.** El backend pasa `VERSION_PLANTILLA` (1). `NULL` se aceptaría. |
| (iv-b) **Lista vacía** | `:303-309`: `unnest(p_obligatorios)` sin filas ⇒ `v_faltan` queda `'{}'` ⇒ `cardinality = 0` ⇒ **cierra sin exigir ninguna toma confirmada**. Con `p_obligatorios` nulo también. | **No se había previsto.** Corrección: ver abajo. |
| (iv-c) **Lista parcial** | Solo se comprueban los ángulos de la lista; los demás se ignoran. | **Sí, es lo que §3.3 aprovecha** (lista = exigidos sin excepción activa). |
| Cierre | `:313`: exige `cerrada_por = p_actor` (`hu13_inspeccion_antes_update` lanza si es nulo, `:72-74`) y fija `cerrada_at` con la hora del servidor (`:75`). | Sí: el actor debe llegar siempre. |
| Bloqueo | `:295`: `select … for update` de la fila de `inspecciones`. La llamada desde `hu18_cerrar_inspeccion_final` ocurre en la misma transacción y vuelve a bloquear la misma fila sin problema; `hu13_registrar_toma` (`:247`) bloquea igual, así que una subida concurrente queda serializada. | Sí. |

**Corrección derivada (iv-b):** como la función de HU13 cierra con una lista vacía, el cierre de HU18 no puede depender solo de ella. Se añadió en `hu18_registrar_excepcion` y `hu18_cerrar_inspeccion_final` la guardia `p_max_activas >= cardinality(p_obligatorios) ⇒ error`, de modo que la lista filtrada que se pasa a `hu13_cerrar_inspeccion` (`v_con_foto`) siempre tiene al menos `cardinality(p_obligatorios) − p_max_activas` ángulos (7 con los valores iniciales). Los ángulos de `v_con_foto` ya se comprobaron como confirmados (`v_faltan` vacío), y `hu13_cerrar_inspeccion` los vuelve a comprobar dentro de la misma transacción. Prueba: `E24` (tope igual al número de obligatorias ⇒ error) y `E25` (lista parcial).

## 4. Bloque `ES425` en `cambiar_estado_servicio` (D4, RH18-51 a RH18-57)

### 4.1 Texto exacto del bloque

```sql
    -- HU18: el CONDUCTOR no entrega el vehículo sin la inspección FINAL cerrada. El admin conserva su transición con motivo
    -- (es la salida cuando no se puede cerrar); no se cambia la matriz.
    if p_rol = 'conductor' and p_estado_destino = 'vehiculo_entregado' then
      if not exists (select 1 from inspecciones i
                      where i.servicio_id = p_servicio_id and i.tipo::text = 'final' and i.estado = 'cerrada') then
        raise exception 'Inspección final sin cerrar' using errcode = 'ES425', hint = 'inspeccion_final_no_cerrada';
      end if;
    end if;
```

### 4.2 Dónde se inserta y qué queda literal

En el cuerpo vigente (HU15-C, `20261016000200_hu15_c_candado_estado.sql`), el bloque va **inmediatamente después del bloque `ES424`** y **antes** de `if v_asignacion then …`. Queda dentro de `if p_estado_esperado <> p_estado_destino then`, después de comprobar la matriz y el motivo, y **antes** del `UPDATE servicios`. Todo lo demás del cuerpo queda **literal**. Consecuencias:

- **Atómico (CA-18):** la comprobación y el `UPDATE … WHERE estado = esperado` ocurren en la misma transacción de la función. Una inspección cerrada nunca se reabre, así que un resultado positivo no puede invalidarse; el único desfase posible (cerrar justo después de un rechazo) solo produce un rechazo, nunca una entrega indebida.
- **Idempotente (CA-20), corregido en T25:** el bloque está dentro de `if p_estado_esperado <> p_estado_destino` y va ANTES de resolver «idempotente». Con la final cerrada, repetir la transición responde «idempotente» (prueba `E44`). Si el servicio ya fue entregado por el bypass del admin sin final cerrada, un reintento del conductor recibe `ES425` en lugar de «idempotente» (igual que `ES424` en HU15); es inocuo porque el servicio ya está entregado. Ya no se afirma que el bloque «no se ejecuta» en ese caso. **Limitación aceptada por Sofía (2026-10-21): no se añade ninguna condición al bloque `ES425`.**
- **Admin y `sistema`:** el bloque solo mira `p_rol = 'conductor'` (CA-19).

### 4.3 Guardia, verificación y reversa

- **Guardia por md5** (misma técnica que HU15-C): al inicio, `md5(replace(prosrc, E'\r', ''))` debe ser `665474b64b768d8cf14ca31db1d02ed2` (HU15-C) **o** el md5 de esta migración, que se calcula al escribirla con `specs/HU15-reporte-estado-inicial/sql/comprobar_md5.py`; si es otro, no se continúa. Al final, otra comprobación revierte todo si el cuerpo no queda en el md5 esperado.
- **Matriz intacta (CA-21):** la migración no toca `transiciones_estado`. `C-verificar.sql` comprueba `count(*) = 86` y un hash de la forma canónica:

```sql
select count(*) as filas,
       md5(string_agg(origen::text || '>' || destino::text || ':' || rol || ':' || requiere_motivo::text, ','
           order by origen, destino, rol collate "C")) as hash
  from public.transiciones_estado;
```

  La prueba de backend `matriz-transiciones.spec.ts` (ya existente) compara el mismo hash con la constante `MATRIZ`; no se edita.
- **ES425 libre:** la consulta previa (§9.4) comprueba que ningún cuerpo de función contenga `ES425`.
- **Reversa (`C-reversa.sql`):** restaura el cuerpo exacto de HU15-C (md5 `665474b6…`), con guardia para ejecutarse solo si el cuerpo vigente es el de HU18. No toca datos.
- **Aviso obligatorio al equipo:** esta migración vuelve a modificar una función compartida de HU09 (RH18-57). Se avisa a quien tenga HU09 y a quien tenga HU15 (comparten la función) y a HU08/HU22, que pasan por el motor.

## 5. Backend

### 5.1 Estructura (todo bajo `backend/src/inspecciones/`)

```
domain/tipo-inspeccion.ts            (nuevo)  TipoInspeccion = 'inicial' | 'final'; CONTEXTO_INSPECCION
domain/excepciones.ts                (nuevo)  MOTIVOS_EXCEPCION, LIMITES_EXCEPCIONES, EXCEPCIONES_PROVISIONALES
domain/reglas-captura.ts             (cambio mínimo, defaults iguales)
application/acceso.ts                (cambio mínimo: tipo opcional)
application/inspecciones.repositorio.ts (+ métodos nuevos y parámetro tipo opcional)
application/abrir-inspeccion-final.use-case.ts       (nuevo)
application/obtener-inspeccion-final.use-case.ts     (nuevo)
application/registrar-excepcion.use-case.ts          (nuevo)
application/retirar-excepcion.use-case.ts            (nuevo)
application/cerrar-inspeccion-final.use-case.ts      (nuevo)
application/obtener-foto-inicial-guia.use-case.ts    (nuevo)
application/vista-inspeccion-final.ts                (nuevo)
infrastructure/precondicion-inspeccion-final-cerrada.ts (nuevo)
presentation/inspeccion-final.controller.ts          (nuevo)
presentation/dto/registrar-excepcion.dto.ts          (nuevo)
```

### 5.2 Parametrización por tipo, con valores por defecto idénticos a lo actual (RH18-61)

`domain/tipo-inspeccion.ts`:

```ts
export type TipoInspeccion = 'inicial' | 'final';
export const CONTEXTO_INSPECCION = {
  inicial: { tipo: 'inicial', estadoServicioCaptura: 'inspeccion_inicial' },
  final: { tipo: 'final', estadoServicioCaptura: 'en_camino_regreso' },
} as const;
```

| Archivo | Cambio | Por qué es seguro para lo inicial |
|---|---|---|
| `reglas-captura.ts` | `puedeCapturar`, `puedeSubirToma`, `decidirConfirmar`, `decidirDescartar` reciben un **último parámetro opcional** `estadoRequerido = ESTADO_SERVICIO_CAPTURA`. | El valor por defecto es el actual (`'inspeccion_inicial'`); las llamadas existentes no cambian. |
| `acceso.ts` | `cargarTomaDelServicio(repo, servicioId, fotoId, tipo = 'inicial')` y `exigir(decision, tipo = 'inicial')` (para la final traduce `ESTADO_SERVICIO_INVALIDO` a `ESTADO_SERVICIO_INVALIDO_FINAL`, cuyo mensaje no dice «inicial»). | Defaults iguales. |
| `inspecciones.repositorio.ts` y `supabase-inspecciones.repositorio.ts` | `obtenerInspeccion(servicioId, tipo = 'inicial')` y `abrirInspeccion(servicioId, tipo = 'inicial')` (hoy fijos en `supabase-inspecciones.repositorio.ts:113,123`). | Default `'inicial'`. |
| `subir-toma`, `confirmar-toma`, `descartar-toma`, `obtener-url-foto` (use cases) | Aceptan `tipo` opcional (campo de la entrada de `SubirToma`; parámetro final de `execute` en los demás) y lo pasan al repositorio y a las reglas. | Default `'inicial'`; el controlador de la inicial no se toca. |
| `abrir-inspeccion`, `obtener-inspeccion`, `cerrar-inspeccion` (use cases) y `inspecciones.controller.ts` | **Sin cambios.** | La final tiene sus propios casos de uso (la vista, el cierre y la apertura son distintos). |

### 5.3 Constantes (`domain/excepciones.ts`) (RH18-47, RH18-48)

```ts
// HU18 — D15: tope PROVISIONAL de excepciones activas por inspección final; un solo lugar. Cambiarlo no exige tocar la base:
// se pasa como parámetro a las funciones hu18_* (como p_max_intentos de HU13).
export const EXCEPCIONES_PROVISIONALES = true;
export const LIMITES_EXCEPCIONES = Object.freeze({ maxActivas: 3 });
export const MOTIVOS_EXCEPCION = Object.freeze([
  { codigo: 'espacio_insuficiente', texto: 'No hay espacio para ubicarme frente a este ángulo' },
  { codigo: 'acceso_bloqueado', texto: 'No puedo acceder a esta parte del vehículo' },
  { codigo: 'condiciones_inseguras', texto: 'Hay condiciones inseguras para fotografiar' },
  { codigo: 'iluminacion_insuficiente', texto: 'No hay luz suficiente para una foto clara' },
  { codigo: 'falla_del_dispositivo', texto: 'Falla técnica del teléfono o de la cámara' },
] as const);
```

Una prueba de fuente comprueba que (a) el número `3` y la lista de motivos no se repiten en ningún otro archivo del módulo, y (b) los códigos coinciden con el `CHECK` y con la función de la migración B (leyendo el `.sql`).

### 5.4 Rutas (todas bajo `@Controller('servicios/:id/inspeccion-final')`, `@PermitePoliticasPendientes()`, `@UseFilters(FiltroErroresInspeccion)`)

| Método y ruta | Roles | Cuerpo | Éxito | Casos de uso |
|---|---|---|---|---|
| `POST /` (abrir o retomar) | `conductor` | — | 200 `VistaInspeccionFinal` | `AbrirInspeccionFinal` |
| `GET /` | `conductor`, `admin` | — | 200 `VistaInspeccionFinal` (el admin añade `hitos`) | `ObtenerInspeccionFinal` |
| `POST /fotos` | `conductor` | multipart `file`, `angulo`, `claveToma` (el mismo `SubirTomaDto`) | 201 nueva; 200 reintento | `SubirToma` con `tipo='final'` |
| `POST /fotos/:fotoId/confirmar` | `conductor` | `{ aceptoAdvertencias }` (`ConfirmarTomaDto`) | 200 | `ConfirmarToma` con `tipo='final'` |
| `POST /fotos/:fotoId/descartar` | `conductor` | — | 200 | `DescartarToma` con `tipo='final'` |
| `GET /fotos/:fotoId/url` | `conductor`, `admin` | — | 200 `{ url, expiraEnSegundos }` | `ObtenerUrlFoto` con `tipo='final'` |
| `GET /angulos/:angulo/foto-inicial` | **solo `conductor`** | — | 200 `{ disponible:false }` o `{ disponible:true, url, expiraEnSegundos }` | `ObtenerFotoInicialGuia` |
| `POST /excepciones` | `conductor` | `RegistrarExcepcionDto { angulo, motivo }` | 201 nueva; 200 si ya existía igual | `RegistrarExcepcion` |
| `POST /excepciones/:excepcionId/retirar` | `conductor` | — | 200 | `RetirarExcepcion` |
| `POST /cerrar` | `conductor` | — | 200 `{ cerrada:true, repetida, excepciones }` | `CerrarInspeccionFinal` |

- **Guards:** rigen los globales (sesión, `EstadoCuentaGuard` de HU33, políticas de HU32); `@PermitePoliticasPendientes()` en toda la clase, como en HU13 (RH18-83). Ninguna ruta usa un decorador que se salte un guard.
- **Seguridad:** `ParseUUIDPipe` en `:id`, `:fotoId`, `:excepcionId`; el actor sale del token; el ángulo se valida contra la plantilla (`ANGULO_NO_VALIDO` 400); el motivo contra `MOTIVOS_EXCEPCION` (`MOTIVO_NO_VALIDO` 400). Cliente → 403 en todo (CA-14); admin en escritura → 403; conductor ajeno o servicio inexistente → 404 con el mismo cuerpo (RH18-80, RH18-84).
- **Foto inicial (D7, RH18-20 a RH18-23):** exige la inspección final abierta (si no, 404). Busca la toma `confirmada` del ángulo en la inspección **inicial cerrada** del mismo servicio (`obtenerTomaInicialVigente`). Sin toma, sin inicial o inicial no cerrada → `{ disponible:false }` (D17). Firma con `almacen.firmar(ruta, 180)`; la URL no se guarda ni se registra. El **admin** recibe 403 (lee la foto inicial por la ruta de la inicial).
- **Límite de subidas:** se reutiliza el `LimitadorSubidas` actual (20/min por conductor, compartido entre inicial y final).

### 5.5 Respuestas y errores (sección 15 de requirements)

Nuevos códigos en `ERRORES_INSPECCION`:

| Código | HTTP | Mensaje |
|---|---|---|
| `ESTADO_SERVICIO_INVALIDO_FINAL` | 409 | La inspección final solo se puede hacer cuando el servicio está en camino de regreso |
| `MOTIVO_NO_VALIDO` | 400 | El motivo no es válido |
| `EXCEPCION_NO_PERMITIDA` | 409 | Este ángulo no admite excepción (no se exige o ya tiene foto confirmada) |
| `EXCEPCION_YA_REGISTRADA` | 409 | Ya hay una excepción para este ángulo. Retírala antes de registrar otra |
| `TOPE_EXCEPCIONES` | 409 | Llegaste al máximo de excepciones. Toma las fotos que faltan o avisa a administración (extra: `max`) |
| `FALTAN_ANGULOS` | 409 | Faltan ángulos por fotografiar o justificar (extra: `faltan`) |

`traducirErrorBase` gana: `H1802` → `INSPECCION_CERRADA`; `H1803`/`H1804` → `EXCEPCION_NO_PERMITIDA`; `H1805` → `TOPE_EXCEPCIONES`; `H1806` → `NO_ENCONTRADO`; `H1807` y `23514` con `motivo` → `MOTIVO_NO_VALIDO`; `H1808` → `EXCEPCION_YA_REGISTRADA`. La app añade los mismos códigos a su catálogo (`mensajeParaCodigo`).

### 5.6 Casos de uso nuevos

| Caso de uso | Pasos |
|---|---|
| `AbrirInspeccionFinal` | Acceso de escritura → servicio en `en_camino_regreso` (si no, `ESTADO_SERVICIO_INVALIDO_FINAL`) → `abrirInspeccion(servicio,'final')` → vista. |
| `ObtenerInspeccionFinal` | Acceso de lectura → vista; si es admin añade `hitos` (§6.2). Cliente → 403. |
| `RegistrarExcepcion` | Acceso → estado del servicio → ángulo y motivo válidos → **respuesta temprana de tope** (activas **efectivas**, es decir las de ángulos sin toma confirmada, ≥ `LIMITES_EXCEPCIONES.maxActivas` → `TOPE_EXCEPCIONES`) → `hu18_registrar_excepcion` con las listas de la plantilla. |
| `RetirarExcepcion` | Acceso → estado → `hu18_retirar_excepcion`. |
| `CerrarInspeccionFinal` | Acceso → estado → respuesta temprana (faltan, tope) → `hu18_cerrar_inspeccion_final` → si `faltan`: `FALTAN_ANGULOS`; si cierra: **log** `INSPECCION_FINAL_CERRADA inspeccion=<id> excepciones=<n>` (sin datos personales, RH18-37). |
| `ObtenerFotoInicialGuia` | Ver §5.4. |

### 5.7 Vista (`vista-inspeccion-final.ts`)

Compone `construirVista` (la de la inicial, sin cambios) y añade:

```ts
interface VistaInspeccionFinal extends VistaInspeccion {
  angulos: (VistaAngulo & { exigido: boolean; tieneFotoInicial: boolean; excepcion: { id: string; motivo: string } | null })[];
  excepcionesActivas: number;              // EFECTIVAS: activas de ángulos sin toma confirmada (mismo criterio que el SQL)
  maxExcepciones: number;                 // LIMITES_EXCEPCIONES.maxActivas
  motivos: { codigo: string; texto: string }[];   // catálogo del servidor: la app no lo copia (como la plantilla)
  hitos?: { enCaminoRegresoAt: string | null; cerradaAt: string | null; segundos: number | null }; // solo admin (D19)
}
```

`faltan` = exigidos sin toma `confirmada` ni excepción `activa`; `puedeCerrar` = `faltan` vacío y activas efectivas ≤ tope. Nunca expone rutas de Storage ni la `claveToma`. Los datos que faltan van como `null`.

### 5.8 Candado en el backend (capa 1, D4, RH18-50, RH18-58)

`infrastructure/precondicion-inspeccion-final-cerrada.ts`, calcado de `PrecondicionReporteAceptado`:

```ts
export class PrecondicionInspeccionFinalCerrada implements PrecondicionTransicion {
  readonly destino = 'vehiculo_entregado' as const;
  constructor(private readonly inspecciones: Pick<InspeccionesRepositorio, 'obtenerInspeccion'>) {}
  async verificar(contexto: ContextoTransicion): Promise<void> {
    if (contexto.rol !== 'conductor') return;                       // el admin conserva su transición con motivo
    const final = await this.inspecciones.obtenerInspeccion(contexto.servicioId, 'final');
    if (final?.estado !== 'cerrada') throw new ConflictException(MSG_INSPECCION_FINAL_NO_CERRADA);   // falla cerrado
  }
}
```

| Archivo (de HU09/HU15) | Cambio |
|---|---|
| `servicios/domain/mensajes-transicion.ts` | `MSG_INSPECCION_FINAL_NO_CERRADA = 'Falta cerrar la inspección final del vehículo'`. |
| `servicios/infrastructure/supabase-motor-estados.gateway.ts` | `case 'ES425': return new ConflictException(MSG_INSPECCION_FINAL_NO_CERRADA)` junto al `ES424`; su spec gana el caso. |
| `servicios/servicios.module.ts` | Importa `InspeccionesModule`; la fábrica de `PRECONDICIONES_TRANSICION` pasa de `[reporteAceptado]` a `[reporteAceptado, inspeccionFinal]`. |
| `inspecciones/inspecciones.module.ts` | Provee y exporta `PrecondicionInspeccionFinalCerrada`; añade el controlador y los casos de uso nuevos. |

### 5.9 Módulos y ausencia de ciclos (verificado)

**Estado actual (evidencia):**

| Hecho | Archivo:línea |
|---|---|
| `InspeccionesModule` solo importa `ConfigModule` | `backend/src/inspecciones/inspecciones.module.ts:23` |
| Ningún archivo de producción de `backend/src/inspecciones/` importa nada de `servicios/` (búsqueda de importaciones: sin resultados) | — |
| `ServiciosModule` importa `[ConfigModule, VerificacionesModule, ReportesInicialModule]` | `backend/src/servicios/servicios.module.ts:61` |
| `ReportesInicialModule` solo importa `ConfigModule` y **exporta** `PrecondicionReporteAceptado` | `backend/src/reportes-inicial/reportes-inicial.module.ts:38`, `:101` |
| Ese módulo provee la precondición con una fábrica que inyecta su propio repositorio | `reportes-inicial.module.ts:71` |
| `ServiciosModule` la recibe por inyección y arma `PRECONDICIONES_TRANSICION` con una fábrica | `servicios.module.ts:92-96` |
| `AppModule` ya importa `InspeccionesModule` y `ReportesInicialModule` | `backend/src/app.module.ts:59-60` |
| `precondicion-reporte-aceptado.ts` importa de `servicios/` solo un tipo y una constante (archivos que no importan módulos de Nest) | `reportes-inicial/infrastructure/precondicion-reporte-aceptado.ts:2-3` |

**Patrón que se copia:**

1. `InspeccionesModule` provee `{ provide: PrecondicionInspeccionFinalCerrada, useFactory: (r: InspeccionesRepositorio) => new PrecondicionInspeccionFinalCerrada(r), inject: [InspeccionesRepositorio] }` y la **exporta**.
2. `ServiciosModule` añade `InspeccionesModule` a `imports` y su fábrica de `PRECONDICIONES_TRANSICION` pasa de `[reporteAceptado]` a `[reporteAceptado, inspeccionFinal]` (con ambas en `inject`).
3. `precondicion-inspeccion-final-cerrada.ts` importa de `servicios/` únicamente `ContextoTransicion`/`PrecondicionTransicion` (tipos) y `MSG_INSPECCION_FINAL_NO_CERRADA` (constante), igual que la de HU15.

**Por qué no hay ciclo:** el grafo queda `ServiciosModule → InspeccionesModule → ConfigModule`. `InspeccionesModule` no importa `ServiciosModule` ni directa ni indirectamente (solo importa `ConfigModule`). A nivel de archivos, `inspecciones/infrastructure/precondicion-…` importa dos archivos de `servicios/` (`application/precondiciones-transicion.ts`, `domain/mensajes-transicion.ts`) que a su vez no importan nada de `inspecciones/`. Nest no duplica ni reinstancia el módulo al importarlo de nuevo: `AppModule` y `ServiciosModule` comparten la misma instancia (incluido el pool de trabajadores). **No se necesita ninguna solución adicional.** Riesgo residual: una futura importación de `servicios/**` desde `inspecciones/` que cierre el ciclo a nivel de archivo; la prueba de contrato nueva (T24) falla si algún archivo de `inspecciones/` importa `servicios.module` y compila `ServiciosModule` + `InspeccionesModule` juntos.

**Dos reglas del módulo que el diseño debe respetar** (`modulo-inspecciones.fuente.spec.ts`, no se edita):

- `:34-40`: los números de umbral (`1024|1280|800|235|5242880|6000|160`) no pueden aparecer en producción fuera de `umbrales-calidad.ts`. El tope (3) y la vigencia (180 s) no están en esa lista; la vigencia se reutiliza de `LIMITES_INSPECCION`.
- `:42-49`: los ids de ángulo (`'frontal'`, `'tablero'`, …) no pueden escribirse entre comillas en producción fuera de `plantilla-angulos.ts`. El código nuevo no cita ángulos; solo usa la plantilla (los ids viven en SQL y en pruebas, que no se escanean).
- `:51-59`: ningún `logger`/`console` puede mencionar `ruta|path|filename|buffer|.jpg`. El log de cierre (`INSPECCION_FINAL_CERRADA inspeccion=<id> excepciones=<n>`) no lo hace.
- `inspecciones.module.spec.ts:30` (`resuelve el controlador y los siete casos de uso`) sigue válido: añadir proveedores no lo afecta. El módulo se prueba con el repositorio en memoria (`:19-25`), por lo que `InspeccionesRepositorioMemoria` **debe implementar** los métodos abstractos nuevos (T14).

## 6. App (Expo Go, sin dependencias nuevas, RNF-02/RNF-03)

### 6.1 Reutilización con el menor cambio

| Archivo existente | Cambio mínimo | Efecto en la inicial |
|---|---|---|
| `features/inspeccion/presentation/CapturaAngulo.tsx` | Prop opcional `guia?: ReactNode`, dibujada al lado de la cámara (horizontal: en el panel lateral; vertical: bajo la silueta). | Ninguno si no se pasa. |
| `features/inspeccion/presentation/RevisionToma.tsx` | Prop opcional `api` (por defecto `inspeccionApi`) para confirmar, descartar y pedir la URL. | Ninguno. |
| `features/inspeccion/application/useSubirToma.ts` | Segundo parámetro opcional `api` (por defecto `inspeccionApi`). | Ninguno. |
| `features/inspeccion/presentation/ListaAngulos.tsx` | ~~Props opcionales para mostrar «Excepción: <motivo>» y «Exigido».~~ **Cambio en ejecución (T30/T31):** no se modifica; `ListaAngulosFinal.tsx` queda como componente adicional para no arriesgar HU13. | Ninguno. |
| `features/conductor/domain/accionesTarjeta.ts` | `DestinoAccion` gana `'inspeccion_final'`; `accionesDeTarjeta` gana un 4.º argumento opcional `avanceFinal` y el caso `en_camino_regreso`. | Los casos actuales no cambian (hay prueba). |
| `features/conductor/presentation/ModuloServiciosAsignados.tsx` | Mapea el destino nuevo a la ruta `/inspeccion-final/<id>`. | Ninguno. |
| `features/conductor/presentation/PantallaDetalleServicioConductor.tsx` | En `en_camino_regreso`, el botón «Confirmar Entrega del Vehículo» **solo se habilita con la inspección final comprobada como cerrada**. En cualquier otro caso se muestra **deshabilitado con el motivo**: final sin cerrar («Primero cierra la inspección final», con acceso a ella) o **no se pudo comprobar** (error de red o de carga, «No se pudo comprobar la inspección final»; **falla cerrado**, RH18-56, CA-22). | Solo afecta a `en_camino_regreso`. |
| `features/inspeccion/domain/errores.ts` | Códigos y mensajes nuevos. | Solo añade. |

`useTransicionServicio.ts` **no cambia** (su prueba de `obtenerAccionSiguiente('en_camino_regreso')` sigue igual); el bloqueo vive en la pantalla.

### 6.2 Archivos nuevos

| Archivo | Qué es |
|---|---|
| `app/inspeccion-final/[servicioId].tsx` | Pantalla: lista → captura (con guía) → revisión → excepción → resumen/cierre. Mismo patrón que `app/inspeccion/[servicioId].tsx`. |
| `features/inspeccion/infrastructure/inspeccionFinalApi.ts` | Cliente HTTP de las rutas de §5.4 (misma `traducir`). |
| `features/inspeccion/application/useInspeccionFinal.ts` | Carga, recarga, estado `sinConexion`, últimas vistas; **no persiste** nada (D18). |
| `features/inspeccion/application/useFotoInicialGuia.ts` | Pide la URL de la guía por ángulo; refresca al expirar (180 s). |
| `features/inspeccion/application/useAvanceInspeccionFinal.ts` | Avance para la tarjeta y el botón de entrega. Devuelve `{ comprobacion: 'cargando' \| 'ok' \| 'error', avance }`: solo `ok` con `cerrada = true` habilita la entrega; `cargando` y `error` la deshabilitan (falla cerrado). Se vuelve a consultar al recuperar el foco, y un error limpia el avance anterior (no se queda con un «cerrada» viejo). |
| `features/inspeccion/domain/excepciones.ts` | Tipos y ayudantes de excepciones (sin copiar el catálogo: llega del servidor). |
| `features/inspeccion/presentation/GuiaFotoInicial.tsx` | Miniatura ampliable de la foto inicial (D7, RH18-20). |
| `features/inspeccion/presentation/SelectorExcepcion.tsx` | Lista cerrada de motivos con sus textos; sin campo de texto (D6). |
| `features/inspeccion/presentation/ResumenInspeccionFinal.tsx` | Resumen del conjunto (foto o excepción por ángulo, contador `n de máx`), botón de cierre. |

### 6.3 Flujo y reglas de pantalla

- **Miniatura al lado (D7):** al abrir la captura de un ángulo se pide `GET …/angulos/:angulo/foto-inicial`; con `disponible:false` no se muestra miniatura y aparece «Sin foto inicial de este ángulo» (sin error). La miniatura se amplía con un toque.
- **Excepción:** en la captura de un ángulo exigido, una acción secundaria «No puedo tomar esta foto» abre `SelectorExcepcion`. Con el tope alcanzado, la acción se deshabilita con el mensaje del servidor (D15). Un ángulo con excepción activa se muestra con su motivo y la opción «Retirar excepción».
- **Resumen y cierre (RH18-31):** `ResumenInspeccionFinal` lista cada ángulo (toma confirmada, excepción o pendiente) y habilita «Cerrar inspección final» solo si `puedeCerrar`. El cierre exige un toque explícito.
- **Botón de entrega (RH18-56, falla cerrado):** tres estados. (1) Final **comprobada y cerrada** → habilitado, y sello «Inspección final completa» en la tarjeta. (2) Final comprobada **sin cerrar** → deshabilitado con «Primero cierra la inspección final» y acceso a ella. (3) **No se pudo comprobar** (error de red o de carga, o comprobación aún en curso) → deshabilitado con «No se pudo comprobar la inspección final» y una acción «Reintentar». Nunca se asume «cerrada» por ausencia de datos. Es una ayuda de interfaz: el candado real es el del backend y ES425; si la app habilitara el botón por error, la transición seguiría fallando con 409.
- **Sin conexión (D18, CA-26):** `useInspeccionFinal` conserva la última vista cargada. Si una operación falla con `SIN_CONEXION`, se marca `sinConexion` y se muestra el aviso; **cierre y excepciones quedan deshabilitados** hasta que una llamada tenga éxito; no hay cola local. La subida de tomas usa `subirConReintento` con la misma `claveToma`. No se usa NetInfo (no es una dependencia nueva que se haya aprobado): la detección es por el fallo de la petición. **Sin conexión y botón de entrega:** si el avance de la final no se puede consultar, el botón de entrega queda deshabilitado (ver arriba); la consulta se reintenta al recuperar el foco o con «Reintentar» (CA-26).
- **Terminología (D10, RH18-92, CA-25):** títulos «Inspección final» y «Fotos finales». La pantalla nunca dice «evidencias del lavado» ni «vehículo terminado»; una prueba de fuente lo vigila.
- **Presentación (RH18-93, RH18-94):** estados de carga, error, sin conexión y vacío; sin `NaN`/`undefined`/`null`; táctiles ≥ 44 dp; tokens de `core/ui/tema.ts`; sin hexadecimales; sin reloj del teléfono.

## 7. Corrección del texto de HU17 (D8, RH18-101)

Cambio de una frase, sin tocar lógica:

| Archivo | Línea | Cambio |
|---|---|---|
| `frontend/src/features/servicios/domain/notificacionesLavado.ts` | 30 | `…ha finalizado. Revisa las fotografías finales del resultado.` → `…ha finalizado. Revisa la evidencia del lavado.` |
| `frontend/src/features/servicios/domain/notificacionesLavado.ts` | 67 | Igual. |
| `frontend/src/features/servicios/application/NotificacionesLavadoContext.tsx` | 244 | Igual. |

Ninguna prueba actual cita la frase (búsqueda en `*.test.*` y `*.spec.*`); se añade una prueba de fuente que exige la frase nueva y prohíbe la antigua en los tres sitios (CA-24). Se avisa a quien hizo HU17.

## 8. Telemetría (D6, RH18-37)

Solo logs y consulta SQL, sin datos personales. Evento al cerrar: `INSPECCION_FINAL_CERRADA inspeccion=<uuid> excepciones=<n>`. Consulta de apoyo (en `consultas/`):

```sql
select i.id as inspeccion, count(e.id) filter (where e.estado = 'activa') as activas,
       count(e.id) filter (where e.estado = 'retirada') as retiradas
  from public.inspecciones i left join public.inspeccion_excepciones e on e.inspeccion_id = i.id
 where i.tipo::text = 'final' group by i.id;
```

Y para el riesgo aceptado D19 (RH18-89, CA-36):

```sql
select s.id as servicio, h.entro as entro_en_camino_regreso, i.cerrada_at, i.cerrada_at - h.entro as diferencia
  from public.inspecciones i join public.servicios s on s.id = i.servicio_id
  cross join lateral (select max(hs.created_at) as entro from public.historial_estados hs
                       where hs.servicio_id = s.id and hs.estado::text = 'en_camino_regreso' and hs.created_at <= i.cerrada_at) h
 where i.tipo::text = 'final' and i.estado = 'cerrada';
```

**Criterio único de D19 (SQL y backend):** el tiempo va de la **última entrada a `en_camino_regreso` anterior o igual a `cerrada_at`** hasta `cerrada_at`. Si el administrador devuelve el servicio a ese estado *después* del cierre, esa entrada tardía no cuenta. El campo `hitos` de la vista del administrador (`obtenerHitos` en `supabase-inspecciones.repositorio.ts`) aplica el mismo filtro (`created_at <= cerrada_at`). Con la final todavía abierta no hay cierre y se usa la última entrada.

## 9. Plan de migraciones

Última migración del repo: `20261019000000_hu16_evidencias_lavado_storage.sql`. Las de HU18 usan `20261021…` (posteriores). Archivos en `supabase/migrations/`; verificación y reversa en `specs/HU18-inspeccion-final/sql/`. **Todas con el encabezado «NO EJECUTADA — la ejecuta Sofía»**, LF, md5 sin `\r` (RNF-01).

| Orden | Archivo | Qué hace | Guardia | Verificación / reversa |
|---|---|---|---|---|
| 0 | *(consulta, no migración)* `consultas/00-previas-solo-lectura.sql` | Ver §9.4. | — | La ejecuta Sofía y pega el JSON |
| 1 | `20261021000000_hu18_a_excepciones.sql` | Tabla, `CHECK`, índices, triggers, permisos, RLS y trigger `hu18_inspeccion_final_antes_update` con su excepción acotada (D21, §2.6) | Se detiene si faltan `inspecciones`/`inspeccion_fotos`, `es_conductor_de` o `hu13_cerrar_inspeccion`; repetible | `sql/A-verificar.sql` (JSON `todo_ok`) · `sql/A-reversa.sql` (se niega si hay filas) |
| 2 | `20261021000100_hu18_b_funciones.sql` | `hu18_registrar_excepcion`, `hu18_retirar_excepcion`, `hu18_cerrar_inspeccion_final`, `hu18_comparativo_final` y permisos | Se detiene si falta la migración A | `sql/B-verificar.sql` · `sql/prueba-ejecutable.sql` (con `BEGIN … ROLLBACK`) · `sql/B-reversa.sql` |
| 3 | **Backend de HU18 desplegado** (rutas y precondición) | — | — | — |
| 4 | `20261021000200_hu18_c_candado_es425.sql` | Bloque `ES425` en `cambiar_estado_servicio` | **Solo la guardia por md5** (`665474b6…` o el de HU18), que es de seguridad. **No** falla por servicios en `en_camino_regreso`: la compuerta es la consulta previa de solo lectura (§9.4, RH18-59) | `sql/C-verificar.sql` (**solo informa** cuántos servicios en `en_camino_regreso` quedan sin final cerrada; no es una condición de éxito) · `sql/C-reversa.sql` (restaura HU15-C) |

Orden y razón: A y B no cambian nada existente y son seguras solas. **C va de última**, tras el backend desplegado, para que la app ya tenga el botón bloqueado y la ruta de la inspección final cuando el conductor deje de poder entregar sin ella (mismo criterio que HU15-C).

### 9.4 Consulta previa de solo lectura (RH18-59, CA-38) — `consultas/00-previas-solo-lectura.sql`

Un único JSON, sin datos personales:

```sql
select jsonb_pretty(jsonb_build_object(
  'servicios_en_camino_regreso', (select count(*) from public.servicios where estado::text = 'en_camino_regreso'),
  'servicios_en_camino_regreso_sin_final_cerrada', (select count(*) from public.servicios s where s.estado::text = 'en_camino_regreso'
       and not exists (select 1 from public.inspecciones i where i.servicio_id = s.id and i.tipo::text = 'final' and i.estado = 'cerrada')),
  'es425_en_uso', (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosrc like '%ES425%'),
  'md5_cambiar_estado_servicio', (select md5(replace(p.prosrc, E'\r', '')) from pg_proc p
       where p.pronamespace = 'public'::regnamespace and p.proname = 'cambiar_estado_servicio'),
  'enum_tipo_inspeccion', (select jsonb_agg(e.enumlabel order by e.enumsortorder) from pg_enum e
       join pg_attribute a on a.atttypid = e.enumtypid where a.attrelid = 'public.inspecciones'::regclass and a.attname = 'tipo'),
  'inspecciones_finales_existentes', (select count(*) from public.inspecciones where tipo::text = 'final'),
  'tabla_excepciones_existe', (to_regclass('public.inspeccion_excepciones') is not null)
)) as resultado;
```

**La consulta previa es la compuerta (RH18-59):** Sofía la ejecuta y decide con el resultado. Si `servicios_en_camino_regreso_sin_final_cerrada` es mayor que 0, esos servicios se terminan antes de ejecutar C o se entregan con el bypass del admin (D4); la migración C **no lo vuelve a comprobar ni se detiene por ello**.

## 10. Plan de pruebas

Tipos: **U** unitaria, **I** integración (backend con repositorio en memoria o `probar-flujo-hu18.mjs`), **SQL** (la ejecuta Sofía), **M** manual en Expo Go.

### 10.1 Por criterio de aceptación

| CA | Qué | Nivel | Archivo |
|---|---|---|---|
| 1, 2 | Abrir final, idempotencia, estado inválido | U, I, SQL | `application/abrir-inspeccion-final.use-case.spec.ts`; `sql/prueba-ejecutable.sql` (E01–E03) |
| 3, 4 | Captura y calidad con `tipo='final'` | U, I, M | `application/subir-toma.use-case.spec.ts` (casos nuevos); manual 1 |
| 5 | Sin IA | U | `application/cerrar-inspeccion-final.use-case.spec.ts` + prueba de fuente (sin imports de `reportes-inicial`/visión en los casos de uso nuevos) |
| 6, 35 | Guía y sin foto inicial | U, I, M | `application/obtener-foto-inicial-guia.use-case.spec.ts`; manual 2 |
| 7 | Conductor ajeno sin URL | U | `presentation/inspeccion-final.controller.spec.ts` |
| 8, 9, 39 | Excepción, lista cerrada, no exigido | U, I, SQL | `domain/excepciones.spec.ts`, `application/registrar-excepcion.use-case.spec.ts`; `sql/prueba-ejecutable.sql` (E10–E16) |
| 10, 11, 12 | Cierre, con excepciones, concurrencia | U, I, SQL | `application/cerrar-inspeccion-final.use-case.spec.ts`; `sql/prueba-ejecutable.sql` (E20–E24) |
| 13 | Inmutabilidad | SQL, I | `sql/prueba-ejecutable.sql` (E30–E38: UPDATE/DELETE/TRUNCATE sobre cerrada, con rol de servicio) |
| 14 | Cliente no ve nada | U, M | `presentation/inspeccion-final.controller.fuente.spec.ts`; manual 8 |
| 15 | Vista admin solo lectura | U, I, M | `presentation/inspeccion-final.controller.spec.ts`; manual 9 |
| 16 | **No regresión de la inicial** | U, I, SQL, M | §10.2 |
| 17 | Candado en backend | U | `infrastructure/precondicion-inspeccion-final-cerrada.spec.ts` |
| 18, 19, 20, 21 | ES425 atómico, bypass admin, idempotencia, matriz intacta | SQL, U | `sql/C-verificar.sql`, `sql/prueba-ejecutable.sql` (E40–E47); `servicios/infrastructure/supabase-motor-estados.gateway.spec.ts`; `servicios/domain/matriz-transiciones.spec.ts` (sin editar) |
| 22 | Botón de entrega: cerrada → habilitado; sin cerrar → deshabilitado; **no se pudo comprobar → deshabilitado con «No se pudo comprobar la inspección final»** | U, M | `frontend/…/accionesTarjeta.test.ts`, `frontend/…/useAvanceInspeccionFinal.test.ts` (estados `cargando`/`ok`/`error`), prueba de fuente de `PantallaDetalleServicioConductor`; manual M-12 y M-13 |
| 23, 37, 35 | Dato para HU19 | SQL | `sql/prueba-ejecutable.sql` (E50–E55) |
| 24 | Texto del aviso | U | `frontend/…/notificaciones-lavado.fuente.test.ts` (caso nuevo) |
| 25 | Terminología | U, M | `frontend/…/inspeccion-final.fuente.test.ts` |
| 26 | Sin conexión (cierre y excepciones fallan sin cola; **el botón de entrega queda deshabilitado si no se puede consultar la final**) | U, M | `frontend/…/useInspeccionFinal.test.ts`, `useAvanceInspeccionFinal.test.ts`; manual M-14 |
| 27 | Logs sin datos personales | U | `application/cerrar-inspeccion-final.use-case.spec.ts` (espía del logger) |
| 28 | Interfaz 320 dp, texto grande | M, U | manual 10; prueba de fuente (sin hexadecimales, tokens) |
| 29 | Documentación | revisión | tarea del backlog (D14), fuera de esta fase |
| 30–34 | Tope (**conteo efectivo**), cierre con tope, retiro, sustitución | U, I, SQL | `registrar-excepcion`, `retirar-excepcion`, `cerrar-inspeccion-final`, `vista-inspeccion-final` (specs); `sql/prueba-ejecutable.sql`: `E10`–`E16` (registro y tope), **`E17` (excepción → toma confirmada en ese ángulo → se puede registrar otra sin superar el tope)**, `E20`–`E25` (cierre), `E26`–`E29` (retiro y sustitución) |
| 36 | Tiempo consultable | SQL, I | consulta de §8; `obtener-inspeccion-final.use-case.spec.ts` (hitos solo para admin) |
| 38 | Consulta previa | revisión | `consultas/00-previas-solo-lectura.sql` ejecutada por Sofía |
| 40 | Inmutabilidad total de la final cerrada (D21) | SQL | `sql/prueba-ejecutable.sql` (`E61`–`E63`) |
| 41 | `anonimizar_cuenta` no falla con una final cerrada (D21) | SQL, integración | `sql/prueba-ejecutable.sql` (`E60`); paso de eliminación de cuenta desechable en `probar-flujo-hu18.mjs` (👤) |

Además: pruebas de **contrato de fuente** (estilo HU13/HU15) para las rutas nuevas (guards, `@Roles`, `@PermitePoliticasPendientes`, sin `Throttle` con nombre, sin URLs ni rutas en logs) y para que el tope y los motivos no se repitan fuera de `domain/excepciones.ts`. El repositorio en memoria (`testing/repositorio-en-memoria.ts`) gana los métodos nuevos con su propia prueba.

### 10.2 No regresión de lo inicial (CA-16, RNF-05, RH18-60)

Se miden antes de empezar (línea base) y después, **sin editar** estas suites:

- Backend: todo `backend/src/inspecciones/**/*.spec.ts` (incluidos `inspecciones.controller*.spec.ts`, `inspecciones.module.spec.ts`, `modulo-inspecciones.fuente.spec.ts`); `backend/src/reportes-inicial/**`; `backend/src/servicios/**` (en especial `matriz-transiciones.spec.ts`, `supabase-motor-estados.gateway.spec.ts`, `transicion-servicio.controller.spec.ts`); `cuenta.controller.spec.ts`.
- Base (Sofía): `prueba-ejecutable.sql` de HU13 y de HU15 (incluidos `C01–C03`), `B-verificar` de ambas y `npm run test:hu13` / `npm run test:hu33` (107/107) con su confirmación.
- App: `features/inspeccion`, `features/conductor`, `features/reporte-inicial`, `features/servicios`.
- Manual: flujo completo de la inspección inicial y del reporte en Expo Go (iPhone y Android).
- `tsc` y lint de backend y app en la línea base de HU15 (0 errores, 0 advertencias).

## 11. Riesgos de diseño y alternativas descartadas

| Riesgo | Mitigación |
|---|---|
| Parametrizar código de HU13 rompe la inicial | Solo parámetros opcionales con default idéntico; casos de uso de apertura, vista y cierre de la inicial **sin cambios**; suite sin editar (§10.2) |
| Modificar de nuevo `cambiar_estado_servicio` | Un bloque, guardia por md5, reversa que restaura HU15-C, aviso al equipo, migración C de última |
| Hueco de inmutabilidad en columnas no-HU13 de `inspecciones` | Trigger propio de la final (pregunta de diseño 1) |
| Tope duplicado en SQL y backend se desincroniza | Un solo valor en el backend, pasado como parámetro; prueba de fuente |
| El cierre falla a mitad | Las comprobaciones no escriben; la sustitución y `hu13_cerrar_inspeccion` van en la misma transacción |
| Sin conexión en el cierre | Error claro, sin cola (D18) |
| Fotos tomadas antes de llegar (D19) | Sin geovalla; tiempo consultable (§8) |
| El trigger D21 rompe `anonimizar_cuenta` | Excepción acotada (§2.6) y casos `E60`–`E63`; la integración incluye el paso de eliminación de cuenta (👤) |
| La función de HU13 cierra con lista vacía (§3.6) | Guardia `p_max_activas < cardinality(p_obligatorios)` en las dos funciones; pruebas `E24`/`E25` |
| Reglas de `modulo-inspecciones.fuente.spec.ts` (ángulos entre comillas, números de umbral, logs) | El código nuevo no cita ángulos ni esos números y su log no usa las palabras prohibidas; la prueba existente se corre sin editarla |
| El repositorio en memoria es abstracto-obligatorio | Se extiende en T14 antes que el repositorio real; su spec existente no se edita |

| Alternativa descartada | Motivo |
|---|---|
| Modificar `hu13_cerrar_inspeccion` con un parámetro de excepciones | Toca un objeto de HU13 y su prueba; llamarla con la lista filtrada logra lo mismo (§3.3) |
| Un estado de servicio nuevo `inspeccion_final` | Cambia el enum y la matriz de HU09; D3 lo prohíbe |
| Meter el tipo como parámetro de las rutas actuales (`?tipo=final`) | Mezcla guards, mensajes y permisos de dos flujos y aumenta el riesgo de regresión de la inicial |
| Reutilizar `inspeccion_fotos` para las excepciones (fila sin foto) | `foto_url` es `NOT NULL` y sus triggers asumen una foto; contaminaría la evidencia |
| Guardar las excepciones como JSON en `inspecciones` | Sin historial, sin `CHECK` por motivo, sin índice único y sin trigger de retiro |
| Borrar la excepción al retirarla | Pierde el rastro (D16) |
| Tope fijado en un `CHECK` o trigger de SQL | Dos fuentes del mismo número; el parámetro de la función ya es el patrón de HU13 |
| Vista en lugar de función para HU19 | Una vista corre con los permisos del dueño y no recibe la lista de ángulos |
| ES425 solo en el backend | No es atómica (límite de HU09); falla D4 |
| Geovalla, cola local y superposición | Fuera de alcance (D7, D18, D19) |
| Contar todas las excepciones activas (sin descontar las sustituidas por toma) | Haría que el tope bloqueara un registro legítimo tras sustituir una excepción por una foto, y la vista y el SQL no coincidirían |
| Excepción general al trigger D21 (permitir cualquier `UPDATE` de columnas de texto) | Dejaría editable evidencia; se acota a dos columnas y solo hacia `NULL` |
| Cambiar `anonimizar_cuenta` para que no toque inspecciones finales | Modifica un objeto de HU33 (md5 guardado en HU15-D) y su suite `test:hu33`; el trigger exceptuado no toca nada ajeno |
| Habilitar el botón de entrega cuando no se puede consultar la final | El candado real igual lo rechazaría, pero el conductor vería una acción que falla; se prefiere fallar cerrado en la interfaz |
| Tabla de emparejamiento inicial↔final | D12: se deriva por `(servicio, ángulo)` |

## 12. Preguntas de diseño

### Resueltas en la v2

| Pregunta de la v1 | Resolución |
|---|---|
| 1. Trigger de inmutabilidad total | **Sí** (D21), condicionado a la verificación de §2.6; se añadió la excepción acotada para `anonimizar_cuenta` |
| 2. Nombres de fecha | **`*_at`** (`retirada_at`, `cerrada_at`) |
| 3. `p_angulos` de `hu18_comparativo_final` | **Parámetro** |

### Abiertas

Ninguna que bloquee. Las dos comprobaciones técnicas que quedaban abiertas se resolvieron al escribir la migración A: la migración **se detiene** si `inspecciones` no tiene `correcciones_cliente` y `observaciones_conductor`, o si tiene una columna `updated_at` (§2.6, nota b). Ambas se confirman con el JSON de `consultas/00-previas-solo-lectura.sql` (T09).
