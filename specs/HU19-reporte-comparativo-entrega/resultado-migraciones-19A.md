# HU19 · Resultado de las migraciones de 19-A en la base compartida

Ejecutadas por Sofía el 2026-10-23 (proyecto compartido). Cada una se verificó con su `X-verificar.sql` antes de seguir.

| Migración | Archivo | Verificar | Resultado |
|---|---|---|---|
| A · tablas y candados | `20261024000000_hu19_a_tablas.sql` | `A-verificar.sql` (corregido para el CHECK normalizado) | `todo_ok = true` |
| B · funciones | `20261024000100_hu19_b_funciones.sql` | `B-verificar.sql` | `todo_ok = true` |
| B2 · `hu19_porcentaje` | `20261024000110_hu19_b2_porcentaje.sql` | `B2-verificar.sql` | `todo_ok = true` |
| C · `anonimizar_cuenta` | `20261024000200_hu19_c_anonimizar.sql` | `C-verificar.sql` | `todo_ok = true`; md5 vigente `fc42536a878f76cf4f600656282f1131` |
| A2 · FK diferibles (contingencia) | `sql/A2-contingencia-fk-diferibles.sql` (movida fuera de `supabase/migrations`: nunca se ejecutó) | — | **No se ejecutó ni hace falta**: E30 pasó sin ella. |

## `prueba-ejecutable.sql` (tras A, B, B2 y C)

`ok = true`, **32 de 32 claves en `true`**, sin claves omitidas, con fallo ni faltantes. Destacan:

- **E30 (cascada de borrado):** borrar un servicio con reporte inicial aceptado, hallazgo enlazado y reporte comparativo borra todo sin error, con las FK hacia HU15 sin acción de borrado. Se confirmó con la prueba, no se asumió.
- **E13 y E23:** el porcentaje crudo de la IA (66,7 %) y el final auditado (77,8 %) difieren: se calculan por separado.
- **E24:** la tabla de casos del porcentaje usa la función de la base `hu19_porcentaje`; una prueba de TypeScript lee la misma lista del archivo SQL y la compara con la regla de TypeScript.

Pendiente de 19-A: la integración (`test:hu19`, T40–T42), la app (T37–T39) y las pruebas manuales (T43–T44). La migración **D** y la **E** (`ES426`) son de 19-B.
