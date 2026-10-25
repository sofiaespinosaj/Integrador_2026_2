# HU19 — Tareas (Fase 3)

**Versión:** 3 (2026-10-23). Aprobada con ajustes (T22 deja de ser puerta; alcance de la IA por cuenta; M-16 eliminada; tabla de esfuerzo corregida). v3: se marca el avance de la Fase 4 (✅ = hecha y verificada) y se anotan las migraciones y cambios que surgieron en el camino. Cubre [requirements.md](requirements.md) v2 (`RH19-xx`, `RNF-xx`, 41 criterios de aceptación, D1–D17) y [design.md](design.md) v2 (§). Ramas: **19-A** en `feature/HU19-reporte-comparativo-entrega`; **19-B** en `feature/HU19-b-validacion-entrega`, derivada de `develop` cuando 19-A esté mergeado.

**Estado:** Fase 4 en curso: **19-A con el código completo** (SQL A, B, B2 y C aplicadas y verificadas, backend, app del conductor, `test:hu19` 61/61); **faltan las pruebas manuales M-01 a M-06 (T44, de Sofía)** y el punto de control T46. 19-B no ha empezado.

## Avance de la Fase 4 (actualizado 2026-10-23)

✅ = hecha y verificada. Los commits están en la rama `feature/HU19-reporte-comparativo-entrega`, **subida a GitHub y sin PR**. Las suites completas corrieron **solas** antes de cada commit con código.

| Bloque | Tareas | Estado |
|---|---|---|
| F0 Línea base | T01–T06 | ✅ T01 (backend 182/4 401, app 127/2 110), T02 (hu13 62/62, hu15 53/53 +1 omitida, hu18 56/56, hu33 107/107), T03, T04, T05, T06. Pendiente de anotar: `printenv` del contenedor y repetir `test:hu15 --con-eliminacion` con el md5 nuevo (aviso 14). |
| F1 Puerto y piezas puras | T07–T13 | ✅ todas |
| F2 Textos | T14 | ✅ (`texto-legal-y-aviso.md`, [REVISIÓN LEGAL]) |
| F3 Calibración | T15–T17 ✅ · T18–T22 **pendientes de Sofía**, en paralelo | scripts y guía listos; la calibración real no bloquea nada |
| F4 Base de datos 19-A | T23–T27 | ✅ A, B, **B2** (`hu19_porcentaje`) y C aplicadas y verificadas por Sofía; prueba ejecutable 32/32 (E30 cascada incluida). La migración **A2** (FK diferibles) quedó escrita como contingencia, **no hizo falta** y vive en `sql/A2-contingencia-fk-diferibles.sql` (fuera de `supabase/migrations`). |
| F5 Backend 19-A | T28–T36 | ✅ todas, con prueba de inyección de dependencias del módulo |
| F6 App 19-A | T37–T39 | ✅ (más dos ajustes de UX tras la prueba en Android: el «ocupado» por objetivo y el botón «Sin diferencias») |
| F7 Integración 19-A | T40–T42 | ✅ `test:hu19`: 32/32 en seco, 55/55, 61/61 con eliminación |
| F8–F9 Manuales y cierre 19-A | T43–T46 | T43 ✅ · T44 pendiente de Sofía (iPhone espera la subida a la SDK 58) · T45 hecha salvo anotar T44 · T46 punto de control |
| 19-B | T47–T65 | ✅ T47–T62 y T64: D y E ejecutadas y verificadas; `test:hu19` 120/120; `test:hu18` 56/56. Pendientes de Sofía: pruebas manuales T44 y T63 (con la de GPS M-12) y avisos. T65 punto de control. Auditoría posterior: se agregó la alerta del desacuerdo al panel de HU26 y autor/hora de la auditoría en la vista del administrador |

**Cambios y hallazgos del camino (no estaban en el plan original):**
- **B2 / `hu19_porcentaje`:** la fórmula del porcentaje vive en una función de la base; la prueba SQL y la regla de TypeScript comparten la misma tabla de casos (una prueba de TypeScript lee la lista del archivo SQL).
- **A2:** migración de contingencia no ejecutada (ver arriba).
- **Aviso 14:** `hu15-seguridad.mjs` reconoce el md5 de la migración C de HU19 como «migración D aplicada».
- **Regla de código:** el módulo puede importar el puerto `almacen-fotos` de la inspección (como HU15) y ningún otro archivo de `application/` ni `presentation/`.
- **`GET` no crea el reporte:** lo crean solo el barrido (cada 30 s) y el `POST` de la app; las dos vías usan la misma decisión de IA por cuenta.
- **Verificación del SQL:** no hay Postgres local, así que cada migración se validó estáticamente (`sql/validar-sql-estatico.py`) y la ejecutó Sofía.

## Reglas que rigen todas las tareas

1. **Una tarea = un commit local** (Conventional Commits en español) que termina con estas dos líneas:
   `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`
   `Claude-Session: https://claude.ai/code/session_01FxxXMPNZBKwxar4QmrfdVN`
   Tareas de 1 a 3 horas; si una crece, se parte en el momento y se avisa. **Ningún push**: lo decides tú. Los PR se abren como **borrador** con `pr-descripcion.md`.
2. **Pruebas primero:** en cada tarea con código se escriben las pruebas, se ve que **fallan (rojo)** y luego se escribe el código hasta verde. El commit lleva ambas cosas.
3. **SUITES COMPLETAS SOLAS (regla S):** `vitest run` del backend y de la app, `tsc` y los linters corren **uno a la vez, nunca en paralelo** entre sí ni con otros procesos pesados (el diagnóstico §14 mostró timeouts falsos de 5 s y un fallo de `CA-25` que solo aparecen bajo carga). Si una suite falla, se repite **sola** antes de investigar. **Suite completa en verde antes de CADA commit.**
4. **Claude no ejecuta nada contra la base compartida ni contra Docker:** ni SQL, ni `test:*` de integración, ni `npm run build`, ni `docker …`, ni llamadas reales al proveedor de IA. Todo `.sql` lleva el encabezado **«NO EJECUTADA — la ejecuta Sofía»**. Claude solo corre las suites unitarias, `tsc` y lint locales.
5. **Marcas:** 🤖 = Claude Code · 👤 = Sofía · ⛔ = **puerta de control**: me detengo y no sigo hasta que confirmes el resultado. **T22 ya no es puerta**: la calibración (T18–T21) la haces tú en paralelo y puede tardar días; después de T17 se continúa con T23 sin esperarla. T22 solo condiciona encender la IA con cuentas reales de prueba (M-03).
6. **IA y datos reales:** las pruebas automáticas usan **solo el comparador simulado**. La IA se aplica **por cuenta**: `COMPARATIVO_IA_CLIENTES_PERMITIDOS` vacía o ausente = a ningún servicio; ids separados por coma = solo a esos clientes; `*` = a todos (paso explícito que levanta la regla de proceso de RH19-34, solo tras la respuesta de Kavantic y los textos legales). `test:hu19` se corre **sin `*`**. La IA real se usa en desarrollo y demostración **con fotos de prueba y cuentas propias**; con datos de usuarios reales solo después de la respuesta de Kavantic y los textos legales (RH19-34, regla de proceso).
7. **Migraciones:** yo entrego SQL, `verificar` y `reversa`; tú las ejecutas en Supabase (proyecto compartido `qtzpdrhbfhlpjihljgop`) y me pasas el resultado; **no sigo hasta tenerlo**. Orden de 19-A: A → B → C. Orden de 19-B: D → (desplegar backend) → E.
8. **No se tocan** `legal/`, `docs/backlog/product-backlog.md` ni `develop`. **No se commitean** `.agents/`, `skills-lock.json`, `.gitignore` ni `tsconfig.json`. Fixtures por código: nunca fotos reales en el repositorio.
9. **Lo existente no se edita:** las suites de HU13, HU15, HU18 y HU09 se corren **sin editarlas** (RNF-04). Si una falla por un cambio mío, el cambio es el que está mal. Archivos ajenos solo con el cambio mínimo de las tareas que lo dicen, y con aviso en `avisos-equipo.md`.
10. **Reglas de código de HU18** (CA-5, CA-25): nada de IA, visión ni red en archivos de `inspecciones/`; «fotos finales» solo para la inspección final. El módulo nuevo no edita nada de `inspecciones/`.
11. **Reglas de interfaz** (tareas de app): tokens de `core/ui/tema.ts` sin hexadecimales, safe area, táctiles ≥ 44 dp, texto grande y ~320 dp, nunca `NaN`/`undefined`/`null`, todo en español, fechas del servidor, etiquetas accesibles.
12. **Sin dependencias nuevas.** Si una tarea descubre que hace falta una, se detiene y te pregunta.

**Columnas:** *Pruebas primero* = qué se escribe en rojo · *Hecha cuando* = criterio de hecho · *Cubre* = requisitos y criterios · *Dep.* = previas · *Esf.* = S ≤ 1 h, M ≈ 2 h, L ≈ 3 h.

---

# BLOQUE 19-A — Reporte comparativo por IA + auditoría del conductor

## F0 · Línea base y preparación

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T01** 🤖 | **Baseline unitario, suites solas.** Backend: `vitest run`, `tsc --noEmit`, `oxlint src/ test/`. App: `vitest run`, `tsc --noEmit`, `expo lint`. Una a la vez (regla S). Anotar en `linea-base.md`. | — | `linea-base.md` con los números. Referencia del diagnóstico: backend 182 archivos / 4 401 pruebas; app 127 archivos / 2 110; `tsc` y lint en 0. Cualquier diferencia se explica antes de seguir. | RNF-04, RNF-06 | — | S |
| ✅ **T02** 👤 | **Baseline de integración (para ti).** Abrir Docker Desktop; `docker compose up -d --force-recreate backend`; confirmar con `docker exec lavacarti-backend printenv DANOS_IA_ACTIVA VISION_ACTIVA COMPARATIVO_IA_ACTIVA` (el último puede estar vacío: aún no existe); correr, **solos y en este orden**, `npm run test:hu13`, `test:hu15`, `test:hu18` y `test:hu33` (cada uno con su `--prueba-en-seco` primero y `--confirmo` después, según su guía; `--con-eliminacion` donde la guía lo pida) y pasarme los números. | — | Tabla en `linea-base.md`: por suite, pasadas/total, fecha, y las variables del contenedor. Referencia conocida: `test:hu18` 61/61 (commit `fabc21b`), `test:hu33` 107/107. Un número que no coincide se investiga antes de T23. | RNF-04, D15 | — | M |
| ✅ **T03** 🤖 | **`consultas/00-previas-solo-lectura.sql`** (solo lectura, un `jsonb`): md5 vigente de `cambiar_estado_servicio` y de `anonimizar_cuenta` (`md5(replace(prosrc, E'\r',''))`), firma de `anonimizar_cuenta` y marcadores de HU15-D/HU33 en su cuerpo, `es425_en_uso`/`es426_en_uso`, servicios en `en_camino_regreso` (y sin final cerrada / sin reporte comparativo), existencia de tablas y funciones de las guardias (HU13, HU15, HU18, `notificaciones`, `administradores`), `objetos_hu19_existentes` (todo falso/0). Encabezado «solo lectura». | Revisión estática (sin `insert/update/delete/alter/create/drop`) con el validador estático, que se adapta de `specs/HU18-inspeccion-final/sql/validar-sql-estatico.py` (corre con `py -3 -I`). | Archivo + salida de validación estática en verde. | design §9.1 | — | S |
| ✅ **T04** 👤 | **Correr la consulta previa** en el editor SQL de Supabase y pasarme el `jsonb`. | — | Salida recibida. **Los guards de C (T25) y E (T49) se calculan con ella.** Si algún md5 no coincide con `develop`, me detengo y comparamos cuerpos antes de seguir. | RH19-55, RH19-82 | T03 | S |
| ✅ **T05** 🤖 | **Revalidar las marcas de tiempo** de las migraciones: `git fetch --all --prune` y `git diff --name-status --diff-filter=AM origin/develop...<rama> -- supabase/migrations` para todas las ramas remotas; fijar los nombres de design §9.0 (o corregirlos). | — | Anotado en `linea-base.md`: ramas revisadas, resultado, nombres fijados. | design §9.0 | — | S |
| ✅ **T06** ⛔ 👤 | **Aprobar `tasks.md`** («implementa»). | — | Tu confirmación. | — | — | — |

## F1 · Puerto, adaptador y piezas puras (módulo nuevo `backend/src/reportes-comparativo/`; sin base de datos)

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T07** 🤖 | **Dominio puro:** `estados.ts` (máquina de estados del reporte, `puedeVerElCliente`, `esBorrador`, `esTerminal`), `porcentaje.ts` (def. A, cobertura, `porcentajeIa`), `clasificacion.ts` (categoría por `hallazgoInicialId` / tipo final), `angulos.ts` (lista de la plantilla desde `PLANTILLA_ANGULOS`, sin ids literales). | Tabla de casos de porcentaje (10 comparables y 2 con cambios = 90 %; C = 0 ⇒ nulo; preexistentes no restan; cobertura con no comparables y sin base); tabla de transiciones válidas e inválidas; categorías. **La misma tabla de casos se reutiliza en la prueba SQL (T25).** | Verde. | RH19-20 a 24, CA 13, 14 | T06 | M |
| ✅ **T08** 🤖 | **Prompt y validador:** `prompt-comparativo.ts` (`comparativo-v1`, hash fijado en una prueba) y `validador-salida.ts` (esquema `{"diferencias":[…]}`, saneo, topes 10/60, duplicados, conteo de descartes). | La tabla de casos hostiles de CA 7 (JSON ilegible, vacío, tipos fuera del enum, confianza fuera de 0–1, instrucciones en la descripción, descripciones largas, miles de elementos, campos extra). | Verde; cambiar el prompt sin cambiar la versión rompe la prueba. | RH19-15, 17, CA 7 | T07 | M |
| ✅ **T09** 🤖 | **Límites** `limites.ts`: constantes de design §4.4, lectura de `COMPARATIVO_MAX_LLAMADAS`/`COMPARATIVO_MAX_TOKENS` validadas al arrancar (nombran la variable, no repiten el valor), `puedeLlamar`, estimado de peor caso por par. | Valores por defecto, rangos, variable inválida, consumo inválido nunca «hay cupo», 13 pares < 90 000. | Verde. | RH19-18, CA 6 | T07 | S |
| ✅ **T10** 🤖 | **Puerto `ComparadorEstadoVehiculo` + comparador simulado** (respuestas programadas por ángulo: diferencias, vacío, fallo, JSON hostil). | El simulado devuelve lo programado; inactivo ⇒ `apagado` y cero llamadas. | Verde. | RH19-14, 33 | T07 | S |
| ✅ **T11** 🤖 | **Adaptador compatible con OpenAI** `comparador.compatible-openai.ts`: `POST {baseUrl}/chat/completions`, `system` = prompt, `user` = `"A"`, imagen, `"B"`, imagen; plazo único, un reintento en 429 (espera ≤ 5 s), logs solo con códigos `COMPARADOR_*`. Con **cliente HTTP simulado**. | Cuerpo = prompt + «A» + «B» + dos imágenes y **nada más** (sin ids, rutas, ángulo, placa, datos del cliente); 429 con y sin `Retry-After`; timeout; respuesta vacía/ilegible; los logs no contienen llave, URL ni respuesta. Ninguna prueba hace red. | Verde. | RH19-14 a 16, 72, CA 8 | T08, T10 | M |
| ✅ **T12** 🤖 | **Activación** `configuracion-comparativo.ts` (P1): comparador real solo con `DANOS_IA_ACTIVA=true` ∧ `COMPARATIVO_IA_ACTIVA=true` ∧ `VISION_*` completas y https ∧ `COMPARATIVO_PROMPT_CALIBRADO` = versión vigente; si no, simulado inactivo y un aviso con **códigos**. **Alcance por cuenta:** `COMPARATIVO_IA_CLIENTES_PERMITIDOS` (lista de ids de cliente separados por coma; vacía/ausente = ningún servicio; `*` = todos) se lee y valida al arrancar y se expone como función pura `iaPermitidaParaCliente(clienteId)`; entradas que no son UUID se ignoran con un aviso que solo lleva el **conteo** (nunca los ids). Documentar las variables nuevas en `.env.example` (sin valores reales). | Todas las combinaciones de los interruptores (16), URL no https, llave vacía, marca de otra versión; el aviso no contiene valores. Lista: vacía, ausente, solo espacios, con el cliente, con otro cliente, varios ids con espacios y vacíos, `*`, `*` junto a ids, entradas inválidas; ningún aviso ni log contiene ids. | Verde; encender la IA = editar `.env` y reiniciar. | RH19-30, 31, 34, CA 4 | T09, T11 | M |
| ✅ **T13** 🤖 | **Reglas de código del módulo** (`reportes-comparativo.reglas-de-codigo.spec.ts`): el módulo no importa nada de `inspecciones/application` ni `inspecciones/presentation`; ningún archivo de `inspecciones/` importa el módulo nuevo; «fotos finales» no aparece en el módulo; ningún `logger`/`console` con ruta, URL o `.jpg`. | Detector que falla si se rompe cada regla. | Verde, y las reglas existentes de HU18 siguen en verde **sin editarlas**. | RNF-05, CA 22 | T07 | S |

## F2 · Textos de privacidad y aviso en pantalla

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T14** 🤖 | **`texto-legal-y-aviso.md`** (en la spec; **NO se edita `legal/`**): (a) párrafo propuesto para el **aviso de privacidad** y para la **política de datos** que mencione al proveedor de análisis de imágenes: qué datos se envían (las dos fotos del par, sin EXIF ni GPS, sin datos del cliente), finalidad, que **una persona revisa** el resultado, transmisión internacional y retención `[PLAZO]`; todo marcado **[REVISIÓN LEGAL]**. (b) Texto del **aviso en pantalla** para conductor y cliente (RH19-35) y el de modo manual («Revisado por tu conductor, sin análisis automático»). (c) Punto de revisión legal: `motivo_resolucion` (texto libre del administrador, no se anonimiza) y el texto del desacuerdo. | Revisión de que ningún texto promete decisión automática, nombra personas ni usa términos prohibidos. | Archivo listo para que lo envíes a revisión legal. | RH19-35, 75, 76, 82 | T06 | S |

## F3 · Calibración del prompt (primera tarea de 19-A tras el puerto y el adaptador)

Objetivo: poder **activar la IA pronto** en desarrollo y demostración. Todo con **cuentas propias y fotos de prueba**.

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T15** 🤖 | **`backend/scripts/comparar-pares-hu19.mjs`** (+ `.d.mts` y `.spec.ts`; patrón de `comparar-detectores-hu15.mjs`): lee una carpeta **fuera del repositorio** con `pares/<caso>/<angulo>_A.jpg`, `_B.jpg` y `verdad.json`; **en seco por defecto** (valida estructura, cuenta pares y estima tokens, **sin red**); `--llamadas-reales --confirmo` llama al proveedor con el adaptador de T11 (cuesta dinero y manda fotos de prueba). Métricas: diferencias reales detectadas, falsos positivos por par sin cambios, respuestas válidas, tokens, tiempo, costo si se da `--precio`. Veredicto con umbrales **como argumentos** (`--min-deteccion`, `--max-falsos-positivos`, `--min-validas`; por defecto los de partida de RH19-32). Se niega a leer carpetas dentro del repo; **nunca imprime llaves, URL, fotos ni respuestas**. | Spec: en seco sin red; sin `--confirmo` se niega; carpeta dentro del repo se rechaza; veredicto con casos de borde; la salida no contiene la llave. | Verde; en seco sobre una carpeta sintética generada por la prueba. | RH19-32, 33, CA 23 | T11, T12 | L |
| ✅ **T16** 🤖 | **`backend/scripts/preparar-pares-hu19.mjs`** (+ `.d.mts` y `.spec.ts`): dado un servicio de prueba con inspección inicial y final cerradas, descarga a una carpeta **fuera del repo** los pares por ángulo (usa `hu18_comparativo_final` y las URL firmadas) y deja un `verdad.json` **borrador** para corregir a mano. **Solo lee** (base y Storage). | Spec con repositorio simulado: solo ángulos `comparable`; rutas dentro del repo rechazadas; no imprime URL ni llaves. | Verde. | RH19-32 | T15 | M |
| ✅ **T17** 🤖 | **`guia-calibracion.md`:** cómo conseguir los pares con cuentas propias (ver T18), estructura de la carpeta y de `verdad.json`, cómo correr en seco y real, cómo leer el veredicto y qué hacer si no es apto (iterar el prompt: subir `VERSION_PROMPT_COMPARATIVO`, actualizar el hash, repetir). | — | Guía revisada. | RH19-32 | T15, T16 | S |
| **T18** 👤 | **Generar los servicios de prueba con nuestras cuentas.** Con tu vehículo y cuentas propias, en un servicio en `en_camino_regreso` (camino A de `specs/HU18-inspeccion-final/pruebas-manuales.md` §2 o avanzando con el administrador), tomar la inspección inicial y la final desde la app. **Casos mínimos sugeridos (≥ 24 pares):** ≥ 8 con **diferencias reales y controladas, sin dañar el vehículo** (cinta o calcomanía removible, marca lavable, un golpe de pintura simulado con un adhesivo), ≥ 8 **sin cambios** con luz, hora y suciedad distintas, ≥ 4 con **solo suciedad que desaparece** y ≥ 4 con **reflejos y sombras distintos**. Luego `preparar-pares-hu19.mjs`. | — | Carpeta fuera del repo con los pares. | RH19-32 | T16 | L |
| **T19** 👤 | **Crear `verdad.json` a mano** (qué diferencias reales hay en cada par, cuáles no). | — | `verdad.json` completo. | RH19-32 | T18 | M |
| **T20** 👤 | **Correr `comparar-pares-hu19.mjs` en seco** y revisar estructura y estimado de tokens. | — | Salida sin errores. | RH19-32 | T15, T19 | S |
| **T21** 👤 | **Correr con `--llamadas-reales --confirmo`** (cuesta dinero; manda las fotos de prueba al proveedor `VISION_*` actual) y pasarme el resumen. | — | Métricas y veredicto recibidos. | RH19-32, D1 | T20 | S |
| **T22** 👤🤖 | **Fijar los umbrales y el veredicto** (no es puerta; corre en paralelo). Tú fijas los umbrales tras ver los primeros casos reales. Si es **apto**, pones `COMPARATIVO_PROMPT_CALIBRADO=comparativo-v1` en `backend/.env` y puedes encender la IA para **cuentas de prueba** con `COMPARATIVO_IA_CLIENTES_PERMITIDOS=<id de cliente>` (M-03). Si no es apto, 🤖 itera el prompt (nueva versión, hash, T08) y se repite T21. Registro en `resultado-calibracion.md` (sin fotos, ni llaves, ni URL). **Solo condiciona M-03; no detiene T23 en adelante.** | Prueba del hash del prompt cuando cambie. | Veredicto «apto» registrado, o iteración documentada. | RH19-31, 32 | T21 | M |

## F4 · Base de datos 19-A (solo archivos: nada se ejecuta)

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T23** 🤖 | **Migración A** `20261024000000_hu19_a_tablas.sql` (+ `sql/A-verificar.sql`, `A-reversa.sql`): 3 tablas, índices, CHECKs (incl. `sin_base_preexistentes` de un solo sentido), **FK a HU15 sin acción de borrado**, RLS sin políticas, permisos (sin DELETE/TRUNCATE), triggers de inmutabilidad con la excepción de anonimización. Guardia de HU13/HU15/HU18. | Validación estática (T03); `A-verificar` devuelve `todo_ok`. Casos que se prueban en T27. | Archivos listos. | RH19-29, 38, 83, CA 19 | T05, T06 | L |
| ✅ **T24** 🤖 | **Migración B** `…000100_hu19_b_funciones.sql` (+ verificar y reversa): funciones de design §3.2 (`hu19_crear_reporte`, `reclamar`, `registrar_angulo`, `fallar_angulo`, `terminar_analisis`, `auditar_diferencia`, `agregar_diferencia`, `marcar_angulo`, `marcar_angulos_sin_diferencias`, `confirmar_reporte`, `sugerir_preexistentes`, `pares_reporte`, `pendientes_de_creacion`). `H1901`–`H1910`, `security definer`, solo `service_role`. | Validación estática; `B-verificar`. | Archivos listos. | RH19-01 a 12, 24 a 29, 36, 37 | T23 | L |
| ✅ **T25** 🤖 | **Migración C** `…000200_hu19_c_anonimizar.sql` (+ verificar y reversa): extiende `anonimizar_cuenta` con los `UPDATE` a NULL de HU19. **Guard por md5 con la salida de T04**; cuerpo literal más los cambios (se comprueba por diff contra el cuerpo vigente); reversa que restaura el cuerpo vigente. | Validación estática; diff literal. | Archivos listos. | RH19-80 a 82, CA 20 | T04, T24 | M |
| ✅ **T26** 🤖 | **`sql/prueba-ejecutable.sql` de 19-A** (se revierte sola; claves nombradas como la de HU18). Incluye: emparejamiento (comparable / excepción / sin base / cero filas), creación idempotente, candados (borrar, vaciar, editar campos inmutables), auditoría y trazabilidad, confirmación (H1905), porcentaje (**misma tabla de casos que T07**), categoría, enlace válido e inválido (H1909), `sin_base_preexistentes`, acceso por usuario (H1908), anonimización con textos en estado `confirmado_conductor`, y **E-cascada: borrar un servicio con reporte inicial `aceptado` + hallazgos + reporte comparativo (`confirmado_conductor`) con diferencia enlazada borra todo sin error ni FK violada y deja 0 filas en las 5 tablas** (se repite con `validado_cliente` y `resuelto_admin` en T50). | Revisión estática y lista de claves esperadas. | Archivo listo; la ejecución es T27. | CA 1, 2, 3, 9 a 16, 19, 20 | T24, T25 | L |
| ✅ **T27** ⛔ 👤 | **Ejecutar A, B y C** en Supabase en ese orden (cada una con su `verificar`), luego `prueba-ejecutable.sql`, y pasarme los resultados. | — | `todo_ok` en cada verificar; prueba con `ok = true`, sin claves faltantes ni fallidas, **incluida E-cascada**. Si E-cascada falla, **se corrige el diseño antes de seguir** (design §2.7). | RH19-83, CA 19, 20 | T26 | M |

## F5 · Backend 19-A (con repositorio en memoria; módulo `reportes-comparativo/`)

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T28** 🤖 | **Puerto `ComparativosRepositorio`, repositorio en memoria y `SupabaseComparativosRepositorio`** (llamadas `rpc` a `hu19_*`; lecturas de `servicios`, `inspecciones`, `inspeccion_fotos`; traducción de SQLSTATE a errores del módulo). | Pruebas de contrato iguales para memoria y Supabase simulado; cada SQLSTATE mapea a su error; ningún ID de ángulo literal. | Verde. | RH19-01 a 04 | T07, T24 | L |
| ✅ **T29** 🤖 | **`acceso.ts`, `errores-comparativo.ts` y `filtro-errores-comparativo.ts`:** tabla de §7 de requirements (ajeno/inexistente → 404 mismo cuerpo; rol equivocado → 403; estado equivocado → 409), mensajes en español sin datos internos. | Matriz completa de roles × operaciones × estados; el cuerpo del 404 es idéntico para conductor ajeno e inexistente. | Verde. | §7, CA 17, 18 | T28 | M |
| ✅ **T30** 🤖 | **`LectorPares` + `ProcesadorComparativos`** (reclamo, 3 intentos, concurrencia 2, tope antes de cada llamada, ángulos `fallido`, paso a manual): lee las dos fotos con URL firmada de vida corta; **ruta nunca registrada**. **Decisión de IA por servicio:** `DecisionIaPorServicio.decidir(servicio)` = `comparador.activo ∧ iaPermitidaParaCliente(servicio.clienteId)`; es la **única** fuente del `p_ia_activa` que se pasa a `hu19_crear_reporte` (la usan el `POST` en T31 y el barrido en T35). Si no está permitido el reporte nace `borrador_manual` con `motivo_manual='ia_apagada'` (**sin motivos nuevos ni cambios de esquema**). | Comparador simulado: diferencias en 2 ángulos y 0 en el resto → `borrador_ia` con `porcentaje_ia`; un ángulo que falla 3 veces → `fallido` y `analisis_parcial`; todos fallan → `borrador_manual`; tope de tokens → manual; IA apagada → cero llamadas; dos procesos compiten y solo uno llama. **Decisión por cuenta:** IA encendida con lista vacía ⇒ `false`; con el cliente en la lista ⇒ `true`; con otro cliente ⇒ `false`; con `*` ⇒ `true`; comparador inactivo ⇒ `false` aun con `*`; ningún log contiene ids. | Verde. | RH19-05 a 08, 18, 19, 31, 34, CA 4 a 6 | T10, T12, T28 | L |
| ✅ **T31** 🤖 | **Casos de uso de creación y lectura:** `CrearReporteUseCase` (POST; idempotente; 409 `SIN_COMPARACION` si cero filas; **no crea con GET**), `ObtenerReporteUseCase` (404 sin reporte; puede retomar un `generando` con reclamo vencido), `ObtenerUrlFotoUseCase`. | Crear dos veces = un reporte; **el `POST` aplica `DecisionIaPorServicio` (mismas pruebas de cuenta que T30)**; sin final → 409 y nada creado; **GET sin reporte → 404 y el repositorio no recibe ninguna creación**; foto ajena al reporte → 404. | Verde. | RH19-01, 03, 10, CA 1, 2 | T29, T30 | M |
| ✅ **T32** 🤖 | **Casos de uso de auditoría:** auditar (confirmar/corregir/descartar/reabrir, con `hallazgoInicialId`), agregar a mano, marcar ángulo, «confirmar los N sin diferencias», confirmar reporte. | Valor de IA inmutable; autor y hora; `generando`/confirmado ⇒ 409; confirmar con una `propuesta` o un comparable sin marca ⇒ `QUEDAN_SIN_AUDITAR` con la lista; manual completo → confirma; enlace a hallazgo de otro servicio/ángulo/descartado/no aceptado ⇒ rechazado. | Verde. | RH19-24 a 29, 36 a 38, CA 9 a 12, 14, 15 | T31 | L |
| ✅ **T33** 🤖 | **Vista del conductor y del administrador** (`vista-reporte.ts`): banda de confianza (el conductor nunca el número; el administrador número y banda), valores IA y corregidos, sugerencias de preexistentes, advertencias (`sinBasePreexistentes`, `analisisParcial`, «el cliente tenía observaciones»), porcentaje provisional y cobertura. | Snapshot por rol; el conductor no recibe `confianza` numérica; sin porcentaje cuando C = 0. | Verde. | RH19-22, 23, 26, 27, 39, CA 16 | T32 | M |
| ✅ **T34** 🤖 | **Controlador 19-A, DTO, límite por usuario y módulo:** rutas `POST /`, `GET /`, `PATCH /diferencias/:id`, `POST /diferencias`, `PATCH /angulos/:angulo`, `POST /angulos/confirmar-sin-diferencias`, `POST /confirmar`, `GET /fotos/:fotoId/url`; `LimitadorComparativos` (lectura 60, escritura 20, fotos 120); registro en `AppModule` (cambio mínimo). | DTO con listas blancas; 429 con espera; el cliente recibe 403 en las rutas del conductor y 404 en lectura de borrador (aún sin 19-B: el cliente siempre 404); admin 403 al escribir. | Verde; matriz de seguridad de 19-A. | RH19-73, §7, CA 17, 18 | T33 | L |
| ✅ **T35** 🤖 | **Barrido** `barrido-comparativos.ts`: al arrancar (sin esperar) y cada 30 s con el mecanismo de `@nestjs/schedule` que ya usan `cuenta.scheduler.ts`/`retencion.scheduler.ts` (se confirma al implementar); llama a `hu19_pendientes_de_creacion`, crea (idempotente), encola y retoma `generando` vencidos. **Corre aunque la IA esté apagada.** Un fallo registra un código y no impide el arranque. | Con la IA apagada igual crea el borrador manual; **el barrido aplica la misma regla por cuenta que el `POST` (mismo resultado para el mismo servicio)**; un fallo del barrido no rompe el arranque; dos instancias no duplican. | Verde. | RH19-10, 11, CA 1 | T31 | M |
| ✅ **T36** 🤖 | **Telemetría y lectura del administrador:** `consultas/01-telemetria.sql` (solo lectura) y los datos de `GET` admin (`hu19_metricas_servicio` llega en 19-B; en 19-A el detalle sale de las tablas). Logs solo con códigos `COMPARATIVO_*`. | Los logs no contienen ids de personas, rutas, URL ni respuestas. | Verde; consulta revisada estáticamente. | RH19-72, 90, 91 | T34 | M |

## F6 · App 19-A (Expo Go, `frontend/src/`)

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T37** 🤖 | **Dominio, API y hooks** de `features/reporte-comparativo/` (tipos, errores, sondeo mientras `generando`, reglas puras de qué acciones permite cada estado). | Reglas puras por estado; mapeo de errores; el hook no sondea fuera de `generando`. | Verde. | §9, CA 24 | T34 | M |
| ✅ **T38** 🤖 | **Pantalla del conductor** `app/reporte-comparativo/[servicioId].tsx` + componentes (par de fotos ampliables, diferencias con banda, confirmar/corregir/descartar/agregar/«igual», «Confirmar los N sin diferencias», advertencias, porcentaje provisional, avisos de T14). | Componentes por estado; textos sin `NaN/undefined/null`; táctiles ≥ 44 dp; ~320 dp y texto grande. | Verde; sin lint nuevo. | RH19-28, 35, 36, 39, CA 24 | T37, T14 | L |
| ✅ **T39** 🤖 | **Entrada desde el panel y la tarjeta:** reemplazar el modal «Próximamente… (HU19)» de `PanelConductor.tsx:286` y abrir el reporte tras cerrar la final (cambio mínimo; **aviso 7**). Registrar la ruta en `app/_layout.tsx`. | Pruebas de las reglas de la tarjeta; la prueba existente del panel sigue verde **sin editarla** o se ajusta solo el mínimo y se documenta. | Verde. | §9 | T38 | M |

## F7 · Integración 19-A (no la ejecuta Claude)

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T40** 🤖 | **`probar-flujo-hu19.mjs` + `hu19-seguridad.mjs` (+ `.d.mts` y `.spec.ts`)** (patrón de `probar-flujo-hu18.mjs`): `--prueba-en-seco` (no escribe), `--confirmo`, `--limpiar`; registro persistente en `%TEMP%` anotado **antes** de crear cada cuenta; cuentas `hu19-<corrida>-<n>@example.com` con marca `hu19_prueba`; fotos **sintéticas**; **IA apagada** (comparador simulado vía entorno); se niega a correr sin `--confirmo`, contra una base distinta de la esperada o con cuentas no desechables. Cubre 19-A: creación (barrido/POST), modo manual completo, auditoría, confirmación, matriz de seguridad de 19-A, limpieza por cascada. | Spec del módulo de seguridad (guardias, registro, huérfanos); `--prueba-en-seco` sin escrituras. | Verde en unitarias; la ejecución es T42. | D15, CA 1, 12, 17, 18 | T35 | L |
| ✅ **T41** 🤖 | **`guia-integracion.md`** (19-A): requisitos, orden (`--prueba-en-seco` → `--confirmo` → `--limpiar`), qué esperar, errores comunes. **`test:hu19` se corre SIN `COMPARATIVO_IA_CLIENTES_PERMITIDOS=*`** (la guía lo advierte y el script se niega a correr con `*` en el entorno). | — | Guía revisada. | D15 | T40 | S |
| ✅ **T42** 👤 | **Ejecutar** `npm run test:hu19 -- --prueba-en-seco` y luego `-- --confirmo`; pasarme los números. | — | PASS en seco y completo; la limpieza deja 0 huérfanos. | CA 1, 12, 17, 18 | T27, T41 | M |

## F8 · Pruebas manuales 19-A (las ejecuta Sofía)

| ID | Tarea | Hecha cuando | Dep. | Esf. |
|---|---|---|---|---|
| ✅ **T43** 🤖 | **`pruebas-manuales.md`** (19-A): M-01 a M-06 (lista abajo), cómo preparar el servicio de prueba (camino A/B de HU18), qué observar. | Archivo revisado. | T38 | M |
| **T44** 👤 | **Ejecutar M-01 a M-06** en iPhone y Android con cuentas y servicio propios; tabla de resultados. **M-03 requiere T22** (veredicto apto y tu cliente de prueba en `COMPARATIVO_IA_CLIENTES_PERMITIDOS`); si T22 sigue pendiente, M-03 queda pendiente y el resto se ejecuta. | Tabla completa. | T42, T43 | L |

## F9 · Cierre de 19-A y punto de control

| ID | Tarea | Hecha cuando | Dep. | Esf. |
|---|---|---|---|---|
| **T45** 🤖 | **Verificación final de 19-A:** suites completas **solas** (backend, app, `tsc`, lint) y reglas de CA-5/CA-25; matriz de 86 filas; `git status` sin archivos ajenos. Actualizar `README.md`, `avisos-equipo.md` y `pr-descripcion.md` de 19-A (borrador). | Todo en verde; números en `linea-base.md`. | T44 | M |
| **T46** ⛔ 🤖👤 | **PUNTO DE CONTROL OBLIGATORIO.** Suite verde, A, B y C aplicadas y verificadas (incluida E-cascada), integración y M-01 a M-06 completos, y **resumen para ti antes de empezar 19-B**. M-03 puede quedar anotado como pendiente de T22. Tú decides el push y el merge de 19-A. | Tu confirmación. | T45 | S |

---

# BLOQUE 19-B — Consulta y validación del cliente, GPS de regreso y entrega

**Cambio de plan (2026-10-24):** Sofía decidió abrir **un solo PR** cuando la HU esté completamente terminada, así que 19-B se trabaja en **esta misma rama** (`feature/HU19-reporte-comparativo-entrega`, ya subida a GitHub, sin PR) y no en una rama derivada. Las suites se corrieron solas tras traer `origin/develop` (nuevo baseline en `linea-base.md`).

## F10 · Base de datos 19-B

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T47** 🤖 | **Rama y baseline de 19-B:** crear la rama; correr las suites **solas**; repetir `00-previas-solo-lectura.sql` (👤 si cambió algo) y `git fetch` para revalidar las marcas. | — | `linea-base.md` actualizado. | RNF-04 | T46 | S |
| ✅ **T48** 🤖 | **Migración D** `20261026000000_hu19_d_validacion_y_cobro.sql` (+ verificar y reversa): `hu19_responder_reporte`, `hu19_resolver_desacuerdo`, **`hu19_senal_cobro` con `entregado_por_bypass`**, `hu19_metricas_servicio`, y ampliación del CHECK de `notificaciones.tipo` (cuatro tipos nuevos). | Validación estática; `D-verificar`. | Archivos listos. | RH19-45 a 49, 54, CA 28 a 31, 37 | T47 | L |
| ✅ **T49** 🤖 | **Migración E** `20261026000100_hu19_e_candado_es426.sql` (+ verificar y reversa): bloque `ES426` tras ES425; resto de `cambiar_estado_servicio` **literal** (diff contra el cuerpo vigente); guard por md5 con la salida de T04/T47; reversa que restaura el cuerpo de HU18-C. | Validación estática; diff literal; `E-verificar` informa el md5 nuevo y que la matriz sigue en 86 filas. | Archivos listos. | RH19-52, 53, 55, CA 34 | T48 | M |
| ✅ **T50** 🤖 | **`prueba-ejecutable.sql` de 19-B:** responder (validar / con observaciones / desacuerdo sin comentario H1906 / otra decisión H1910 / idempotencia), resolver (motivo corto H1906, no admin H1910, idempotente), vista de estados terminales inmutables, `hu19_senal_cobro` en todos los casos (sin reporte, borrador, validado+entregado, resuelto+entregado, bypass del administrador ⇒ `entregado_por_bypass=true` y `cobro_habilitado=false`), anonimización con textos en estado terminal, **E-cascada repetida con `validado_cliente` y con `resuelto_admin`**, y ES426 (conductor sin reporte ⇒ ES426; con reporte validado o resuelto pasa; administrador con motivo pasa; matriz 86 filas). | Lista de claves esperadas. | Archivo listo. | CA 20, 28 a 31, 34, 37, 41 | T48, T49 | L |
| ✅ **T51** ⛔ 👤 | **Ejecutar D** (+ `D-verificar`) y `prueba-ejecutable.sql` de 19-B (sin E todavía: las claves de ES426 salen «omitidas», no aprobadas). **E se ejecuta en T62.** | `todo_ok`; prueba con `ok = true` y E-cascada verde. | T50 | M |

## F11 · Backend 19-B

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T52** 🤖 | **Vista del cliente y notificaciones:** `vista-reporte.ts` del cliente (sin `tipo_ia`, confianza, banda, descartadas ni borradores; ≥ `confirmado_conductor`; `sinRespuesta` calculado al leer; enlace al reporte inicial); `domain/notificaciones.ts` (4 tipos, textos fijos sin datos personales) y el notificador reutilizando el de HU15. | Snapshot de la vista del cliente; 404 antes de `confirmado_conductor`; textos sin datos personales; `sinRespuesta` a las 24 h exactas sin cambiar de estado. | Verde. | RH19-40 a 44, 49, CA 25, 26, 32 | T46 | M |
| ✅ **T53** 🤖 | **Casos de uso del cliente y del administrador:** `ResponderReporteUseCase` (`validar`/`desacuerdo`, comentario ≤ 500 saneado, marcas por diferencia, una sola respuesta), `ResolverDesacuerdoUseCase` (motivo 10–500, solo admin), notificaciones al conductor/cliente que **no hacen fallar** la respuesta. Rutas `POST /responder`, `POST /resolver`, `GET /estado`. | Idempotencia; segunda decisión ⇒ 409; desacuerdo sin comentario ⇒ 400; motivo corto ⇒ 400; no admin ⇒ 403; si falla la notificación, la respuesta sigue siendo correcta. | Verde. | RH19-45 a 48, CA 28 a 31 | T52 | L |
| ✅ **T54** 🤖 | **Contrato con HU21:** `SenalCobroHu19` (clase abstracta exportada por el módulo) + implementación sobre `hu19_senal_cobro` + `GET /estado` con `{estado, cobroHabilitado, entregadoPorBypass, validadoAt}`. | Casos de design §12 (sin reporte, borrador, validado+entregado, resuelto+entregado, bypass); el 404 de ajeno es idéntico. | Verde. | RH19-54, D17, CA 37 | T53 | M |
| ✅ **T55** 🤖 | **Candado en el backend (capa 1):** `PrecondicionReporteComparativoValidado` (solo `conductor`, destino `vehiculo_entregado`, **falla cerrado**), registro en `PRECONDICIONES_TRANSICION` junto a `PrecondicionInspeccionFinalCerrada` y `MSG_REPORTE_COMPARATIVO_NO_VALIDADO` en `mensajes-transicion.ts` (**aviso 4**). | Conductor sin reporte / en borrador / `confirmado_conductor` / `con_desacuerdo` ⇒ 409; `validado_cliente` y `resuelto_admin` pasan; la base falla ⇒ 409; administrador pasa; el orden da primero el mensaje de la final; **las pruebas de HU18 siguen en verde sin editarlas**. | Verde. | RH19-50 a 54, CA 33 | T53 | M |
| ✅ **T56** 🤖 | **Admin: lectura y métricas:** el `GET` del administrador usa `hu19_metricas_servicio`; completar `consultas/01-telemetria.sql` con tiempos de respuesta y de resolución. | El administrador ve valores de IA y confianza; el cliente nunca. | Verde. | RH19-90, 91 | T53 | S |

## F12 · App 19-B

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T57** 🤖 | **Pantalla del cliente** `app/(app)/servicios/[id]/reporte-final.tsx` + banner en el detalle del servicio: porcentaje con la frase de RH19-23 y cobertura, pares de fotos, diferencias por categoría, ángulos no comparables con motivo, acceso al reporte inicial, «Validar», «Validar con observaciones», «No estoy de acuerdo» (comentario obligatorio), estados posteriores, avisos de T14. | Componentes por estado; sin `NaN/undefined/null`; táctiles ≥ 44 dp; ~320 dp y texto grande; el comentario obligatorio bloquea el envío. | Verde. | RH19-41 a 47, CA 26 a 29 | T52, T14 | L |
| ✅ **T58** 🤖 | **Botón de entrega del conductor:** extender la regla «falla cerrado» de `inspeccionFinal.ts` para exigir también `validado_cliente`/`resuelto_admin`; sin conexión o error ⇒ deshabilitado con el motivo y «Reintentar»; estados del reporte en la tarjeta (esperando al cliente, desacuerdo escalado). Notificaciones nuevas en la bandeja existente. | Tabla de estados del reporte × estado de la final × conexión; las pruebas existentes del botón siguen verdes **sin editarlas** (o el ajuste mínimo documentado). | Verde. | RH19-50, CA 36 | T53 | M |

## F13 · Integración y pruebas manuales 19-B

| ID | Tarea | Pruebas primero | Hecha cuando | Cubre | Dep. | Esf. |
|---|---|---|---|---|---|---|
| ✅ **T59** 🤖 | **Extender `probar-flujo-hu19.mjs`** (y la guía: se corre **sin `*`**): validar, desacuerdo → resolver (administrador desechable creado justo antes y borrado al terminar), señal de cobro, candado de la capa 1, entrega, matriz de seguridad completa de §7, y **eliminación de cuentas con un reporte** (`--con-eliminacion`). ES426 sale **omitida** hasta ejecutar E y se restaura el estado del servicio de prueba. Actualizar `guia-integracion.md`. | Spec del módulo de seguridad ampliada. | Verde en unitarias. | D15, CA 25 a 37, 40 | T55, T54 | L |
| ✅ **T60** 🤖 | **Completar `pruebas-manuales.md`** con M-07 a M-15, incluida la **prueba manual de GPS (M-12, obligatoria)** con qué observar y cómo comprobarlo (sección siguiente). | — | Archivo revisado. | RH19-60, CA 38 | T58 | M |
| ✅ **T61** 👤 | **Backend desplegado** con 19-B (build y reinicio del contenedor) y `npm run test:hu19 -- --prueba-en-seco`, luego `-- --confirmo [--con-eliminacion]`. Pasarme los números. | — | PASS completo, 0 huérfanos; ES426 aún «omitida». | CA 25 a 37, 40 | T51, T59 | M |
| ✅ **T62** 👤 | **Ejecutar E** (`ES426`), **de última**, con el backend de 19-B desplegado, D aplicada y la integración en verde; correr `E-verificar` y repetir `test:hu19 -- --confirmo` (ahora ES426 «aprobada») más `test:hu18` (regresión de ES425). Pasarme los resultados. | — | md5 nuevo registrado; ES426 aprobada; matriz de 86 filas con el mismo hash; `test:hu18` sin cambios. | RH19-52, 53, 55, CA 34 | T61 | M |
| **T63** 👤 | **Ejecutar M-07 a M-15** (incluida **M-12, GPS**) en iPhone y Android; tabla de resultados. | Tabla completa. | T62, T60 | L |

## F14 · Cierre de 19-B

| ID | Tarea | Hecha cuando | Dep. | Esf. |
|---|---|---|---|---|
| ✅ **T64** 🤖 | **Verificación final de 19-B:** suites completas **solas**, reglas de CA-5/CA-25, matriz de 86 filas, `git status` limpio de ajenos. Actualizar `README.md` (cómo verificar, instructivo del administrador para **resolver** un desacuerdo y para el **bypass** de entrega, scripts, variables `COMPARATIVO_*`, regla de proceso de la IA), `avisos-equipo.md` (estado real de cada aviso) y `pr-descripcion.md` de 19-B (borrador). | Todo en verde. | T63 | M |
| **T65** ⛔ 🤖👤 | **Punto de control final:** resumen para ti; tú decides el push y el merge de 19-B. | Tu confirmación. | T64 | S |

---

## Prueba manual de GPS (M-12, obligatoria — RH19-60, CA 38)

**Qué demuestra:** que mientras el conductor toma y cierra la inspección final, el cliente sigue viendo moverse al conductor, y que tras la entrega deja de verlo. HU11/HU12 ya cubren `en_camino_regreso` por código; esto lo comprueba en un teléfono real. Si falla, aplica RH19-61 (corrección mínima y aviso).

**Preparación:** dos teléfonos (conductor y cliente) con cuentas propias; servicio en `en_camino_regreso` con la inicial cerrada (camino A/B de HU18); conductor **en línea** con el GPS activado y permiso de ubicación concedido; el cliente con el detalle del servicio abierto en el mapa. Salir a un espacio abierto y poder caminar o ir en vehículo.

**Pasos y qué observar:**

| Paso | Qué haces | Qué debes observar (pasa) | Falla si… |
|---|---|---|---|
| 1 | El conductor se mueve ~100 m con el panel abierto. | El marcador del conductor se mueve en el mapa del cliente; la ubicación se actualiza al menos cada ~10 s (el envío es cada 5 s o 5 m). | No se mueve: es un problema de HU11/HU12 anterior a esta prueba; anótalo y detente. |
| 2 | El conductor abre «Iniciar inspección final» y **permanece en esa pantalla** al menos 3 minutos tomando fotos, sin volver al panel, **mientras sigue caminando**. | El marcador **sigue moviéndose** sin saltos largos ni detenciones. | El marcador se queda quieto desde que se abrió la inspección final. |
| 3 | El conductor cierra la inspección final y abre el reporte comparativo. | El marcador sigue moviéndose. | Se detiene al cambiar de pantalla. |
| 4 | El conductor bloquea la pantalla del teléfono 30 s y la desbloquea. | Anota lo que ocurre (puede detenerse por el sistema operativo; no es un fallo de HU19 pero hay que saberlo). | — (solo registrar). |
| 5 | Verificación objetiva (tú, en el editor SQL, **solo lectura**): `select created_at, latitud, longitud from public.ubicaciones_conductor where servicio_id = '<id del servicio>' order by created_at desc limit 60;` | Entre la hora de apertura de la final (`inspecciones.created_at` de la final) y su cierre (`cerrada_at`) hay filas con separación ≲ 10 s y **ningún hueco > 30 s** mientras te movías. | Hay un hueco mayor a 30 s que coincide con la ventana de la inspección final. |
| 6 | El conductor entrega el vehículo (tras la validación del cliente). | El mapa del cliente **deja de mostrar** al conductor (comportamiento de HU12). | El cliente sigue viendo la posición tras `vehiculo_entregado`. |
| 7 | El conductor intenta apagar el GPS **antes** y **después** de entregar. | Antes: la app lo impide (servicio en curso). Después de entregar: puede apagarlo. | Puede apagarlo antes, o no puede después. |

**Registro:** hora de cada paso, capturas del mapa del cliente en los pasos 1, 2 y 6, y el resultado de la consulta del paso 5. Si el paso 2 o el 5 fallan, se abre una tarea de corrección mínima (RH19-61) con aviso a quien tenga HU11/HU12.

---

## Lista de pruebas manuales (resumen; el detalle va en `pruebas-manuales.md`)

| ID | Prueba | Bloque |
|---|---|---|
| M-01 | Con la IA **apagada**, tras cerrar la final el conductor ve el reporte en modo manual, con la advertencia y sin llamadas externas. | 19-A |
| M-02 | Modo manual completo: marcar «igual» en ángulos, registrar una diferencia, «Confirmar los N sin diferencias», confirmar el reporte. | 19-A |
| M-03 | Con la IA **encendida** (`.env` de desarrollo, fotos y cuentas propias): el reporte pasa de «generando» a borrador; diferencias con banda de confianza; corregir, descartar y agregar. | 19-A |
| M-04 | Enlazar una diferencia a un hallazgo del reporte inicial; ver «Sin base de preexistentes» en un servicio sin reporte inicial aceptado (administrador lo salta). | 19-A |
| M-05 | Confirmar el reporte y ver porcentaje y cobertura con la frase explicativa; ángulos no comparables con su motivo. | 19-A |
| M-06 | Con ~320 dp, texto grande, iPhone y Android: nada desbordado, nada `NaN/undefined/null`, táctiles ≥ 44 dp. | 19-A |
| M-07 | El cliente **no** ve el borrador; ve el reporte tras confirmar el conductor y recibe la notificación. | 19-B |
| M-08 | El cliente ve el reporte inicial al lado y las dos fotos por ángulo (ampliables). | 19-B |
| M-09 | El cliente valida y valida con observaciones; el conductor recibe el aviso. | 19-B |
| M-10 | Desacuerdo con comentario obligatorio; el conductor ve «escalado»; el administrador resuelve por API con motivo (≥ 10) y ambos reciben aviso. | 19-B |
| M-11 | Botón «Confirmar Entrega del Vehículo»: deshabilitado sin validación, sin conexión y con desacuerdo; habilitado con validación o resolución. | 19-B |
| **M-12** | **GPS de regreso mientras se toman las finales (sección anterior).** | 19-B |
| M-13 | Entrega y constancia: `historial_estados` con fecha, hora, actor y rol; el chat sigue activo hasta `servicio_finalizado`. | 19-B |
| M-14 | Bypass del administrador a `vehiculo_entregado` con motivo ≥ 10 y sin reporte: `hu19_senal_cobro` da `entregado_por_bypass = true` y `cobro_habilitado = false`. | 19-B |
| M-15 | Eliminación de una cuenta con un reporte comparativo validado: los comentarios quedan en NULL y el reporte se conserva. | 19-B |

---

## Trazabilidad de criterios de aceptación

| CA | Tareas |
|---|---|
| 1 Creación (y GET no crea) | T24, T26, T31, T35, T40 |
| 2 Sin final | T24, T26, T31 |
| 3 Emparejamiento | T24, T26, T28 |
| 4 IA apagada | T12, T30 |
| 5 Análisis con simulado | T30 |
| 6 Falla parcial y tope | T09, T30 |
| 7 Salida hostil | T08 |
| 8 Privacidad del envío | T11 |
| 9 Auditoría | T24, T26, T32 |
| 10 Bloqueo de la auditoría | T23, T26, T32 |
| 11 Confirmar exige todo auditado | T24, T26, T32 |
| 12 Modo manual completo | T32, T40, T44 |
| 13 Porcentaje | T07, T26 |
| 14 Clasificación | T07, T26, T32 |
| 15 Enlace válido | T24, T26, T32 |
| 16 Sin base de preexistentes | T24, T26, T33 |
| 17 Acceso del conductor | T29, T34, T40 |
| 18 Admin solo lectura | T29, T34, T40 |
| 19 Candados de la base | T23, T26 |
| 20 Anonimización | T25, T26, T50, T59 |
| 21 No regresión | T01, T02, T45, T62 |
| 22 Reglas de código | T13, T45 |
| 23 Calibración | T15, T16 |
| 24 Pantalla del conductor | T37, T38 |
| 25 Cliente no ve borradores | T48, T52, T59 |
| 26 Vista del cliente | T52, T57 |
| 27 Reporte inicial al lado | T57, T63 |
| 28 Validar | T48, T53 |
| 29 Desacuerdo | T48, T53, T57 |
| 30 Una sola ronda | T48, T50, T53 |
| 31 Resolución | T48, T53 |
| 32 Sin respuesta (solo prueba unitaria con reloj inyectado) | T52 |
| 33 Candado en backend | T55 |
| 34 Candado en la base | T49, T50, T62 |
| 35 Constancia de entrega | T59, T63 |
| 36 Botón de entrega | T58, T63 |
| 37 Señales para HU21 | T48, T50, T54 |
| 38 GPS de regreso | T60, T63 (M-12) |
| 39 Chat | T63 (M-13) |
| 40 Matriz de seguridad completa | T29, T34, T59 |
| 41 Borrado en cascada | T23, T26, T27, T50, T51 |

---

## Avisos al equipo por cada cambio que toque lo de otros

Ver [avisos-equipo.md](avisos-equipo.md). Cada tarea que toca algo ajeno apunta a su aviso y **ninguna se integra sin que Sofía lo haya enviado**.

| Aviso | Tarea que lo origina |
|---|---|
| 1 (migraciones A y B) | T23, T24 |
| 2 (`anonimizar_cuenta`) | T25 |
| 3 (`cambiar_estado_servicio`, ES426) | T49, T62 |
| 4 (`servicios.module.ts`, `mensajes-transicion.ts`) | T55 |
| 5 (`notificaciones`) | T48 |
| 6 (HU18 leída, no modificada) | T28 |
| 7 (`PanelConductor.tsx`, rutas, tarjeta) | T39, T58 |
| 8 (HU26: telemetría y consulta) | T36, T56 |
| 9 (`AppModule` y variables `COMPARATIVO_*`, incl. `COMPARATIVO_IA_CLIENTES_PERMITIDOS`) | T12, T34 |
| 10 y 11 (Natalia, HU21 y HU22) | T54 (antes de empezar HU21) |
| 12 (proveedor, textos legales) | T14 |
| 13 (md5 vigente de las dos funciones) | T03, T04 |

---

## Resumen de esfuerzo relativo

| Fase | Tareas | Esfuerzo aprox. |
|---|---|---|
| F0 Línea base | T01–T06 | S–M |
| F1 Puerto y piezas puras | T07–T13 | 4 M, 3 S |
| F2 Textos | T14 | S |
| F3 Calibración | T15–T22 | 1 L (+1 L de Sofía), 3 M, 3 S |
| F4 Base 19-A | T23–T27 | 3 L, 2 M |
| F5 Backend 19-A | T28–T36 | 4 L, 5 M |
| F6 App 19-A | T37–T39 | 1 L, 2 M |
| F7–F9 Integración, manuales y cierre 19-A | T40–T46 | 2 L, 3 M, 2 S |
| **Subtotal 19-A** | **46 tareas** | |
| F10 Base 19-B | T47–T51 | 2 L, 2 M, 1 S |
| F11 Backend 19-B | T52–T56 | 1 L, 3 M, 1 S |
| F12 App 19-B | T57–T58 | 1 L, 1 M |
| F13 Integración y manuales 19-B | T59–T63 | 2 L, 3 M |
| F14 Cierre 19-B | T64–T65 | M, S |
| **Subtotal 19-B** | **19 tareas** | |

## Definición de «hecha» de una tarea

1. Las pruebas de la tarea se vieron fallar y ahora pasan (donde hay código).
2. Las **suites completas, solas**, siguen en verde: backend, app, `tsc` y lint (regla S).
3. Las reglas de código de HU18 (CA-5, CA-25) y la matriz de 86 filas siguen en verde sin editarlas.
4. No hay archivos ajenos en el commit ni secretos, URL de proveedor, fotos reales o ids de personas.
5. Los `.sql` llevan «NO EJECUTADA — la ejecuta Sofía», y cada migración tiene `verificar` y `reversa`.
6. El commit lleva los dos trailers de la regla 1.
7. En las tareas 👤 y ⛔, hecha = tu resultado recibido. No avanzo sin él.
