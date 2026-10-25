# HU19 — Línea base

Se registra **antes de tocar código** (T01, T02, T05) y se actualiza al empezar 19-B (T47) y al cerrar cada bloque (T45, T64). Regla S: las suites corren **solas**, una a la vez.

## T01 · Baseline unitario (2026-10-23, rama `feature/HU19-reporte-comparativo-entrega` sobre `develop` `6802661` + el commit de specs)

| Suite | Resultado |
|---|---|
| Backend `vitest run` | **182 archivos, 4 401 pruebas, 0 fallos** (53 s) |
| Backend `tsc --noEmit` | 0 errores |
| Backend `oxlint src/ test/` | 0 hallazgos |
| App `vitest run` | **127 archivos, 2 110 pruebas, 0 fallos** (7 s) |
| App `tsc --noEmit` | 0 errores |
| App `expo lint` | sin avisos |

Coincide con el diagnóstico (§14). Nota: corridas en paralelo dieron timeouts falsos de 5 s; por eso la regla S.

## T02 · Baseline de integración (👤 Sofía, 2026-10-23, con A, B, B2 y C de HU19 ya aplicadas)

| Suite | Resultado |
|---|---|
| `npm run test:hu13 -- --prueba-en-seco` | PASS 25/25 |
| `npm run test:hu13 -- --confirmo` | **PASS 62/62** |
| `npm run test:hu15 -- --prueba-en-seco` | PASS 26/26 |
| `npm run test:hu15 -- --confirmo --con-eliminacion` | **PASS 53/53**, 1 omitida (no cuenta como aprobada) → repetida con `HU15_MD5_ANONIMIZAR=fc42536a…`: **PASS 67/67**, 0 omitidas (incluye la eliminación de cuentas y los comentarios en NULL) |
| `npm run test:hu18 -- --prueba-en-seco` | PASS 27/27 |
| `npm run test:hu18 -- --confirmo` | **PASS 56/56** (sin `--con-eliminacion`; la referencia anterior de 61/61 incluía la eliminación de cuentas) |
| `npm run test:hu33` | **PASS 107/107** |

Lectura: HU13, HU15, HU18 y HU33 siguen en verde con las tablas y funciones de HU19 presentes y con `anonimizar_cuenta` ya en su versión de la migración C (md5 `fc42536a878f76cf4f600656282f1131`): la eliminación de cuentas de HU15 y HU33 sigue funcionando. La comprobación omitida de HU15 es el paso de eliminación de cuenta («md5 desconocido»): el script solo conocía el md5 de HU15-D y no el de la migración C de HU19; se corrigió en `hu15-seguridad.mjs` (aviso 14) y se repitió con `HU15_MD5_ANONIMIZAR=fc42536a878f76cf4f600656282f1131`: **67/67 sin omitidas**, con la limpieza en 0 (cuentas, admins desechables y storage). Pendiente de anotar: la salida de `printenv DANOS_IA_ACTIVA VISION_ACTIVA COMPARATIVO_IA_ACTIVA` dentro del contenedor.

## T05 · Marcas de tiempo de las migraciones (2026-10-23)

`git fetch --all --prune` y `git diff --name-status --diff-filter=AM origin/develop...<rama> -- supabase/migrations` sobre todas las ramas remotas: **ninguna agrega ni modifica migraciones** respecto de `origin/develop`. Última marca existente: `20261022000000_hu20_registro_lavadero.sql`. Nombres fijados:

| Bloque | Migración | Archivo |
|---|---|---|
| 19-A | A | `20261024000000_hu19_a_tablas.sql` |
| 19-A | B | `20261024000100_hu19_b_funciones.sql` |
| 19-A | C | `20261024000200_hu19_c_anonimizar.sql` |
| 19-B | D | `20261026000000_hu19_d_validacion_y_cobro.sql` |
| 19-B | E | `20261026000100_hu19_e_candado_es426.sql` |

Se vuelve a verificar al empezar 19-B (T47).

## T45 · Verificación final de 19-A (2026-10-24, rama `feature/HU19-reporte-comparativo-entrega`)

| Suite | Resultado |
|---|---|
| Backend `vitest run` (sola) | **210 archivos, 4 801 pruebas, 0 fallos** (línea base T01: 182 / 4 401) |
| Backend `tsc --noEmit` / `oxlint src/ test/` | 0 errores / 0 hallazgos |
| App `vitest run` (sola) | **136 archivos, 2 262 pruebas, 0 fallos** (línea base T01: 127 / 2 110) |
| App `tsc --noEmit` / `expo lint` | 0 errores / sin avisos |
| CA-5 y CA-25 | `reportes-comparativo.reglas-de-codigo.spec.ts` en verde dentro de la suite del backend |
| Matriz de 86 filas de `cambiar_estado_servicio` | **No aplica a 19-A**: ninguna migración de 19-A toca esa función (la migración C solo reemplaza `anonimizar_cuenta`). Se verifica con la migración E, en 19-B (T49/T50) |
| `git status` | solo los archivos ajenos de siempre (`.gitignore`, `tsconfig.json`, `.agents/`, `skills-lock.json`), sin commitear |

**Tras traer `origin/develop` (`7d64c8d`, HU26, merge `e4cee44`, sin conflictos y sin migraciones nuevas):** backend 214 archivos / **4 827 pruebas**, `tsc` 0, lint 0; app 136 archivos / **2 262 pruebas**, `tsc` 0, lint sin avisos. La rama queda 0 commits detrás de develop.

Pendiente para cerrar T45: anotar el resultado de T44 (pruebas manuales).

## T47 · Baseline de 19-B (2026-10-24)

Misma rama, con `origin/develop` `7d64c8d` integrada (merge `e4cee44`): backend 214 archivos / 4 827 pruebas, app 136 / 2 262, `tsc` 0 y lint limpio en ambos (ver T45). `git fetch --all --prune` y revisión de las migraciones de todas las ramas remotas:

- Última marca en develop: `20261022000000_hu20_registro_lavadero.sql`; en esta rama, `20261024000200_hu19_c_anonimizar.sql`.
- **`feature/HU40-datos-bancarios`** agrega `20261024000000_hu40_datos_bancarios.sql`: mismo prefijo que nuestra A, nombre distinto; no toca `anonimizar_cuenta` ni `cambiar_estado_servicio` (aviso 15).
- Nombres fijados para 19-B: D `20261026000000_hu19_d_validacion_y_cobro.sql`, E `20261026000100_hu19_e_candado_es426.sql`.
- Los md5 vigentes de `anonimizar_cuenta` (`fc42536a…`, tras C) y de `cambiar_estado_servicio` (`3f92d5c3…`, tras HU18-C) están en T04 y T42; Sofía debe repetir `consultas/00-previas-solo-lectura.sql` antes de ejecutar E (T62) por si otra HU los cambió.

## T42 · Integración de 19-A (👤 Sofía, 2026-10-24)

Con A, B, B2 y C aplicadas y el backend con la HU19 desplegado, IA del comparativo apagada y sin `*`:

| Comando | Resultado |
|---|---|
| `npm run test:hu19 -- --prueba-en-seco` | **PASS 32/32** |
| `npm run test:hu19 -- --confirmo` | **PASS 55/55** |
| `npm run test:hu19 -- --confirmo --con-eliminacion` | **PASS 61/61** |

`printenv` del contenedor (T02): `DANOS_IA_ACTIVA=false`, `VISION_ACTIVA=false`; `COMPARATIVO_IA_ACTIVA` sin definir (la IA del comparativo queda apagada por defecto).

## T48–T50 · SQL de 19-B escrito y validado (2026-10-24, sin ejecutar)

Archivos: migraciones D y E, `D-verificar`/`D-reversa`, `E-verificar`/`E-reversa` y `prueba-ejecutable-19b.sql` (32 claves; las de ES426 salen «omitidas» hasta ejecutar la E). Validación sin base de datos:

- `validar-sql-estatico.py`: correcta (25 archivos, 64 claves de prueba coherentes entre lista y asignaciones; guard por md5 de la E; la reversa de la E no contiene ES426).
- **Análisis sintáctico real de PostgreSQL con `pglast` 8.7** (`sql/parsear-con-pglast.py`, entorno virtual fuera del repo): **todo OK**, incluidas las migraciones D y E, sus verificaciones y reversas, y las dos pruebas ejecutables. No valida nombres de tablas ni de columnas: eso lo comprueba la base al ejecutar (T51).
- E: el diff contra el cuerpo de HU18-C son exactamente las 9 líneas del bloque nuevo; md5 de HU18-C `3f92d5c3a909d5547f0c92fdc49bd372` → md5 de la E `71d0e921a83cc5483a44b6212035aa7a`.

## T59–T64 · Cierre de 19-B (2026-10-24)

- `probar-flujo-hu19.mjs` ahora cubre validación, desacuerdo → resolución, señal de cobro, candado (capa 1; `ES426` «omitida» hasta la E), bypass del administrador y eliminación de cuentas con respuesta del cliente; su prueba de contrato (`hu19-seguridad.spec.ts`) pasa 69/69. **Pendiente de Sofía (T61):** correrla contra el backend desplegado.
- Verificación final (cada suite sola): **backend** 222 archivos, **4 920 pruebas**, `tsc` 0, lint 0; **app** 144 archivos, **2 352 pruebas**, `tsc` 0, `expo lint` sin avisos.
- Reglas de código CA-5 y CA-25 (`reportes-comparativo` no importa nada de la inspección final salvo el puerto `almacen-fotos`; sin la expresión «fotos finales» en código): en verde dentro de la suite.
- Matriz de transiciones: 86 filas, hash `b4ec1fd26c3f510886b1175a90ef7af2`; la comparación con la E queda **N/A hasta ejecutarla** (`E-verificar.sql`).
- Rama al día con `origin/develop` (`7d64c8d`); `git status` solo con archivos ajenos (`.gitignore`, `tsconfig.json`, `.agents/`, `skills-lock.json`).

## T61 · Integración de 19-A + 19-B (👤 Sofía, 2026-10-24)

Con A, B, B2, C y D aplicadas, backend desplegado, IA del comparativo apagada y sin `*`; la E aún no ejecutada:

| Comando | Resultado |
|---|---|
| `npm run test:hu19 -- --prueba-en-seco` | **PASS 35/35** |
| `npm run test:hu19 -- --confirmo` | Sin fallos; `ES426` «omitida» (esperado antes de T62); el total no se registró |
| `npm run test:hu19 -- --confirmo --con-eliminacion` | **PASS 120/120**, 1 omitida (`ES426`); estado del servicio de prueba restaurado |

Siguiente: T62 (migración E, de última) y repetir `test:hu19` y `test:hu18`.

## T62 · Migración E ejecutada (👤 Sofía, 2026-10-24)

| Comprobación | Resultado |
|---|---|
| Previas (solo lectura) | md5 `cambiar_estado_servicio` = `3f92d5c3a909d5547f0c92fdc49bd372` (HU18-C); `es426_en_uso` 0; 0 servicios en camino de regreso sin reporte |
| `E-verificar.sql` | **`todo_ok = true`**; md5 `71d0e921a83cc5483a44b6212035aa7a`; matriz 86 filas, hash `b4ec1fd2…` igual al de HU18 |
| `prueba-ejecutable.sql` | ok, 32/32 |
| `prueba-ejecutable-19b.sql` | ok, 32 claves, **0 omitidas** (`ES426` pasa) |
| `npm run test:hu19 -- --confirmo --con-eliminacion` | **PASS 120/120** |
| `npm run test:hu18` | **PASS 56/56** (en seco 27/27); su paso «Entrega» espera ahora el 409 del candado de HU19 (aviso 6) |

## Tras la auditoría de la rama (👤 Sofía, 2026-10-25)

`npm run test:hu19 -- --confirmo --con-eliminacion`: **PASS 122/122** con el backend reconstruido (alerta en el panel de HU26, autor y hora de la auditoría y script sin avisos de lint). Los 2 casos más que antes son los de `corregidoPor` y `corregidoAt`... 
