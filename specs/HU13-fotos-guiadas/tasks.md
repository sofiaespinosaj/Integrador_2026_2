# HU13 — Tareas (Fase 3)

Rama: `feature/HU13-fotos-guiadas`. Base: `requirements.md` y `design.md` aprobados. **No se escribe código hasta que apruebes este archivo.**

## Reglas de ejecución

- **Una tarea = un commit** (Conventional Commits, en español, con el pie de coautoría). Dentro de cada tarea: **pruebas primero (rojo) → código (verde) → commit**.
- **👤** = acción tuya (consultas de solo lectura, ejecutar migraciones, desplegar, fotos de calibración, celular, cuentas desechables).
- **🚧** = puerta de aprobación: escribe en la base o en Storage compartidos, cambia permisos, instala una dependencia o toca archivos de otras HU. Yo **no** la cruzo sin tu confirmación; antes te entrego el **aviso al equipo** redactado (design §13).
- **Yo no ejecuto** SQL, migraciones, `test:hu13`, `test:rls`, `test:hu28/33/09/29`, contenedores ni `npm run build`/`docker restart` sin tu orden. Sí corro tsc, vitest, lint y `expo export` locales (sin base).
- Nada se agrega a `.gitignore`, `.agents/` ni `skills-lock.json`. `legal/` no se toca. Los `.sql` van en LF y se validan con `pglast` (entorno temporal fuera del repo).
- **Línea base a no empeorar** (medida el 13-oct sobre `develop` 33b0b70): app tsc **0** · app vitest **964 ok / 3 fallan** (ajenas, `home/solicitar.fuente.test.ts`) · `expo lint` **9 errores / 17 advertencias** (ajenos) · `expo export` **OK**; backend tsc **0** · vitest **2029 ok** · oxlint **0 errores / 5 advertencias** · e2e **382 ok / 2 fallan** (ajenos: registro 429 y `lavaderoId`). Se re-mide al cerrar cada entrega.
- **`develop` actualizada (2026-10-14):** se trajo con `git merge origin/develop` (HU10: correo al cliente con el conductor asignado; agrega `mjml` y `@types/mjml`) y se instaló lo que su `package.json` declara. Línea base del backend con `develop`: tsc 0 · vitest 2287 ok · oxlint 0 errores / 5 advertencias · e2e 383 ok / 1 falla ajena (registro 429).
- **Línea base del backend con `develop` 70289b0 + HU13 hasta T29 (2026-10-14):** tsc **0** · vitest **2641 ok** (95 archivos) · oxlint **0 errores / 5 advertencias** · e2e **383 ok / 1 falla ajena** (registro número 11 con 429). El fallo de `lavaderoId` que existía en la medición anterior **ya lo arregló la HU10**.
- **Observación para el equipo, no de la HU13:** `npm audit` del backend reporta **6 vulnerabilidades preexistentes** (2 bajas, 1 moderada, 3 altas: `source-map-js`, `tmp`, `undici`, con `@nestjs/mau`, `external-editor` e `inquirer`), iguales antes y después de instalar `jpeg-js`; `jpeg-js` no aparece. Las 3 altas no son de esta HU y no se tocan aquí.
- Backend en Docker con `./backend/dist` montado: **no** hago `build` ni reinicio hasta que lo digas.
- **Mecanismo del límite de subidas por usuario (ajuste f):** clase `LimitadorSubidas` en memoria (ventana deslizante, `Map<userId, number[]>`, **20 subidas por 60 s por conductor**, reloj inyectable para la prueba, limpieza de claves vencidas en cada consulta) → **429 `DEMASIADAS_SUBIDAS`** con `Retry-After`. **Sin dependencias** (no usa Redis ni `@nestjs/throttler`, que es por IP). Límite conocido: se reinicia con el contenedor y no se comparte entre instancias (hoy hay una); queda en el README.

## Entrega 1 — Datos y backend

### Bloque 0 — Preparación

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T00 ✅** | Fases 0 a 2: diagnóstico, requisitos, diseño, consultas 00-02, migraciones A-D escritas, verificaciones, reversas y `prueba-ejecutable.sql`. | `specs/HU13-fotos-guiadas/**`, `supabase/migrations/20261013*` | pglast: 16 archivos y 22 cuerpos PL/pgSQL sin errores | — |
| **T01 ✅** | Arreglo **`crear_politicas`** del JSON de la consulta 02: recibido (7 sentencias). | — | — | RF-41 |
| **T02 ✅** | `C-reversa.sql` completada con las **7 sentencias pegadas sin modificar** (más un `drop policy if exists` por nombre antes de recrearlas), centinela en `false`. Commit `439fb30`. | `sql/pendientes/C-reversa.sql` | pglast sin errores; las 7 sentencias coinciden con la referencia en nombre, tabla, comando, permisiva y roles, y el texto pegado es idéntico byte a byte | RF-41 |
| **T03 ✅** | `consultas/03-es-conductor-de.sql` (solo lectura): definición, `SECURITY DEFINER`, `search_path`, `auth.uid()`, privilegios y md5 de `es_conductor_de` y `es_participante` (más `es_cliente_de` y `es_admin`), y las políticas de `SELECT` de `servicios` y `conductores`. **Obligatoria antes de P5.** | `consultas/03-es-conductor-de.sql` | pglast sin errores | RF-40 |
| **T04 ✅** | **Consulta 03 ejecutada (2026-10-14).** `es_conductor_de` es `SECURITY DEFINER`, `search_path = public`, md5 `be693843e478020def0aafbcade19996` y equivale a «conductor asignado»; **C ya usa esa función** en las dos políticas del conductor y su guardia comprueba el md5 y que siga siendo `SECURITY DEFINER` (`C-verificar` y design §4/§14 actualizados). Original: **Ejecutar la 03 antes de P5** y pasarme el JSON. Si `es_conductor_de` es `SECURITY DEFINER` y equivale a «conductor asignado al servicio», **propongo** cambiar las dos políticas del conductor de C para usarla (en vez del JOIN, que depende del RLS de `servicios` y `conductores`), con el md5 de la función en la guarda de C, y **ajusto `C-verificar.sql`**; si no, el JOIN se queda y se documenta. Ese cambio se te muestra **antes** de P5. | `20261013000200_*.sql`, `C-verificar.sql` (solo si aplica) | revisión tuya | RF-40 |

### Bloque 0b — Base de datos y Storage, primera ronda (🚧 las ejecutas tú, **antes de escribir el backend**)

Motivo del orden: la cascada (T14 de la prueba ejecutable) es el mayor riesgo y el backend se escribe sobre las funciones `hu13_*` y los códigos `H1301`-`H1303`; si hubiera que rediseñar B, es mejor saberlo antes de escribir código. **Hecho:** resultados en `resultado-migraciones.md`. Los avisos redactados están en `avisos-equipo.md`.

| ID | Tarea | Aviso previo | Verificación (JSON) | Reversa |
|---|---|---|---|---|
| **P1 ✅** | **Migración A** (ejecutada; `todo_ok = true`; reversa no usada) `20261013000000_hu13_a_esquema_inspeccion.sql` | **Aviso 1** | `A-verificar.sql` → `todo_ok = true` | `A-reversa.sql` |
| **P2 ✅** | **Migración B** (ejecutada; `todo_ok = true` y `ok_candados = true`, incluida la cascada T14; reversa no usada) `20261013000100_hu13_b_candados.sql` | **Aviso 2** | `B-verificar.sql` → `todo_ok = true` · `prueba-ejecutable.sql` (BEGIN…ROLLBACK) → **`ok_candados = true`** (T01-T14, incluida la **cascada** y el **tope de intentos**) | `B-reversa.sql` |
| **P3 ✅** | **Migración D** (ejecutada; `todo_ok = true`) `20261013000300_hu13_d_bucket_privado.sql` (puede ir antes o después de B) | **Aviso 3** | `D-verificar.sql` → `todo_ok = true` | `D-reversa.sql` (solo si el bucket está vacío) |

Cada migración se detiene sola si su guardia falla. **No ejecuto ninguna.** Orden: **P1 → P2 → P3** (D puede ir antes o después de B, pero antes del backend).

### Bloque 1 — Dominio puro (sin base y sin dependencias nuevas) — **hecho: T10 a T16, 247 pruebas del módulo; backend completo 2276 ok, tsc 0, oxlint 0 errores / 5 advertencias**

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T10 ✅** | **Plantilla de ángulos** como dato versionado (13 ángulos, orientación por ángulo, `VERSION_PLANTILLA = 1`). (commit `7c17201`) | `backend/src/inspecciones/domain/plantilla-angulos.ts` + `.spec.ts` | ids únicos y ≤ 50 caracteres, `frontal` presente, 10 obligatorios y 3 opcionales, orientación válida | RF-01…RF-05 |
| **T11 ✅** | **Umbrales** en un solo archivo (`UMBRALES_CALIDAD`, congelado, marcado provisional) y **catálogo de problemas** con textos en español. (commit `498f93b`) | `domain/umbrales-calidad.ts`, `domain/problemas.ts` + specs | prueba de **fuente**: ningún otro archivo del módulo contiene esos números ni los ids de ángulo | RF-17, RF-18 |
| **T12 ✅** | **Analizador de JPEG** sin dependencias: firma `FF D8 FF` a mano, recorrido de segmentos, tamaño de `SOF0/1/2`, orientación EXIF con límites, **limpieza** (omite `APP1`, `APP13`, `COM`; **corta todo lo posterior a `EOI`**). (commit `a9a686e`) | `infrastructure/analizador-jpeg.ts` + `.spec.ts` | JPEG construido a mano (segmentos): con EXIF+GPS y orientación 6 → detecta 6; orientación 1 → limpia y no queda `APP1`; **datos pegados tras `EOI` → desaparecen**; truncado, sin firma, > 6 MP, segmento con largo inválido → error | RF-11, RF-13, RF-14, RF-15b |
| **T13 ✅** | **Generador de imágenes sintéticas** (RGBA en memoria): nítida con textura, **superficie lisa nítida**, **borrosa con textura**, **borde nítido aislado sobre fondo liso**, oscura, quemada, pequeña, vertical/apaisada. Solo para pruebas. (commit `3392d2e`) | `backend/src/inspecciones/testing/imagenes-sinteticas.ts` + spec | las imágenes tienen las dimensiones y la estadística pedidas (p. ej. la lisa tiene varianza ≈ 0 salvo el borde) | RNF-07 |
| **T14 ✅** | **Métricas puras** sobre RGBA: gris, reducción a **lado largo 1024**, Laplaciano de 4 vecinos, teselas de 64 px, **percentil 95**, exposición, resolución, orientación según el ángulo, «sin detalle». (commit `149ec4b`) | `domain/metricas-imagen.ts` + `.spec.ts` | **tabla de bordes** de cada umbral (justo debajo, igual, justo encima); **lisa nítida no es borrosa**; **borrosa con textura sí**; **borde aislado no es borrosa**; vertical con ángulo `apaisada` falla y con `cualquiera` no | RF-16, RF-18, RF-19 |
| **T15 ✅** | **Reglas de captura**: estado del servicio, quién puede, qué se puede hacer con una toma según su estado (matriz de la máquina de estados), cierre con obligatorios. (commit `6f66bcd`) | `domain/reglas-captura.ts` + spec | tabla completa de transiciones permitidas y rechazadas | RF-06, RF-07, RF-21…RF-26 |
| **T16 ✅** | **`LimitadorSubidas`** en memoria (ajuste f). (commit `979725d`) | `infrastructure/limitador-subidas.ts` + spec | 20 subidas pasan, la 21 falla con espera > 0; la ventana se desliza (reloj inyectado); **dos usuarios no se afectan**; las claves vencidas se limpian | RF-55 |

### Bloque 2 — Dependencia y decodificador

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T17 ✅** | (instalado el 2026-10-14, commit `25610c6`; ver design §6.5)  **Instalar `jpeg-js` 0.4.4.** **Antes** te repito el reporte (licencia **BSD-3-Clause**, última publicación **2022-10-31** y mantenimiento mínimo, **0 dependencias**, `npm audit` **0 vulnerabilidades**) y espero tu OK. Luego: `npx npm@11 install --save-exact jpeg-js@0.4.4` en `backend/`, `git diff` mostrando que **solo** cambian `package.json` y `package-lock.json` (una línea de dependencia exacta, sin `^`), `npm audit` del árbol y confirmar contra su README los nombres de `maxResolutionInMP` y `maxMemoryUsageInMB`. | `backend/package.json`, `backend/package-lock.json` | `git diff --stat` solo esos dos archivos; `npm audit` sin altas/críticas nuevas; prueba de fuente: `dependencies` suma exactamente `jpeg-js: 0.4.4` | RNF-02 |
| **T18 ✅** | **Puerto `ValidadorCalidadImagen`** y su implementación con `jpeg-js`: analiza → **limpia** → **decodifica el JPEG limpio** (límites 6 MP / 160 MB) → mide → devuelve `{ aceptable, problemas, metricas, fallaDura? }`. Fixtures: JPEG generados con el codificador de `jpeg-js` a partir de las imágenes de T13. | `application/validador-calidad-imagen.ts`, `infrastructure/validador-calidad-jpegjs.ts` + spec | las 10 filas de la **tabla de casos de calidad**; JPEG con **EXIF+GPS orientación 6 → falla dura**; orientación 1 con GPS → guardable **sin** `APP1` y **sigue decodificando**; **datos tras `EOI` → bytes resultantes sin ellos**; corrupto y no imagen → falla dura | RF-11…RF-19 |
| **T19 ✅** | **Medir el costo de decodificar** (ajuste c): script local `backend/scripts/medir-decodificacion-hu13.mjs` con JPEG sintéticos de 1600 y 1920 px; imprime p50/p95, memoria pico y bloqueo del bucle de eventos. **Te pido permiso antes de ejecutarlo** (solo CPU local, sin base). | `backend/scripts/medir-decodificacion-hu13.mjs` | cifras anotadas en `design.md` §6.6 | RF-20 |
| **T20 ✅** | **Aplicar la regla medida:** si **p95 > 100 ms** → análisis en `worker_threads` (sin dependencias); si no → **semáforo de 2 solo para limitar memoria**, documentado así. Un test fija el comportamiento elegido. | `infrastructure/semaforo.ts` o `infrastructure/trabajador-calidad.ts` + spec | el análisis no excede el tope concurrente; con worker, el hilo principal sigue respondiendo (el bucle no se bloquea > 50 ms en la prueba) | RF-20 |

### Bloque 3 — Casos de uso (con repositorio y almacén en memoria; sin base)

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T21 ✅** | **Puertos, errores y mapeo de errores de base** → HTTP: `H1301`→409, `H1302`→409, `H1303` y `23505` de `clave_toma`→**409 `CLAVE_TOMA_NO_VALIDA`**, `P0002`→404, otros→503; **nunca 500**. (commit `638440d`) | `application/inspecciones.repositorio.ts`, `application/almacen-fotos.ts`, `domain/errores.ts` + spec | tabla de códigos SQLSTATE → respuesta, incluido un código desconocido | RF-07, RF-30 |
| **T22 ✅** | **Abrir/retomar** y **obtener** la inspección (avance por ángulo, `puedeCerrar`, `faltan`). Ajeno/inexistente → mismo 404; estado ≠ `inspeccion_inicial` → 409. (commit `a2f3608`) | `application/abrir-inspeccion.use-case.ts`, `obtener-inspeccion.use-case.ts` + specs | conductor asignado ✔; otro conductor y servicio inexistente → **mismo cuerpo 404**; admin lee; abrir dos veces es idempotente; retomar tras abandonar no duplica | RF-06, RF-07, RF-32 |
| **T23 ✅** | **Subir toma** (flujo de design §8): límite por usuario, firma/tamaño/EXIF, limpieza, medición, subida, RPC. (commit `0aecfe8`) | `application/subir-toma.use-case.ts` + spec | camino feliz 201; repetida 200; **clave con otro ángulo → 409**; ángulo inválido 400; fallas duras no guardan nada; advertencias guardan con `aceptable=false`; 429 al exceder | RF-07…RF-19, RF-24, RF-30, RF-55 |
| **T24 ✅** | **Compensación de Storage** (ajuste 5): si la subida funcionó y la RPC falla o devuelve `repetida`, **se borra el objeto**; si el borrado falla, **aviso `HUERFANO_PENDIENTE`** con id de inspección (sin ruta). (commit `fff6a2b`) | dentro de `subir-toma.use-case.ts` + spec | prueba con almacén falso: RPC falla → `borrar` llamado una vez; `borrar` falla → un aviso y **ni una ruta ni nombre de archivo en el log** | RF-36, RF-37 |
| **T25 ✅** | **Confirmar / descartar** toma: pertenencia de `fotoId` a la inspección del servicio (si no → **404 `NO_ENCONTRADO`**), confirmar con advertencias exige aceptación, **confirmar lo ya confirmado → 200**, descartar solo no confirmadas. (commit `3cede1a`) | `application/confirmar-toma.use-case.ts`, `descartar-toma.use-case.ts` + specs | foto de **otro servicio** → 404 mismo cuerpo; con advertencias sin aceptar → 409; idempotente | RF-21…RF-24 |
| **T26 ✅** | **Cerrar inspección** y **URL firmada de 180 s** (conductor asignado o admin; pertenencia de la foto). (commit `d7b2649`) | `application/cerrar-inspeccion.use-case.ts`, `obtener-url-foto.use-case.ts` + specs | obligatorios pendientes → 409 con `faltan`; cierre idempotente; URL de foto ajena → 404; la respuesta nunca incluye la ruta | RF-25, RF-26, RF-35 |

### Bloque 4 — Infraestructura y presentación (sin base: con clientes simulados)

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T27a ✅** | **Condición de despliegue 1 — el trabajador de calidad se resuelve desde el build real.** Prueba de contrato que compila a una carpeta temporal (`node_modules/.hu13-build-test`, sin ejecutar `npm run build` ni tocar `dist/`) con la configuración REAL (`tsconfig.build.json`, la de `nest build`) y comprueba: el build INCLUYE el trabajador y el pool; se emiten JUNTOS; el JS emitido no depende de ts-node ni de rutas `.ts`; el build no usa webpack y `start:prod` es `node dist/main`; y el pool compilado abre el trabajador real con su ruta POR DEFECTO y analiza una foto. Verificado en rojo: con la ruta rota a propósito, 2 pruebas fallan (commit `0f9e7b1`). | `infrastructure/trabajador-calidad.build.spec.ts` | 6 pruebas | RNF-02, RNF-03 |
| **T27b ✅** | **Condición de despliegue 2 — `resourceLimits` por trabajador.** `LIMITES_TRABAJADOR` (montículo viejo = límite de memoria del decodificador 160 MB + 96 MB de margen = **256 MB**, joven 48 MB, pila 4 MB) se aplica a cada `Worker`. Prueba con un trabajador que llena la memoria: se rechaza SOLO ese trabajo con `ErrorTrabajadorCalidad`, y el siguiente análisis funciona en un trabajador nuevo (también con los límites por defecto). Commit `9af5448`. | `domain/umbrales-calidad.ts`, `infrastructure/validador-calidad-en-trabajador.ts` + `.recursos.spec.ts` | 5 pruebas | RNF-04 |
| **T27 ✅** | **Repositorio Supabase** (llave de servicio): cabecera, avance, `hu13_registrar_toma(…, 8)`, `hu13_cerrar_inspeccion`, confirmar/descartar. (commit `cc4a11d`) | `infrastructure/supabase-inspecciones.repositorio.ts` + spec (cliente falso) | cada llamada con los parámetros exactos, incluido **`p_max_intentos = 8`**; errores `H13xx` mapeados | RF-24, RF-28, RF-29 |
| **T28 ✅** | **Almacén Supabase Storage**: subir (`<inspeccion>/<uuid>.jpg`, `image/jpeg`), firmar 180 s, borrar. (commit `e0b4a81`) | `infrastructure/supabase-almacen-fotos.ts` + spec | rutas solo con uuids; sin placa ni nombre; errores sin detalles de ruta | RF-33…RF-36 |
| **T29 ✅** | **Controlador, DTOs y módulo** (7 rutas de design §7): `@Roles`, **`@PermitePoliticasPendientes()` en captura/confirmación/cierre y no en la transición**, `FileInterceptor` con **5 MB, 1 archivo, 4 campos, 6 partes**. (commit `7414422`) | `presentation/inspecciones.controller.ts`, `presentation/dto/*`, `inspecciones.module.ts` | pruebas de **contrato de fuente** (estilo `guards-globales.fuente.spec.ts`): decoradores presentes, límites exactos, sin `console.log` ni rutas en logs | RF-09, RF-12 |
| **T30 ✅** (OK de Sofía; commit en la rama) | **Registrar `InspeccionesModule` en `app.module.ts`** (una línea; **aviso 6**). | `backend/src/app.module.ts` | tsc, vitest y oxlint sin empeorar | RF-52 |
| **T31 ✅** | **e2e con mocks** (credenciales falsas, como los existentes): cliente → **403**; otro conductor y servicio inexistente → **404 idéntico**; admin sin escritura → **403**; anónimo → 401; `EstadoCuentaGuard`; **foto de otro servicio → 404**; límites 413/415; 429 por usuario. | `backend/test/inspecciones.e2e-spec.ts` | `npm run test:e2e` sin nuevos fallos (los 2 ajenos se mantienen) | RF-07, RF-09, RF-35 |
| **T32 ✅** | **Medir la línea base del backend** tras los bloques 0-4. | — | tsc, vitest, oxlint, e2e no peores que la línea base | RNF-05 |

**Hallazgos del Bloque 4 que conviene que decidas** (detalle en `design.md` §6.6 y §7):
1. **Límite de megapíxeles — RESUELTO (decisión de Sofía):** bajado a **6 MP**, un solo valor en `umbrales-calidad.ts`; medido con 6 MP exactos en el trabajador (memoria externa pico ~100 MB). Ver `design.md` §6.6.
2. **Las rutas de lectura también llevan `@PermitePoliticasPendientes`** (el diseño solo lo decía de las de escritura): sin eso un conductor con un documento por re-aceptar no podría ni ver el avance de una inspección ya iniciada. La transición a `inspeccion_inicial` (HU09) sigue sin llevarlo.
3. **Cuerpo de error con `code`** (convención del proyecto: el frontend lee `data.code`), no `codigo`. `CLAVE_TOMA_INVALIDA` (400, formato) se distingue de `CLAVE_TOMA_NO_VALIDA` (409, otro ángulo u otra inspección).
4. **Filtro de errores propio del controlador** (`FiltroErroresInspeccion`): el filtro global del proyecto descarta los datos extra (`faltan`, `esperaSegundos`) y deja en inglés el 413 de multer. No se modifica ningún archivo compartido.

**Cierre del Bloque 4 (T32):** backend tsc 0 · vitest 2641 ok · oxlint 0 errores / 5 advertencias · e2e 396 ok / 1 falla ajena (registro 429; +13 de HU13). Siguiente: P4 (despliegue) lo haces tú.

### Bloque 5 — Backend desplegado y permisos (🚧 los ejecutas tú)

| ID | Tarea | Aviso previo | Verificación (JSON) | Reversa |
|---|---|---|---|---|
| **P4 ✅** | **Backend desplegado:** `npm run build` + `docker restart lavacarti-backend` **cuando tú lo digas**. | Aviso 6 | las rutas responden; sin errores de arranque | volver al `dist` anterior |
| **P5 ✅** | **Migración C** (ahora **incluye el `REVOKE EXECUTE` de las 7 funciones de trigger `hu13_*`**; `C-verificar` y `C-reversa` lo reflejan) `20261013000200_hu13_c_permisos_y_politicas.sql` — **la última**, con `C-reversa.sql` ya completa (T02) | **Aviso 4** (incluye: `anon` pierde **todos** los privilegios) | `C-verificar.sql` → `todo_ok = true` · `prueba-ejecutable.sql` → **`ok_permisos = true`** (cliente y otro conductor no leen ni escriben; el asignado lee pero no escribe; `anon` no lee) | `C-reversa.sql` |

La migración C se detiene sola si su guardia falla. **No ejecuto ninguna.** `C-reversa.sql` ya está completa (T02). **Antes de P5:** la consulta 03 ejecutada (T04), `test:hu13` y `test:hu33` pasados con P1-P4, y el aviso 4 enviado.

**Secuencia para Sofía (T36), desde backend/ con el backend en :3000:**
1. `npm run test:hu13 -- --prueba-en-seco` (solo lectura).
2. `npm run test:hu13 -- --confirmo` (flujo completo, antes de C).
3. `npm run test:hu33` (el script de HU33 sigue sin editarse).
4. Ejecutar la migración C (con su diff ya revisado), luego `npm run test:hu13 -- --despues-de-c --confirmo`.
5. `node scripts/limpiar-huerfanos-hu13.mjs` (solo lista) y, si hay, `--confirmo`.

### Bloque 6 — `test:hu13` (🚧 lo ejecutas tú con `--confirmo`)

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T33 ✅** | **Reglas de seguridad** del script, con la misma disciplina de `hu29-seguridad.mjs`: cuentas `hu13-<corrida>-<n>@example.com`, marca `hu13_prueba`, contraseña aleatoria, registro persistente, borrado solo si coinciden prefijo+dominio+marca+registro, admin desechable de vida mínima. | `backend/scripts/hu13-seguridad.mjs`, `.d.mts`, `.spec.ts` | pruebas unitarias sin red de cada regla de borrado | RNF-04 |
| **T34 ✅** | **`probar-flujo-hu13.mjs`**: `--prueba-en-seco` (no crea nada: variables, tablas, funciones, bucket), `--limpiar`, `--confirmo`; crea un servicio de prueba, lo mueve con el endpoint del admin, sube JPEG sintéticos, repite, confirma con advertencias, cierra, comprueba **403/404** con cliente y otro conductor desechables, comprueba que un `DELETE` directo falla y que **borrar el servicio limpia filas y objetos**. | `backend/scripts/probar-flujo-hu13.mjs`, script en `package.json` (`test:hu13`) | `--prueba-en-seco` listo; **no lo ejecuto** | RF-07…RF-35 |
| **T35 ✅** | **Script de limpieza de huérfanos**: lista los objetos del bucket sin fila en `inspeccion_fotos`; solo lectura por defecto, borra con `--confirmo`. | `backend/scripts/limpiar-huerfanos-hu13.mjs` + spec de su lógica | la comparación bucket-filas se prueba con listas en memoria | RF-37 |
| **T36 ✅** | Tú ejecutas `npm run test:hu13 -- --prueba-en-seco` y luego `-- --confirmo` (**después de P1-P4**, y de nuevo **tras P5**). **También ejecutas `npm run test:hu33` tras P1-P4** para confirmar que el script de la HU33 sigue funcionando **sin editarlo** (inserta `inspecciones`/`inspeccion_fotos` y limpia borrando el servicio, lo que ejercita la cascada con los triggers de B). Anoto los resultados. | `specs/HU13-fotos-guiadas/resultado-test-hu13.md` | todos los casos ✔ de `test:hu13`; `test:hu33` sin fallos nuevos; «cuentas/admins/objetos desechables restantes: 0» | RF-07…RF-35, RF-41 |

**Entrega 1 CERRADA (2026-10-14):** A, B, D, backend y C ejecutadas y verificadas; `test:hu13` 62/62 antes de C y 66/66 después; `test:hu33` 107/107; ver `resultado-migraciones.md` y `resultado-test-hu13.md`. Pendiente de la entrega 1 solo: T64 (revisión final) al cierre de la HU.

**Cierre de la entrega 1 (original):** re-medición de la línea base del backend. Te lo informo y **espero tu decisión** para seguir.

## Entrega 2 — Captura guiada en la app

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T40 ✅** | **Dominio de la app:** tipos de la respuesta, estados de una toma, textos de avance, formateo **sin `NaN`/`undefined`/`null`**. | `frontend/src/features/inspeccion/domain/*.ts` + tests | tabla de estados → etiqueta y color de token; entradas vacías no producen texto vacío raro | RF-43, RF-47 |
| **T41 ✅** | **Cliente HTTP** `inspeccionApi.ts`: `multipart`, `claveToma`, mapeo de códigos a mensajes en español (**incluye `FOTO_YA_CONFIRMADA`**, aprobado, y `CLAVE_TOMA_NO_VALIDA`, `DEMASIADAS_SUBIDAS` y `DEMASIADOS_INTENTOS`). | `infrastructure/inspeccionApi.ts` + spec | cada `codigo` del backend tiene mensaje; 429 muestra la espera | RF-46 |
| **T41a ✅** | **Confirmar las dependencias de la cámara y del manipulador.** Verificado en `frontend/package.json`: **`expo-camera ~57.0.5`, `expo-image-manipulator ~57.0.20`, `expo-image-picker ~57.0.20` y `expo-crypto` ya están declaradas** y presentes en `node_modules` (las usan HU02 y HU03). **No hace falta instalar nada.** Si al llegar aquí faltara alguna, se instala con `npx expo install <paquete>` (versión del SDK) **solo con tu aprobación**, con `git diff` de `package.json` y del lockfile **y** el mismo reporte que con `jpeg-js` (licencia, mantenimiento, `npm audit`). | — (solo lectura de `frontend/package.json`) | `git diff --stat` de `frontend/package.json` y del lockfile vacío | RNF-02, RNF-03 |
| **T42 ✅** | **Compresión y rotación** (`prepararFoto`): `skipProcessing: false` en la captura, `manipulateAsync` a **lado largo ~1600 px**, JPEG calidad ~0,8 (sin EXIF). | `infrastructure/prepararFoto.ts` + spec (módulo simulado) | llama a `manipulateAsync` con redimensión por **lado largo** y formato JPEG; la captura usa `skipProcessing: false` | RF-15, RF-15b |
| **T43 ✅** | **Hooks** `useInspeccion` y `useSubirToma`: `claveToma = Crypto.randomUUID()` (`expo-crypto`) **reutilizada en cada reintento** de esa toma; hasta 3 intentos con espera creciente **solo** ante red/5xx; la foto comprimida queda en memoria (sobrevive al segundo plano). | `application/*.ts` + specs | un reintento no cambia la clave; un 4xx no reintenta | RF-30, RF-46 |
| **T44 ✅** | **`SiluetaAngulo`** con vistas de React Native (frente, trasera, lateral, capó, rueda, tablero, interior, baúl). Sin `react-native-svg`. | `presentation/SiluetaAngulo.tsx` | prueba de **fuente**: sin hexadecimales, solo tokens de `core/ui/tema.ts` | RF-44, RF-47 |
| **T45 ✅** | **Pantalla lista de ángulos** (avance: pendiente/tomada/confirmada/con advertencia; obligatorios marcados). | `presentation/ListaAngulos.tsx` | fuente: `tipografia`, safe area, objetivos ≥ 44 dp | RF-43, RF-47 |
| **T46 ✅** | **Pantalla de captura** (`expo-camera` + silueta + instrucción, permisos). | `presentation/CapturaAngulo.tsx` | fuente: sin reloj del teléfono, estados de carga/error | RF-44, RF-46 |
| **T47 ✅** | **Pantalla de revisión y confirmación** (ver, repetir, confirmar; avisos con confirmación explícita). | `presentation/RevisionToma.tsx` | fuente: el botón de confirmar con avisos exige la aceptación | RF-21, RF-22, RF-45 |
| **T48 ✅** | **Resumen y cierre** + errores 409 `FALTAN_OBLIGATORIOS` con los ángulos que faltan. | `presentation/ResumenInspeccion.tsx` | fuente | RF-25, RF-45 |
| **T49 ✅** | **Ruta** `frontend/src/app/inspeccion/[servicioId].tsx` y botón **«Iniciar inspección»** (`POST /servicios/:id/transicion`, `en_camino_recogida → inspeccion_inicial`; sin tocar la matriz). | `app/inspeccion/[servicioId].tsx`, `application/iniciarInspeccion.ts` + spec | si el servicio está en `inspeccion_inicial` abre/retoma; si no, ofrece iniciar o explica | RF-08, RF-42 |
| **T50 ✅** | **Cambios mínimos en el panel (HU25/HU29) — aviso 5:** `PanelConductor.tsx` (navega a `/inspeccion/<id>`), `ModuloInspeccionIA.tsx` (subtítulo «Captura guiada con revisión de calidad») y `PanelConductor.fuente.test.ts` (sigue exigiendo `<ModuloInspeccionIA`, `<ModalProximamente` y «Próximamente se implementará»; **agrega** que ya no aparezca el texto «verificación de IA (HU18)» y que exista la navegación a `/inspeccion/`). No se tocan `canalConductor.ts`, `usePanelConductor.ts`, `domain/conductor.ts` ni `registrarUbicacion`. | los 3 archivos | vitest de la app: los 3 fallos ajenos se mantienen y **no aparecen nuevos**; tsc 0 | RF-48, RF-52 |
| **T51 ✅** | **Medir la línea base de la app** (tsc, vitest, `expo lint`, `expo export --platform android`). | — | no peor que la línea base | RNF-05 |
| **T52 👤** | **Prueba manual en el celular (Expo Go):** cada ángulo; foto borrosa, oscura y a contraluz; sin conexión a mitad de subida; app en segundo plano; abandonar y retomar; texto grande; ~320 dp; **vertical y horizontal en iOS y en Android** (rotación: si Android entrega la foto girada, el servidor la rechaza con `FOTO_GIRADA` y se ajusta `prepararFoto`). Para mover el servicio a `en_camino_recogida`/`inspeccion_inicial` usas el endpoint del admin. | `specs/HU13-fotos-guiadas/pruebas-manuales.md` (lista y resultados) | cada caso ✔ o con su hallazgo | RF-15b, RF-46, RF-47 |
| **T53** | **Botones de la tarjeta del servicio asignado según el estado (solo interfaz; pedido del 2026-10-15).** `conductor_asignado` → «Ver detalle del servicio» (principal; no promete una ruta). `en_camino_recogida` → «Iniciar inspección del vehículo» (principal, con la ayuda «Púlsalo cuando tengas el vehículo contigo») y «Ver detalle del servicio» (secundario). `inspeccion_inicial` → «Continuar inspección (n/total)» (principal; solo «Continuar inspección» si aún no se conoce el avance; con todas las obligatorias confirmadas pero sin cerrar, «Revisar y cerrar inspección») y el detalle (secundario); con la inspección **cerrada**, etiqueta no pulsable «Inspección completa» y «Ver fotos» (solo lectura), **sin inventar un siguiente paso**. El avance sale del `GET` existente, solo en `inspeccion_inicial`, y se refresca al volver de la pantalla de inspección. Los botones son hermanos (no hijos) de la zona pulsable de la tarjeta, de al menos 44 de alto y con `accessibilityRole="button"` y etiqueta. **Sin dependencias, backend, SQL ni máquina de estados.** Toca `ModuloServiciosAsignados.tsx` y `PanelConductor.tsx` (modernizados por HU del equipo en `06d654d`: la titular avisa a su compañera). **Queda pendiente de HU15 (RF-54):** el paso `inspeccion_inicial → en_camino_lavadero` no tiene botón en la app. **Contraste (decisión de diseño pendiente del equipo; no se cambiaron colores):** `#059669` sobre `#D1FAE5` (≈ 3,3:1, «Inspección completa») y `#0284C7` sobre blanco (≈ 4,1:1, botón secundario) quedan por debajo de 4,5:1 (WCAG AA, texto normal); el texto blanco del botón principal sobre `#0284C7` también da ≈ 4,1:1. | `conductor/domain/accionesTarjeta.ts` (+ test), `inspeccion/domain/avance.ts` (+ test), `inspeccion/application/useAvanceInspeccion.ts`, `ModuloServiciosAsignados.tsx`, `PanelConductor.tsx`, `ModuloServiciosAsignados.acciones.fuente.test.ts` | las pruebas nuevas pasan y no aparecen fallos nuevos; los botones nuevos no disparan el `onPress` de la tarjeta | RF-45, RF-48, RF-54 |

**Cierre de la entrega 2:** informo y **espero tu decisión**.

**Entrega 2, avance (2026-10-14):** T40–T49 y T51 hechas. App: tsc 0 · vitest 1137 ok / 3 fallan (ajenas, `home/solicitar.fuente.test.ts`) · `expo lint` 9 errores / 17 advertencias (iguales a la línea base; 0 de la HU13) · `expo export --platform android` OK. **Pendiente:** T50 (3 archivos del panel de HU25/29, con tu OK) y T52 (prueba manual en el celular, incluida la rotación en Android).

## Entrega 3 — Calibración, README y cierre

| ID | Tarea | Archivos | Verificación | Req. |
|---|---|---|---|---|
| **T60 ✅** | **Script de calibración** `calibrar-calidad-hu13.mjs`: lee una **carpeta que tú le indicas por argumento** (fuera del repo), imprime las métricas de cada foto y el veredicto con los umbrales actuales; **no copia ni sube nada**. | `backend/scripts/calibrar-calidad-hu13.mjs` + spec con una carpeta temporal de imágenes sintéticas | no escribe fuera de la salida estándar; falla si la carpeta está dentro del repo | RF-17 |
| **T61 👤** | **Pasarme ~30 fotos reales buenas y malas**, **fuera del repositorio**, incluidos **carros de colores lisos** (blancos, negros, plateados) y fotos a contraluz. Yo solo ejecuto el script de T60 sobre esa carpeta cuando me des la ruta y el permiso. | — | — | RF-17 |
| **T62 ◐ parcial (2026-10-15)** | **Ajustar** `umbrales-calidad.ts` con las métricas medidas; **actualizar las pruebas de bordes**; quitar «provisional» solo de lo calibrado. | `domain/umbrales-calidad.ts` + specs | las pruebas de bordes siguen verdes con los valores nuevos; los carros lisos buenos **no** salen borrosos | RF-17 |
| **T63 ✅** | **README de la HU13:** qué cambió; plantilla de ángulos; cómo valida y **por qué no usa IA entrenada**; umbrales y cómo recalibrar; costo medido de decodificar; **cómo la HU15 y la HU18 consumirán las fotos**; relación con HU09/HU25/HU29/HU33; el limitador de subidas (en memoria); y **tres notas obligatorias**: (1) **limitación conocida RF-54: la HU13 NO impide pasar a `en_camino_lavadero` sin inspección cerrada; ese candado es de la HU15**; (2) **observación para HU16/HU17:** `evidencias_lavado` tiene `conductor_gestiona_evidencias` con `ALL`, que permite borrar; (3) **objetos huérfanos de Storage** (la cascada borra filas, no objetos) y la limpieza; además: servicio cancelado con inspección en curso → permanece y entra en la decisión de retención; plazo de retención y consentimiento pendientes de Credilondon. | `specs/HU13-fotos-guiadas/README.md` | revisión tuya | RF-37, RF-50…RF-54 |
| **T64** | **Revisión final:** línea base completa (app y backend), lista de objetos compartidos y archivos de otras HU tocados, avisos finales y **descripción sugerida del PR** (no lo abro yo). | `specs/HU13-fotos-guiadas/revision-final.md` | todas las casillas de la «Definición de terminado» | todos |

## Resumen de puertas

| Puerta | Qué | Quién | Aviso |
|---|---|---|---|
| T01 ✅ / T02 ✅ | Políticas originales pegadas en `C-reversa.sql` | hecho | — |
| P1 ✅ | Migración A | hecho | Aviso 1 |
| P2 ✅ | Migración B + prueba ejecutable | hecho | Aviso 2 |
| P3 ✅ | Migración D | hecho | Aviso 3 |
| T17 ✅ | `jpeg-js` 0.4.4 instalado (versión exacta) | hecho | Aviso 6 |
| T04 ✅ | Consulta 03 ejecutada; C usa `es_conductor_de` | hecho | — |
| T19 ✅ | Medir costo de decodificar: p95 273 ms → worker_threads | hecho | — |
| T30 🚧 | Registrar el módulo en `app.module.ts` | yo, con tu OK | Aviso 6 |
| P4 🚧 | Backend desplegado | 👤 | Aviso 6 |
| T36 🚧 | `test:hu13 --confirmo` y `test:hu33` (tras P1-P4; `test:hu13` de nuevo tras P5) | 👤 | — |
| P5 🚧 | Migración C (la última) | 👤 | Aviso 4 |
| T41a 🚧 | Confirmar dependencias de cámara/manipulador (ya están; no se instala nada) | yo, con tu OK si faltara algo | — |
| T50 🚧 | Cambios al panel de HU25/HU29 | yo, con tu OK | Aviso 5 |
| T52 👤 | Prueba manual en el celular (incluida la rotación en Android) | 👤 | iPhone hecho el 2026-10-15 (ver `resultado-prueba-manual.md`); falta Android |
| T61 👤 | ~30 fotos reales fuera del repo | 👤 | — |

**Avisos redactados:** están en `design.md` §13 (1 a 8); el aviso 7 (sin candado hacia `en_camino_lavadero` y sin botón para llegar a `en_camino_recogida`) y el 8 (`evidencias_lavado`) se repiten en el README (T63).

## Definición de terminado

- [ ] Criterios de la HU13 y de `requirements.md`, o el corte por entregas que apruebes, con lo pendiente documentado.
- [ ] Plantilla como dato reutilizable por la HU18; el modelo distingue inspección inicial y final.
- [ ] Solo el conductor asignado, en el estado correcto, captura; cliente y otros conductores no ven nada; ajeno/inexistente → 404 idéntico; cliente y admin sin escritura → 403.
- [ ] Cada toma se valida (archivo y calidad) con métricas clásicas y umbrales en un solo lugar; el conductor confirma; la inspección se cierra solo con los obligatorios, con quién y cuándo del servidor.
- [ ] Foto confirmada inalterable e indeleble (salvo cascada); bucket privado, URL firmada de 180 s, sin ubicación, sin datos personales en logs ni nombres.
- [ ] Reintentos sin duplicar (`claveToma`), abandono y retoma sin perder nada, límite por usuario.
- [ ] Sin `NaN`/`undefined`, reloj del teléfono ni hexadecimales; probado en celular real incluida la rotación en Android.
- [ ] Sin IA ni servicios externos; el README dice con honestidad qué valida; umbrales calibrados o marcados provisionales.
- [ ] tsc, pruebas, lint y `expo export` no peores que la línea base.
- [ ] Ninguna llave en el repo, nada en `legal/`, ninguna migración ejecutada por mí, **una sola dependencia nueva (`jpeg-js` 0.4.4 exacta)**, ninguna foto real en el repo, y los objetos compartidos y archivos de otras HU anotados como aviso.

**Me detengo aquí, a la espera de tu aprobación de `tasks.md`.**
