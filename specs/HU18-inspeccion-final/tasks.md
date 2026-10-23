# HU18 — Tareas (Fase 3)

**Versión:** 2 (2026-10-21)

### Registro de cambios

| Versión | Cambios |
|---|---|
| 1 | Primera versión: 47 tareas en F0–F9, trazabilidad CA-1 a CA-41. |
| 2 | Aprobada con ajustes. (1) La **nota para Credilondon y la profesora** pasa de T42 a F0 como **T02b**, sin dependencia de C; debe estar redactada antes de T09. T42 conserva solo el pulido de `avisos-equipo.md`. (2) Nueva **T39b «preparación del servicio de prueba»**: cómo conseguir un servicio en `en_camino_regreso` con inspección inicial cerrada y fotos reales, evaluando las dos opciones; `crear-servicio-prueba-final.sql` (T07) debe producir ese estado si es posible. (3) **`E60` y el paso de eliminación de cuenta pasan a ser obligatorios antes de T27**; T38 ya no los trata como opcionales. (4) T36 anota que el script puede reducirse a lo esencial si el tiempo aprieta, y que lo decide Sofía. Total: 49 tareas. |

**Estado:** aprobada con ajustes (v2). **Fase 4 en curso hasta la puerta T09** (T01 a T08; T03 es tu aprobación y T09–T11 las ejecutas tú). Cubre [requirements.md](requirements.md) v3 (`RH18-xx`, `RNF-xx`, `CA-xx`, D1–D21) y [design.md](design.md) v2 (§). Rama: `feature/HU18-fotos-finales`.

## Reglas que rigen todas las tareas

1. **Una tarea = un commit local** (Conventional Commits, en español, con la línea `Co-Authored-By` indicada). Tareas de 1 a 3 horas; si una crece, se parte en el momento y se avisa. **Ningún push** hasta que lo ordenes.
2. **Pruebas primero:** en cada tarea con código se escriben las pruebas, se ve que **fallan (rojo)** y luego se escribe el código hasta verde. El commit lleva ambas cosas.
3. **Nada de dependencias nuevas** (ni NetInfo ni librerías de imagen). Si una tarea descubre que hace falta una, **se detiene y te pregunta**.
4. **Ninguna tarea ejecuta SQL ni `test:*`**, ni `npm run build`, ni `docker restart`, ni levanta contenedores, ni toca la BD compartida, **sin tu confirmación explícita en ese momento**. Todo `.sql` que se escriba lleva el encabezado **«NO EJECUTADA — la ejecuta Sofía»**. Lo que escriba en la base o en Storage compartidos lo ejecutas **tú** (👤). Una tarea 🤖 que necesite correr `tsc`, `vitest` u `oxlint` lo hace **solo con tu OK explícito para npm 11**.
5. **Marcas:** 🤖 = lo hace Claude Code · 👤 = lo hace Sofía · ⛔ = **puerta de control**: me detengo y no sigo hasta que confirmes el resultado.
6. **No se tocan** `legal/`, `develop`, ni lo ajeno al lint. **No se commitean** `.agents/`, `skills-lock.json`, `.gitignore` ni `tsconfig.json`. Fixtures por código: nunca fotos reales en el repositorio.
7. **Lo inicial no se edita:** las suites existentes de la inspección inicial (backend, base y app) se corren **sin editarlas** (RH18-60). Si una prueba existente falla por un cambio mío, el cambio es el que está mal.
8. **`node_modules` y `git worktree`:** nunca symlink ni copia de `node_modules`, ni borrados con `--force` de rutas que puedan contener enlaces. Si hace falta reinstalar, **pido permiso** (`npx npm@11 ci`, sin modificar `package.json` ni `package-lock.json`).
9. **Reglas de interfaz** (tareas de app): `tipografia` y tokens de `core/ui/tema.ts` sin hexadecimales, safe area, nada desbordado, nunca `NaN`/`undefined`/`null`, todo en español, táctiles ≥ 44 dp, texto grande y ~320 dp, etiquetas accesibles que empiezan por el texto visible, fechas del servidor (nunca el reloj del teléfono), terminología fija de D10.
10. **Reglas del módulo de inspecciones que el código nuevo debe respetar** (`modulo-inspecciones.fuente.spec.ts`, sin editar): ningún id de ángulo entre comillas fuera de `plantilla-angulos.ts`; ningún número de umbral fuera de `umbrales-calidad.ts`; ningún `logger`/`console` con `ruta|path|filename|buffer|.jpg`.

**Columnas:** *Pruebas primero* = qué se escribe en rojo antes del código · *Verificación* = cómo se comprueba que terminó · *Cubre* = requisitos y criterios · *Dep.* = tareas previas · *Esf.* = esfuerzo relativo (S ≤ 1 h, M ≈ 2 h, L ≈ 3 h).

## Orden elegido y ajustes justificados

El orden sugerido (F0 a F9) se mantiene, con tres ajustes:

1. **F2 (backend) puede empezar tras T08**, sin esperar la puerta de la base (T09–T11): su trabajo usa el repositorio en memoria. La puerta de la base bloquea solo lo que habla con la BD real: el script de F6 y la ejecución de C. Así no se pierde tiempo mientras Sofía ejecuta A y B.
2. **La ejecución de C (T27) se hace después de la integración de F6** (T37–T38), no justo después de desplegar. Es el mismo orden que en HU15 (integración antes de C): C cambia una función compartida de HU09 y debe ir **de última**, con el backend desplegado y la integración ya verde. Por eso T27 está en F3 por tema pero depende de T38.
3. **Los casos SQL del candado (`E40`–`E47`) se escriben en T25**, junto a la migración C, y no en T07: antes de aplicar C esos casos dicen «omitida» (como `C01`–`C03` de HU15).

**Orden real de ejecución del SQL y puertas:** T02b nota lista → T04 consulta previa → T09 aviso A+B y consulta → **T10 A** → **T11 B + prueba ejecutable** → (código T12–T35) → **T26 backend desplegado y avisos** → T36–T38 integración → **T27 C, de última** → T40 pruebas manuales.

## Línea base (F0)

Medida el 2026-10-21 (T01) sobre la rama `feature/HU18-fotos-finales`, que equivale a `develop` (`3e1c87b`) más solo specs. Se usaron los binarios locales (`node_modules/.bin/tsc`, `vitest`, `oxlint`, `expo lint`) con Node 22.19 y npm 10.9.3; no se instaló nada ni se tocó `node_modules`, `package.json` ni `package-lock.json`. Ninguna orden escribe en la base ni en Storage. Los mensajes `ERROR` que salen en las pruebas del backend son registros esperados de pruebas de error, no fallos. Referencia de la línea de HU15 al cerrar: tsc backend y app en 0 errores, lint backend y app en 0 problemas; las pruebas variaron con las HU siguientes, por eso se vuelve a medir.

| Qué | Comando | Resultado en `develop` (`3e1c87b`) |
|---|---|---|
| `tsc` backend | `npx tsc --noEmit -p tsconfig.json` (en `backend/`) | **0 errores** |
| `tsc` app | `npx tsc --noEmit` (en `frontend/`) | **0 errores** |
| Pruebas backend | `npx vitest run` (en `backend/`) | **160 archivos, 4 098 pruebas, todas pasan** |
| Pruebas app | `npx vitest run` (en `frontend/`) | **111 archivos, 1 871 pruebas, todas pasan** |
| Lint backend | `npx oxlint src/ test/` (en `backend/`) | **0 errores, 0 advertencias** (`oxlint` sin salida) |
| Lint app | `npm run lint` (en `frontend/`) | **0 problemas** (`expo lint` sin salida) |

**Criterio (RNF-05):** al terminar, `tsc` sin errores, todas las pruebas verdes y lint no peor que esta línea base, en backend y app. Lo que HU18 añada debe estar limpio.

---

## Avance de la Fase 4 (hasta la puerta T09)

| Tarea | Estado | Commit |
|---|---|---|
| T01 línea base | ✅ | `9ea8eeb` (junto a los ajustes de `tasks.md` v2) |
| T02 avisos al equipo | ✅ | `ce1d7e3` |
| T02b nota para Credilondon y la profesora | ✅ | `3ae9829` |
| T03 aprobación | ✅ aprobada por Sofía | — |
| T04 consultas de solo lectura | ✅ | `ddf5045` |
| T05 migración A + verificación + reversa | ✅ | `ef04542` |
| T06 migración B + verificación + reversa | ✅ | `1ff889e` |
| T07 prueba ejecutable + servicio de prueba + limpieza | ✅ | `a318f07` |
| T08 validación estática | ✅ | el commit de «validación estática (T08)» |
| T09 consulta previa | ✅ ejecutada por Sofía | — |
| T10 migración A | ✅ ejecutada por Sofía | — |
| T11 migración B + prueba ejecutable | ✅ ejecutada por Sofía: `B-verificar` `todo_ok = true`; prueba 48/48 (`ok = true`) salvo `E60` «omitida» (`iniciar_eliminacion` → `ESQUEMA_NO_LISTO`, ver `resultado-migracion-B.md` y `consultas/02-diagnostico-esquema-hu33.sql`). **Condición D21 (cumplida el 2026-10-22):** `E60` en «ok» y el paso de eliminación de T38 pasado | — |
| T11b migración de HU33 (FK `lavaderos.usuario_id`) | ✅ **ejecutada por Sofía el 2026-10-21**: `verificar` `todo_ok = true`; `prueba-ejecutable.sql` 56/56 con **`E60` «ok»**; `test:hu33` 107/107 (ver `resultado-migracion-hu33-lavaderos.md`). **La condición D21 de T27 queda cumplida** | `64beb8b` |
| T12 dominio nuevo (tipo, motivos, tope) | ✅ | `d1dbc07` |
| T13 reglas y acceso por tipo | ✅ | `f807640` |
| T14 puerto y repositorio en memoria | ✅ (junto a T16: el puerto abstracto obliga a implementar ambos para que compile) | `9e71423` |
| T15 errores | ✅ | `cfc17a2` |
| T16 repositorio Supabase | ✅ | `9e71423` |
| T17 casos compartidos con tipo | ✅ | `6f95c19` |
| T18 vista de la final | ✅ | `bcef75a` |
| T19 abrir y leer la final | ✅ | `3ad1051` |
| T20 registrar y retirar excepciones | ✅ | `216730b` |
| T21 cerrar la final | ✅ | `e9faddc` |
| T22 foto inicial de guía | ✅ | `966237f`, `0c9e7f3` |
| T23 controlador, DTO y módulo (cierre de F2) | ✅ | `86708ba` |
| T24 capa 1 del candado (backend) | ✅ | `97f9c2a`, `4963cd2` |
| T25 migración C + verificación + reversa + E40–E47 | ✅ (escrita, **NO ejecutada**; guardia solo por md5; diff = solo el bloque ES425) | `aaa77d5`, `99053fb` |
| T26 backend desplegado | ✅ ejecutado por Sofía el 2026-10-22: la ruta de la final sin sesión → 401 | — |
| T27 migración C | ✅ ejecutada por Sofía el 2026-10-22: `C-verificar` `todo_ok = true`, md5 `3f92d5c3a909d5547f0c92fdc49bd372`, 86 filas, hash `b4ec1fd26c3f510886b1175a90ef7af2`; `prueba-ejecutable.sql` 56/56 claves, sin omitidas (`E60` y `E40`–`E47` en true). Ver `resultado-migracion-C.md` | — |
| T37 integración en seco | ✅ ejecutada por Sofía el 2026-10-22: PASS 27/27 | — |
| T38 integración real | ✅ ejecutada por Sofía el 2026-10-22: antes de C PASS 52/52 y 1 omitida (`ES425`, esperada); repetida después de C PASS 54/54 con `ES425` en PASS y limpieza en 0. Ver `resultado-integracion.md` | — |
| T41 README de la HU | ✅ | `e2963df` |
| T42 pulido de `avisos-equipo.md` | ✅ pulido; **el envío de cada aviso queda pendiente de confirmar por Sofía** | `f66137b` |
| T44 borrador de `pr-descripcion.md` (PR **no abierto**) | ✅ | `6ca63f9` |
| T28 dominio de la app | ✅ | `19bbce6` |
| T29 API y hooks de la app | ✅ | `3637fbf` |
| T30 parametrización mínima (`ListaAngulos` no se parametriza: `ListaAngulosFinal` nueva) | ✅ | `8f54f64` |
| T31 componentes nuevos (+ `ListaAngulosFinal`) | ✅ | `6a8a238` |
| T31b guía de foto inicial conforme al diseño §6 (miniatura ampliable; «Sin foto inicial de este ángulo»; error aparte) | ✅ | el commit de «guía de la foto inicial (T31b)» |
| T32 pantalla de la inspección final | ✅ | `8cf6d0f` |
| T33 tarjeta y botón de entrega (falla cerrado) | ✅ | `dcc91fa` |
| T34 pruebas de fuente y cierre de F4 | ✅ | `3ec30af` |
| Notas de F4 | `ListaAngulosFinal` queda como **componente adicional** (T30/T31: `ListaAngulos` no se parametriza). El cast `as unknown as Href` en `PanelConductor.tsx` y `PantallaDetalleServicioConductor.tsx` es **temporal**: se retira cuando se regeneren los tipos de rutas de expo-router (con la ruta `inspeccion-final/[servicioId]` ya registrada). El avance de la final solo se consulta y se pasa a la tarjeta con el servicio en `en_camino_regreso` (prueba de fuente). | — |
| T35 aviso de `lavado_terminado` | ✅ | `91c1f08` |
| T36 integración **reducida** (`test:hu18`, `hu18-seguridad`; **no ejecutado**) | ✅ escrita; la ejecuta Sofía en T37/T38 | `f5bce6e` |
| T39 y T39b pruebas manuales y preparación del servicio (`pruebas-manuales.md`) | ✅ | el commit de «pruebas manuales (T39, T39b)» |

**F2 cerrada el 2026-10-21:** `tsc` backend 0 errores · `vitest` 176 archivos / 4 281 pruebas, todas pasan (línea base: 160 / 4 098; +16 archivos y +183 pruebas, todos nuevos) · `oxlint` 0 errores y 0 advertencias. Las suites de la inicial no se editaron. La app no se tocó.

**Estado de la Fase 4:** T09 es la siguiente puerta de Sofía. T03 aprobada. Los `.sql` pasan el parseo de pglast 8.7 y la validación estática (`resultado-validacion-estatica.md`).

---

## F0 · Línea base y preparación

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T01 | ✅ 🤖 **Línea base.** Con tu OK para npm 11, medir `tsc`, `vitest` y lint de backend y app sobre la rama (equivale a `develop`, solo hay specs nuevas) **antes de tocar nada** y anotar los resultados en la tabla de arriba. No se arregla lo ajeno. | `specs/HU18-inspeccion-final/tasks.md` | — | Tabla completa; commit con las cifras | RNF-05 | — | S |
| T02 | ✅ 🤖 **Avisos al equipo (borradores).** Dejar el texto de cada aviso en `avisos-equipo.md`: (1) A y B, objetos nuevos sin tocar existentes; (2) C, HU09/HU15/HU08/HU22 por `ES425`; (3) trigger D21 sobre `inspecciones` y su excepción para HU33; (4) archivos de backend de HU09 (`servicios.module.ts`, `supabase-motor-estados.gateway.ts`, `mensajes-transicion.ts`); (5) archivos de app de otras HU; (6) HU17 por el texto del aviso; (7) HU13 por la parametrización por tipo. | `specs/HU18-inspeccion-final/avisos-equipo.md` | — | Un aviso por A+B, C, trigger, backend de HU09, app compartida, HU17, HU13 | RH18-57, RH18-101 | — | S |
| T02b | ✅ 🤖 **Nota para Credilondon y la profesora** (borrador, sin dependencia de C; debe estar lista **antes de T09**). Contenido: el cambio de alcance de la HU18 (sin kilometraje y sin IA; captura guiada con verificación humana del conductor; excepciones con motivo de lista cerrada y **tope provisional de 3**; candado hacia `vehiculo_entregado`); **qué se pide validar** (la lista de 5 motivos y el tope); y que la fila HU18 del backlog se actualizará después (T43). | `specs/HU18-inspeccion-final/nota-credilondon.md` | — | Revisión contra requirements (D1, D2, D6, D14, D15) | RH18-103, D14, D15 | — | S |
| T03 | ⛔ 👤 **Puerta de aprobación:** apruebas la línea base y este `tasks.md` (Fase 4). | — | — | Tu OK escrito | — | T01, T02, T02b | — |

## F1 · Base de datos (solo archivos: nada se ejecuta)

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T04 | ✅ 🤖 **Consultas de solo lectura.** `00-previas-solo-lectura.sql`: servicios en `en_camino_regreso` (total y sin final cerrada), `ES425` en uso, md5 de `cambiar_estado_servicio`, valores del enum `tipo`, finales existentes, existencia de la tabla de excepciones, **columnas de `inspecciones`** (para `correcciones_cliente`, `observaciones_conductor` y `updated_at`). `01-telemetria.sql`: excepciones por inspección (design §8) y tiempo entre `en_camino_regreso` y `cerrada_at`. | `specs/HU18-inspeccion-final/consultas/00-previas-solo-lectura.sql`, `consultas/01-telemetria.sql` | — | Sintaxis válida (`pglast`, como en HU15; con tu OK si hay que instalar algo); un solo JSON; ninguna sentencia que escriba | RH18-59, RH18-89, CA-36, CA-38 | T03 | S |
| T05 | ✅ 🤖 **Migración A + verificación + reversa.** Tabla `inspeccion_excepciones` (design §2.2), `CHECK` de motivos (los 5 de la lista), índice único parcial de activas, triggers de inmutabilidad (§2.3), permisos y RLS (§2.5) y **trigger `hu18_inspeccion_final_antes_update` con la excepción acotada** (§2.6). Guardia: se detiene si faltan las tablas de HU13, `es_conductor_de`, `hu13_cerrar_inspeccion` o las columnas `correcciones_cliente`/`observaciones_conductor`. | `supabase/migrations/20261021000000_hu18_a_excepciones.sql`, `specs/HU18-inspeccion-final/sql/A-verificar.sql`, `sql/A-reversa.sql` | `A-verificar.sql` se escribe primero (JSON con `todo_ok`: columnas, restricciones, índice, triggers, privilegios efectivos `anon.*`/`authenticated.*` vacíos salvo SELECT, políticas, columnas de `inspecciones`) | Encabezado «NO EJECUTADA»; LF; `pglast` sin errores; la reversa se niega si hay filas | RH18-40 a 43, RH18-63, RH18-64, RH18-67, RH18-82, RH18-86, CA-13, CA-33, CA-39, CA-40 | T04 | L |
| T06 | ✅ 🤖 **Migración B + verificación + reversa.** `hu18_registrar_excepcion`, `hu18_retirar_excepcion`, `hu18_cerrar_inspeccion_final` (con el **conteo efectivo** y la guardia `p_max_activas < cardinality(p_obligatorios)`, design §3.2 a §3.6) y `hu18_comparativo_final`. `SECURITY DEFINER`, `search_path`, `EXECUTE` solo `service_role`. | `supabase/migrations/20261021000100_hu18_b_funciones.sql`, `sql/B-verificar.sql`, `sql/B-reversa.sql` | `B-verificar.sql` primero (existencia, `prosecdef`, `search_path`, permisos de cada función) | Encabezado «NO EJECUTADA»; `pglast`; las funciones se leen contra design §3 línea a línea | RH18-32 a 37, RH18-47 a 49, RH18-70 a 74, CA-8 a CA-12, CA-23, CA-30 a CA-35, CA-37 | T05 | L |
| T07 | ✅ 🤖 **Prueba SQL ejecutable.** `prueba-ejecutable.sql` con `BEGIN … ROLLBACK` y helper de datos de prueba (patrón de `crear-servicio-prueba-inspeccion.sql` y `clonar-inspeccion-para-prueba.sql` de HU15): `E01`–`E03` apertura; `E10`–`E16` registro y tope; **`E17`** excepción → toma confirmada en el ángulo → otra excepción sin superar el tope; `E20`–`E25` cierre (exigidos, tope, lista parcial, tope ≥ obligatorias); `E26`–`E29` retiro y sustitución; `E30`–`E38` inmutabilidad (UPDATE/DELETE/TRUNCATE, también con rol de servicio); `E50`–`E55` comparativo (comparable, no comparable, sin base, final sin cerrar → 0 filas); **`E60`–`E63`** anonimización y trigger D21 (design §2.6). Sin cuenta de prueba, `E60` dice «omitida». | `sql/prueba-ejecutable.sql`, `sql/crear-servicio-prueba-final.sql`, `sql/limpiar-pruebas-hu18.sql` | La propia prueba es lo primero; cada caso tiene resultado esperado escrito | `pglast` sobre el archivo; cada `E##` mapeado a un criterio (ver trazabilidad); termina en error centinela y `ROLLBACK` | CA-1, CA-2, CA-8 a CA-13, CA-23, CA-30 a CA-35, CA-37, CA-40, CA-41 | T05, T06 | L |
| T08 | ✅ 🤖 **Validación estática** (pglast 8.7 en un venv fuera del repo: ver `resultado-validacion-estatica.md` y `sql/parsear-con-pglast.py` para el comando exacto) de todos los `.sql`: sintaxis, encabezado «NO EJECUTADA — la ejecuta Sofía», LF, ninguna sentencia destructiva fuera de las reversas, md5 de los cuerpos que se guardan en guardias. | — | — | Informe corto en el commit | RNF-01 | T05, T06, T07 | S |
| T09 | ✅ ⛔ 👤 **Aviso A+B y consulta previa.** Enviar el aviso (1) de T02, ejecutar `00-previas-solo-lectura.sql` en Supabase y pegarme el JSON. **Puerta:** confirmas que `inspecciones` tiene las columnas esperadas, `ES425` está libre y el enum `tipo` incluye `final`. | Tú | — | JSON pegado y revisado; se guarda en `resultado-previas.md` | RH18-55, RH18-59, CA-38 | T08 | S |
| T10 | ✅ ⛔ 👤 **Ejecutar A** y luego `sql/A-verificar.sql`. **Puerta:** `todo_ok = true`. Si falla, no sigas: `A-reversa.sql`. | A | `todo_ok = true` | `docs(HU18): resultado de la migración A` | RNF-01 | T09 | S |
| T11 | ✅ ⛔ 👤 **Ejecutar B**, `sql/B-verificar.sql` y `sql/prueba-ejecutable.sql` (con C sin aplicar: `E40`–`E47` aún no existen). **Puerta:** `todo_ok = true`, `ok = true`, sin claves con fallo, `E60` «ok» u «omitida» con motivo. Sin esto no se avanza a integración contra la BD. | B | Todo en verde | `docs(HU18): resultado de la migración B` | CA-1 a CA-13, CA-23, CA-30 a CA-35, CA-37, CA-40, CA-41 | T10 | M |
| T11b | ✅ ⛔ 👤 **Migración de HU33** `supabase/migrations/20261021000150_hu33_c_quitar_fk_lavaderos.sql` (quita la FK `lavaderos.usuario_id → auth.users`, que hace que `iniciar_eliminacion` responda `ESQUEMA_NO_LISTO` para toda cuenta). Pasos: aviso 8 de `avisos-equipo.md` → anotar `select count(*), count(usuario_id) from public.lavaderos` → ejecutar la migración → `specs/HU33-eliminacion-cuenta/sql/verificar-lavaderos-solo-lectura.sql` (`todo_ok = true`, `fk_que_bloquean_auth = []`) → **repetir `prueba-ejecutable.sql`** (ahora `E60` debe ser «ok») → `npm run test:hu33` (107/107). **Puerta.** Reversa: `sql/reversas/lavaderos-reversa.sql`. | Tú | — | JSON pegado; `E60` real; `test:hu33` 107/107 | RH18-68, CA-41 | T11 | M |

## F2 · Backend (con repositorio en memoria; todo bajo `backend/src/inspecciones/`)

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T12 | ✅ 🤖 **Dominio nuevo:** `tipo-inspeccion.ts` (`TipoInspeccion`, `CONTEXTO_INSPECCION`) y `excepciones.ts` (`MOTIVOS_EXCEPCION`, `LIMITES_EXCEPCIONES.maxActivas = 3`, `EXCEPCIONES_PROVISIONALES = true`). | `domain/tipo-inspeccion.ts`, `domain/excepciones.ts` (+ specs) | Los 5 motivos exactos y ningún otro; el tope es 3 y está marcado provisional; **los códigos coinciden con el `CHECK` de la migración A** (la prueba lee el `.sql`); el tope y los motivos no se repiten en otro archivo; el tope es menor que el número de obligatorias | Verde; `modulo-inspecciones.fuente.spec.ts` sin editar sigue verde | RH18-42, RH18-47, CA-8, CA-39 | T05, T08 | S |
| T13 | ✅ 🤖 **Parametrización de reglas y acceso con defaults idénticos:** parámetro final opcional `estadoRequerido` en `puedeCapturar`, `puedeSubirToma`, `decidirConfirmar`, `decidirDescartar`; `tipo = 'inicial'` en `cargarTomaDelServicio` y `exigir` (para la final traduce a `ESTADO_SERVICIO_INVALIDO_FINAL`). | `domain/reglas-captura.ts`, `application/acceso.ts` | `reglas-captura.spec.ts` y las del módulo **sin editar** (deben seguir verdes); casos nuevos de `reglas-captura` con `en_camino_regreso` y de `exigir` con `tipo = 'final'` | Suite de la inicial verde sin tocarla | RH18-02, RH18-60, RH18-61, CA-2, CA-16 | T12 | M |
| T14 | ✅ 🤖 **Puerto y repositorio en memoria.** Métodos nuevos del puerto: `tipo` opcional en `obtenerInspeccion`/`abrirInspeccion`; `listarAngulosConTomaInicial`, `obtenerTomaInicialVigente`, `listarExcepciones`, `registrarExcepcion`, `retirarExcepcion`, `cerrarInspeccionFinal`, `obtenerHitosEntrada`. El repositorio en memoria **imita los triggers y las funciones** (tope efectivo, sustitución, inmutabilidad de la cerrada). | `application/inspecciones.repositorio.ts`, `testing/repositorio-en-memoria.ts` (+ spec **nuevo** `testing/repositorio-en-memoria.final.spec.ts`; el spec existente no se edita) | El repositorio en memoria **rechaza** lo que rechazan los triggers: excepción en inspección cerrada, ángulo no exigido, ángulo con toma confirmada, tope efectivo, cierre sin faltantes; `inspecciones.module.spec.ts` (usa este repositorio) sigue verde | Verde; spec existente del repositorio en memoria sin editar | RH18-32 a 35, RH18-47 a 49, CA-12, CA-30, CA-34 | T12, T13 | L |
| T15 | ✅ 🤖 **Errores:** `ESTADO_SERVICIO_INVALIDO_FINAL`, `MOTIVO_NO_VALIDO`, `EXCEPCION_NO_PERMITIDA`, `EXCEPCION_YA_REGISTRADA`, `TOPE_EXCEPCIONES` (con `max`), `FALTAN_ANGULOS` (con `faltan`); `traducirErrorBase` gana `H1802`–`H1809` y `23514` con `motivo`. | `application/errores-inspeccion.ts` (+ `errores-inspeccion.spec.ts`, solo se **añaden** casos; los existentes no se editan), `presentation/filtro-errores-inspeccion.ts` si hace falta | Un caso por código SQLSTATE y por código HTTP; nunca el mensaje crudo de la base | Verde | RH18-48, sección 15, CA-8, CA-30 | T12 | S |
| T16 | ✅ 🤖 **Repositorio Supabase:** `tipo` opcional (defaults `inicial`; hoy fijos en `supabase-inspecciones.repositorio.ts:113,123`), llamadas RPC a `hu18_*` con `p_obligatorios`, `p_opcionales`, `p_max_activas` y `p_version`, lectura de excepciones, toma inicial vigente (inspección inicial **cerrada**), hitos de entrada. | `infrastructure/supabase-inspecciones.repositorio.ts` (+ `supabase-inspecciones.repositorio.final.spec.ts` nuevo) | Con cliente falso: la consulta de inicial sigue exacta (`.eq('tipo','inicial')` por defecto); `final` filtra `final`; traducción de errores; respuestas con forma rota → 503, no `TypeError` | Verde; `supabase-inspecciones.repositorio.spec.ts` existente sin editar | RH18-21, RH18-22, RH18-60, RH18-61, CA-16 | T14, T15 | M |
| T17 | ✅ 🤖 **Casos de uso compartidos con `tipo` opcional:** `SubirToma` (campo de la entrada), `ConfirmarToma`, `DescartarToma`, `ObtenerUrlFoto` (último parámetro). Sin tocar `abrir`, `obtener` ni `cerrar` de la inicial. | `application/subir-toma.use-case.ts`, `confirmar-toma.use-case.ts`, `descartar-toma.use-case.ts`, `obtener-url-foto.use-case.ts` | **Todos los specs existentes de estos casos sin editar**; casos nuevos con `tipo = 'final'` (estado del servicio, ruta de la inspección, calidad y advertencias) | Verde la suite de la inicial | RH18-10 a 14, RH18-30, CA-3, CA-4, CA-16 | T13, T16 | M |
| T18 | ✅ 🤖 **Vista de la final** (`construirVista` + `exigido`, `tieneFotoInicial`, `excepcion`, `excepcionesActivas` **efectivas**, `maxExcepciones`, `motivos`, `faltan`, `puedeCerrar`, `hitos` solo admin). | `application/vista-inspeccion-final.ts` (+ spec) | Efectivas vs activas (excepción + toma confirmada en el ángulo); exigidos con y sin inicial cerrada (D17); sin `undefined`; sin ruta de Storage ni `claveToma`; `hitos` ausente para conductor | Verde; `vista-inspeccion.spec.ts` sin editar | RH18-32, RH18-34, RH18-48, RH18-89, CA-30, CA-35, CA-36 | T14 | M |
| T19 | ✅ 🤖 **Abrir y obtener la final.** | `application/abrir-inspeccion-final.use-case.ts`, `application/obtener-inspeccion-final.use-case.ts` (+ specs) | Idempotencia; estado ≠ `en_camino_regreso` → 409; conductor ajeno/servicio inexistente → mismo 404; cliente → 403; admin solo lee y recibe `hitos` | Verde | RH18-01 a 03, RH18-80 a 82, CA-1, CA-2, CA-14, CA-15, CA-36 | T14, T18 | M |
| T20 | ✅ 🤖 **Registrar y retirar excepción.** Respuesta temprana de tope con **conteo efectivo**; idempotencia por (ángulo, motivo); validación de ángulo (plantilla) y motivo (lista). | `application/registrar-excepcion.use-case.ts`, `application/retirar-excepcion.use-case.ts` (+ specs) | Motivo fuera de lista → 400; ángulo no exigido → 409; ángulo con toma confirmada → 409; tope; **excepción → toma confirmada → otra excepción sin superar el tope**; retiro; inspección cerrada → 409 | Verde | RH18-40 a 44, RH18-47 a 49, CA-8, CA-9, CA-30, CA-33, CA-34 | T15, T19 | L |
| T21 | ✅ 🤖 **Cerrar la final.** Calcula `p_obligatorios`/`p_opcionales` de la plantilla, respuesta temprana (faltan, tope), llama a la función; si cierra, **log** `INSPECCION_FINAL_CERRADA inspeccion=<id> excepciones=<n>` sin datos personales. | `application/cerrar-inspeccion-final.use-case.ts` (+ spec) | Cierra con fotos; cierra con ≤ 3 excepciones; falta algo → `FALTAN_ANGULOS` con lista; no cierra con todo en excepciones; idempotente; **espía del logger**: solo código y conteos; ningún import de IA/visión | Verde | RH18-31 a 37, RH18-44, RH18-49, CA-5, CA-10 a CA-12, CA-27, CA-32 | T20 | M |
| T22 | ✅ 🤖 **Foto inicial de guía.** | `application/obtener-foto-inicial-guia.use-case.ts` (+ spec) | Con inicial cerrada y toma confirmada → `{disponible:true,url,expiraEnSegundos}`; sin toma, sin inicial o inicial no cerrada → `{disponible:false}` sin error; final no abierta → 404; conductor ajeno → 404; admin y cliente → 403; la URL no se registra | Verde | RH18-20 a 23, CA-6, CA-7, CA-35 | T16 | M |
| T23 | ✅ 🤖 **Controlador, DTO y módulo.** `InspeccionFinalController` (rutas de design §5.4), `RegistrarExcepcionDto`, registro en `inspecciones.module.ts` (proveedores nuevos, controlador). Cierra F2: con tu OK, `tsc`, `vitest` y `oxlint` del backend contra la línea base. | `presentation/inspeccion-final.controller.ts`, `presentation/dto/registrar-excepcion.dto.ts`, `inspecciones.module.ts` (+ `inspeccion-final.controller.spec.ts`, `inspeccion-final.controller.fuente.spec.ts`, `inspecciones.module.final.spec.ts` nuevos) | Tabla rol × ruta (404/403/200); contrato de fuente: `@PermitePoliticasPendientes`, `@Roles`, `ParseUUIDPipe`, sin `Throttle` con nombre, sin URLs ni rutas en logs; módulo resuelve los casos nuevos; **`inspecciones.module.spec.ts` y `modulo-inspecciones.fuente.spec.ts` sin editar** | Backend sin errores nuevos de `tsc`, pruebas verdes, lint no peor que T01 | RH18-06, RH18-80 a 84, RH18-87, CA-7, CA-14, CA-15, CA-16, CA-27 | T17 a T22 | L |

## F3 · Candado `ES425`

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T24 | ✅ 🤖 **Capa 1 del candado (backend).** `PrecondicionInspeccionFinalCerrada` (destino `vehiculo_entregado`, rol `conductor`, **falla cerrado**), exportada por `InspeccionesModule`; `servicios.module.ts` importa `InspeccionesModule` y arma `[reporteAceptado, inspeccionFinal]` (patrón de `PrecondicionReporteAceptado`, design §5.9); `MSG_INSPECCION_FINAL_NO_CERRADA`; `case 'ES425'` en el gateway. | `backend/src/inspecciones/infrastructure/precondicion-inspeccion-final-cerrada.ts`, `backend/src/inspecciones/inspecciones.module.ts`, `backend/src/servicios/servicios.module.ts`, `backend/src/servicios/domain/mensajes-transicion.ts`, `backend/src/servicios/infrastructure/supabase-motor-estados.gateway.ts` (+ specs; los del gateway y la matriz se **amplían, no se editan**) | Admin y `sistema` no se afectan; conductor sin final / final en curso → `ConflictException`; error de la base → se propaga (falla cerrado); `ES425` → 409 con el mensaje; **prueba de ciclo:** se compila `ServiciosModule` + `InspeccionesModule` juntos y ningún archivo de `inspecciones/` importa `servicios.module`; `matriz-transiciones.spec.ts` sin editar | Verde; `transicion-servicio.controller.spec.ts` sin editar | RH18-50, RH18-52, RH18-58, CA-17, CA-21 | T23 | M |
| T25 | ✅ 🤖 **Migración C + verificación + reversa + casos `E40`–`E47`.** Bloque `ES425` exactamente como design §4.1, tras el bloque `ES424`. **Solo guardia por md5** (`665474b6…` o el nuevo, calculado con `specs/HU15-reporte-estado-inicial/sql/comprobar_md5.py`); **no falla** por servicios en `en_camino_regreso`. `C-verificar.sql` **solo informa** cuántos servicios en `en_camino_regreso` quedan sin final cerrada y comprueba 86 filas + hash de la matriz. `C-reversa.sql` restaura el cuerpo de HU15-C. | `supabase/migrations/20261021000200_hu18_c_candado_es425.sql`, `sql/C-verificar.sql`, `sql/C-reversa.sql`, `sql/prueba-ejecutable.sql` (se amplía) | `C-verificar.sql` y `E40`–`E47` primero: conductor sin final → `ES425`/`inspeccion_final_no_cerrada`; con final cerrada pasa; admin con motivo pasa y queda en historial; sin motivo → `ES400`; repetir la transición → «idempotente»; matriz intacta | Encabezado «NO EJECUTADA»; `pglast`; el cuerpo nuevo difiere del de HU15-C solo en el bloque (diff) | RH18-51 a 57, RH18-59, CA-18 a CA-21 | T24, T11 | L |
| T26 | ✅ ⛔ 👤 **Desplegar el backend de HU18** (`npm run build` y `docker restart lavacarti-backend`; `dist` se monta) y **enviar el aviso (2)** a quien tenga HU09 y HU15 (y HU08/HU22, que pasan por el motor). **Puerta:** `GET /servicios/<uuid>/inspeccion-final` sin sesión → 401; el backend arranca sin errores; aviso enviado. | Tú | — | Resultado pegado | RH18-57 | T23, T24, T25 | S |
| T27 | ✅ ⛔ 👤 **Ejecutar C, de última.** Solo si: T26 hecho, **T38 (integración) en verde**, el JSON de T09 sin servicios sin final en `en_camino_regreso` (o con ellos ya terminados o con acuerdo de usar el bypass) **y la condición obligatoria de D21: `E60` en «ok» (no «omitida») en la ejecución de T11, o el paso de eliminación de cuenta de T38 ya pasado** (RH18-68, CA-41). Probar antes los `SELECT` de la guardia y `C-verificar.sql` (solo lectura). Ejecutar C, `C-verificar.sql` y `prueba-ejecutable.sql` completa. **Puerta:** `todo_ok = true`, matriz 86 filas con el mismo hash, `E40`–`E47` en «ok». **Condición HU33 (E60 real):** antes de C debe haberse ejecutado la migración `20261021000150_hu33_c_quitar_fk_lavaderos.sql` (T11b) y repetido `prueba-ejecutable.sql` con `E60` en «ok» (ya no «omitida»); `npm run test:hu33` debe seguir en 107/107. | C | Todo en verde | `docs(HU18): resultado de la migración C` | RH18-51 a 57, RH18-68, CA-18 a CA-21, CA-41 | T26, T38 | S |

## F4 · App (Expo Go, `frontend/src/`)

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T28 | 🤖 **Dominio de la app:** tipos de la vista final, catálogo de errores nuevos (`mensajeParaCodigo`), ayudantes de excepciones, y `accionesDeTarjeta` con el caso `en_camino_regreso` (4.º argumento opcional `avanceFinal`) y destino `'inspeccion_final'`. | `features/inspeccion/domain/tiposFinal.ts`, `features/inspeccion/domain/excepciones.ts`, `features/inspeccion/domain/errores.ts`, `features/conductor/domain/accionesTarjeta.ts` | **Todas las pruebas existentes de `accionesTarjeta` y `errores` sin editar**; casos nuevos: «Iniciar/Continuar/Revisar y cerrar inspección final», sello «Inspección final completa», sin avance conocido | Verde | RH18-91, RH18-92, CA-22, CA-25 | T23 | M |
| T29 | 🤖 **API y hooks:** `inspeccionFinalApi.ts` (con la misma `traducir`), `useInspeccionFinal` (última vista, `sinConexion`, sin cola), `useFotoInicialGuia` (refresca al expirar), `useAvanceInspeccionFinal` (`comprobacion: 'cargando' \| 'ok' \| 'error'`; **falla cerrado**; un error limpia el avance anterior). | `features/inspeccion/infrastructure/inspeccionFinalApi.ts`, `features/inspeccion/application/useInspeccionFinal.ts`, `useFotoInicialGuia.ts`, `useAvanceInspeccionFinal.ts` (+ tests) | Con `fetch` falso: 401, 403, 404, 409, red caída; **error de red en el avance → `comprobacion = 'error'` y nunca `cerrada = true`**; tras un error, el avance viejo no sobrevive; sin conexión: cierre y excepción fallan, la vista se conserva | Verde | RH18-56, RH18-95, CA-22, CA-26 | T28 | M |
| T30 | 🤖 **Parametrización mínima de componentes existentes** con valores por defecto iguales: `CapturaAngulo` (`guia?: ReactNode`), `RevisionToma` (`api?`), `useSubirToma` (`api?`), `ListaAngulos` (props opcionales de excepción/exigido). | `features/inspeccion/presentation/CapturaAngulo.tsx`, `RevisionToma.tsx`, `ListaAngulos.tsx`, `features/inspeccion/application/useSubirToma.ts` | Las pruebas existentes de estos archivos **sin editar**; casos nuevos: sin `guia`/`api` el render es idéntico | Verde | RH18-15, RH18-60, CA-16 | T28 | M |
| T31 | 🤖 **Componentes nuevos:** `GuiaFotoInicial` (miniatura ampliable, «Sin foto inicial de este ángulo»), `SelectorExcepcion` (lista cerrada, **sin campo de texto**), `ResumenInspeccionFinal` (foto o excepción por ángulo, contador `n de máx`, cierre con toque explícito). | `features/inspeccion/presentation/GuiaFotoInicial.tsx`, `SelectorExcepcion.tsx`, `ResumenInspeccionFinal.tsx` (+ tests de fuente) | Contrato de fuente: tokens y `tipografia`, sin hexadecimales, sin reloj del teléfono, sin `NaN`/`undefined`/`null`, táctiles ≥ 44 dp, etiquetas accesibles; **el selector no tiene `TextInput`** | Verde | RH18-20, RH18-31, RH18-40, RH18-93, RH18-94, CA-8, CA-25, CA-28 | T29, T30 | L |
| T32 | 🤖 **Pantalla `app/inspeccion-final/[servicioId].tsx`:** lista → captura (con guía) → revisión → excepción → resumen/cierre; retiro de excepción; estados de carga, error, sin conexión y vacío. | `frontend/src/app/inspeccion-final/[servicioId].tsx` (+ test de fuente) | Contrato de fuente (terminología D10: nada de «evidencias del lavado» ni «vehículo terminado»; sin hexadecimales; sin reloj); cliente sin acceso: la ruta no ofrece nada | Verde | RH18-90, RH18-92, RH18-93, RH18-95, CA-14, CA-25, CA-26 | T31 | L |
| T33 | 🤖 **Tarjeta y botón de entrega (falla cerrado).** `ModuloServiciosAsignados` mapea el destino nuevo; `PantallaDetalleServicioConductor` deshabilita «Confirmar Entrega del Vehículo» salvo con la final **comprobada y cerrada**, con tres mensajes (design §6.3) y «Reintentar». | `features/conductor/presentation/ModuloServiciosAsignados.tsx`, `PantallaDetalleServicioConductor.tsx` (+ tests) | `obtenerAccionSiguiente('en_camino_regreso')` de `useTransicionServicio.spec.ts` **sin editar**; casos nuevos: cerrada → habilitado; sin cerrar → deshabilitado con motivo; **error de red o de carga → deshabilitado con «No se pudo comprobar la inspección final»**; comprobación en curso → deshabilitado | Verde; el bloqueo de la UI no sustituye al backend (prueba de que el 409 se muestra) | RH18-56, RH18-91, CA-22 | T29, T32 | M |
| T34 | 🤖 **Pruebas de fuente y cierre de F4:** terminología, tokens, reloj, ruta de la inspección inicial intacta; con tu OK, `tsc`, `vitest` y `npm run lint` de la app contra la línea base de T01. | `frontend/src/features/inspeccion/inspeccion-final.fuente.test.ts` | Falla si aparece «evidencias del lavado» o «vehículo terminado» en archivos de la final, o «fotos finales» en HU16/17 | App sin errores nuevos de `tsc`; pruebas verdes; lint no peor que T01 | RH18-92, RH18-93, CA-16, CA-25, CA-28 | T33 | M |

## F5 · Texto de HU17

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T35 | 🤖 **Corregir el aviso de `lavado_terminado`** en sus 3 sitios («…Revisa las fotografías finales del resultado.» → «…Revisa la evidencia del lavado.») y avisar a quien hizo HU17. Sin tocar lógica. | `frontend/src/features/servicios/domain/notificacionesLavado.ts` (líneas 30 y 67), `frontend/src/features/servicios/application/NotificacionesLavadoContext.tsx` (línea 244), `frontend/src/features/servicios/application/notificaciones-lavado.fuente.test.ts` (caso nuevo) | Prueba de fuente: exige la frase nueva y **prohíbe la antigua** en los 3 sitios (en rojo hasta el cambio); las pruebas existentes de HU17 sin editar | Verde | RH18-101, CA-24 | T03 | S |

## F6 · Script de integración (no se ejecuta contra la BD compartida)

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T36 | 🤖 **`probar-flujo-hu18.mjs`** (patrón de `probar-flujo-hu15.mjs` y su módulo de seguridad): cuentas desechables, **imágenes sintéticas por código**, abre la final, sube y confirma tomas, registra y retira excepciones, prueba el tope y la sustitución, cierra, prueba el candado (409 y `ES425`), el bypass del admin con motivo, 403 del cliente, 404 del conductor ajeno, la consulta de HU19 (`hu18_comparativo_final`), y el **paso de eliminación de cuenta con una final cerrada (`E60` real)**. Modos `--prueba-en-seco` (solo lectura, **también lista** el paso de eliminación sin ejecutarlo) y `--confirmo`; limpia lo que crea. **No lo ejecuto.** *Nota:* si el tiempo aprieta, el script puede reducirse a lo esencial (flujo feliz, candado, 403/404 y eliminación de cuenta con final cerrada); **lo decide Sofía**, no se reduce por cuenta propia. | `backend/scripts/probar-flujo-hu18.mjs`, `backend/scripts/hu18-seguridad.mjs` (+ prueba del módulo de seguridad), script `test:hu18` en `backend/package.json` solo si lo apruebas | El módulo de seguridad se prueba primero: se niega a correr sin `--confirmo`, contra una base que no sea la esperada o con cuentas que no sean desechables | `node --check` y la prueba del módulo de seguridad; revisión de que nada escribe en `--prueba-en-seco` | CA-3, CA-6 a CA-15, CA-17 a CA-19, CA-30 a CA-35, CA-41 | T23, T24 | L |
| T37 | ✅ ⛔ 👤 **Integración en seco:** `npm run test:hu18 -- --prueba-en-seco` (o `node backend/scripts/probar-flujo-hu18.mjs --prueba-en-seco`). **Cómo:** con el backend desplegado (T26) y A y B ejecutadas (T10, T11). **Puerta:** lista los pasos y no escribe nada. | Tú | — | Salida pegada | — | T26, T36 | S |
| T38 | ✅ ⛔ 👤 **Integración real, sin C:** `… -- --confirmo` con cuentas desechables. **El paso de eliminación de cuenta con una final cerrada NO es opcional** (es la comprobación real de `E60` y de D21): se ejecuta en esta tarea. Los casos del candado (`ES425`) se saltan o fallan «esperado» porque C aún no está aplicada; el candado del backend (capa 1) sí se prueba. **Puerta:** todo en verde, el paso de eliminación pasado y la limpieza hecha. **Antes de esta integración debe estar ejecutada la migración de HU33 (T11b)**: sin ella la eliminación de cuenta responde `ESQUEMA_NO_LISTO` y el paso obligatorio no puede pasar. | Tú | — | Salida pegada | CA-3, CA-6 a CA-15, CA-30 a CA-35, CA-41 | T37 | M |

## F7 · Pruebas manuales en Expo Go

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T39 | 🤖 **Redactar la lista de pruebas manuales** (la de abajo, con pasos y resultado esperado) en un archivo propio y la tabla de resultados por plataforma. | `specs/HU18-inspeccion-final/pruebas-manuales.md` | — | Lista M-01 a M-22 completa | CA-3, CA-6, CA-14, CA-15, CA-22, CA-26, CA-28 | T34 | S |
| T39b | 🤖 **Preparación del servicio de prueba.** Dejar por escrito en `pruebas-manuales.md` cómo conseguir un servicio en `en_camino_regreso` con una **inspección inicial cerrada y con fotos reales** para M-01 a M-18. Evaluar y documentar las dos opciones —(A) reutilizar `clonar-inspeccion-para-prueba.sql` de HU15; (B) avanzar los estados con el bypass del admin y motivo— con sus riesgos (fotos en Storage, `ES424`, cuentas de prueba, limpieza con `limpiar-pruebas-hu18.sql`), qué hace Sofía en Supabase y qué hace en la app. `crear-servicio-prueba-final.sql` (T07) produce ese estado si es posible. | `specs/HU18-inspeccion-final/pruebas-manuales.md` | — | Cada opción con pasos, riesgos y limpieza; revisión contra T07 | CA-3, CA-6, CA-35 | T07, T39 | M |
| T40 | ⛔ 👤 **Ejecutar las pruebas manuales** en iPhone y Android con cuentas y servicio desechables (preparados según T39b), **después de ejecutar C (T27)**. **Puerta:** M-01 a M-22 en «ok», o lo pendiente documentado. | Tú | — | Tabla de resultados pegada | Todos los M-xx | T27, T39, T39b | L |

### Lista de pruebas manuales (resumen; el detalle va en `pruebas-manuales.md`)

| N.º | Pasos | Resultado esperado |
|---|---|---|
| M-01 | Con un servicio en `en_camino_regreso`, abrir la tarjeta del conductor y pulsar «Iniciar inspección final». | Lista de ángulos con los 10 obligatorios marcados y contador de excepciones `0 de 3`. |
| M-02 | Abrir el ángulo de frente: ver la miniatura de la foto inicial al lado, ampliarla, tomar la foto y confirmarla. | La miniatura se ve y se amplía; la toma pasa a «confirmada»; sin errores. |
| M-03 | Repetir M-02 con el celular en horizontal. | La guía queda en el panel lateral, sin tapar la silueta ni el obturador. |
| M-04 | Abrir un ángulo opcional sin foto inicial (por ejemplo baúl). | «Sin foto inicial de este ángulo»; no se exige; no ofrece excepción. |
| M-05 | Abrir la final de un servicio **sin inspección inicial cerrada** (si hay servicio de prueba). | Se exigen los 10 obligatorios; ninguna miniatura; sin error. |
| M-06 | En un ángulo exigido, elegir «No puedo tomar esta foto» y un motivo. | Solo los 5 motivos de la lista, sin campo de texto; el ángulo muestra su motivo; contador `1 de 3`. |
| M-07 | Registrar 3 excepciones y probar una cuarta. | La cuarta se rechaza con mensaje claro (409); el contador queda en `3 de 3`. |
| M-08 | Retirar una excepción. | El ángulo vuelve a pendiente; el contador baja. |
| M-09 | Registrar una excepción en un ángulo y después tomar y confirmar una foto en el mismo. | El contador baja (la sustituida ya no cuenta); se puede registrar otra excepción; al cerrar, la excepción sustituida no aparece como activa. |
| M-10 | Cerrar con ángulos pendientes y luego completos. | Pendientes: no deja cerrar o responde con la lista de faltantes; completos: cierra y aparece «Inspección final completa». |
| M-11 | Con la final cerrada, intentar repetir una toma, registrar o retirar una excepción. | Mensaje claro de inspección cerrada; nada cambia. |
| M-12 | En `en_camino_regreso` con la final **sin cerrar**, mirar el botón de entrega. | «Confirmar Entrega del Vehículo» deshabilitado con «Primero cierra la inspección final» y acceso a ella. |
| M-13 | Con la final cerrada, pulsar «Confirmar Entrega del Vehículo». | Habilitado; el servicio pasa a `vehiculo_entregado`. |
| M-14 | En la pantalla de entrega, activar modo avión y volver a abrirla. | Botón **deshabilitado** con «No se pudo comprobar la inspección final» y «Reintentar»; al reconectar y reintentar, se habilita si la final está cerrada. |
| M-15 | En la inspección final, activar modo avión: intentar cerrar y registrar una excepción; subir una foto y reconectar. | Cerrar y excepción muestran el error de conexión y no se encolan; la última vista sigue visible; la foto se reintenta con la misma clave, sin duplicarse. |
| M-16 | Con la cuenta del cliente dueño del servicio, buscar cualquier acceso a la inspección final. | No hay pantalla ni dato de la final; las rutas responden 403. |
| M-17 | Con la cuenta de administrador, consultar la final y sus excepciones (por la API o la consulta SQL de telemetría). | Solo lectura; se ve la hora de entrada a `en_camino_regreso`, `cerrada_at` y su diferencia; escribir da 403. |
| M-18 | Con un servicio en `en_camino_regreso` sin final, el administrador pasa a `vehiculo_entregado` con motivo (≥ 10 caracteres). | Pasa y queda en `historial_estados`; sin motivo falla. |
| M-19 | Repetir lista, captura, selector de excepción y resumen a ~320 dp y con texto grande. | Nada se desborda, sin `NaN`/`undefined`/`null`, táctiles ≥ 44 dp. |
| M-20 | **No regresión:** hacer una inspección **inicial** completa, el reporte, la aceptación del cliente y «Llevar al lavadero». | Todo se comporta exactamente como antes. |
| M-21 | Revisar los textos de la final y el aviso del cliente al llegar a `lavado_terminado`. | Nunca «evidencias del lavado» ni «vehículo terminado» en la final; el aviso dice «Revisa la evidencia del lavado». |
| M-22 | (Con el script de integración) eliminar la cuenta desechable de un cliente con un servicio entregado y la final cerrada. | La eliminación termina sin error; la final sigue cerrada. |

## F8 · Documentación

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T41 | ✅ 🤖 **README de la HU:** qué hace y qué no hace (sin IA, sin km), flujo del conductor, excepciones y tope provisional, candado y bypass del admin (instructivo sin pantalla, con el motivo de ≥ 10 caracteres), consulta de HU19, privacidad y retención pendiente, cómo verificar, riesgo D19 y la consulta de tiempo. | `specs/HU18-inspeccion-final/README.md` | — | Revisión contra requirements | D1 a D21 | T38 | M |
| T42 | ✅ 🤖 **Pulido de `avisos-equipo.md`** con lo ocurrido (HU09/HU15 por `ES425`; HU17 por el texto; HU33 por el trigger; HU13 por la parametrización): destinatario, objeto y fecha. (La nota para Credilondon y la profesora ya se redactó en T02b.) | `specs/HU18-inspeccion-final/avisos-equipo.md` | — | Cada aviso con destinatario, objeto y fecha | RH18-57, RH18-101 | T27 | S |
| T43 | ⏸ 🤖 **Tarea D14 (diferida): actualizar la fila HU18 de `docs/backlog/product-backlog.md`** (quitar «lectura del kilometraje final» y «la IA elabore el reporte»). **No se hace** hasta que me lo ordenes, después de comunicar a Credilondon y a la profesora. | `docs/backlog/product-backlog.md` | — | La fila ya no menciona km ni IA | RH18-103, CA-29 | T42 + tu OK | S |
| T44 | ✅ 🤖 **Borrador de la descripción del PR** (resumen, riesgos, migraciones y orden, avisos, cómo verificar, lo que no se hizo). **No se abre el PR.** | `specs/HU18-inspeccion-final/pr-descripcion.md` | — | Revisión | — | T41, T42 | S |

## F9 · Verificación final

| ID | Tarea | Archivos | Pruebas primero | Verificación | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|---|
| T45 | 🤖 **Revisión final** (con tu OK): `tsc`, `vitest` y lint de backend y app **contra la línea base de T01**; las suites de la inicial corridas sin editar (design §10.2); `cuenta.controller.spec.ts` verde; **búsqueda de llaves, URLs y datos personales** en logs y en el diff (`git diff develop…HEAD`); **verificación de que lo inicial no cambió** (diff de `inspecciones.controller.ts`, `abrir/obtener/cerrar-inspeccion.use-case.ts` y de las rutas de la inicial: vacío); lista de archivos de otras HU tocados. | `specs/HU18-inspeccion-final/resultado-verificacion.md` | — | Tabla antes/después sin empeoramiento; diff de la inicial vacío | RNF-04, RNF-05, RH18-60, RH18-87, CA-16, CA-27 | T40, T43 | M |
| T46 | ⛔ 👤 **Pruebas de cierre:** `npm run test:hu33` (107/107), `test:hu13` (con `VISION_ACTIVA=false`), `test:hu15` y `test:hu09` (si aplican); `prueba-ejecutable.sql` de HU13 y HU15 y sus `B-verificar` sin cambios; `prueba-ejecutable.sql` de HU18 completa. **Puerta:** todo verde. Como la migración de HU33 (T11b) cambia el esquema de cuentas, `test:hu33` debe dar **107/107 después** de ejecutarla. | Tú | — | Salidas pegadas | CA-16, CA-18 a CA-21, CA-40, CA-41 | T45 | M |
| T47 | ⛔ 👤 **Cierre de la HU:** apruebas el resultado; decides cuándo hacer push y abrir el PR. Hasta entonces, nada sale del equipo local. | Tú | — | Tu OK | — | T46 | — |

---

## Trazabilidad de criterios de aceptación

| CA | Tareas |
|---|---|
| 1 Apertura | T05, T07, T19, T23, T36 |
| 2 Estado inválido | T07, T13, T19 |
| 3 Captura | T17, T23, T36, T40 (M-02) |
| 4 Calidad | T17 |
| 5 Sin IA | T21, T23 |
| 6 Guía | T22, T31, T36, T40 (M-02, M-04) |
| 7 Conductor ajeno sin URL | T22, T23, T36 |
| 8 Excepción y lista cerrada | T05, T06, T07, T12, T15, T20, T31 |
| 9 Excepción en ángulo no exigido | T07, T20 |
| 10 Cierre | T06, T07, T21, T36, T40 (M-10) |
| 11 Cierre con excepciones | T21 |
| 12 Cierre atómico y concurrente | T06, T07, T14, T21 |
| 13 Inmutabilidad | T05, T07 |
| 14 Cliente no ve nada | T19, T23, T32, T36, T40 (M-16) |
| 15 Vista admin | T19, T23, T36, T40 (M-17) |
| 16 No regresión de la inicial | T01, T13, T16, T17, T30, T34, T45, T46, T40 (M-20) |
| 17 Candado en el backend | T24, T36 |
| 18 ES425 atómico | T25, T27, T46 |
| 19 Bypass del admin | T25, T27, T36, T40 (M-18) |
| 20 Idempotencia del motor | T25, T27 |
| 21 Matriz intacta | T24, T25, T27 |
| 22 Botón de entrega (falla cerrado) | T28, T29, T33, T40 (M-12, M-13, M-14) |
| 23 Dato para HU19 | T06, T07 |
| 24 Texto del aviso | T35, T40 (M-21) |
| 25 Terminología | T28, T31, T32, T34, T40 (M-21) |
| 26 Sin conexión | T29, T32, T40 (M-14, M-15) |
| 27 Logs sin datos personales | T21, T23, T45 |
| 28 Interfaz | T31, T34, T40 (M-19) |
| 29 Documentación | T43 (diferida) |
| 30 Tope (conteo efectivo) | T05, T06, T07 (`E17`), T14, T18, T20, T36 |
| 31 Tope en el cierre | T06, T07 |
| 32 No cierra con todo en excepciones | T06, T07, T21 |
| 33 Retiro sin borrado | T05, T07, T20 |
| 34 Sustitución por toma | T06, T07, T20, T40 (M-09) |
| 35 Sin inspección inicial | T06, T07, T18, T22, T40 (M-05) |
| 36 Tiempo consultable | T04, T18, T40 (M-17) |
| 37 Sin comparación (bypass) | T06, T07 |
| 38 Consulta previa | T04, T09 |
| 39 Motivos | T05, T07, T12 |
| 40 Inmutabilidad total (D21) | T05, T07 (`E61`–`E63`) |
| 41 Anonimización con final cerrada | T05, T07 (`E60`), T36, T38, T40 (M-22) |

## Resumen de esfuerzo relativo

| Fase | Tareas | S | M | L |
|---|---|---|---|---|
| F0 | T01–T03 (con T02b) | 3 | — | — |
| F1 | T04–T11 | 4 | 1 | 3 |
| F2 | T12–T23 | 2 | 7 | 3 |
| F3 | T24–T27 | 2 | 1 | 1 |
| F4 | T28–T34 | — | 5 | 2 |
| F5 | T35 | 1 | — | — |
| F6 | T36–T38 | 1 | 1 | 1 |
| F7 | T39–T40 (con T39b) | 1 | 1 | 1 |
| F8 | T41–T44 | 3 | 1 | — |
| F9 | T45–T47 | — | 2 | — |

(49 tareas en total, incluidas las puertas ⛔ y las tareas 👤, que dependen de tu disponibilidad.)

## Definición de «hecha» de una tarea

Pruebas escritas en rojo y luego en verde · `tsc` sin errores nuevos en lo tocado (con tu OK para correrlo) · las suites de la inicial relacionadas, verdes y **sin editar** · un commit local con el mensaje indicado · tarea marcada en este archivo · si toca un objeto compartido, su aviso ya está redactado (T02).

**Detenido. Espero tu aprobación de `tasks.md` antes de la Fase 4.**
