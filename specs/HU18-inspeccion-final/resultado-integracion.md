# HU18 — Resultado de la integración (T26, T37, T38)

**Ejecutada por Sofía** (2026-10-22). Registro de lo que ella reportó; no se ejecutó nada desde el repo. Cómo se corrió: [guia-integracion.md](guia-integracion.md).

| Tarea | Qué | Resultado |
|---|---|---|
| **T26** | Backend desplegado (`npm run build` y reinicio del contenedor) | `GET /servicios/<uuid>/inspeccion-final` sin sesión → **401** |
| **T37** | `npm run test:hu18 -- --prueba-en-seco` | **PASS 27/27** |
| **T38** | `npm run test:hu18 -- --confirmo --con-eliminacion`, **antes** de la migración C | **PASS 52/52** y **1 omitida** (`ES425`, esperada) |
| **T27** | Migración C ejecutada | Ver [resultado-migracion-C.md](resultado-migracion-C.md): `todo_ok = true` |
| **T38 (repetida)** | La misma corrida, **después** de C | **PASS 54/54**, `ES425` en PASS, limpieza en 0 |
| **T38 (con lo nuevo)** | La misma corrida, **después** de C y con las comprobaciones agregadas tras la auditoría (concurrencia de excepciones y solo lectura del administrador) | **PASS 61/61** (54 + 7), reportado por Sofía el 2026-10-22 |
| — | `sql/prueba-ejecutable.sql` con C | `ok = true`, 56 claves esperadas, sin faltantes, sin fallos, sin omitidas |

## Notas

- **T37:** la guía anticipaba 28 comprobaciones; el número real es **27** (se corrigió la guía).
- **T38 antes de C:** la única omitida es la de `ES425` en `cambiar_estado_servicio`, tal como se esperaba (C no estaba ejecutada). El script restaura el servicio de prueba de esa comprobación y la corrida sigue. La diferencia con la corrida de después de C es la esperada: 52 + las 2 comprobaciones de `ES425` que antes se omitían = 54.
- **El paso de eliminación de cuenta con una final cerrada** (obligatorio antes de C, condición D21) pasó en las corridas de T38 (que la guía manda correr con `--con-eliminacion`): la final sigue «cerrada» y su excepción permanece tras eliminar al conductor y al cliente.
- **Limpieza:** en las dos corridas, sin filas, objetos de Storage, cuentas ni administradores desechables restantes.

## `prueba-ejecutable.sql` con C (56 claves)

`ok = true`; todas las claves en `true`, ninguna omitida. Cambios frente a la ejecución previa a C (B, 48 claves): `E40`–`E47` pasaron de «omitida» a `true`, y `E60` (que salía «omitida» por `ESQUEMA_NO_LISTO`) pasó a `true` tras la migración de HU33 que quita la FK `lavaderos.usuario_id` (ver [resultado-migracion-hu33-lavaderos.md](resultado-migracion-hu33-lavaderos.md)).

## Concurrencia y administrador (agregadas tras la auditoría)

Las 7 comprobaciones nuevas pasaron en la corrida de 61/61:
- **Concurrencia (criterios 12 y 30):** con un solo cupo libre, dos registros simultáneos de excepción dieron exactamente un 201 y un 409 `TOPE_EXCEPCIONES`, y la base quedó con las activas en el tope. Confirma en la base real la serialización con `FOR UPDATE` de `hu18_registrar_excepcion`.
- **Administrador de solo lectura:** lee la final con las horas (200); abrir la final y registrar una excepción dan 403 y no crean nada.

## Qué sigue

T40 (pruebas manuales en iPhone y Android, [pruebas-manuales.md](pruebas-manuales.md)).
