# HU33 — Eliminación de cuenta · Tareas (Fase 3)

- **Estado:** Borrador para aprobación, 2026-10-06. Parte de [requirements.md](requirements.md) y [design.md](design.md) (aprobados con correcciones).
- **Leyenda:** 👤 acción de Sofía · **PUERTA** = escribe en la base compartida, corre un script contra ella o necesita tu decisión: **me detengo y espero** · `[ ]` pendiente · `[x]` hecha.
- **Reglas fijas:** un commit por tarea (Conventional Commits, en español, con `Co-Authored-By`); push al terminar cada bloque; aviso al terminar cada bloque (no tarea por tarea) salvo en las puertas. **Nunca** ejecuto `test:rls`, `test:hu33` ni SQL contra la base sin tu confirmación. Cada vez que cambie código del backend: `npm run build` en `backend/`, `docker restart lavacarti-backend` y te lo digo. No toco `legal/` y no abro PR.
- **Tamaño:** 1 a 3 h por tarea. Total estimado: ~55 h.

## Mapa de bloques y puertas

| Bloque | Qué | Puertas 👤 |
|---|---|---|
| **0** | Datos reales de la base y línea base | **T01** (consulta de solo lectura) |
| **A** | Migración 1 (archivos y ejecución) | **T04** |
| **B** | Backend, entrega 1 | — |
| **C** | App, entrega 1 | — |
| **D** | Migración 2 y migración 3 (esta, aparte y en espera de legal) | **T17** (aviso al equipo + ejecución), **T19** (condicionada a legal) |
| **E** | `test:hu33` y pruebas manuales, entrega 1 | **T22**, **T23**, **T24** (cierre de la entrega 1) |
| **F** | Entrega 2: revocación, desactivación y reactivación | **T28**, **T29** |
| **G** | README y revisión final | — |

**Orden obligatorio de las migraciones:** 1 → (código desplegado) → 2 → 3. Sin la 2, `DELETE /cuenta` responde 503 `ELIMINACION_NO_DISPONIBLE` y no toca nada.

---

## Bloque 0 — Datos reales de la base

### [x] T01 · 👤 PUERTA · Consulta de columnas y restricciones (solo lectura)
- **Qué:** Sofía ejecuta [sql/02-consulta-columnas-y-restricciones.sql](sql/02-consulta-columnas-y-restricciones.sql) en el SQL Editor y me pega la celda `diagnostico_hu33_c`. No hay datos personales ni valores de filas: solo catálogo.
- **Verifica:** el JSON trae `tablas_ausentes` (idealmente vacío), columnas con `nulo` y `max_len`, CHECK, índices únicos, triggers, `fk_hacia_auth_users` con su `on_delete` y `columnas_con_ids_de_didit`.
- **Cubre:** RNF-07 (parte del esquema real); desbloquea T02.
- **Commit:** — (no hay cambios; solo la respuesta de Sofía).

### [x] T02 · Ajustar `design.md` y el SQL borrador con el resultado; medir la línea base
- **Qué:** corrijo en [design.md](design.md) §3 los nombres de columnas, longitudes, `NOT NULL`, CHECK, FK extra (si `fk_hacia_auth_users` trae alguna no prevista, la agrego al diseño y a la migración 2) y las columnas con ids de Didit (`registrar_sesiones_didit` y `anonimizar_cuenta` las usan). Si hay algo que no cuadra (tabla ausente, CHECK sobre `placa`, columna inexistente), **me detengo y te lo cuento antes de seguir**. Mido la línea base: `npx vitest run`, `npm run test:e2e`, `npm run lint` (backend); `npx tsc --noEmit`, `npx vitest run`, `npx expo lint` (app).
- **Archivos:** `specs/HU33-eliminacion-cuenta/design.md`, `diagnostico.md` (anexo con las cifras).
- **Verifica:** el SQL de §3.1 vuelve a pasar mi revisión contra el JSON; las cifras de línea base quedan anotadas.
- **Cubre:** RNF-07, RNF-09.
- **Commit:** `docs(HU33): diseño ajustado al esquema real y línea base`.
- **Hecha (2026-10-06).** Línea base medida en `develop` @ `1914d49`: **backend** 560 pruebas unitarias pasan (34 archivos); e2e 257/258 (único fallo: «429 en el registro número 11 de la misma IP en una hora», el previo); lint 3 advertencias; `tsc` sin errores. **App:** `tsc` sin errores; 335 pruebas pasan (27 archivos); `expo lint` 3 errores y 7 advertencias. Ajustes del diseño: ver [design.md](design.md) §8.5.

---

## Bloque A — Base de datos (entrega 1)

### [x] T03 · Migración 1 y su reversa, como archivos (no se ejecutan)
- **Qué:** `supabase/migrations/20261006000000_hu33_a_cuenta.sql` (verificación previa que aborta sin cambios, `estado_cuenta`, `solicitudes_eliminacion`, secuencia de placas, las 13 funciones y las concesiones) y `specs/HU33-eliminacion-cuenta/sql/reversas/1-reversa-cuenta.sql`. **Las 13 firmas de la reversa, de las concesiones del final y de las funciones creadas coinciden una por una** (comprobado con un script; un `drop … if exists` con una firma mala no avisa). Además `sql/verificar-1-solo-lectura.sql` (un JSON): tablas con RLS activo, política `solicitudes_admin_lee`, y `has_function_privilege` para `anon`, `authenticated` y `service_role` en cada función.
- **Verifica:** revisión línea a línea contra el JSON de T01; `grep` de que ninguna sentencia toca una tabla existente salvo lectura; el archivo es idempotente donde corresponde y no contiene llaves ni datos.
- **Cubre:** RNF-01, RNF-07, RNF-11, RF-20 a RF-28, RF-30, RF-55 a RF-57.
- **Commit:** `feat(db): migración 1 de la HU33, estado de cuenta, solicitudes y funciones`.
- **Hecha (2026-10-06).** Archivos: `supabase/migrations/20261006000000_hu33_a_cuenta.sql` (la reversa 1 en `sql/reversas/`; **las migraciones 2 y 3 y sus reversas, adelantadas, están en `sql/pendientes/`, FUERA de `supabase/migrations/`**), `sql/verificar-1-solo-lectura.sql` y `sql/verificar-2-solo-lectura.sql`. **Validación hecha:** el SQL pasa el analizador real de Postgres (`libpg-query`: sintaxis de todas las sentencias y de los 12 cuerpos PL/pgSQL). **No validado** (solo se puede en la base): que las columnas y los triggers se comporten como se espera; eso lo cubren la verificación previa de la migración, la puerta T04 y `test:hu33`.

### [x] T04 · 👤 PUERTA · Ejecutar la migración 1
- **Qué:** además de la migración, Sofía corre [sql/03-etiquetas-enums.sql](sql/03-etiquetas-enums.sql) (solo lectura; trae las etiquetas de los enums y lo que quedó cortado en el JSON de T01: FK hacia `auth.users`, índices únicos restantes y columnas con ids de Didit) **antes** de ejecutar la migración y me pega `diagnostico_hu33_d`. Yo te aviso del bloque; Sofía **avisa al equipo** (es aditiva, pero crea tablas y funciones en la base compartida), ejecuta el archivo en el SQL Editor y pega el resultado de `verificar-1-solo-lectura.sql`.
- **Verifica:** las 2 tablas existen con RLS activo; las 13 funciones solo son ejecutables por `service_role`; `select public.fk_que_bloquean_auth()` devuelve las FK pendientes (esperado hasta la migración 2).
- **Cubre:** RNF-01, RNF-11.
- **Commit:** `docs(HU33): migración 1 ejecutada y verificada` (anota el resultado en `tasks.md`).
- **Hecha (2026-10-06, por Sofía) y verificada con `verificar-1-solo-lectura.sql`:** (1) **2 tablas con RLS activo** (`estado_cuenta` y `solicitudes_eliminacion`); (2) **las 13 funciones solo ejecutables por `service_role`**; (3) la política **`solicitudes_admin_lee`**; (4) la secuencia de placas creada; (5) **`fk_que_bloquean_auth_hoy` = las 7 columnas esperadas** (las que quita la migración 2). Se ejecutó con `inactivo` en la verificación de enums (corrección `4f70b9a`). Con esto el guard ya puede leer `estado_cuenta` y T12 puede reiniciar el backend.
- 🔁 **Si la verificación previa aborta:** me pegas el mensaje, corrijo el archivo y repetimos; no se aplicó nada.

---

## Bloque B — Backend, entrega 1

### [x] T05 · Dominio y puertos del módulo `cuenta`
- **Archivos:** `backend/src/cuenta/domain/codigos.ts` (`SERVICIO_EN_CURSO`, `SERVICIOS_SOLICITADOS`, `PAGO_PENDIENTE`, `ELIMINACION_EN_CURSO`, `ELIMINACION_FALLIDA`, `CUENTA_DESACTIVADA`, `ESTADO_CUENTA_NO_DISPONIBLE`, `ELIMINACION_NO_DISPONIBLE`, … con sus mensajes en español), `domain/estado-cuenta.ts`, `application/cuenta.repository.ts` (puerto), `application/didit-borrado.gateway.ts` (puerto) y sus pruebas.
- **Verifica:** `npx vitest run src/cuenta/domain` y `npx tsc --noEmit`; los mensajes del bloqueo de solicitados dicen que podrá cancelar «cuando pase la hora de recogida»; el de servicio en curso **no** promete cancelar.
- **Cubre:** RF-10 a RF-12, RF-16, RF-44, RNF-03.
- **Commit:** `feat(cuenta): códigos, mensajes y puertos del módulo de cuenta`.
- **Hecha (2026-10-06).** El bloqueo `PQRS_ABIERTA` ya no existe (decisión de Sofía): hay tres bloqueos.

### [x] T06 · Repositorio Supabase y adaptador de Didit
- **Archivos:** `infrastructure/supabase-cuenta.repository.ts` (llama a las funciones por `rpc`, repite `iniciar_eliminacion` una vez ante `23505`, traduce `{bloqueo}`, `{error: 'ESQUEMA_NO_LISTO'}` y errores de base), `infrastructure/didit-borrado.adapter.ts` (envuelve `DiditApiClient.deleteSession`), con pruebas unitarias con cliente simulado.
- **Verifica:** una prueba por función SQL (argumentos y traducción de la respuesta); el `Logger` no recibe ids de sesión ni datos personales (espía).
- **Cubre:** RF-30, RF-33, RF-35, RF-80 a RF-83, RNF-02.
- **Commit:** `feat(cuenta): repositorio de cuenta sobre las funciones SQL y adaptador de Didit`.
- **Hecha (2026-10-06).** Un bloqueo con un código fuera de los tres se rechaza como respuesta inesperada.

### [x] T07 · `EstadoCuentaGuard` y decoradores
- **Archivos:** `presentation/estado-cuenta.guard.ts`, `presentation/decorators/permite-cuenta.decorator.ts`; registro en `app.module.ts` (**segundo** guard global, tras `JwtAuthGuard`); `@PermiteCuenta('desactivada','eliminando')` en `me.controller.ts` y en `POST /auth/logout`.
- **Verifica:** pruebas de matriz estado × decorador × ruta pública; **sin fila = activa**; `eliminada` → 401; **error de lectura → 503 `ESTADO_CUENTA_NO_DISPONIBLE`** (falla cerrado); `eliminando` → 409 `ELIMINACION_EN_CURSO` salvo rutas permitidas; el orden de guards queda fijado por una prueba.
- **Cubre:** RF-31, RF-40 a RF-44.
- **Commit:** `feat(cuenta): guard de estado de cuenta que falla cerrado`.
- **Hecha (2026-10-06).** Se agregó `EstadoCuentaModule` (solo la lectura del estado) para que `AuthModule` y el guard global lo usen sin dependencia circular con `CuentaModule`. `@PermiteCuenta` en `GET /me` y `POST /auth/logout`; los de `aceptaciones` y `didit` quedan para la entrega 2 (T25).

### [x] T08 · `estadoCuenta` en la sesión y `deleteUser` idempotente
- **Archivos:** `auth/application/auth.service.ts` (`usuarioDeSesion` suma `estadoCuenta`), `auth/domain/auth-user.ts`, `auth/infrastructure/supabase-auth.gateway.ts` (`deleteUser` ignora `user_not_found`), sus pruebas.
- **Verifica:** pruebas existentes de auth siguen verdes; el deshacer-registro sigue igual; `/me` y el login devuelven `estadoCuenta: 'activa'` sin fila.
- **Cubre:** RF-35, RF-43; aviso al equipo (cambio compartido).
- **Commit:** `feat(auth): estado de cuenta en la sesión y borrado de usuario idempotente`.
- **Hecha (2026-10-06).** `AuthModule` ahora exporta `AuthGateway` (lo usa el caso de uso). `/me` reutiliza el estado que dejó el guard (una sola lectura). Las pruebas existentes de auth solo cambiaron en el campo nuevo `estadoCuenta: 'activa'`.

### [x] T09 · `EliminarCuentaUseCase`
- **Archivos:** `application/eliminar-cuenta.use-case.ts` y pruebas.
- **Qué:** orden de §4.4 del diseño: admin → 403; `iniciar_eliminacion`; Didit (mejor esfuerzo); `anonimizar_cuenta`; `deleteUser`; `cerrar_eliminacion`; manejo de `bloqueo` tardío (409, cuenta de vuelta a su estado anterior); marca `fallida` con el paso.
- **Verifica:** orden exacto de llamadas; bloqueo → nada más se llama; Didit falla → sigue y `diditPendiente: true`; falla `anonimizar` → no se llama a Auth; `user_not_found` → éxito; reintento tras cada paso; `role = null` elimina; el `Logger` no recibe datos personales.
- **Cubre:** RF-06, RF-10 a RF-15, RF-30 a RF-36, RF-45, RF-50 a RF-53, RNF-02.
- **Commit:** `feat(cuenta): caso de uso de eliminación de cuenta con reintento idempotente`.
- **Hecha (2026-10-06).**

### [x] T10 · Controlador, límite de intentos y lectura para el administrador
- **Archivos:** `presentation/cuenta.controller.ts` (`DELETE /cuenta`, sin parámetros ni cuerpo; `@AllowWithoutRole`, `@PermitePoliticasPendientes`, `@PermiteCuenta('desactivada','eliminando')`, `ThrottlerGuard` con el límite nuevo `eliminacion` 5/15 min), `presentation/admin-solicitudes.controller.ts` (`GET /admin/solicitudes-eliminacion`, `@Roles('admin')`, sin ids de Didit), `cuenta.module.ts`, `app.module.ts` (módulo y límite), e2e.
- **Verifica (e2e con fakes):** borra la **propia**; **no la ajena** (id en URL → 404; en cuerpo → 400; token de otro rol no sirve); 409 con cada `code` sin cambios; 401 sin token y con cuenta `eliminada`; 403 admin; 503 fail-closed; token previo rechazado tras eliminar; límite `eliminacion`.
- **Cubre:** RF-51 a RF-54, RF-57, RNF-08.
- **Commit:** `feat(cuenta): endpoint DELETE /cuenta y lectura de solicitudes para el administrador`.
- **Hecha (2026-10-06).** **Dos desviaciones respecto al texto de la tarea** (el contador es por ruta: **demostrado** con dos pruebas e2e, los borrados no consumen el cupo de login ni al revés): (1) el límite de intentos **reutiliza el límite `login`** (5 cada 15 min por IP, con su propio contador por ruta) en vez de crear uno nuevo: un límite nuevo en `ThrottlerModule` se habría aplicado también a registro, login y licencia, porque esas rutas solo saltan los que nombran; (2) un id **en el cuerpo** de `DELETE /cuenta` **se ignora** (no hay `@Body`), no responde 400; lo que se prueba es que solo se borra la cuenta del token. En `test/helpers.ts` (compartido) `crearApp` ahora sustituye por fakes `EstadoCuentaRepository`, `CuentaRepository` y los dos servicios del scheduler; sin eso todo e2e fallaría por el guard que falla cerrado.

### [x] T11 · Scheduler: reintento de Didit y purga de marcas
- **Archivos:** `application/reintentar-didit.service.ts`, `application/purgar-eliminadas.service.ts`, `cuenta.scheduler.ts` (al arrancar y a las 3:30 a. m. de Bogotá; `CUENTA_MARCA_DIAS`, por omisión 8, en `.env.example`), pruebas.
- **Verifica:** 200 y 404 confirman; 500 deja pendiente y suma intentos; a los **7 días** enciende `didit_requiere_atencion`; la purga usa los días configurados; un fallo no tumba el arranque; solo se registran conteos.
- **Cubre:** RF-41, RF-46 (RF-83), RNF-02.
- **Commit:** `feat(cuenta): reintento de borrado en Didit y purga de marcas de cuentas eliminadas`.
- **Hecha (2026-10-06).** `CUENTA_MARCA_DIAS` (8 por omisión) en `.env.example`.

### [x] T12 · Compilar, reiniciar y comparar con la línea base (**compilado y verificado; el contenedor no existe: ver nota**)
- **Qué:** `npm run build` en `backend/`, `docker restart lavacarti-backend` y **te lo aviso**; `npx vitest run`, `npm run test:e2e`, `npm run lint`, `npx tsc --noEmit`.
- **Verifica:** nada peor que la línea base de T02 (lint con 3 advertencias; e2e con 1 fallo previo, el 429 del registro número 11); el contenedor arranca; `GET /legal` responde.
- **Cubre:** RNF-09.
- **Commit:** `chore(HU33): bloque B del backend verificado` (anota cifras en `tasks.md`). **Push.**
- **Hecha (2026-10-06, tras T04).** `npm run build` compila. **El contenedor `lavacarti-backend` NO existe** (`docker restart` responde «No such container»; no hay contenedores en ninguno de los dos contextos de Docker y nada escucha en 3000), así que no hubo nada que reiniciar. Se comprobó el arranque con **el mismo build** como proceso local en el puerto **3100** (sin tocar el 3000), contra la base real ya con la migración 1: arranca; `GET /legal` → **200**; `DELETE /cuenta` sin sesión → **401**; `GET /me` sin sesión → **401**; al arrancar, el reintento de Didit leyó `solicitudes_eliminacion` (0 solicitudes), la purga ejecutó `purgar_cuentas_eliminadas` (0) y la retención de la HU32 corrió (0). Eso confirma que las funciones y tablas de la migración 1 son accesibles para el backend. El proceso de prueba se detuvo (3100 libre). **No se creó ninguna cuenta ni se escribió nada a propósito.** Cifras: `tsc` sin errores; unitarias **634** pasan (41 archivos); e2e **283 de 284** (el único fallo es el previo del registro número 11); lint **3 advertencias**.
- **Medido (2026-10-06):** unitarias **634** pasan (41 archivos; antes 560); e2e **280 de 281** (el único fallo es el previo, «429 en el registro número 11»; antes 257 de 258); lint **3 advertencias** (las de siempre; las 5 nuevas que salieron se corrigieron); `tsc` sin errores; `npm run build` compila. **(Resuelto el 2026-10-06, tras T04; ver «Hecha» más abajo.) Antes estaba pendiente `docker restart lavacarti-backend`**: por instrucción de Sofía no se reinicia hasta que T04 (migración 1) esté hecha; con el contenedor reiniciado antes, el guard leería `estado_cuenta` y, al no existir la tabla, **todas las rutas autenticadas responderían 503**.

---

## Bloque C — App, entrega 1

### [x] T13 · Dominio, API y hook de eliminación
- **Archivos:** `frontend/src/features/cuenta/domain/cuenta.ts` (`PALABRA_CONFIRMACION = 'ELIMINAR'`, `confirmacionValida`, textos «qué se borra / qué se conserva» y los mensajes por `code`), `infrastructure/cuentaApi.ts`, `application/useEliminarCuenta.ts`, pruebas.
- **Verifica:** `confirmacionValida` con mayúsculas, minúsculas y espacios; doble toque = una llamada (referencia); cada `code`; sin red; reintento; ningún texto con `NaN` o `undefined`.
- **Cubre:** RF-03, RF-04, RF-16, RF-34.
- **Commit:** `feat(app): dominio y hook para eliminar la cuenta`.
- **Hecha (2026-10-06).** El repo no tiene librería para probar hooks, así que la lógica (una sola llamada a la vez, doble toque, reintento, clasificación por `code`) vive en `application/eliminarCuenta.ts` sin React y se prueba directamente; `useEliminarCuenta` es solo el envoltorio con el estado de la pantalla. 36 pruebas nuevas (dominio y ejecutor).

### [x] T14 · Estados, pantallas y enlaces
- **Archivos:** `features/auth/domain/tipos.ts` y `estado.ts` (`estadoCuenta`; estados `cuentaDesactivada` y `eliminacionPendiente` antes de `sinRol`), `features/auth/application/AuthContext.tsx` (`cuentaEliminada()` sin llamar a `/auth/logout`), `app/_layout.tsx` (protecciones), `app/cuenta/eliminar.tsx`, `app/cuenta/eliminacion-pendiente.tsx`, `features/cuenta/presentation/EnlaceCuenta.tsx`, **un componente insertado** en `perfil.tsx`, `completar-registro.tsx`, `aceptar-politicas.tsx` y `verifica-identidad.tsx` (no en `Home` ni `FondoLavado`).
- **Verifica:** `estadoDe` respeta el orden; el botón sigue deshabilitado hasta escribir `ELIMINAR`; la pantalla avisa **que las PQRS abiertas no podrán responderse**; sin opción para el administrador; pruebas de contrato de fuente (`tipografia`, `FondoLavado`, safe area, sin mostrar el rol); al terminar, aviso «Tu cuenta fue eliminada» y, si `diditPendiente`, la frase de que ese paso puede tardar.
- **Cubre:** RF-01, RF-02, RF-05, RF-06, RF-16, RF-53, RNF-05, RNF-06.
- **Commit:** `feat(app): pantallas y enlaces para eliminar la cuenta`.
- **Hecha (2026-10-06), con tres diferencias respecto al texto de la tarea:** (1) el estado `cuentaDesactivada` **no se agrega todavía**: sin su pantalla (T27) una cuenta desactivada quedaría atrapada; `estadoDe` solo resuelve `eliminando`, y `desactivada` sigue el flujo de siempre hasta la entrega 2; (2) `eliminacion-pendiente` es una pantalla **de la raíz** (`app/eliminacion-pendiente.tsx`, como `verifica-identidad`) y no de `app/cuenta/`, para que la primera pantalla permitida de ese estado sea la suya; (3) el enlace «Eliminar mi cuenta» va **debajo** de «Cerrar sesión» (enlace de una línea, 44 dp), no encima, para no dejarlo junto al botón principal. `EnlaceEliminarCuenta` se inserta en `perfil.tsx` (los dos modos), `completar-registro`, `aceptar-politicas` y `verifica-identidad`; no se tocó `Home` ni `FondoLavado`. Pruebas de contrato de fuente para las pantallas, los enlaces, el orden de la navegación y el cierre de sesión (`cuentaEliminada` no llama a `/auth/logout`).

### [x] T15 · Verificar la app contra la línea base
- **Qué:** `npx tsc --noEmit`, `npx vitest run`, `npx expo lint`, `npx expo export --platform android`.
- **Verifica:** lint de la app **no peor** que 3 errores y 7 advertencias; todo verde; sin llaves.
- **Cubre:** RNF-06, RNF-09.
- **Commit:** `chore(HU33): bloque C de la app verificado`. **Push.**
- **Medido (2026-10-06):** `tsc` sin errores; **390 pruebas** pasan (30 archivos; antes 335 en 27); `expo lint` **3 errores y 7 advertencias** (los de siempre, sin nuevos); `expo export --platform android` genera el bundle sin errores.

---

## Bloque D — Migración 2 y migración 3

### [x] T16 · Migración 2 y su reversa, como archivos
- **Archivos:** `sql/pendientes/20261006000100_hu33_b_quitar_fk_auth.sql` (7 columnas; imprime las FK extra si las hay) y `sql/pendientes/2-reversa-fk-auth.sql` (`not valid`); **se copia a `supabase/migrations/` solo en T17**, más `sql/verificar-2-solo-lectura.sql` (`fk_que_bloquean_auth()` vacío; ninguna FK de `public` a `public` cambió).
- **Verifica:** contra `fk_hacia_auth_users` de T01 (nombres y reglas); **no** se toca ninguna FK entre tablas de `public`; `aceptaciones_politica` no está.
- **Hecha (2026-10-06).** Revisada contra el resultado de T01/03 y `verificar-1` (`fk_que_bloquean_auth_hoy` = las 7 columnas esperadas): el archivo quita exactamente esas 7 y ninguna más. Sigue en `sql/pendientes/`. **Agregado:** `sql/pendientes/1-capturar-fk-antes-solo-lectura.sql` (solo lectura): el SQL Editor no siempre muestra los `RAISE NOTICE`, así que el nombre y la regla de cada FK **se capturan antes** para poder deshacer con exactitud.
- **Cubre:** RF-26, RNF-07.
- **Commit:** `feat(db): migración 2 de la HU33, quitar claves foráneas hacia auth.users`.

### [x] T17 · 👤 PUERTA · Aviso al equipo y ejecución de la migración 2
- **Qué:** dejo el **texto del aviso** listo para el equipo (afecta a quien use la base: ya no se borra en cascada al borrar un usuario de Auth desde el panel; las filas de `clientes`/`conductores` quedan con UUID huérfano). Sofía avisa **antes**; **yo copio la migración 2 de `sql/pendientes/` a `supabase/migrations/`** (commit aparte) y ella la ejecuta y pega `verificar-2`.
- **Captura previa hecha (2026-10-06, por Sofía):** guardada en `sql/pendientes/fk-antes.json` y `sql/pendientes/verificar-2-antes.json`. **Comprobado con un script:** los nombres, columnas y reglas de las 7 FK coinciden exactamente con lo que recrea `sql/pendientes/2-reversa-fk-auth.sql` (`clientes_user_id_fkey` y `conductores_user_id_fkey` con `ON DELETE CASCADE`; las otras cinco `NO ACTION`; todas con el nombre por omisión), así que **la reversa no necesita cambios**. Línea base de `verificar-2` antes de la migración: `fk_que_bloquean_auth` = las 7 columnas; 12 FK hacia `auth.users` (incluye `aceptaciones_politica`, `administradores` —CASCADE, no interviene—, los dos `revisado_por` y `verificaciones_rostro.user_id` —CASCADE, sus filas ya las borra `anonimizar_cuenta`—); **20 FK entre tablas de `public`** que deben quedar idénticas después. Nada en esa lista contradice el diseño (`pagos`, `servicios` y `ubicaciones_conductor` apuntan a `servicios`/`conductores` sin cascada, y `anonimizar_cuenta` solo borra de `ubicaciones_conductor` por `servicio_id` y `conductor_id`, antes de conservar la fila de `conductores`).
- **Hecha (2026-10-06, por Sofía): migración 2 ejecutada y verificada con `verificar-2-solo-lectura.sql`.** (1) `fk_que_bloquean_auth` = **`[]`**; (2) `fk_hacia_auth_users` quedó en **5** filas, las esperadas: `aceptaciones_politica.user_id` (CASCADE), `administradores.user_id` (CASCADE), `verificaciones_conductor.revisado_por` y `verificaciones_rostro.revisado_por` (NO ACTION, de administradores) y `verificaciones_rostro.user_id` (CASCADE); las 7 columnas de la HU33 ya no tienen FK; (3) `fk_entre_tablas_public` **idéntica a la línea base: 20 de 20**, comparadas una por una (nombre y definición). Con esto `iniciar_eliminacion` deja de responder `ESQUEMA_NO_LISTO`: **`DELETE /cuenta` ya elimina de verdad.** Hasta que corra `test:hu33` (T22), **no la uses con una cuenta real**.
- **Preparada (2026-10-06):** el texto del aviso está en [aviso-migracion-2.md](aviso-migracion-2.md). Orden: (1) Sofía envía el aviso; (2) corre `sql/pendientes/1-capturar-fk-antes-solo-lectura.sql` y `verificar-2-solo-lectura.sql` (**antes**) y guarda los resultados; (3) yo copio la migración 2 a `supabase/migrations/` en un commit aparte; (4) Sofía la ejecuta; (5) corre `verificar-2` (**después**): `fk_que_bloquean_auth` debe quedar `[]` y `fk_entre_tablas_public` idéntica. **Revisión de código que dependía del borrado en cascada:** no hay nada que cambiar antes de T17 (ver el resumen de la sesión: scripts HU05, HU06 y `test:hu28` limpian por id; `test:rls` HU32/HU28 solo usan `aceptaciones_politica`, que la migración 2 no toca; el deshacer-registro no deja perfiles; los e2e usan fakes). Sí hay una tarea previa a **T19**: T18b.
- **Verifica:** `fk_que_bloquean_auth()` devuelve `{}`; `GET /cuenta` en el backend ya no responde 503 `ELIMINACION_NO_DISPONIBLE`.
- **Cubre:** RF-26.
- **Commit:** `docs(HU33): migración 2 ejecutada y verificada`.

### [ ] T18 · Migración 3 y su reversa, como archivos (aparte)
- **Archivos:** `sql/pendientes/20261006000200_hu33_c_quitar_fk_aceptaciones.sql` y `sql/pendientes/3-reversa-fk-aceptaciones.sql`; **se copia a `supabase/migrations/` solo en T19**.
- **Verifica:** solo toca la FK de `aceptaciones_politica.user_id`.
- **Cubre:** RF-27.
- **Commit:** `feat(db): migración 3 de la HU33, conservar la evidencia de aceptación (pendiente de legal)`.

### [ ] T18b · Antes de T19: scripts de prueba que dependen del borrado en cascada de `aceptaciones_politica`
- **Por qué:** con la migración 3 (opción B) la FK de `aceptaciones_politica.user_id` se quita y **borrar el usuario ya no borra sus aceptaciones**. Los tres scripts que solo crean cuentas con aceptaciones dejarían filas: `probar-rls-hu32.mjs` (línea 90), `probar-rls-hu28.mjs` (línea 111) y `probar-flujo-hu28.mjs` (línea 96), y además **su propio conteo de «limpieza en 0» fallaría** (cuentan `aceptaciones_politica` de esos ids después de borrar los usuarios).
- **Cambio mínimo:** en cada `finally`, **antes** de `auth.admin.deleteUser`, borrar con la llave de servicio `aceptaciones_politica` donde `user_id in (ids que creó el script)`. Solo por los ids creados en la corrida, nunca por correo.
- **Verifica:** `node --check` y revisión; la corrida real de `test:rls` / `test:hu28` solo con tu confirmación, y después de la migración 3.
- **Commit:** `test(legal): los scripts de prueba borran sus aceptaciones por id antes de borrar la cuenta`.
- **No hace falta para T17** (la migración 2 no toca `aceptaciones_politica`).

### [ ] T19 · 👤 PUERTA condicionada · Ejecutar la migración 3 (cuando legal decida)
- **Qué:** **no bloquea la entrega 1.** Mientras legal no decida, la evidencia se borra en cascada con el usuario (opción A), y `README` lo deja dicho. Si legal elige la opción B, **copio la 3 a `supabase/migrations/`** (commit aparte), Sofía la ejecuta y verifico con una consulta de solo lectura.
- **Cubre:** RF-27.

---

## Bloque E — `test:hu33` y pruebas manuales (entrega 1)

### [x] T20 · Script `test:hu33`: infraestructura, regla RNF-04 y escenarios de la entrega 1
- **Archivos:** `backend/scripts/probar-flujo-hu33.mjs`, `backend/scripts/hu33-seguridad.mjs` (la función `cuentaDePrueba` y el barrido), `package.json` (`"test:hu33"`), prueba unitaria de `cuentaDePrueba`.
- **Regla RNF-04 (de §8.3 del diseño):** el script **solo** conoce las cuentas que él crea (correo `hu33-<corrida>-<n>@example.com`, `app_metadata.hu33_prueba = <corrida>`); no recibe correos, ids ni tokens de fuera; **todo** borrado y toda llamada a `DELETE /cuenta` pasan por `cuentaDePrueba(id)`, que exige id creado en la corrida + prefijo + marca y, si falla, **aborta la corrida entera**; barrido de restos solo por prefijo **y** marca; limpieza en `finally` y con SIGINT/SIGTERM; «limpieza en 0».
- **Escenarios:** S1, S2 (tres bloqueos; la PQRS abierta no bloquea), S3, S4 (el conductor anonimizado queda con `estado_disponibilidad = 'inactivo'`), S5, S6 (re-registro y Google crea cuenta nueva con otro UUID), S7, **S7b** (bloqueo tardío: `eliminando` + servicio `solicitado` creado en la base → 409, la cuenta vuelve a `activa`, solicitud `rechazada`, nada anonimizado), S8 (triggers reales), S11, S12, S13. Siembra filas temporales en **todas** las tablas (cliente, conductor, vehículos, servicios, historial, mensajes, evidencias, inspecciones, PQRS, pagos, GPS, verificaciones, licencia, aceptaciones) y rastrea sus ids para limpiarlas.
- **Verifica (sin tocar la base):** `node --check`; la prueba unitaria de `cuentaDePrueba` rechaza un id no creado, un correo sin prefijo, una cuenta sin marca y una marca de otra corrida; el script **aborta sin escribir** si el backend no responde o si `fk_que_bloquean_auth()` no está vacío.
- **Cubre:** RNF-04, CA-02 a CA-12, CA-15 a CA-17.
- **Commit:** `test(cuenta): script de punta a punta de la eliminación de cuenta (test:hu33)`.
- **Hecha (2026-10-06): escrita y verificada SIN correrla contra la base** (correrla es T22, con tu confirmación). Archivos: `backend/scripts/probar-flujo-hu33.mjs`, `hu33-seguridad.mjs` (+ `.d.mts` y `hu33-seguridad.spec.ts`), `package.json` (`npm run test:hu33`). **Verificado:** `node --check`; **33 pruebas** de la guardia y de un contrato de fuente que fija la regla RNF-04 (solo 2 lugares borran usuarios de Auth —la cuenta de la corrida y el resto propio—, solo 1 lugar hace `DELETE`, ningún argumento ni variable de entorno aparte de las 4 conocidas, ninguna búsqueda por correo, confirmación `SI`); y se probó que **sin terminal interactiva no hace nada**, que rechaza cualquier argumento ajeno y que `--didit-simulado` exige `HU33_API_URL`.
- **Cubre:** S1 (cliente completo: perfil, servicios, vehículos con y sin servicios, mensajes de las dos partes, evidencias, inspección, PQRS cerrada y abierta, pago, GPS, verificación facial y aceptaciones), **S8** (el conteo de historial se toma después de sembrar y no cambia), S5, S6 (re-registro con el mismo correo, cédula, teléfono y placa; volver a entrar con Google queda como prueba manual), S2 (tres bloqueos, la PQRS abierta no bloquea), S3 (sin perfil y sin rol), S4 (conductor: licencia, categorías, verificaciones, GPS, `inactivo`, y el pago pendiente del cliente no lo bloquea), S7, **S7b**, S12 (RLS, funciones solo para `service_role`, y lectura del administrador si se puede sembrar). Las etiquetas de enum son las reales (consulta `enums_hu33`).
- **Cómo correrla (T22):** backend de prueba en el 3100 con `CUENTA_ELIMINAR_LIMITE=100` (el límite normal de 5 intentos por 15 min no alcanza) y, desde `backend/`, `HU33_API_URL=http://localhost:3100 npm run test:hu33`. Hay que escribir `SI`.
- **Cambio de código que trajo:** el límite de intentos de `DELETE /cuenta` ahora se lee de `CUENTA_ELIMINAR_LIMITE` (5 por omisión; solo se sube en un backend de prueba). Commit aparte.
- **Límites que quedan dichos:** (1) la eliminación **no borra archivos de Storage** y el bucket `identidad` está vacío, así que no hay nada que verificar ahí (el script lo anota); (2) las **solicitudes de eliminación completadas no se pueden atribuir a una cuenta de prueba** (pierden el UUID), así que **no se borran** y se informan (unas 13 por corrida, sin datos personales); (3) la lectura del administrador depende de que `administradores` acepte una fila con `user_id` y `rol`; si no, esa comprobación queda **saltada** (y una saltada no cuenta como aprobada).
- ⚠ **Riesgo:** si sembrar un estado intermedio falla por el trigger `servicios_historial`, lo **reporto**; no desactivo ningún trigger.

### [x] T21 · `test:hu33 -- --didit-simulado`
- **Qué:** servidor Didit falso local (200, 404, 500 configurables) que el script levanta; exige `HU33_API_URL` explícito de un backend iniciado con `DIDIT_API_URL` apuntando a él (puerto 3100).
- **Verifica:** 500 → eliminación **no bloqueada**, solicitud `completada` con `didit_pendiente = true`, la app recibe `diditPendiente: true`; al volver 200, el reintento deja `didit_pendiente = false`.
- **Cubre:** RF-45, RF-46 (CA-13).
- **Commit:** `test(cuenta): modo con Didit simulado para el borrado pendiente`.
- **Hecha (2026-10-06), dentro del mismo archivo** (`--didit-simulado`: levanta un Didit falso en el puerto 4010 y corre **solo** S11). Un **canario** comprueba que el backend usa el Didit falso antes de tocar nada más (si no, aborta; a lo sumo un id canario habría llegado al Didit real, que responde 404). Verifica: 200 y 404 → `diditPendiente=false` y sesiones confirmadas; **500 → la eliminación NO se bloquea (200)**, `diditPendiente=true`, la solicitud queda completada con la sesión pendiente, intentos y último error, y sin datos personales. **El reintento programado solo corre al arrancar el backend y a las 3:30 a. m.**, así que esa parte pide **reiniciar el backend de prueba a mano** y pulsar Enter; sin terminal interactiva queda **saltada**. Backend de prueba: `DIDIT_API_URL=http://localhost:4010 CUENTA_ELIMINAR_LIMITE=100`.

### [x] T22 · 👤 PUERTA · Correr `test:hu33` (entrega 1)
- **Qué:** requiere migraciones 1 y 2 ejecutadas y el backend de prueba en el puerto 3100. **Con tu confirmación explícita** corro `npm run test:hu33` y luego `-- --didit-simulado`. Escribe cuentas temporales y filas en la base compartida y las borra; **nunca** una cuenta real.
- **Verifica:** todo PASS, limpieza en 0 y **sin rastro** de las cuentas temporales; si algo falla, lo muestro tal cual y corrijo (no marco como hecho).
- **Cubre:** CA-02 a CA-13, CA-15 a CA-17.
- **Commit:** `docs(HU33): resultado de test:hu33 de la entrega 1`.
- **Hecha (2026-10-06), con la confirmación escrita de Sofía** («corre t22»; el script se lanzó con `--confirmo` porque desde aquí no hay terminal interactiva para teclear `SI`). Backend de prueba en el puerto **3100** con `CUENTA_ELIMINAR_LIMITE=100`; el 3000 de Sofía no se tocó. Solo cuentas temporales creadas por el propio script.
  - **Modo por defecto: 75 de 75, 0 saltadas, limpieza en 0** (sin servicios, vehículos, clientes, conductores, marcas, aceptaciones, administradores ni cuentas de Auth). Cubre S1, S8, S5, S6, S2, S3, S4, S7, S7b y S12 (incluida la lectura del administrador por RLS).
  - **Modo `--didit-simulado`: 8 de 8 y 1 saltada** (el reintento programado, que pide reiniciar el backend). **Ese reintento se comprobó a mano:** con un Didit que responde 200 y el backend reiniciado, el arranque lo ejecutó («1 solicitudes, 1 sesiones confirmadas, 0 con error») y la solicitud quedó `didit_pendiente = false`, sin sesiones pendientes, `didit_confirmado_at` puesto y sin pedir atención: **no quedó ningún pendiente de Didit de la prueba**.
  - **Tres hallazgos de la primera corrida (72 de 73 + 1 saltada), ya resueltos:** (1) **S7b falló por un error de la prueba, no del producto:** la cuenta de prueba no tenía las políticas aceptadas, así que `/me` respondió el 403 de re-aceptación; la prueba ahora las acepta. (2) **S7 mostró una carrera real:** de dos eliminaciones simultáneas, la que llegaba tarde respondió **500** porque `anonimizar_cuenta` la encontró ya terminada (`ANONIMIZAR_SIN_INICIAR`). Es un incumplimiento de RF-33 (repetir no debe fallar por pasos ya hechos), aunque el estado final era correcto. **Corregido:** el repositorio entrega un error tipado y el caso de uso vuelve a evaluar **una vez** desde el principio (eliminada → 401, bloqueo → 409, o continúa); si la carrera se repitiera dos veces seguidas, el 500 reintentable. 5 pruebas unitarias nuevas; tras el arreglo, S7 respondió 200 y 200. (3) **S12 (administrador) estaba saltada:** `administradores` exige más columnas que `user_id` y `rol`; la prueba ahora las va completando por el mensaje de error, y la lectura por RLS pasó (5 filas).
  - **Residuo que queda por diseño:** **27 solicitudes de eliminación sin datos personales (12 de la primera corrida, 12 de la segunda y 3 de la simulada)** en `solicitudes_eliminacion`; no se borran porque no se pueden atribuir con certeza a las cuentas de prueba (borrarlas podría borrar una solicitud real).
  - **Cambios de código que trajo T22** (commits aparte): la carrera de S7, y la bandera `--confirmo` del script (confirmación dada por escrito cuando no hay terminal interactiva; sin ella y sin terminal, el script no hace nada).

### [ ] T23 · 👤 PUERTA · Pruebas manuales en Expo Go (entrega 1)
- **Qué:** con una **cuenta desechable** que crea y confirma Sofía (nunca una real): la lista de §8.4 del diseño, parte de la entrega 1 (aviso sin desbordes, `ELIMINAR` con espacios y minúsculas, bloqueos con cada mensaje, doble toque, modo avión y «Reintentar», eliminación y aviso, no se puede volver a iniciar sesión, re-registro, Google crea cuenta nueva, enlace en las tres pantallas previas al perfil, iPhone y Android, ~320 dp).
- **Cubre:** RNF-05, RNF-06, CA-01, CA-09 a CA-11.
- **Commit:** `docs(HU33): pruebas manuales de la entrega 1`.

- **Cambio tras probar con una cuenta real (2026-10-06, Sofía):** El enlace «Eliminar mi cuenta» **solo aparece con el perfil creado** (en «Mi perfil»). Decisión de Sofía (2026-10-06) después de probarlo en el celular: en las pantallas previas (elegir conductor o cliente, políticas, verificar identidad) distraía y se repetía en cada paso. **Consecuencia:** una cuenta sin perfil no tiene ruta para eliminarse dentro de la app (el endpoint sí la admite, RF-06); se cubrirá con el enlace web (entrega 3). **Riesgo sin verificar:** Google Play suele exigir que quien crea la cuenta en la app pueda borrarla desde la app. (Quitado de `completar-registro`, `aceptar-politicas`, `verifica-identidad` y del modo «Completa tu perfil» de `perfil.tsx`; la ruta `cuenta` solo con `conSesion`; pruebas de contrato actualizadas.) **Verificado por Sofía:** eliminó una cuenta de **conductor** desde la app y comprobó en la base que no queda información del conductor.
- **Avance parcial (2026-10-06, Sofía, iPhone, antes de la migración 2):** probado el humo con el guard nuevo (login, inicio, perfil, servicios), el enlace «Eliminar mi cuenta» (perfil y pantallas de cuenta nueva; sin enlace para el administrador), la pantalla de eliminación (textos, botón apagado hasta escribir ELIMINAR), el aviso «La eliminación de cuentas aún no está disponible» (503 sin borrar nada) y el modo avión con «Reintentar». **Resultado: todo funciona como se esperaba.** **Queda para después de T17 y T22:** bloqueos con cada mensaje, eliminación exitosa con aviso, volver a registrarse con el mismo correo y cédula, entrar con Google tras eliminar, «Tu eliminación quedó a medias», Android y ~320 dp.

### [ ] T24 · 👤 PUERTA de cierre de la entrega 1
- **Qué:** repaso del estado (código, base, pruebas, pendientes de legal) y **tu decisión de seguir con la entrega 2**. No empiezo el bloque F sin ella.
- **Commit:** `docs(HU33): cierre de la entrega 1`. **Push.**

---

## Bloque F — Entrega 2: revocación, desactivación y reactivación

### [x] T25 · Backend: revocar, reaceptar y reactivar
- **Archivos:** `application/revocar-biometria.use-case.ts`, `reaceptar-biometria.use-case.ts`, `reactivar-cuenta.use-case.ts`, rutas en `cuenta.controller.ts` (`POST /cuenta/biometria/revocar`, `/cuenta/biometria/reaceptar`, `POST /cuenta/reactivar`), decorador `@ExigeReaceptacionBiometrica()` y `@PermiteCuenta('desactivada')` en `aceptaciones.controller.ts`, `didit.controller.ts` (solo `session` y `verify-status`; **no** `/didit/licencia/*`), y el borrado en Didit de la revocación con la misma garantía de reintento; pruebas unitarias y e2e.
- **Verifica:** revocar con el criterio de RF-10 a RF-12; desactivada → `CUENTA_DESACTIVADA` en `POST /servicios` y en el resto; matriz de rutas permitidas (la de §4.2 del diseño); `REACEPTACION_BIOMETRICA_PENDIENTE`; `reactivar` falla sin verificación posterior y con `409 VERSION_NO_VIGENTE` correcto; **`aceptaciones_politica` no se modifica**.
- **Cubre:** RF-70 a RF-76, RF-72, RF-74.
- **Commit:** `feat(cuenta): revocar la autorización biométrica, desactivar y reactivar la cuenta`.
- **Hecha (2026-10-06).** Rutas `POST /cuenta/biometria/revocar`, `/cuenta/biometria/reaceptar` y `/cuenta/reactivar` (cliente y conductor; el administrador recibe 403). El borrado en Didit de la eliminación se **extrajo** a `borrar-sesiones-didit.ts` y lo comparten ambas (sin cambiar su comportamiento). `@PermiteCuenta('desactivada')` en `aceptaciones` y en `/didit/session` y `/didit/verify-status` (este último con `@ExigeReaceptacionBiometrica`); `/didit/licencia/*` y todo lo demás responden 403 `CUENTA_DESACTIVADA`. **Reaceptar** reutiliza `AceptacionesService.aceptar` (asegura la aceptación vigente y da el 409 `VERSION_NO_VIGENTE`) y registra fecha y versión con `registrar_reaceptacion`; **no se toca `aceptaciones_politica`**. Código nuevo: 409 `REACTIVACION_INCOMPLETA`. 28 pruebas unitarias nuevas y 19 e2e (matriz de rutas, reaceptación posterior a la revocación, aceptación anterior que no cuenta, DELETE desde la cuenta desactivada).

### [x] T26 · Compilar, reiniciar y verificar el backend de la entrega 2
- **Qué:** `npm run build`, `docker restart lavacarti-backend` (y aviso), `npx vitest run`, `npm run test:e2e`, `npm run lint`.
- **Verifica:** nada peor que la línea base.
- **Commit:** `chore(HU33): backend de la entrega 2 verificado`.
- **Medido (2026-10-06):** `tsc` sin errores; unitarias **691** pasan (45 archivos); e2e **302 de 303** (solo falla el previo del registro número 11); lint **3 advertencias**; `npm run build` compila. **No se reinició ningún backend** (el de Sofía, en el 3000, sigue con el código anterior hasta que lo reinicie).

### [x] T27 · App: revocar, cuenta desactivada y reactivar
- **Archivos:** `features/cuenta/application/useRevocarBiometria.ts`, `useReactivarCuenta.ts`, `app/cuenta/revocar.tsx`, `app/cuenta/desactivada.tsx` (casilla con el texto vigente → `reaceptar` → `BotonVerificacionDidit` → `reactivar` → `refrescarUsuario`; «Eliminar mi cuenta»), botón «Revocar autorización biométrica» en `EnlaceCuenta`; pruebas; `tsc`, `vitest`, `expo lint`, `expo export --platform android`.
- **Verifica:** `estadoCuenta = desactivada` lleva a la pantalla nueva y no a «Verifica tu identidad»; sin desbordes ni `NaN`; lint de la app no peor que la línea base.
- **Cubre:** RF-70 a RF-75, RNF-06.
- **Commit:** `feat(app): revocar la autorización biométrica y reactivar la cuenta`. **Push.**
- **Hecha (2026-10-06), con una diferencia:** la pantalla de cuenta desactivada es `app/cuenta-desactivada.tsx` (en la **raíz**, como `eliminacion-pendiente` y `verifica-identidad`), no `app/cuenta/desactivada.tsx`, para que sea la primera pantalla permitida de su estado. Estado nuevo `cuentaDesactivada` (antes de «sin verificar»: al revocar, la identidad queda sin verificar y no debe mandarla a verificar sin autorizar de nuevo). «Mi perfil» muestra «Revocar autorización biométrica» (solo con la identidad verificada y nunca al administrador) junto a «Eliminar mi cuenta». La pantalla de revocar pide un toque extra (`Alert`) y, al terminar, renueva la sesión: la app pasa sola a «Tu cuenta está desactivada». Ahí: casilla sin marcar, autorizar de nuevo con la versión del documento que se mostró, verificar con Didit, reactivar; además «Eliminar mi cuenta» y «Cerrar sesión». **Medido:** `tsc` sin errores; **412 pruebas** pasan (31 archivos; antes 390); `expo lint` **3 errores y 7 advertencias** (los de siempre); `expo export --platform android` genera el bundle.

### [x] T28 · 👤 PUERTA · Ampliar y correr `test:hu33` (entrega 2)
- **Qué:** agrego S9 (revocar → desactivada → reaceptar → verificar → reactivar; `reactivar` falla sin verificación posterior; evidencia en `estado_cuenta` y en las solicitudes) y S10 (una desactivada elimina) y corro **con tu confirmación**.
- **Cubre:** CA-14.
- **Commit:** `test(cuenta): escenarios de revocación y reactivación en test:hu33`.
- **CORRIDOS (2026-10-06) con la confirmación escrita de Sofía («si, hazlo»): 107 de 107, 0 saltadas, limpieza en 0** (backend de prueba en el 3100 con `CUENTA_ELIMINAR_LIMITE=100`, lanzado con `--confirmo`; el 3000 no se tocó; el proceso de prueba se detuvo). Pasaron S9 y S10 completos, junto con todos los escenarios anteriores (S1 a S8, S12) en la misma corrida. Las solicitudes de revocación y reactivación de las cuentas de prueba se limpian por su UUID; quedan solo las solicitudes de eliminación sin datos personales (14 contadas en esta corrida; en total hay unas 41 de las cuatro corridas de prueba).
- **Escritos (2026-10-06), antes de correrlos (la corrida necesita tu confirmación escrita, como la de T22):** **S9** (revocar → cuenta desactivada → qué se permite y qué no → reaceptar con una versión vieja y con la vigente → reactivar sin y con verificación posterior → una verificación anterior a la nueva aceptación no cuenta → los bloqueos de la revocación y que la PQRS abierta no bloquea → repetir la revocación) y **S10** (una cuenta desactivada se elimina y sus solicitudes de revocación pierden el UUID). `aceptaciones_politica` no se modifica (se comprueba el conteo). La verificación de identidad real con Didit no se puede automatizar: el script hace, con la llave de servicio y sobre su propia cuenta de prueba, lo que haría `/didit/verify-status`. Pruebas de contrato del script: 33 pasan; sin terminal y sin `--confirmo` no hace nada.

### [ ] T29 · 👤 PUERTA · Pruebas manuales de la entrega 2
- **Qué:** con la cuenta desechable: revocar → pantalla «desactivada» → reaceptar y verificar con Didit → vuelve la app; eliminar desde la pantalla de desactivada; interrupción a medias → «Terminar de eliminar».
- **Commit:** `docs(HU33): pruebas manuales de la entrega 2`.

---

## Bloque G — Cierre

### [x] T30 · README de la HU33
- **Contenido:** estado y alcance (entregas 1 y 2; **el enlace web, pendiente**: con Google desde el inicio, requiere desplegar el backend); qué se borra y qué se conserva y por qué; la nota para legal sobre la evidencia de aceptación (opción A/B y migración 3); lo que queda fuera (borrado real en Didit con reintento y límite DD-6, pagos y facturas, plazo de conservación del texto legal); cómo probar; **volver a entrar con Google crea una cuenta nueva**; el desfase entre `supabase/migrations/` y la base y la sugerencia de versionar el esquema; **hallazgos ajenos**: `es_admin()` sin `search_path` fijo y ejecutable por `anon`, `perfil.tsx` muestra el rol al cliente.
- **Decisiones y preguntas a dejar escritas:** (a) **el rastro GPS** (`ubicaciones_conductor`) de los servicios de un cliente que se elimina **se borra**: termina en la dirección del cliente; (b) **pregunta para legal/Credilondon:** `inspeccion_fotos` y `evidencias_lavado` se conservan y **pueden mostrar la placa** del vehículo.
- **Lista de avisos al equipo (obligatoria):** (1) **el conductor anonimizado queda `inactivo`** (el enum `estado_conductor` solo tiene `disponible`, `ocupado` e `inactivo`): la asignación de conductores ya debe excluir a los `inactivo` y conviene que además excluya cuentas que no estén `activa` en `estado_cuenta`; **un administrador no debe reactivar (poner `disponible`) a un conductor cuya cédula empiece por `E-`**; (2) `es_admin()` sin `search_path`; (3) **`deleteUser` ignora `user_not_found`**; (4) **`/me` y la sesión devuelven `estadoCuenta`**; (5) hay un guard nuevo (el segundo) que lee `estado_cuenta` en cada petición y falla cerrado; (6) migraciones 1 y 2 ejecutadas y qué hacen; (7) las FK hacia `auth.users` ya no existen en esas 7 columnas; (8) `CUENTA_MARCA_DIAS`; (9) `test:hu33` escribe en la base compartida; (10) hay que reconstruir y reiniciar el backend; **(11) `test/helpers.ts` (compartido) cambió: `crearApp` ahora sustituye por fakes el estado de cuenta (`EstadoCuentaRepository`), el repositorio de cuenta y los dos servicios del scheduler (reintento de Didit y purga); cualquier e2e nuevo que use `crearApp` los hereda, y sin ellos el guard que falla cerrado respondería 503**; **(12) una cuenta sin perfil (p. ej. quien entra con Google y aún no elige rol) no tiene cómo eliminarse dentro de la app**, solo con el enlace web de la entrega 3; **Google Play (verificado, ver abajo): el enlace web de la entrega 3 es obligatorio de todos modos, y un enlace dentro de la app que lleve a esa página es una alternativa aceptada a la ruta dentro de la app; conviene agregarlo, discreto, en las pantallas previas cuando exista la URL**. Verificado el 2026-10-06 en la ayuda oficial de Play Console («Understanding Google Play’s app account deletion requirements», https://support.google.com/googleplay/android-developer/answer/13327111): la política aplica si la app permite **crear una cuenta dentro de la app** (el inicio de sesión con Google lo es). Exige (1) una **ruta dentro de la app** «intuitiva y prominente (por ejemplo, en los ajustes de la cuenta)» **o, como alternativa expresa, un enlace dentro de la app que lleve al recurso web de eliminación**, y (2) siempre un **enlace web** funcional que mencione el nombre de la app o del desarrollador y desde el que se pueda pedir la eliminación sin reinstalar la app. La página **no dice** que la ruta deba estar disponible antes de completar el perfil. Se puede **conservar** algún dato por seguridad, fraude o cumplimiento normativo, pero hay que **informar claramente** esa retención (por ejemplo, en la política de privacidad) y responder las preguntas de eliminación de datos del formulario «Seguridad de los datos». Sin verificar: cómo lo aplican en la práctica los revisores a una cuenta sin perfil. **Lo que Google pide además y hay que cuidar:** informar en la política de privacidad qué se conserva tras eliminar (historial de servicios y pagos anonimizados, evidencias del servicio, evidencia de aceptación) — texto de legal, no se toca `legal/` —, y completar las preguntas de eliminación de datos del formulario «Seguridad de los datos».
- **Commit:** `docs(HU33): README de la eliminación de cuenta`.
- **Hecha (2026-10-06):** [README.md](README.md), con la lista final de avisos al equipo (11 puntos, incluidos los pedidos: conductor `inactivo`, `es_admin()` sin `search_path`, `deleteUser`, `/me` con `estadoCuenta` y el cambio de `test/helpers.ts`), la nota para legal, los límites, Google Play (verificado) y el texto sugerido para el PR.

### [x] T31 · Revisión final
- **Qué:** contra la definición de terminado: criterios de [requirements.md](requirements.md) uno por uno; `grep` de llaves, de cambios en `legal/` y de scripts que acepten cuentas por correo; revisión de logs (solo identificadores); baseline final del backend y de la app; `git diff --stat` contra `develop`; qué queda pendiente y de quién (legal/Credilondon, entrega 3).
- **Entrega:** lista de **lo que debes avisar al equipo** y la descripción sugerida del PR (no lo abro yo).
- **Commit:** `docs(HU33): revisión final y cierre`. **Push.**
- **Hecha (2026-10-06).** Contra `origin/develop`: **100 archivos, +8603 −19**; **`legal/` sin cambios**; **ninguna llave ni secreto** en lo añadido (búsqueda por patrones); **los registros del módulo `cuenta` solo llevan ids de solicitud, el paso y códigos cortos** (7 llamadas revisadas una por una; hay pruebas que espían el `Logger`); el script `test:hu33` no puede borrar una cuenta que no creó (33 pruebas de contrato) y **no hay ningún SQL ni script que acepte una cuenta por correo**. **Línea base final:** backend `tsc` limpio, **691** unitarias, e2e **302/303** (el único fallo es el previo), lint **3 advertencias**; app `tsc` limpio, **412** pruebas, lint **3 errores y 7 advertencias**, bundle de Android sin errores. **Lo que queda abierto y de quién:** T23, T24 y T29 (pruebas manuales y cierre, de Sofía); la entrega 3 (enlace web, requisito de Google Play); la migración 3 y las decisiones de legal y Credilondon (evidencia de aceptación, conservación, plazo, fotos con placa, pagos y facturas); reiniciar el backend del 3000.

---

## Trazabilidad requisito → tarea

| Requisitos | Tareas |
|---|---|
| RF-01 a RF-06 (app) | T13, T14, T23 |
| RF-10 a RF-16, RF-36 (bloqueos) | T03, T05, T09, T10, T20 |
| RF-20 a RF-28 (qué se borra) | T03, T20 |
| RF-30 a RF-35 (orden, fallos, idempotencia) | T03, T06, T09, T20 |
| RF-40 a RF-44 (sesión y guard) | T07, T08, T10, T20 |
| RF-50 a RF-54 (registro, roles) | T09, T10, T20 |
| RF-55 a RF-58 (solicitudes y plazo) | T03, T10, T30 |
| RF-70 a RF-76 (revocación) | T25, T27, T28, T29 |
| RF-80 a RF-83 (Didit) | T06, T09, T11, T21 |
| RF-60 a RF-62 (web) | **aplazado al siguiente sprint**: T32 a T37 en [entrega-3-enlace-web.md](entrega-3-enlace-web.md) |
| RNF-01 a RNF-11 | T03, T05 a T15, T20, T31 |

## Qué necesito de ti ahora

1. **Aprobar este `tasks.md`.**
2. 👤 Cuando lo apruebes: ejecutar la consulta de **T01** y pegarme `diagnostico_hu33_c`. Sin eso no avanzo a T02.
3. Confirmar si el bloque B puede empezar en paralelo con T01 (el código usa fakes, pero **no escribo las migraciones como archivo ni el script de prueba** hasta tener ese resultado).
