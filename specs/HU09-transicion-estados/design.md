# HU09 — Transición en tiempo real de los 10 hitos · Diseño (Fase 2)

Base: `requirements.md` y las decisiones de Sofía del 2026-10-07 (P1–P9 y el resultado de la consulta `diagnostico_hu09_b`). **Nada de esto está ejecutado**: las migraciones son archivos en [sql/pendientes/](sql/pendientes/) y las ejecuta Sofía.

## Cambios tras la revisión de Sofía (2026-10-07)

| # | Qué cambió | Por qué |
|---|---|---|
| 1 | `search_path` de las funciones `SECURITY DEFINER` que se tocan (`registrar_cambio_estado` en M1 y `cambiar_estado_servicio` en M2) pasa a `public, pg_temp`. `proteger_campos_servicio` y la nueva `proteger_alta_servicio` siguen `SECURITY INVOKER` con `public`, igual que la definición real. | Igual que `anonimizar_cuenta`. |
| 2 | `p_actor` puede ser nulo **solo** con rol `sistema`; conductor y admin lo exigen (`ES400`, hint `actor`). El trigger ya tolera actor vacío (queda `NULL`). | `sistema` no tiene uuid. |
| 3 | **INSERT en `servicios`:** no existe política de INSERT para clientes y `admin_todo` (ALL) no limita `estado` ni `conductor_id` → el candado se extiende a altas con un trigger **nuevo y aparte** (`servicios_proteger_alta`). Detalle en §2.4. Caso H en `M3-verificar`. | El candado era solo BEFORE UPDATE. |
| 4 | El bloque viejo de `proteger_campos_servicio` es **literal** el de la consulta 1 (md5 del cuerpo `d9bb23c5…`; verificado con un script, ver §2.5). `M3-reversa` restaura esa definición exacta. `M3-verificar` y las guardias de M1 y M3 usan el md5 del cuerpo. | Poder comparar antes y después y no pisar una definición distinta. |
| 5 | M2 exige que el actor `admin` exista en `administradores.user_id` (la columna que lee `es_admin()`). | Defensa en profundidad: el actor queda como evidencia. |
| 6 | M2 termina con `notify pgrst, 'reload schema'`. | Que el `rpc` vea la función. |
| 7 | Aviso 6 de §8 aclarado: a `sistema` solo se le permite 10→F. | HU08 debe añadir su fila. |
| 8 | `M2-verificar` dice en su encabezado qué hacer si `ok` sale `false`, aunque sea solo por el hash. | Procedimiento. |
| 9 | S1–S5 y S7 de `requirements.md` quedan **confirmados** (no por omisión). | Respuesta de Sofía. |
| 10 | **md5 sobre el cuerpo sin `\r`.** Todas las guardas y verificaciones calculan `md5(replace(prosrc, E'\r', ''))`. Los valores esperados **no cambian** (se calcularon sobre cuerpos con solo `\n`, y las definiciones originales de la consulta 1 tampoco tienen `\r`): `registrar_cambio_estado` original `0c1e4d77…` / nueva `ed8f3653…`; `proteger_campos_servicio` original `d9bb23c5…` / nueva `2caa074a…`; `proteger_alta_servicio` `e9ab6ec6…`. La guarda sigue reconociendo la original aunque la base la tuviera con CRLF. M2 no compara cuerpos (su hash es el de la matriz). | La base ya tiene funciones con `\r\n` (p. ej. `anonimizar_cuenta`) y lo que se pega desde Windows entra con CRLF. |
| 11 | `.gitattributes` con `*.sql text eol=lf` (commit aparte, sin cambios masivos: el índice ya guarda los `.sql` en LF). | Evitar CRLF al editar. |
| 12 | Los controladores nuevos **pasan por los guards globales** (`JwtAuthGuard` → `EstadoCuentaGuard` → `RolesGuard` → …) con el mismo comportamiento fail-closed de la HU33; se prueba con e2e y un contrato de fuente que prohíbe decoradores que se los salten (§4.6). | Petición de Sofía. |

**Prueba local de las migraciones.** Para no entregarte SQL sin haber corrido, las cargué en un contenedor Postgres 16 **desechable y local** (sin volumen, ya detenido y eliminado; **no es la base compartida**) con un esquema mínimo copiado de las definiciones de la consulta 1. Resultado: M1, M2, M3, M4a y las reversas corren; los md5 coinciden; `M3-verificar` da el contraste esperado (A–D y H1–H2 `PERMITIDO` antes de M3, bloqueados después; E, G1–G10 y H5 como se diseñó). Encontré y corregí un error de tipos en `M1-verificar`. **Límite:** el esquema es una réplica parcial (sin Realtime, sin las demás tablas y funciones del proyecto); no sustituye tus verificaciones en la base real.

## 0. Decisiones cerradas y correcciones respecto a `requirements.md`

| # | Decisión | Fuente |
|---|---|---|
| D-1 | Motor = función SQL `cambiar_estado_servicio` (SECURITY DEFINER, `search_path` fijo, EXECUTE solo `service_role`) llamada por un caso de uso del backend. | P1 |
| D-2 | Candado en `proteger_campos_servicio` sobre `estado`, `conductor_id`, `cancelado_at` y `cancelado_por` para todo usuario de la app, admin incluido. **Sin marca de transacción.** | P2 |
| D-3 | Actor, rol y motivo viajan al trigger con `set_config(…, true)` / `current_setting(…, true)`, más el id del servicio que debe coincidir con `NEW.id`. Verificado seguro (§2.3). | P2 |
| D-4 | `cancelar_servicio` y el `cancelar()` del backend **no se tocan** (HU29): siguen siendo dos rutas de cancelación con reglas distintas. | P2 |
| D-5 | Asignación solo por admin; valida con `join` a `conductores` (`estado_verificacion = 'verificado'`, `estado_disponibilidad <> 'inactivo'`, `estado_cuenta` distinto de `activa` rechazado). No cambia la disponibilidad. | P4 + consulta |
| D-6 | Historial inmutable para la app; `actor`/`rol`/`motivo` nulables; `clock_timestamp()` en el trigger. | P6 + punto 6a |
| D-7 | Cuatro migraciones separadas (§3). | punto 6 |
| D-8 | Realtime sobre `servicios` por `id`, solo como disparador; sin migración. | P5 |
| D-9 | `S1`–`S5` y `S7` de `requirements.md` **confirmados por Sofía**. | respuesta de Sofía |

**Corrección a S6.** En `requirements.md` dije que la app no formatea con zona horaria. Es falso: ya existe `formatearFechaHora(iso, utcOffsetMinutos)` ([horario.ts](../../frontend/src/features/servicios/domain/horario.ts)) y la constante `UTC_OFFSET_COLOMBIA_MINUTOS = -300` ([tarjeta.ts:8](../../frontend/src/features/servicios/domain/tarjeta.ts#L8)). **Se reutilizan**, y con eso la hora sale en America/Bogota con el mismo formato que el resto de la app, sin `Intl` ni dependencias.

**Corrección a RF-09.** Con `clock_timestamp()` la hora del historial es la del instante de inserción (no el inicio de la transacción). Sigue siendo del servidor y ahora dos filas de una misma transacción no empatan.

## 1. Dónde vive cada cosa

```
Conductor/Admin (app o HTTP)         Backend (NestJS)                          Base (Supabase)
        │  POST /servicios/:id/transicion   │                                        │
        └──────────────────────────────────▶│ Roles guard → caso de uso              │
                                            │  · rol y matriz (pre-chequeo, mensajes)│
                                            │  · precondiciones enchufables          │
                                            │  · llave de servicio ─ rpc ───────────▶│ cambiar_estado_servicio
                                            │                                        │  · matriz (tabla) + rol + vínculo
                                            │                                        │  · UPDATE … WHERE id AND estado=esperado
                                            │                                        │  · trigger → historial (hora del servidor)
```

- **La base garantiza lo que no se puede esquivar:** matriz, vínculo del conductor, atomicidad, actor/motivo en la misma transacción.
- **El backend** valida el rol con el JWT, traduce los errores a HTTP en español y aloja los ganchos HU15/HU22.
- **El cliente nunca envía** actor, rol ni hora.

### 1.1 La matriz como dato único

Tres copias, una sola verdad, **ninguna a mano sin prueba**:

1. **Base:** la tabla `transiciones_estado` (86 filas) que siembra la migración 2 a partir de reglas (posición en el enum).
2. **Backend:** `backend/src/servicios/domain/matriz-transiciones.ts`, que genera las mismas 86 filas con las mismas reglas y exporta `buscarTransicion(origen, destino, rol)`.
3. **App:** solo el **orden de los 10 hitos** (`SECUENCIA_ACTIVA`, ya derivado de `NOMBRES_ESTADO`). La app no necesita la matriz: no decide transiciones.

**Cómo no divergen:**
- `matriz-transiciones.spec.ts` compara las 86 filas contra una **cuadrícula literal 12×12** (la de `requirements.md` §2) escrita en la propia prueba: 576 casos (origen × destino × rol), cada par permitido y cada prohibido.
- **Paridad con la base sin conectarse:** la prueba calcula el `md5` de la forma canónica (`origen>destino:rol:motivo` ordenado por posición del enum, destino, rol) y exige que `M2-verificar.sql` contenga ese mismo hash (hoy `b4ec1fd26c3f510886b1175a90ef7af2`). La propia migración verifica la base con el mismo hash.
- `test:hu09` (con confirmación) relee la tabla real y la compara con la constante.
- Una prueba fija el orden de los hitos del backend y otra el de la app contra la misma lista literal; el script de integración los compara con el enum real.

## 2. La función y su seguridad

### 2.1 `cambiar_estado_servicio(p_servicio_id, p_estado_esperado, p_estado_destino, p_actor, p_rol, p_motivo, p_conductor_id)` → `jsonb`

Código completo en [M2-transicion.sql](sql/pendientes/M2-transicion.sql). Orden de decisiones:

1. Datos y rol válidos (`ES400`); **actor obligatorio salvo para `sistema`** (`ES400`, hint `actor`); **si el rol es `admin`, el actor debe existir en `administradores.user_id`** (`ES400`, hint `rol`); motivo de más de 500 caracteres (`ES400`).
2. Si el rol es `conductor`: obtiene su `conductores.id` con `where user_id = p_actor`; si no existe, `ES404`.
3. Si destino ≠ esperado: busca el par en `transiciones_estado`; si no está, `ES422`. Si exige motivo y falta o tiene menos de 10 caracteres, `ES400`.
4. Si es la asignación: exige `p_conductor_id` y valida existencia, verificación, disponibilidad y cuenta (`ES423` con `hint`).
5. Fija `motor.servicio/actor/rol/motivo` (`set_config(…, true)`).
6. **Comparar y cambiar:** `UPDATE servicios … WHERE id = $1 AND estado = $esperado AND (rol <> 'conductor' OR conductor_id = <su id>)`. El vínculo del conductor va **dentro** del `WHERE`: si alguien le quita el servicio entre medias, no avanza.
7. Limpia las variables. Una fila afectada → `{"resultado":"cambiado"}`.
8. **Cero filas:** relee. No existe → `ES404`; conductor que no es el asignado → `ES404` (mismo error, no revela); ya estaba en el destino → `{"resultado":"idempotente"}` (en la asignación, solo si el conductor es el mismo; si no, `ES409`); otro estado → `ES409` con el estado actual.

El `UPDATE` establece `cancelado_at = now()` y `cancelado_por = p_actor` solo al cancelar (S5: sin tocar `cobro_desplazamiento`). Para asignar, fija `conductor_id` en el mismo `UPDATE`.

### 2.2 Por qué el candado no necesita marca (verificado en las definiciones reales)

- `es_usuario_app()` es `SECURITY INVOKER` (`security_definer: false` en la consulta) y devuelve `current_user in ('authenticated','anon')`.
- Las tres funciones que cambian `estado` por la base — `cambiar_estado_servicio`, `cancelar_servicio` y (hoy) `registrar_cambio_estado` — son `SECURITY DEFINER` con dueño `postgres` (consulta `duenos_de_funciones`). Dentro de ellas `current_user = postgres`, así que `es_usuario_app()` da falso y el candado no actúa. `cancelar_servicio` ya funciona así hoy.
- `proteger_campos_servicio` es `SECURITY INVOKER` (`security_definer: false`): el trigger corre con el `current_user` de quien ejecuta el `UPDATE`.
- **Las migraciones lo comprueban ellas mismas:** M3 aborta si alguna de las dos funciones fuera `SECURITY DEFINER`, y [M3-verificar.sql](sql/pendientes/M3-verificar.sql) lo prueba con usuarios simulados en `BEGIN … ROLLBACK`.

**No encontré ninguna razón por la que no baste.** Una consecuencia que conviene tener presente: el candado **también bloquea al admin por la API**; solo puede intervenir por el endpoint (con motivo), y por `cancelar_servicio`, que no cambia.

### 2.3 Por qué el mecanismo de variables es seguro

Dato: `funciones_publicas_que_usan_set_config` salió **vacía** (ninguna función de `public` fija variables). Además:

- **Alcance:** `set_config(…, true)` vale solo dentro de esa transacción; cada llamada de la API de Supabase es una transacción distinta. Un usuario no puede fijar una variable y luego provocar un cambio de estado en la misma transacción.
- **El trigger solo cree las variables si `motor.servicio` es el id del servicio que está cambiando** (`= new.id::text`). Una variable huérfana no se aplica a otro servicio.
- **Quien podría fijarlas** (el motor y la llave de servicio) es de confianza; los usuarios de la app no pueden cambiar `estado` (candado).
- **Sin variables, el trigger se comporta como hoy** (`cambiado_por = auth.uid()`; actor, rol y motivo nulos). Esto cubre `cancelar_servicio` y `cancelar()`, que no se tocan.
- Precisión (ya dicha en `requirements.md`): dentro del trigger `es_usuario_app()` es siempre falso porque el trigger es `SECURITY DEFINER`; **la protección viene de lo anterior, no de ese chequeo**. No hace falta la alternativa de insertar la fila desde el motor.
- La función limpia las variables antes de salir, por si la transacción siguiera abierta.

### 2.4 Altas (INSERT) en `servicios`: política real y cómo se cierra

Políticas reales de `servicios` (consulta 1): `admin_todo` (ALL, `using es_admin()`, `with_check es_admin()`), `cliente_ve_sus_servicios` (SELECT), `conductor_acepta_y_actualiza` (UPDATE) y `conductor_ve_asignados_y_disponibles` (SELECT).

- **Clientes:** no hay política de INSERT → no pueden crear servicios por la API (RLS lo impide; el backend crea con la llave de servicio).
- **Admin:** `admin_todo` incluye INSERT **sin restricción de columnas**: podría crear un servicio ya `conductor_asignado` o con `conductor_id`. **No se obliga `estado = 'solicitado'` ni `conductor_id` nulo en ninguna parte.**
- **Cierre (M3):** función `proteger_alta_servicio()` (INVOKER, mismo mensaje y mismo `es_usuario_app()`) y trigger `servicios_proteger_alta BEFORE INSERT`. Decidí un trigger **aparte** en vez de cambiar los eventos de `servicios_proteger` para no alterar un trigger que HU06/HU33 ya usan. Un `BEFORE INSERT` corre antes del `WITH CHECK` de RLS, así que también frena al admin. Exige `estado = 'solicitado'` y `conductor_id`, `cancelado_at` y `cancelado_por` nulos para usuarios de la app. El backend (llave de servicio) no se afecta.
- **Prueba:** casos H1–H5 de `M3-verificar` (H5 es un control de alta normal).

### 2.5 Cómo se garantiza «byte a byte»

Escribí el bloque viejo de `proteger_campos_servicio` copiando la definición de la consulta 1 (no reconstruí lógica). Lo comprobé con un script que toma el campo `definicion` literal del JSON, extrae el cuerpo entre `$function$` y compara con `M3-reversa.sql` (idéntico, md5 `d9bb23c507dbe5e5783f2630c928eec1`) y confirma que `M3-candado.sql` contiene el bloque viejo literal. Mismo procedimiento para `registrar_cambio_estado` (md5 `0c1e4d77789977d19174e60fb2f1dabc`). Lo único que escribí distinto es la **cabecera** (`CREATE OR REPLACE FUNCTION…`), que no forma parte del cuerpo guardado; en las reversas ya está en mayúsculas como la devuelve `pg_get_functiondef`. M1 y M3 **se detienen** si el cuerpo actual no es el original (o el nuevo, para poder repetirse).

**CRLF.** Como la base guarda lo que se pega tal cual, las guardas y verificaciones comparan el md5 del cuerpo **con los `\r` eliminados** (`md5(replace(prosrc, E'\r', ''))`). Los valores esperados son los mismos que sobre el cuerpo en LF (las definiciones originales de la consulta 1 no tienen `\r`). Una función pegada con CRLF y la misma pegada con LF dan el mismo md5.

### 2.6 Qué otros datos personales entran al historial

`actor` es el `id` real del usuario (uuid, sin FK, como dejó la HU33). `anonimizar_cuenta` **no toca** `historial_estados` (ni `servicios.estado` ni `conductor_id`): tras eliminar la cuenta, el `actor` queda como un id huérfano; sus datos personales ya están anonimizados en `clientes`/`conductores`. Se conserva (S7). `motivo` es texto libre del admin: **no se registra en logs** y solo lo ve el admin.

El conductor que `anonimizar_cuenta` deja `inactivo` conserva `estado_verificacion = 'verificado'`: por eso la asignación **rechaza** `inactivo` y cuentas no `activa`.

## 3. Migraciones: cuatro, en este orden

Todas en [sql/pendientes/](sql/pendientes/), con su verificación y su reversa. **Ninguna se ejecuta sin que Sofía lo haga.** Cuando una se ejecute y se verifique, su archivo se mueve a `supabase/migrations/` con nombre de fecha (`2026100X0000_hu09_…`), como en la HU33.

| # | Archivo | Qué hace | Verificación | Reversa |
|---|---|---|---|---|
| **1** | [M1-historial.sql](sql/pendientes/M1-historial.sql) | columnas `actor`/`rol`/`motivo` nulables (CHECK de rol y largo del motivo); `registrar_cambio_estado` con `clock_timestamp()` y variables; revoca INSERT/UPDATE/DELETE/**TRUNCATE** a `authenticated` y `anon`; `admin_todo` → `admin_ve_historial` (SELECT) | [M1-verificar.sql](sql/pendientes/M1-verificar.sql) | [M1-reversa.sql](sql/pendientes/M1-reversa.sql) |
| **2** | [M2-transicion.sql](sql/pendientes/M2-transicion.sql) | tabla `transiciones_estado` (86 filas, RLS sin políticas) y función `cambiar_estado_servicio` con EXECUTE solo `service_role` (revoca `public`, `anon`, `authenticated`) | [M2-verificar.sql](sql/pendientes/M2-verificar.sql) | [M2-reversa.sql](sql/pendientes/M2-reversa.sql) |
| **3** | [M3-candado.sql](sql/pendientes/M3-candado.sql) | `proteger_campos_servicio` bloquea `estado`, `conductor_id`, `cancelado_at`, `cancelado_por` a todo usuario de la app (el bloque viejo queda literal y primero); **altas**: función y trigger nuevos `proteger_alta_servicio` / `servicios_proteger_alta` (§2.4). Guardia por md5 | [M3-verificar.sql](sql/pendientes/M3-verificar.sql) (prueba ejecutable en `BEGIN … ROLLBACK`: casos A–H y md5 antes/después) | [M3-reversa.sql](sql/pendientes/M3-reversa.sql) (definición exacta; quita el trigger de alta) |
| **4a** | [M4a-servicios-sin-delete-ni-truncate.sql](sql/pendientes/M4a-servicios-sin-delete-ni-truncate.sql) | revoca DELETE y TRUNCATE de `authenticated` y `anon` sobre `servicios` (RF-13, aprobado como migración aparte) | [M4-verificar.sql](sql/pendientes/M4-verificar.sql) | [M4-reversa.sql](sql/pendientes/M4-reversa.sql) |
| **4b** | [M4b-anon-sin-acceso.sql](sql/pendientes/M4b-anon-sin-acceso.sql) | revoca **todo** a `anon` sobre `servicios` e `historial_estados` | tras correr [M4b-precondicion-anon-solo-lectura.sql](sql/pendientes/M4b-precondicion-anon-solo-lectura.sql) | `M4-reversa.sql` |

Decisión sobre el punto 3 de tu mensaje: **lo separé en 4b** (no lo mezclé con 4a) porque tiene una precondición y otro perfil de riesgo: puede romper algo que use la llave pública sin sesión. Evidencia ya reunida: las seis políticas de ambas tablas son solo para `authenticated`, ninguna aplica a `anon` ni `public`; la app no lee tablas directo; el backend usa la llave de servicio. Aun así **se corre la precondición de solo lectura antes**; si sale algo (por ejemplo una vista), **no se ejecuta 4b y te lo reporto**.

### 3.1 Orden de ejecución y qué se puede hacer entre una y otra

| Paso | Qué | ¿Se rompe algo entre medias? | Qué se puede hacer ahora |
|---|---|---|---|
| 1 | **M1** → `M1-verificar` | No. Compatible: sin variables el trigger actúa como hoy; ningún flujo escribe el historial con token de usuario. | Correr todo lo de HU06/HU28/HU33/HU36 en la app. Probar `probar-rls-hu06.mjs` (con tu confirmación): sus intentos de escribir el historial siguen fallando (con 42501). |
| 2 | **M2** → `M2-verificar` | No. Nadie llama aún a la función ni lee la tabla. | Probar la función a mano con `M3-verificar` **antes** de M3 (los casos A–D saldrán `PERMITIDO`: es el contraste) y los G1–G5 ya pueden correr. |
| 3 | **Desplegar el backend nuevo** (`npm run build` + `docker restart lavacarti-backend`) | No. Los endpoints nuevos usan M2; el resto sigue igual. | Probar transiciones por HTTP con `test:hu09`. |
| 4 | **M4a** (en cualquier momento después de M1; recomiendo aquí) → `M4-verificar` | No: nadie borra servicios con token de usuario. | — |
| 5 | **M3** (ÚLTIMA del bloque, **tras avisar al equipo**) → `M3-verificar` | Sí, a propósito: desde ahora un conductor o un admin con token ya no cambian `estado` ni `conductor_id` por la API. Como hoy nada de la app lo hace, nada se rompe; **HU08/HU15/HU22 deben pasar por el motor.** | Si algo falla, `M3-reversa` lo devuelve en segundos. |
| 6 | **M4b** (opcional, al final) | Podría romper algo que use anon sobre esas tablas: por eso va con precondición. | `M4-verificar`. |

`M1` debe ir antes que `M2`; `M2` antes que el backend y que `M3`; `M3` la última de las que importan. `M4a` y `M4b` son independientes del resto.

## 4. Backend

### 4.1 Estructura (Clean Architecture con puertos, como el resto de `servicios`)

```
backend/src/servicios/
  domain/
    matriz-transiciones.ts        # tipos, generarMatriz(), buscarTransicion(), HITOS, reglas de motivo
    trazabilidad.ts               # EventoTraza, ordenarEventos(), dto del cliente y del admin
  application/
    cambiar-estado-servicio.use-case.ts
    precondiciones-transicion.ts  # interfaz PrecondicionTransicion + token PRECONDICIONES_TRANSICION ([] por defecto)
    obtener-trazabilidad-cliente.use-case.ts
    obtener-trazabilidad-admin.use-case.ts        # E3
    motor-estados.gateway.ts      # puerto: cambiar(...)
    trazabilidad.repositorio.ts   # puerto: servicio + historial
  infrastructure/
    supabase-motor-estados.gateway.ts       # rpc('cambiar_estado_servicio'), traduce SQLSTATE ES4xx
    supabase-trazabilidad.repositorio.ts    # lee servicios + historial con la llave de servicio
  presentation/
    transicion-servicio.controller.ts       # POST /servicios/:id/transicion   @Roles('conductor','admin')
    dto/transicion.dto.ts
backend/src/admin/ (o auth/presentation)    # GET /admin/servicios/:id/trazabilidad  @Roles('admin')   E3
```

### 4.2 Endpoints

| Ruta | Rol | Entrega | Respuesta |
|---|---|---|---|
| `POST /servicios/:id/transicion` | `conductor`, `admin` | E1 | `200 { resultado: 'cambiado' \| 'idempotente', estado }` |
| `GET /servicios/:id/trazabilidad` | `cliente` (en el controlador existente) | E2 | DTO del cliente |
| `GET /admin/servicios/:id/trazabilidad` | `admin` | E3 | DTO del admin |

- **Cuerpo de la transición:** `{ estadoEsperado, estadoDestino, motivo?, conductorId? }`, validado como los demás DTO (`class-validator`, valores del enum, uuid). **Actor y rol salen del JWT**; el cliente HTTP no puede enviarlos. El rol `sistema` no se acepta por HTTP: es un parámetro del caso de uso para la HU22.
- Controlador nuevo y aparte: `ServiciosController` tiene `@Roles('cliente')` a nivel de clase.
- Un cliente que llame a `/transicion` recibe 403 del `RolesGuard`. El `EstadoCuentaGuard` global de la HU33 sigue aplicando.

### 4.3 Errores (códigos de la base → HTTP, mensajes en español)

| SQLSTATE | HTTP | Mensaje |
|---|---|---|
| `ES404` | 404 | «No encontramos este servicio» |
| `ES409` | 409 | «El servicio cambió de estado; vuelve a cargarlo» |
| `ES422` | 409 | «No se puede pasar de «{origen}» a «{destino}»» (nombres de `NOMBRES_ESTADO`) |
| `ES400` + `hint: motivo` | 400 | «Escribe el motivo (mínimo 10 caracteres)» |
| `ES400` + `hint: rol` | 403 | «No tienes permiso para esta acción» (rol no válido o admin que no existe en `administradores`) |
| `ES400` otros (incl. `actor`) | 400 | «La solicitud no es válida» |
| `ES423` | 409 | según el `hint`: «El conductor no está verificado», «El conductor no está disponible», «La cuenta del conductor no está activa», «No encontramos al conductor» |
| otro error | 500 | «No se pudo cambiar el estado» (solo el código en el log, sin la fila: puede traer la dirección) |

El caso de uso **ya rechaza antes de llamar a la base** lo que la matriz del backend ve imposible (mismos mensajes), para no gastar una ida y vuelta. **La base sigue siendo la autoridad.**

### 4.3b Los endpoints nuevos pasan por los guards globales (§4.6)

`app.module.ts` registra, en este orden, `JwtAuthGuard`, `EstadoCuentaGuard`, `RolesGuard`, `PoliticasGuard` y `RequiereAceptacionGuard`. Los tres controladores nuevos (`POST /servicios/:id/transicion`, `GET /servicios/:id/trazabilidad` y `GET /admin/servicios/:id/trazabilidad`) **no usan** `@Public()`, `@AllowWithoutRole()`, `@PermiteCuenta(...)`, `@ExigeReaceptacionBiometrica()` ni `@PermitePoliticasPendientes()`.

- **Cuenta `desactivada`:** 403 con el código de siempre; **`eliminando`:** 409; **`eliminada`:** 401; **estado ilegible:** 503 (`CODIGO_ESTADO_CUENTA_NO_DISPONIBLE`, falla cerrado). En todos los casos **no se llama** al caso de uso (no hay transición ni consulta).
- **Pruebas:** e2e en memoria (patrón de `cuenta-desactivada.e2e-spec.ts` y `guard-context.ts`) para los tres endpoints, y un **contrato de fuente** que lee los archivos de los controladores nuevos y falla si aparece alguno de esos decoradores.

### 4.4 Ganchos y observabilidad

- `PrecondicionTransicion { destino: EstadoServicio; verificar(ctx): Promise<void> }` con `ctx = { servicioId, origen, destino, rol, actorId }`; la lanza como `ConflictException` con mensaje claro. `PRECONDICIONES_TRANSICION` es `[]`. **HU15** se enchufa con `destino = 'en_camino_lavadero'` y **HU22** con `destino = 'servicio_finalizado'`. Mientras no existan, **no se aplican**. Límite conocido que va al README: son comprobaciones previas en el backend; si una HU futura necesita atomicidad estricta con la transición, deberá moverla a la función.
- **Log de rechazos** (`warn`): `Transición rechazada servicio=<uuid> origen=<estado> destino=<estado> rol=<rol> codigo=<ES4xx|403|…>`. Nunca el motivo libre, direcciones, nombres, correos ni teléfonos.

### 4.5 Lectura de la trazabilidad

El repositorio lee `servicios` (para verificar propiedad y el estado actual) y `historial_estados` (columnas `estado`, `created_at`, y para admin `actor`, `rol`, `motivo`) con la llave de servicio; el orden final se calcula **en código** por `created_at`, luego posición del estado en el enum y por último `id` (la base no puede ordenar por posición de enum junto con la hora sin más). `generadoAt` es la hora del servidor (`Reloj`).

- **Cliente** (`GET /servicios/:id/trazabilidad`): el `id` debe ser de **su** servicio; ajeno o inexistente → **404 (nunca 403)**, igual que el detalle existente.
```json
{ "servicioId": "…", "estado": "lavado_en_proceso", "generadoAt": "2026-10-07T20:15:00.000Z",
  "eventos": [ { "estado": "solicitado", "fechaHora": "2026-10-07T14:00:00.000Z" }, … ] }
```
  **Sin** actor, rol, motivo, `id` de fila ni datos del conductor (se decidió **no** mostrar ni el rol: no agrega valor y es el camino más seguro). Una prueba de contrato fija las claves exactas del DTO.
- **Admin** (E3): lo mismo, más por evento `{ actor: {id, rol} | null, motivo | null }`. **Sin** cédula, teléfono ni licencia del conductor.
- **Conductor:** esta HU **no** crea endpoint para él (nota en README). La RLS `participantes_ven_historial` ya le permite leer lo suyo.
- **La línea de tiempo (los 10 hitos) se calcula solo en la app**, a partir de `estado` y `eventos`, con `SECUENCIA_ACTIVA`: una sola lógica y la misma que usa la tarjeta de Home.

## 5. App

### 5.1 Estructura bajo `features/trazabilidad/`

```
features/trazabilidad/
  domain/
    tipos.ts                  # Trazabilidad, EventoTraza, Conexion
    lineaDeTiempo.ts          # construirLineaDeTiempo(estado, eventos) puro; textoHora() con formatearFechaHora
    aplicadorOrdenado.ts      # descarta respuestas más viejas (número de secuencia y generadoAt)
  infrastructure/
    trazabilidad.api.ts       # getTrazabilidad(id) por la API (con el token, como el resto)
    canalServicio.ts          # adaptador de Supabase Realtime (único archivo que toca supabase-js aquí)
  application/
    useTrazabilidad.ts        # carga, error, recarga; aplica solo la respuesta más nueva
    useServicioEnVivo.ts      # suscripción + reconexión + respaldo + primer plano + limpieza (recibe la fábrica de canal)
  presentation/
    LineaDeTiempo.tsx         # 10 hitos + cierre, con animación breve
    IndicadorConexion.tsx     # «Actualizado a las 3:45 p. m.» / «Sin conexión en vivo; actualizando cada 15 s»
```

### 5.2 Línea de tiempo (lógica pura)

`construirLineaDeTiempo(estado, eventos)` devuelve 10 hitos y un cierre opcional:

- **Hito completado:** su posición es ≤ la del estado actual (o ≤ la del último hito alcanzado, si está cancelado) → `fechaHora` = la del **último** evento de ese estado; si no hay evento (por ejemplo un salto del admin, o historial antiguo), `fechaHora = null` y se muestra **sin hora** (nunca inventada).
- **Hito actual:** el del `estado` vigente (resaltado, con su hora).
- **Hito pendiente:** posición posterior: **sin hora**, atenuado, aunque el historial tenga una fila antigua de una corrección hacia atrás.
- **Cancelado:** hasta el último hito alcanzado como completado; ninguno «actual»; `cierre = { estado: 'cancelado', fechaHora }`.
- **Finalizado:** los 10 completados y `cierre = { estado: 'servicio_finalizado', fechaHora }`.
- Estado desconocido: ningún hito actual y sin cierre (no rompe, no inventa).
- **Hora:** `formatearFechaHora(fechaHora, UTC_OFFSET_COLOMBIA_MINUTOS)` (America/Bogota). Si el formato falla o falta la fecha, no se pinta (RNF-01).
- El progreso «Paso N de 10» es `progresoServicio(estado)` ([progreso.ts](../../frontend/src/features/home/domain/progreso.ts)), **el mismo** que usa la tarjeta de Home.

### 5.3 Animación y accesibilidad

`Animated` de React Native (opacidad y escala breve del marcador, ~200 ms); `AccessibilityInfo.isReduceMotionEnabled()` desactiva la animación. Cada fila reserva su alto con `minHeight` (≥ 44 dp en la fila táctil) para que **no haya saltos de diseño**. Tokens de tema y `tipografia` de `core/ui/tema.ts`, sin hexadecimales; textos con `numberOfLines`/envoltura que resistan texto grande y ~320 dp; `accessibilityLabel` por hito («Inspección inicial, completado, 3:45 p. m.»). El estado no se comunica solo con color: marca (✓/punto/vacío) + texto.

### 5.4 Tiempo real: `useServicioEnVivo`

**Entradas:** `servicioId`, `recargar()`, `fabrica` (por defecto `canalServicio`; las pruebas pasan una simulada), `intervaloRespaldoMs = 15000`. **Salida:** `conexion: 'conectando' | 'en_vivo' | 'respaldo'`.

- **Suscripción** (`canalServicio.ts`): `supabase.realtime.setAuth(accessToken)` y `channel(...).on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'servicios', filter: 'id=eq.<id>' }, () => onCambio())`. **El callback no lee ni registra el evento** (trae la dirección): solo llama a `onCambio`. Usa `obtenerSupabase()` del cliente existente (sin dependencias nuevas; `supabase-js ^2.117.2` ya lo trae).
- **Reconciliación:** cada vez que el estado pasa a `SUBSCRIBED` (primera vez o reconexión) se llama a `recargar()`.
- **Canal caído** (`CHANNEL_ERROR`, `TIMED_OUT`, `CLOSED`): `conexion = 'respaldo'`, arranca el polling de ~15 s (cada tick relee y, si hace falta, vuelve a crear el canal). Al volver a `SUBSCRIBED` el polling se detiene.
- **Primer plano:** `AppState` → al pasar a `active`, relee y asegura el canal; al pasar a segundo plano, cierra el canal y detiene el polling (no deja sockets ni temporizadores).
- **Salir de la pantalla:** `useFocusEffect` + limpieza: `removeChannel`, `clearInterval`, listeners de `AppState` y del token quitados. **Cero canales abiertos.**
- **Sesión que se renueva:** `client.ts` expone `alRenovarSesion(callback)` (cambio mínimo: avisa a quienes se suscribieron cuando `refrescarSesion` guarda tokens nuevos). El hook lo usa para `setAuth(nuevo)`. Si el token caducó con el canal abierto, el canal reporta error y el respaldo (que pasa por la API y refresca la sesión) lo recupera.
- **Orden y duplicados** (`aplicadorOrdenado`): cada relectura lleva un número de secuencia; solo se aplica si es posterior al último aplicado y su `generadoAt` no es anterior al actual (comparación de texto ISO, sin `Date`). Un evento duplicado solo provoca otra relectura idéntica.
- **Indicador:** «Actualizado a las 3:45 p. m.» sale de `generadoAt` (hora del servidor, **sin reloj del teléfono**); el aviso de «sin conexión en vivo» solo aparece cuando la conexión es `respaldo`, que es un estado sabido, no supuesto.

### 5.5 Cambios mínimos en lo existente

- **Detalle** ([servicios/[id]/index.tsx](../../frontend/src/app/(app)/servicios/[id]/index.tsx)): una sección «Seguimiento» con `LineaDeTiempo` e `IndicadorConexion`; una sola `recargarTodo()` (detalle + trazabilidad en paralelo) que usan el foco, el canal y el respaldo; el «Paso N de 10» sale de `progresoServicio(trazabilidad.estado ?? servicio.estado)`. No se crea pantalla nueva.
- **Home:** sin cambios de código: la tarjeta ya usa `progresoServicio` y se relee al volver a Inicio; una prueba de contrato fija que Home y el detalle usan la misma función. Tiempo real en Home queda fuera (se documenta).
- **`client.ts`:** `alRenovarSesion` (≈ 8 líneas).
- **`sin-reloj-del-telefono.test.ts`:** se añaden los archivos nuevos a su lista.

## 6. Diagramas

### 6.1 Máquina de estados (10 hitos + terminales)

```mermaid
stateDiagram-v2
    [*] --> solicitado
    solicitado --> conductor_asignado: admin asigna (conductor)
    conductor_asignado --> en_camino_recogida: conductor
    en_camino_recogida --> inspeccion_inicial: conductor
    inspeccion_inicial --> en_camino_lavadero: conductor (gancho HU15)
    en_camino_lavadero --> en_lavadero: conductor
    en_lavadero --> lavado_en_proceso: conductor
    lavado_en_proceso --> lavado_terminado: conductor
    lavado_terminado --> en_camino_regreso: conductor
    en_camino_regreso --> vehiculo_entregado: conductor
    vehiculo_entregado --> servicio_finalizado: admin o sistema (gancho HU22)
    solicitado --> cancelado: admin con motivo
    conductor_asignado --> cancelado: admin con motivo
    en_camino_recogida --> cancelado: admin con motivo
    servicio_finalizado --> [*]
    cancelado --> [*]
    note right of conductor_asignado
      Hitos 2 a 10: el admin puede corregir
      (retroceder, saltar, avanzar) con motivo.
      Nunca hacia solicitado ni hacia un terminal.
    end note
```

El cliente cancela por sus rutas actuales (`cancelar()` del backend desde `solicitado` y la RPC `cancelar_servicio` desde los tres estados), **fuera del motor**.

### 6.2 «Conductor avanza estado → motor → historial → Realtime → pantalla del cliente»

```mermaid
sequenceDiagram
    participant C as Conductor (app)
    participant B as Backend (NestJS)
    participant F as cambiar_estado_servicio
    participant S as servicios + trigger
    participant H as historial_estados
    participant R as Supabase Realtime
    participant P as Pantalla del cliente

    C->>B: POST /servicios/:id/transicion {esperado, destino}
    B->>B: JWT, @Roles, matriz y precondiciones
    B->>F: rpc(servicio, esperado, destino, actor, 'conductor')
    F->>F: matriz + vínculo (join) + set_config(actor, rol, servicio)
    F->>S: UPDATE … WHERE id AND estado = esperado AND conductor_id = suyo
    S->>H: trigger INSERT (clock_timestamp, actor, rol)
    F-->>B: {resultado: cambiado}
    B-->>C: 200
    S-->>R: cambio de la fila (WAL)
    R-->>P: evento UPDATE (RLS: solo si es suyo)
    P->>P: ignora el contenido; recargarTodo()
    P->>B: GET /servicios/:id y /trazabilidad
    B-->>P: estado + eventos
    P->>P: construirLineaDeTiempo → animación breve
```

## 7. Plan de pruebas

### 7.1 Backend (unitarias y e2e en memoria; **no escriben en la base**)

- **`matriz-transiciones.spec.ts`:** cuadrícula literal 12×12 → 576 casos (origen × destino × rol) con cada par permitido y cada prohibido; 86 filas; orden de los hitos; las terminales no tienen salida; el hash canónico aparece en `M2-verificar.sql`. **Actor:** `sistema` solo puede 10→F y se acepta con actor nulo; `conductor` y `admin` con actor nulo se rechazan (`ES400`, hint `actor`); en el caso de uso, `sistema` nunca llega por HTTP y el actor de `conductor`/`admin` sale siempre del JWT.
- **`cambiar-estado-servicio.use-case.spec.ts`:** con un gateway falso que implementa comparar-y-cambiar en memoria: rol por transición; conductor que no es el asignado → 404; cliente → 403; motivo (vacío, 9 y 10 caracteres, 500 y 501); asignación (conductor ausente, inexistente, no verificado, inactivo, cuenta no activa); **concurrencia simulada** (`Promise.all` de dos peticiones iguales → una `cambiado` y una `idempotente`, una sola fila de historial; dos con destinos distintos → una gana y la otra `ES409`); idempotencia al repetir; precondiciones enchufadas (una de prueba rechaza y se ve; sin ellas, pasa); el log de rechazo **no contiene** direcciones, nombres, correos, teléfonos ni el motivo.
- **`supabase-motor-estados.gateway.spec.ts`:** traducción de cada SQLSTATE y `hint` a HTTP y mensaje; un error desconocido → 500 sin la fila.
- **E2e en memoria** (patrón de `servicios-*.e2e-spec.ts`): ruta y roles (cliente 403, conductor 200/404, admin 200), DTO validado (estado fuera del enum → 400), `GET /servicios/:id/trazabilidad` (suyo 200, ajeno 404, **claves exactas del DTO sin actor, rol ni motivo**).
- **Pruebas de contrato de fuente** al estilo HU28: el DTO del cliente no importa `actor`/`motivo`; los archivos nuevos no usan `console.log` del evento.

### 7.2 App

- **`lineaDeTiempo.test.ts`:** en cada uno de los 12 estados (los 10 hitos más los 2 terminales) y con historiales con salto, retroceso, vacío y evento sin hora → hitos, situación y hora; pendientes **sin hora**; cancelado con cierre; finalizado; estado desconocido; **ningún `NaN`/`undefined`/`null`** en el texto producido.
- **`useServicioEnVivo.test.ts`** con canal simulado y temporizadores falsos: suscribe con el filtro correcto; el evento dispara una relectura y **su contenido no se usa**; reconexión → relee; `CHANNEL_ERROR`/`TIMED_OUT`/`CLOSED` → arranca el respaldo de 15 s y se detiene al volver; eventos duplicados y desordenados **no retroceden** la pantalla; segundo plano cierra y primer plano reabre; **al desmontar no queda canal, temporizador ni listener**; `setAuth` se vuelve a llamar al renovar la sesión.
- **Fuente de `LineaDeTiempo.tsx`/`IndicadorConexion.tsx`:** sin hexadecimales sueltos, con `tipografia` y tokens, sin `Date.now`/`new Date`/`Date.parse` (se añaden a `sin-reloj-del-telefono`), sin mostrar `actor`/`rol`/`motivo`, `minHeight` reservado, respeto de «reducir movimiento».
- **Contrato de la fuente común:** Home y detalle importan `progresoServicio`; no hay una segunda secuencia.

### 7.3 Con la base (requieren tu confirmación; **no los ejecuto**)

- **`backend/scripts/probar-flujo-hu09.mjs`** (`npm run test:hu09`), con el patrón de `probar-flujo-hu33.mjs` y `hu33-seguridad.mjs`: crea **sus propias** cuentas desechables (prefijo `hu09-<corrida>-<n>@example.com` y marca en `app_metadata`), no recibe correos ni ids de fuera, limpieza en `finally` y comprobación de «limpieza en 0». Cubre: el ciclo completo de los 10 hitos por HTTP con cliente, conductor y admin; los pares prohibidos; conductor ajeno; asignación con conductor inactivo; concurrencia real (dos peticiones simultáneas); idempotencia; hora del servidor y una fila por cambio; **el candado** con tokens reales (conductor y admin intentando cambiar `estado` y `conductor_id` por la API → falla; `cancelar_servicio` sigue funcionando); inmutabilidad del historial; el historial sobrevive a la anonimización (HU33); la tabla `transiciones_estado` coincide con la constante; el orden de los hitos coincide con el enum real.
- **Pruebas RLS existentes** (`probar-rls-hu06.mjs`): se adaptan si hace falta (líneas 157–179: aceptar `42501`). **No se corren sin tu confirmación.**
- Las verificaciones SQL M1–M4 las corres tú en el editor.

### 7.4 Manuales en Expo Go (celular real)

1. **Dos dispositivos** (o celular + consola con `curl`/script de prueba): un conductor avanza y el cliente ve el cambio **sin recargar**, con su hora de Bogotá.
2. **Modo avión** con el detalle abierto: aparece «sin conexión en vivo»; al volver la red, se reconcilia y desaparece el aviso.
3. **Segundo plano y vuelta:** avanzar el estado con la app en segundo plano; al volver, el detalle ya muestra el estado nuevo.
4. **Cancelado, finalizado y un servicio con salto del admin** (hito sin hora).
5. **Salir de la pantalla** y avanzar el estado: no llega nada (sin canal); volver a entrar muestra el estado actual.
6. **Texto grande** y **~320 dp**: nada desbordado; objetivos ≥ 44 dp; «reducir movimiento» sin animación.
7. **Home y detalle** muestran el mismo «Paso N de 10».
8. Un cliente **no** puede ver la trazabilidad de otro servicio (404).

## 8. Riesgos y avisos al equipo

**Avisos obligatorios (para anotar):**
1. `proteger_campos_servicio` (M3): `estado`, `conductor_id`, `cancelado_at`, `cancelado_por` solo por el motor para todo usuario de la app. **HU08, HU15 y HU22 deben pasar por `cambiar_estado_servicio`.**
2. `registrar_cambio_estado` (M1): lee actor/rol/motivo de variables; usa `clock_timestamp()`. Compatible: sin variables actúa como hoy.
3. `historial_estados` (M1): columnas nuevas nulables; la app ya no escribe; `admin_todo` ahora es solo lectura.
4. `servicios` (M4a, y M4b si procede): sin DELETE/TRUNCATE (y sin acceso de `anon`).
5. Dos rutas de cancelación con reglas distintas siguen vigentes (HU29).
6. Para HU08: la asignación (`solicitado → conductor_asignado`) ya existe en el motor, **solo para admin** (con el conductor como parámetro). **La matriz solo permite al rol `sistema` la transición 10→F.** Si la HU08 asigna automáticamente como `sistema`, **debe añadir la fila `solicitado → conductor_asignado` para `sistema`** en la tabla `transiciones_estado` (con su migración), en la constante `matriz-transiciones.ts` y en la cuadrícula de la prueba de la matriz, y actualizar el hash de paridad (`M2-verificar.sql` y su prueba). Además, gestionará la disponibilidad del conductor, que la HU09 no cambia.

**Riesgos:**
- **Admin en dos sitios (HU01 D-15):** el rol vive en `app_metadata.role` (el backend) y en `administradores` (la base). M2 exige ambos: un admin que solo esté en el JWT recibe `ES400` (hint `rol`) y el backend lo traduce a 403 «No tienes permiso para esta acción». `test:hu09` crea el admin desechable en las dos partes.
- **La matriz de la base y la del backend pueden divergir:** mitigado con el hash, la cuadrícula y `test:hu09`.
- **Precondiciones de HU15/HU22 en el backend** no son atómicas con la transición (documentado).
- **Sin servicio `solicitado` sin conductor, admin o conductor verificado**, `M3-verificar` sale «omitida» y lo dice; no inventa.
- **M3 bloquea al admin por la API:** si el equipo usa el panel de Supabase como admin para corregir estados a mano (el SQL Editor corre como `postgres`, no se ve afectado), no hay problema; el cliente de la app con rol admin sí quedaría limitado.
- **Realtime:** token que caduca (cubierto por respaldo y `alRenovarSesion`); `supabase-js` con `persistSession: false` no renueva solo (`autoRefreshToken: false`), por eso el respaldo es obligatorio, no opcional.
- **Reglas de interfaz:** la línea base de lint (3 errores y 7 advertencias) no debe empeorar con los archivos nuevos.

## 9. Entregas

| Entrega | Contenido |
|---|---|
| **E1** | M1, M2 (y M4a), matriz + caso de uso + endpoint de transición + gateway, ganchos documentados, pruebas unitarias y e2e en memoria, `test:hu09` (primera parte); **despliegue del backend**; M3 de última, con aviso. |
| **E2** | `GET /servicios/:id/trazabilidad`, `features/trazabilidad` (lógica, API, línea de tiempo, hook sin tiempo real aún), integración en el detalle y contrato con Home. |
| **E3** | Realtime + respaldo + `alRenovarSesion`, `IndicadorConexion`, endpoint de admin, pruebas manuales en celular, README y revisión final. M4b opcional. |

## 10. Qué necesito de ti para cerrar la Fase 2

1. **👤 Revisar** las migraciones de [sql/pendientes/](sql/pendientes/) (la función de M2 es lo más delicado).
2. Confirmar el **orden de §3.1** y que **M4b queda separada y condicionada**.
3. Decirme si algún supuesto **S1–S5 o S7** no va (§0, D-9).
