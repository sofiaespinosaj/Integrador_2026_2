# HU09 — Revisión final

> Estado al **2026-10-07**. Lo que depende de una corrida contra la base compartida (T36, T37, T39 de E3) o de una decisión de Sofía (M4b, avisos, PR) figura como **pendiente** y no se da por hecho. Los dos avisos al equipo los envía Sofía; están redactados al final para que los copie.

## 1. Lista de verificación

| Requisito | Estado | Evidencia |
|---|---|---|
| RF-01 a RF-08, RF-21, RF-22: una sola puerta, matriz, rol y vínculo, asignación, avance, admin, finalización, atomicidad, endpoint, log | ✅ | Pruebas del backend; `test:hu09` 62/62 antes del candado (T14) |
| RF-09, RF-10, RF-12: hora del servidor, actor/rol/motivo, historial inmutable | ✅ | M1 + `test:hu09` (T14, T21) |
| RF-11: cierre de rutas (candado) | ✅ | M3 + `M3-verificar` + `test:hu09 -- --candado` 17/17 (T19, T21) |
| RF-13: `servicios` sin DELETE ni TRUNCATE para la app | ✅ | M4a + `M4-verificar` (T15) |
| RF-14: cuentas eliminadas conservan el historial | ✅ | `test:hu09` (T14) |
| RF-15 a RF-17: trazabilidad del cliente, línea de tiempo, coherencia con Inicio | ✅ | Pruebas + e2e (T23–T27) + prueba manual de Sofía en Expo Go (T30) |
| RF-18, RF-19: transición fluida y tiempo real con respaldo | ✅ en el celular · ⏳ falta `test:hu09 -- --realtime` | Sofía vio el cambio en vivo en el detalle y en la tarjeta de Inicio. La sección `--realtime` está escrita (T35) y **no se ha corrido** (T37) |
| RF-20: trazabilidad del administrador | ✅ en pruebas · ⏳ falta desplegar y correr | Endpoint, pruebas y e2e (T34). Falta T36 (despliegue) y T37 (`test:hu09`, sección E7) |
| RF-23: ganchos para HU15 y HU22 | ✅ | `PRECONDICIONES_TRANSICION` (vacía a propósito); ver README |
| RNF-01 a RNF-03: nada inventado, el cliente no ve datos internos, accesibilidad | ✅ | Pruebas de dominio y contratos de fuente; revisión manual (T30). **Texto grande, ~320 dp y modo avión no quedaron registrados** (T39) |
| RNF-04, RNF-05: sin dependencias nuevas; sin canales ni temporizadores al salir | ✅ | `package.json` sin cambios en la app; pruebas de `controlEnVivo` |
| RNF-06, RNF-07: migraciones compatibles y cambios mínimos en objetos compartidos | ✅ | Ver «Objetos compartidos» y «Migraciones» |
| RNF-08: línea base no empeora | ✅ | Ver «Mediciones» |
| RNF-09: rendimiento razonable | ✅ | Una consulta por servicio; el respaldo solo corre con el canal caído |
| RNF-10: sin llaves, `legal/` intacto, ninguna escritura de Claude en la base | ✅ | Ver «Comprobaciones del repositorio» |

## 2. Mediciones finales

| | Línea base (`c8fc428`) | Final (T38) |
|---|---|---|
| tsc de la app | 0 errores | **0 errores** |
| Pruebas de la app | 648 | **800** (52 archivos) |
| Pruebas del backend | 691 | **1826** (55 archivos) |
| `expo lint` | 3 errores, 7 advertencias | 3 errores, 7 advertencias (**sin cambios**) |
| Lint del backend | 3 advertencias | 3 advertencias, 0 errores (**sin cambios**) |
| e2e del backend | 1 fallo previo (429 en el registro n.º 11) | el mismo fallo; 360 de 361 |
| `expo export --platform android` | — | sin errores |

Las pruebas de `scripts/` (74) se cuentan dentro de las del backend. La medición de cada entrega está en `tasks.md`, «Registro de mediciones».

**Tras integrar `develop` (HU25 y HU03, merge `ec2f00d`):** backend 1832 pruebas, app 812, tsc 0 errores, e2e con el mismo único fallo (429). `expo lint` pasa a **4 errores**: el nuevo es de `perfil.tsx` (setState en un efecto, código de la HU25), que esta rama no toca; `develop` ya lo trae.

## 3. Objetos compartidos tocados

| Objeto | Cambio | Compatibilidad |
|---|---|---|
| `historial_estados` | 3 columnas **nuevas y nulables** (`actor`, `rol`, `motivo`); la app ya no puede escribir; el admin pasa a solo lectura (`admin_ve_historial`) | Compatible hacia atrás; scripts que escriban con un token de usuario fallarán con `42501` (aviso 1) |
| `registrar_cambio_estado()` | Usa `clock_timestamp()` y guarda actor/rol/motivo solo si el motor lo indica | Sin motor se comporta como antes |
| `proteger_campos_servicio()` y trigger nuevo `servicios_proteger_alta` | El candado de M3 | **Cambia el comportamiento** (aviso 2) |
| `servicios` | Sin DELETE ni TRUNCATE para `authenticated` y `anon` | El backend (llave de servicio) no se afecta |
| Funciones y tabla nuevas | `cambiar_estado_servicio`, `transiciones_estado` | Nadie más las usaba; solo `service_role` |
| Permisos | Los de arriba; nada más | — |
| **Publicación de Realtime** | **Ninguna migración**: `servicios` ya estaba en `supabase_realtime` | — |
| Backend | Controlador `ServiciosController` (una ruta nueva), controladores nuevos para la transición y el admin, módulo `servicios` | Rutas nuevas, ninguna existente cambió |
| App | `core/api/client.ts` (`alRenovarSesion`, ≈ 20 líneas), detalle del servicio, `useHomeCliente` | Cambios mínimos |

## 4. Migraciones

| Migración | Archivo en `supabase/migrations/` | Ejecutada y verificada |
|---|---|---|
| M1 historial | `20261007130000_hu09_a_historial.sql` | ✅ T08 |
| M2 matriz y función | `20261007130100_hu09_b_transicion.sql` | ✅ T10 |
| M4a servicios sin DELETE/TRUNCATE | `20261007130200_hu09_d_servicios_sin_delete.sql` | ✅ T15 |
| M3 candado | `20261007130300_hu09_c_candado.sql` | ✅ T18–T19 |
| **M4b** acceso anónimo (opcional) | sigue en `sql/pendientes/` | **No se ejecutó.** Es decisión de Sofía (T40); si se quiere, solo con su precondición |

Las verificaciones y reversas se quedan en `sql/pendientes/`.

**Ojo con los números de versión:** `develop` trae `20261007130000_eliminar_declaracion_importacion.sql` (HU03) y la M1 de esta HU es `20261007130000_hu09_a_historial.sql`: **mismo prefijo de fecha**. Los archivos no chocan en git y las migraciones se ejecutaron a mano en el SQL Editor, pero si alguien usa `supabase db push`, el prefijo repetido daría error de versión duplicada.

## 5. Comprobaciones del repositorio

- **Llaves:** revisadas las líneas añadidas desde `c8fc428`: solo aparecen los **nombres** de las variables (`SUPABASE_SERVICE_ROLE_KEY`, etc.), nunca sus valores.
- **`legal/`:** `git diff c8fc428..HEAD -- legal` está vacío.
- **`git status`:** limpio en la rama. En la máquina de Sofía hay archivos sueltos que **no deben entrar al PR**: `.gitignore` modificado, `.agents/` y `skills-lock.json`.
- **Escrituras en la base:** Claude no ejecutó SQL ni ningún `test:*` contra la base compartida; todas las corridas las hizo Sofía.
- **Dependencias:** ninguna nueva en la app. En el backend, `package.json` solo suma el script `test:hu09`.
- **Lockfile:** `backend/package-lock.json` no incluye `typescript@5.9.3`, por lo que `npm ci` falla; ya estaba así antes de esta HU y no se tocó.

## 6. Pendiente antes de abrir el PR

1. **T36** — Sofía despliega el backend con el endpoint de admin: `git pull`, `docker compose up -d --build` (o build + `docker restart lavacarti-backend`).
2. **T37** — Sofía corre `npm run test:hu09 -- --confirmo` (incluye la sección E7 de trazabilidad) y `npm run test:hu09 -- --realtime --confirmo`. Esperado: todo PASS y «limpieza en 0».
3. **T39** — Sofía prueba en Expo Go: **modo avión** con el detalle abierto, **segundo plano** y vuelta, y un **cancelado** en vivo; y registra el resultado en `tasks.md`.
4. **T40** — Decidir si se ejecuta M4b.
5. **T43** — Confirmar que no quedan cuentas ni servicios desechables, enviar los avisos, empujar y abrir el PR a `develop`.

## 7. Descripción sugerida del PR

**Título:** HU09 — Transición de estados en tiempo real (motor, historial, candado y línea de tiempo)

**Resumen**
- Una sola puerta para cambiar el estado de un servicio: `POST /servicios/:id/transicion` sobre la función `cambiar_estado_servicio`, con una matriz de 86 transiciones (conductor, admin y sistema), atómica e idempotente.
- El historial guarda hora del servidor, actor, rol y motivo; la app ya no puede escribir ahí.
- **Candado (M3):** nadie, ni el admin, cambia `estado`, `conductor_id`, `cancelado_at` ni `cancelado_por` por la API de Supabase.
- El cliente ve la línea de tiempo de los 10 hitos en el detalle del servicio y en la tarjeta de Inicio, en tiempo real con respaldo cada 15 s.
- Endpoint de trazabilidad para el administrador (sin pantalla).

**Migraciones** (ya ejecutadas y verificadas): M1, M2, M4a y M3. Reversas en `specs/HU09-transicion-estados/sql/pendientes/`.

**Cambia el comportamiento:** M3. HU08, HU15 y HU22 deben cambiar el estado por el backend (aviso 2).

**Pruebas:** app 800 · backend 1826 · tsc 0 errores · lint igual que la base · `test:hu09` 62/62 y 17/17 (sin y con candado).

**Cómo probar:** ver `specs/HU09-transicion-estados/README.md`.

**Pendiente:** `test:hu09 -- --realtime`, pruebas manuales de modo avión y segundo plano, y decisión sobre M4b.

---

## Aviso 1 al equipo — antes de ejecutar M1 (cambios compatibles hacia atrás)

**Asunto: HU09 (transición de estados) — voy a ejecutar 3 cambios en la base compartida; no deberían afectarles**

Hola equipo. Para la HU09 voy a ejecutar en Supabase tres migraciones **compatibles hacia atrás**. Si usan estas tablas o funciones, léanlo:

1. **`historial_estados`**
   - Tres columnas **nuevas y nulables**: `actor`, `rol`, `motivo`. Nada obligatorio.
   - Desde ahora **la app ya no puede insertar, actualizar, borrar ni truncar** esa tabla (la escribe solo el trigger). El admin pasa a tener **solo lectura** (la política `admin_todo` se reemplaza por `admin_ve_historial`, SELECT). El historial es evidencia de trazabilidad.
   - **`registrar_cambio_estado()`** (el trigger de `servicios`): sigue insertando una fila por cambio real de estado. Cambia que usa la hora del servidor al instante de insertar (`clock_timestamp()`) y que, **solo si el motor nuevo lo indica**, guarda actor, rol y motivo. Sin eso se comporta exactamente como hoy.
2. **Tabla `transiciones_estado` y función `cambiar_estado_servicio(...)`**: son nuevas. La tabla tiene RLS sin políticas y la función solo la puede ejecutar `service_role` (el backend). **Nadie las usa todavía.**
3. **`servicios`**: sin `DELETE` ni `TRUNCATE` para `authenticated` ni `anon` (el backend, que usa la llave de servicio, no se afecta; el `ON DELETE CASCADE` borraría el historial).

**Qué tienen que hacer:** en principio nada. Pero revisen sus pruebas y scripts:
- Si alguno **escribe en `historial_estados`** con un token de usuario, ahora fallará con `42501` (permiso denegado), que es lo esperado.
- Si alguno **borra servicios con el token de un usuario o de un admin** (por ejemplo scripts de limpieza que hacen `delete` sobre `servicios` con una sesión en vez de la llave de servicio), **ahora fallará con `42501`**. Los que usan la llave de servicio no se afectan; cámbienlos a esa llave o limpien con ella.
- **Si tienen cambios en curso que toquen `servicios`, `historial_estados`, el trigger `registrar_cambio_estado` o la política `admin_todo` del historial, avísenme antes de la fecha de abajo** para coordinar.

**Qué viene después (aviso aparte):** más adelante cerraré la puerta para que **nadie, ni siquiera el admin, cambie el estado de un servicio ni su conductor directamente por la API de Supabase**. Les escribo antes de hacerlo.

Cada migración tiene su verificación y su reversa en `specs/HU09-transicion-estados/sql/pendientes/`. Las ejecuto en este orden: `[fecha y hora]`. Si algo les falla justo después, avísenme.

---

## Aviso 2 al equipo — antes de ejecutar M3 (el candado; sí cambia el comportamiento)

**Asunto: HU09 — desde [fecha] el estado de un servicio y su conductor SOLO se cambian por el backend (HU08, HU15 y HU22: lean esto)**

Hola equipo. Voy a ejecutar la migración que cierra la puerta al estado de los servicios. **Esto sí cambia el comportamiento**:

**Qué cambia**
- Ningún usuario de la app (cliente, conductor ni **admin**) puede cambiar por la API de Supabase las columnas `estado`, `conductor_id`, `cancelado_at` ni `cancelado_por` de `servicios`. La base responde `Cambio no permitido (el estado y el conductor los cambia el sistema)`.
- Tampoco pueden **crear** un servicio con un estado distinto de `solicitado` ni con conductor.
- Hoy un conductor puede, con su propio token, ponerle a su servicio cualquier estado salvo `cancelado`, o asignárselo él mismo desde `solicitado`; y el admin cualquiera. Eso se cierra.

**Qué NO cambia**
- `cancelar_servicio(uuid)` (RPC) y el `cancelar()` del backend siguen igual, **con sus reglas distintas** (lo resuelve la HU29).
- El backend con la llave de servicio sigue creando y cancelando servicios como siempre.
- El resto de columnas conservan las mismas políticas.

**Cómo se cambia el estado ahora (para HU08, HU15 y HU22)**
- Una sola puerta: la función `cambiar_estado_servicio(...)`, que **solo ejecuta el backend** (`POST /servicios/:id/transicion`, o el caso de uso `CambiarEstadoServicioUseCase`). Valida la matriz de transiciones, el rol y el vínculo del conductor, es atómica e idempotente y deja la hora del servidor en el historial.
- **HU08:** la asignación (`solicitado → conductor_asignado`) ya existe, **solo para admin** y con el conductor como parámetro (valida que esté `verificado`, que no esté `inactivo` y que su cuenta esté `activa`). Si la HU08 asigna automáticamente como rol `sistema`, **hay que añadir esa fila a la tabla `transiciones_estado`, a la constante `matriz-transiciones.ts` y a la prueba de paridad** (hoy `sistema` solo puede 10→F). La HU09 **no** cambia la disponibilidad del conductor: eso es de la HU08.
- **HU15:** «En camino al lavadero» queda con un gancho de precondición (`PRECONDICIONES_TRANSICION`) **sin implementar**; hasta que exista, esa regla no se aplica.
- **HU22:** «Servicio finalizado» (solo admin o sistema, solo desde `vehiculo_entregado`) tiene el mismo gancho **sin implementar**. Las precondiciones viven en el backend y **no son atómicas con la transición**.

**Qué tienen que hacer**
- Si hay código, pruebas o scripts que cambien `estado` o `conductor_id` con un token de usuario, hay que pasarlos por el backend (los que usan la llave de servicio no se afectan).
- Si necesitan corregir un estado a mano, usen el endpoint con motivo o el SQL Editor (corre como `postgres`).

La reversa es inmediata (`specs/HU09-transicion-estados/sql/pendientes/M3-reversa.sql`) si algo falla. Lo ejecuto el `[fecha y hora]`.
