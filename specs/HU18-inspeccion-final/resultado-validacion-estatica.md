# HU18 — Resultado de la validación estática (T08)

**Fecha:** 2026-10-21. **Qué es:** una revisión **sin base de datos** de los `.sql` escritos en las tareas T04 a T07. Ningún SQL se ejecutó.
**Qué no es:** no equivale a `pglast` ni a ejecutar los archivos en PostgreSQL. `pglast` no está instalado en esta máquina y no se instaló (instalarlo exige tu permiso). Detecta errores de forma y de coherencia, no errores de gramática ni de nombres de columnas.

## Cómo se repite

Desde la raíz del repo: `py -I specs/HU18-inspeccion-final/sql/validar-sql-estatico.py .` (solo lee archivos).

## Qué comprueba

| Comprobación | Resultado |
|---|---|
| Los 11 archivos existen y llevan el encabezado «NO EJECUTADA — la ejecuta Sofía» | ✅ |
| Saltos de línea LF (sin CR), como exige `.gitattributes` (`*.sql text eol=lf`) y RNF-01 | ✅ |
| Comillas de dólar (`$function$`, `$f$`, `$$`) emparejadas y paréntesis balanceados, dentro y fuera de los cuerpos | ✅ |
| `begin` empata con `commit`/`rollback` en cada archivo que escribe | ✅ |
| Los archivos de verificación y consulta no contienen ninguna sentencia que escriba | ✅ |
| Ninguna sentencia destructiva fuera de las reversas, la limpieza y la prueba (que termina en `ROLLBACK`) | ✅ |
| Las migraciones A y B solo hacen `DROP` sobre objetos propios (`hu18_*` y sus dos políticas) y **no** tocan `cambiar_estado_servicio` ni `anonimizar_cuenta` | ✅ |
| Los 5 motivos de excepción están en el `CHECK`, en la función y en la prueba; `elemento_inexistente` solo aparece en comentarios y en los casos que lo rechazan | ✅ |
| Las 4 firmas de las funciones de B son idénticas en la migración, en `B-verificar.sql` y en `B-reversa.sql` | ✅ |
| Cada clave de `prueba-ejecutable.sql` se asigna en el cuerpo y está en la lista de claves esperadas, y al revés (46 claves) | ✅ |

## Lo que sigue pendiente (lo cubre Sofía al ejecutar)

- `A-verificar.sql` y `B-verificar.sql` (JSON con `todo_ok`).
- `prueba-ejecutable.sql` (T11). Los casos `E40`–`E47` del candado `ES425` se añaden en T25.
- Una pasada con `pglast` si autorizas instalarlo (recomendada antes de T09): detectaría errores de gramática que esta validación no ve.
