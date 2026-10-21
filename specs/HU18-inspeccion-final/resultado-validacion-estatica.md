# HU18 — Resultado de la validación estática (T08)

**Fecha:** 2026-10-21. **Qué es:** revisión **sin base de datos** de los `.sql` de HU18. Ningún SQL se ejecutó ni se conectó a ninguna base.

## 1. Parseo con pglast (analizador real de PostgreSQL)

`pglast 8.7`, instalado en un **entorno virtual de Python fuera del repo** (no se tocó `package.json`, `package-lock.json` ni `node_modules`). Comando exacto (desde la raíz del repo):

```
py -m venv "C:/Users/sofie/AppData/Local/Temp/hu18-pglast-venv"
"C:/Users/sofie/AppData/Local/Temp/hu18-pglast-venv/Scripts/python.exe" -m pip install pglast
"C:/Users/sofie/AppData/Local/Temp/hu18-pglast-venv/Scripts/python.exe" -I specs/HU18-inspeccion-final/sql/parsear-con-pglast.py .
```

Por archivo, se hace `parse_sql` del archivo completo, `parse_plpgsql` de cada función en plpgsql y de cada bloque `DO`:

| Archivo | Resultado |
|---|---|
| `supabase/migrations/20261021000000_hu18_a_excepciones.sql` | OK (40 sentencias, 5 funciones plpgsql, 1 bloque DO) |
| `supabase/migrations/20261021000100_hu18_b_funciones.sql` | OK (16 sentencias, 3 funciones plpgsql, 1 bloque DO) |
| `sql/A-verificar.sql`, `sql/B-verificar.sql` | OK |
| `sql/A-reversa.sql`, `sql/B-reversa.sql` | OK |
| `sql/prueba-ejecutable.sql` | OK (13 sentencias, 5 funciones plpgsql) |
| `sql/crear-servicio-prueba-final.sql` | OK |
| `sql/limpiar-pruebas-hu18.sql` | OK |
| `consultas/00-previas-solo-lectura.sql`, `consultas/01-telemetria.sql` | OK |

Control negativo: el mismo analizador rechaza SQL roto a propósito. **Límite:** pglast comprueba la gramática, no que existan las tablas, columnas o funciones nombradas (eso solo lo comprueba la base al ejecutar).

## 2. Validación estática propia (`sql/validar-sql-estatico.py`)

Desde la raíz: `py -I specs/HU18-inspeccion-final/sql/validar-sql-estatico.py .` (solo lee archivos).

| Comprobación | Resultado |
|---|---|
| Los 11 archivos existen y llevan el encabezado «NO EJECUTADA — la ejecuta Sofía» | ✅ |
| Saltos de línea LF (sin CR), como exige `.gitattributes` y RNF-01 | ✅ |
| Comillas de dólar emparejadas y paréntesis balanceados | ✅ |
| `begin` empata con `commit`/`rollback` en cada archivo que escribe | ✅ |
| Los archivos de verificación y consulta no contienen sentencias que escriban | ✅ |
| Ninguna sentencia destructiva fuera de las reversas, la limpieza y la prueba (que termina en `ROLLBACK`) | ✅ |
| A y B solo hacen `DROP` sobre objetos propios y no tocan `cambiar_estado_servicio` ni `anonimizar_cuenta` | ✅ |
| Los 5 motivos coinciden entre el `CHECK`, la función y la prueba; `elemento_inexistente` solo aparece en comentarios y en los casos que lo rechazan | ✅ |
| Las 4 firmas de B coinciden con `B-verificar.sql` y `B-reversa.sql` | ✅ |
| Cada clave de `prueba-ejecutable.sql` se asigna y está en la lista de esperadas, y al revés (47 claves) | ✅ |

## 3. Lo que sigue pendiente (lo cubre Sofía al ejecutar)

- `00-previas-solo-lectura.sql` (T09), `A-verificar.sql` y `B-verificar.sql` (JSON con `todo_ok`).
- `prueba-ejecutable.sql` (T11). Los casos `E40`–`E47` del candado `ES425` se añaden en T25.
