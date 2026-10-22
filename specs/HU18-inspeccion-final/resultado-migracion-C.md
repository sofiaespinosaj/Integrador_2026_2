# HU18 — Resultado de la migración C (T27)

**Ejecutada por Sofía** (2026-10-22). Registro de lo que ella reportó; no se ejecutó nada desde el repo.

Migración: `supabase/migrations/20261021000200_hu18_c_candado_es425.sql` (bloque `ES425` dentro de `cambiar_estado_servicio`, justo después del bloque `ES424` de HU15; el resto del cuerpo queda literal).

## Condiciones previas (T27)

| Condición | Estado |
|---|---|
| T26 (backend desplegado, capa 1 del candado) | Hecho: la ruta de la final sin sesión responde 401. |
| T38 en verde **antes** de C | Hecho: PASS 52/52 y 1 omitida (`ES425`, esperada). Ver [resultado-integracion.md](resultado-integracion.md). |
| Condición D21 (RH18-68, CA-41): `E60` en «ok» o el paso de eliminación pasado | Cumplida **de las dos formas**: el paso de eliminación de T38 pasó y `E60` salió `true` en `prueba-ejecutable.sql` con C. La FK `lavaderos.usuario_id` ya no bloquea (migración `20261021000150_hu33_c_quitar_fk_lavaderos.sql`, T11b). |
| Servicios en `en_camino_regreso` sin final al ejecutar C | 0 |

## Resultado

| Comprobación | Resultado |
|---|---|
| `sql/C-verificar.sql` | `todo_ok = true` |
| md5 de `cambiar_estado_servicio` tras C | `3f92d5c3a909d5547f0c92fdc49bd372` (el que la guardia de la migración reconoce como «ya aplicada») |
| Filas de `transiciones_estado` | 86 |
| Hash de la matriz | `b4ec1fd26c3f510886b1175a90ef7af2` (el mismo de antes: la matriz no cambió) |
| Servicios en `en_camino_regreso` | 0 |
| `sql/prueba-ejecutable.sql` completa, con C | `ok = true`, 56 claves esperadas, `claves_faltantes = []`, `claves_con_fallo = []`, `claves_omitidas = []` |
| `E40`–`E47` (candado `ES425`) | todas `true` |
| `E60`–`E63` (D21: anonimización con una final cerrada) | todas `true`; `E60` ya no sale «omitida» |
| `npm run test:hu18 -- --confirmo --con-eliminacion` repetido tras C | PASS 54/54; `ES425` en PASS; limpieza en 0 |

## Qué quedó verificado

- **Capa 2 del candado** (la base): el conductor sin la final cerrada recibe `ES425` con la pista `inspeccion_final_no_cerrada` y el servicio no cambia de estado (`E40`); con la final cerrada pasa y repetir es idempotente (`E43`, `E44`); el administrador sin motivo recibe `ES400` y con motivo pasa y queda en `historial_estados` (`E41`, `E42`); los otros destinos del conductor no se afectan (`E46`).
- **Matriz de HU09 intacta** (`E45`): 86 filas con el mismo hash.
- **Permisos de la función** (`E47`): sigue ejecutable solo por `service_role`, con los bloques `ES424` y `ES425`.
- **D21** (`E60`–`E63`): `anonimizar_cuenta` real sobre una cuenta cuyo servicio tiene una final cerrada no falla; las dos sentencias de anonimización pasan; texto nuevo se bloquea en la final cerrada y sigue libre en la inicial.

## Reversa

`sql/C-reversa.sql` (no ejecutada). Quita el bloque `ES425` y deja el cuerpo de HU15-C; se detiene si el md5 vigente no es ni el de esta migración ni el de HU15-C. Con la reversa aplicada el candado queda solo en el backend (capa 1).
