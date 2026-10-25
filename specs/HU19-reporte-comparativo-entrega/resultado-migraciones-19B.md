# HU19 · Resultado de las migraciones de 19-B en la base compartida

Ejecutadas por Sofía el 2026-10-24 (proyecto compartido).

| Migración | Archivo | Verificar | Resultado |
|---|---|---|---|
| D · validación, resolución, señal de cobro y métricas | `20261026000000_hu19_d_validacion_y_cobro.sql` | `D-verificar.sql` | `todo_ok = true` (funciones, `security definer`, `search_path` fijo, EXECUTE solo `service_role`, SQLSTATE propios, el CHECK de `notificaciones.tipo` con 7 tipos, columnas de la señal de cobro, servicio inexistente ⇒ «sin_reporte») |
| E · candado `ES426` | `20261026000100_hu19_e_candado_es426.sql` | `E-verificar.sql` | **Ejecutada por Sofía el 2026-10-24 (T62).** Previas: md5 de `cambiar_estado_servicio` = HU18-C `3f92d5c3…`, 0 servicios en camino de regreso sin reporte. `todo_ok = true`: md5 vigente `71d0e921a83cc5483a44b6212035aa7a` (= el de la E), conserva ES424 y ES425, ES426 después de ES425 y antes de la asignación, matriz de 86 filas con el hash de HU18 (`b4ec1fd2…`), `security definer` y permisos correctos |

## `prueba-ejecutable-19b.sql` (tras D, sin E)

`ok = true`, **32 claves esperadas, 0 faltantes, 0 con fallo, 3 omitidas** (`F21`, `F21b` y `F22`: son las de ES426 y salen «omitidas» hasta ejecutar la E). Destacan:

- **F10 / F13:** el desacuerdo queda escalado; el administrador resuelve con motivo; repetir es idempotente.
- **F18 / F20 / F23:** el bypass del administrador queda marcado (`entregado_por_bypass = true`); sin reporte validado **no** habilita el cobro; con reporte resuelto sí.
- **F19:** reporte validado + entrega del conductor habilita el cobro, sin bypass.
- **F24:** la matriz de transiciones sigue con 86 filas y el mismo hash de HU18.
- **F28 (cascada):** borrar los servicios con un reporte validado y uno resuelto borra todo sin error.

## Tras ejecutar la E (T62)

- `prueba-ejecutable.sql` (19-A): `ok = true`, 32/32, sin omitidas.
- `prueba-ejecutable-19b.sql`: `ok = true`, 32 claves, **0 omitidas, 0 faltantes, 0 con fallo**; `F21`, `F21b` y `F22` (ES426) ahora **pasan**.
- `npm run test:hu19 -- --confirmo --con-eliminacion`: **PASS 120/120**.

No queda ninguna migración de HU19 pendiente de ejecutar.
