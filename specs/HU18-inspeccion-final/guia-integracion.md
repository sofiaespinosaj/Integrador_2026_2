# HU18 · Guía de integración para Sofía (T26, T37, T38)

> Esta guía la ejecutó Sofía el 2026-10-22 (T26, T37, T38 y T27 en verde; resultados en [resultado-integracion.md](resultado-integracion.md) y [resultado-migracion-C.md](resultado-migracion-C.md)). Queda como el paso a paso para repetirla. Todo se corre desde `backend/`, en la terminal. El script (`probar-flujo-hu18.mjs`) escribe en la base y en Storage **compartidos** y lo ejecutas tú, no Claude.
>
> Orden de la HU (de [tasks.md](tasks.md)): **T26** desplegar el backend → **T37** prueba en seco → **T38** prueba completa → **T27** migración C (de última) → **T40** pruebas manuales ([pruebas-manuales.md](pruebas-manuales.md)).

## 1. Requisitos previos del script

### Lo que lee

| Variable | Dónde | Para qué |
|---|---|---|
| `SUPABASE_URL` | `backend/.env` | La base. **Debe ser el proyecto esperado** (`qtzpdrhbfhlpjihljgop.supabase.co`, https): con otra, el script se niega y sale con código 2 sin tocar nada. |
| `SUPABASE_SERVICE_ROLE_KEY` | `backend/.env` | Cliente con llave de servicio: siembra, limpia y lee. |
| `SUPABASE_PUBLISHABLE_KEY` | `backend/.env` | Inicia sesión con las cuentas desechables, como lo hace la app. |
| `HU18_API_URL` | opcional, en la terminal | URL del backend. Por defecto `http://localhost:3000`. |

El script **no** recibe correos, ids ni tokens, ni por argumentos ni por variables. Sin valores en esta guía: no pegues llaves aquí.

### Lo que crea (y borra al terminar)

- Cuentas de Auth desechables: `hu18-<corrida>-<n>@example.com`, con la marca `hu18_prueba` y contraseña aleatoria que no se imprime. Un cliente y un conductor por escenario, más un **conductor ajeno** (para el 404) y un **administrador** con poder real solo mientras dura la sección del bypass, que se borra apenas termina.
- Perfiles de cliente y conductor, un vehículo y servicios sembrados con las columnas reales de `servicios`, `vehiculos` y `tipos_lavado`.
- **Sus propios servicios de prueba**: los lleva a `inspeccion_inicial` → `en_camino_regreso` con `UPDATE` directo (sin pasar por el motor), cierra una inspección inicial con **10 fotos sintéticas** y hace todo lo demás por la API. **No necesita que corras antes `crear-servicio-prueba-final.sql`**; ese SQL es para las pruebas manuales (T40) y sus servicios no se mezclan con los del script.
- Fotos **sintéticas** (ruido generado por código) en el bucket privado `inspecciones-fotos`. Nunca fotos reales.
- Un registro local de lo que crea: `%TEMP%\flashwash-hu18-registro.jsonl` (en PowerShell: `$env:TEMP`).

### Qué NO debe haber corriendo

- **Otro `test:hu18`** (ni `--limpiar`) al mismo tiempo.
- **Otros scripts de integración** (`test:hu13`, `test:hu15`, `test:hu33`, `test:hu09`…): comparten base, el límite de intentos por IP y la limpieza de huérfanos.
- **Ejecutar la migración C (T27)** o cualquier otro SQL sobre `servicios`, `inspecciones` o `cambiar_estado_servicio`. C va **después** de T38.
- Pruebas manuales en la app con servicios del mismo equipo mientras corre el script (no se tocan, pero conviene no mezclar).
- Si tu backend de pruebas está en `npm run start:dev` o en el contenedor, déjalo **arriba**: el script lo necesita.

Límite a tener presente: `DELETE /cuenta` permite **5 intentos por IP cada 15 minutos**. El paso de eliminación usa 2. Si ya corriste `test:hu33` hace poco, espera, o arranca un backend de prueba con `CUENTA_ELIMINAR_LIMITE=100` y apunta con `HU18_API_URL`.

## 2. T26 · Desplegar el backend

Desde `backend/`:

```powershell
npm run build
docker restart lavacarti-backend
```

`docker-compose.yml` monta `./backend/dist`: el contenedor sirve lo último que compiló `npm run build`. Un `dist` viejo hace que la ruta nueva no exista. Espera unos segundos a que arranque y comprueba:

```powershell
# Debe imprimir 401. Un 404 significa que el backend sigue sin la HU18 (dist viejo o contenedor sin reiniciar).
try { Invoke-WebRequest -UseBasicParsing http://localhost:3000/servicios/00000000-0000-4000-8000-000000000000/inspeccion-final } catch { $_.Exception.Response.StatusCode.value__ }
```

Con curl: `curl -s -o /dev/null -w "%{http_code}\n" http://localhost:3000/servicios/00000000-0000-4000-8000-000000000000/inspeccion-final` → `401`.

Si en lugar del contenedor usas `npm run start:dev`, el modo watch recompila solo: espera a que diga que compiló y haz la misma comprobación. Si el backend de pruebas está en otro puerto, usa ese puerto aquí y `HU18_API_URL` en las pruebas.

## 3. T37 · Prueba en seco (no escribe nada)

```powershell
npm run test:hu18 -- --prueba-en-seco
```

Solo **lee**: variables, tablas (con las columnas que usa el script), funciones, bucket, Auth y backend. Añadir `--con-eliminacion` solo **lista** el paso de eliminación.

**Salida esperada** (27 comprobaciones, todas `✔ PASS`):

```
✔ PASS variables de entorno de Supabase presentes en backend/.env
✔ PASS la URL del backend es válida
✔ PASS jpeg-js se puede cargar (fotos sintéticas)
✔ PASS la tabla clientes responde con todas las columnas que usa el script
… (15 tablas, incluida inspeccion_excepciones)
✔ PASS hu18_comparativo_final existe y responde sin escribir
✔ PASS hu13_registrar_toma existe y rechaza una inspección inexistente (P0002) sin escribir
✔ PASS el bucket inspecciones-fotos existe y es PRIVADO
✔ PASS hay un documento legal activo para cada política que acepta el sembrado
✔ PASS la llave de servicio puede consultar Auth (listUsers)
✔ PASS el backend responde (GET /legal)
✔ PASS el backend tiene la HU18 desplegada (la final sin sesión responde 401)
✔ PASS no hay cuentas desechables (prefijo hu18- y marca) de corridas anteriores
✔ PASS no hay administradores desechables con poder real
PASS: 27/27 comprobaciones correctas (prueba en seco)
```

**Qué mirar si algo falla:**

| Falla | Significa |
|---|---|
| Sale con código 2 antes de imprimir nada | La base de `.env` no es la esperada, falta `.env`, o falta una dependencia (`npm ci` en `backend/`). El mensaje lo dice. |
| `la tabla inspeccion_excepciones…` | Falta la migración A. |
| `hu18_comparativo_final…` | Falta la migración B. |
| `el backend tiene la HU18 desplegada…` con 404 | T26 no se hizo bien (dist viejo). |
| `jpeg-js se puede cargar` | `npm ci` en `backend/`. |
| `cuentas desechables… de corridas anteriores` | Quedaron restos de una corrida cortada: corre `--limpiar --confirmo` (sección 5). |

## 4. T38 · Prueba completa

```powershell
npm run test:hu18 -- --confirmo --con-eliminacion
```

Sin `--confirmo` el script se niega (no hay confirmación interactiva). Sin `--con-eliminacion` corre todo salvo el paso de eliminación de cuentas. Antes de empezar, barre los huérfanos de corridas anteriores (solo los que cumplen prefijo + dominio + marca + registro).

**Qué hace, en orden:** comprobaciones previas → escenario de la final (acceso, abrir, guía, cierre prematuro, candado capa 1, tomas, excepciones con tope y sustitución, cierre, entrega) → escenario del candado (ES425 y bypass del administrador con motivo) → eliminación de cuentas → limpieza y conteo final de cuentas y administradores desechables.

**Salida esperada:**

```
… ✔ PASS por cada comprobación …
○ OMITIDA ES425 en cambiar_estado_servicio — la migración C no está ejecutada (esperado antes de T27); se restauró el estado del servicio de prueba
… 
Quedó sin limpiar → servicios 0, serviciosPorConductor 0, vehiculos 0, clientes 0, conductores 0, inspecciones 0, objetosEnStorage 0, … cuentasAuth 0
✔ PASS limpieza completa: no queda ninguna fila ni cuenta temporal (todo en 0)
cuentas desechables restantes: 0
✔ PASS no queda ninguna cuenta desechable (prefijo hu18- y marca) en Auth
admins desechables restantes: 0
✔ PASS no queda ningún administrador desechable con poder real
PASS: N/N comprobaciones correctas, 1 omitidas (no cuentan como aprobadas)
```

(El número exacto N no está fijado: lo que importa es **0 `FAIL`** y que lo único omitido sea ES425.)

> **Comprobaciones agregadas después de las corridas del 2026-10-22 (52/52 y 54/54):** la concurrencia de excepciones (3 comprobaciones: un solo cupo, dos registros a la vez → un 201 y un 409 `TOPE_EXCEPCIONES`, activas = tope) y las del administrador de solo lectura (4: lee la final con `hitos` → 200; abrir y registrar excepción → 403; no crea nada). **Ejecutadas el 2026-10-22: PASS 61/61.** La próxima corrida completa con C aplicada y `--con-eliminacion` debería dar **61/61** (54 + 7) con `ES425` en PASS; si el 409 de la concurrencia no sale, es un hallazgo real de HU18 (la base serializa con `FOR UPDATE`).

### Omitidas esperadas y fallos

| Resultado | Cuándo | Qué hacer |
|---|---|---|
| `○ OMITIDA ES425 en cambiar_estado_servicio` | **Antes de ejecutar la migración C** (el orden previsto: T38 va antes que T27). La función aún no tiene el bloque ES425, deja pasar la entrega y el script restaura el estado del servicio de prueba. | Es lo esperado. **No cuenta como aprobada**: tras T27 conviene repetir T38 y ver `✔ PASS ES425: la base rechaza…`. |
| `✘ FAIL ES425: la base responde con un error inesperado` | Un error que no es ES425 (otro código). | Fallo real a investigar (no omitir). Copia el código y el mensaje que imprime. |
| Cualquier `✘ FAIL` | Cada FAIL imprime las **últimas 3 peticiones HTTP** (método, ruta, código y cuerpo recortado). | Ver sección 6. |
| `⛔ …` y `(corrida abortada)` | Una previa no se cumplió (backend sin HU18, tabla o función ausente, 429 de `DELETE /cuenta`…). | Lee el mensaje; no es un fallo de HU18. |
| `⛔ [seguridad test:hu18] …` | La guardia detuvo la corrida (cuenta que no es de esta corrida, huérfano sin las tres condiciones…). | **No sigas.** Revisa a mano lo que menciona; el script no borra nada más. |

## 5. Si se corta a la mitad

1. Con **Ctrl + C**, el script limpia lo suyo antes de salir (`⚠ Señal SIGINT…`).
2. Si murió sin limpiar (terminal cerrada, corte de red), corre:

```powershell
npm run test:hu18 -- --limpiar --confirmo
```

Borra, desde el registro (`%TEMP%\flashwash-hu18-registro.jsonl`), las cuentas desechables **que cumplan prefijo `hu18-`, dominio de prueba, marca y registro**, con todo lo que sembraron (servicios, inspecciones, fotos, excepciones y los objetos del bucket). Termina diciendo `cuentas desechables restantes: 0`.

3. Si dice que hay cuentas con el prefijo y la marca que **no figuran en el registro** (por ejemplo, otro equipo o un registro perdido), **no las toca**: revísalas a mano en Auth antes de borrar nada.
4. Un **administrador desechable** vivo es lo más importante de comprobar: la última línea de la limpieza debe ser `admins desechables restantes: 0`.

## 6. Supuestos del script y qué hacer si algún día fallan

Eran cosas que el script daba por ciertas. **Se comprobaron** con las corridas del 2026-10-22: T38 antes de C (PASS 52/52, 1 omitida) y repetida después de C (PASS 54/54). Se dejan por si una corrida futura falla.

> **Cómo decidir de quién es un fallo** (y **no arreglar el backend por eso**): compara lo que pasó con [requirements.md](requirements.md). Si contradice un requisito, es un **defecto de HU18**. Si el requisito no lo dice (o el código del backend dice otra cosa), es un **supuesto equivocado del script**: se corrige la comprobación, no el backend. Pega el bloque del FAIL con las peticiones recientes (el script no imprime tokens).

| # | Supuesto | Estado | Si falla otra vez |
|---|---|---|---|
| 1 | La vista trae `angulos[].exigido`, `motivos[].codigo`, `maxExcepciones`, `faltan`, `puedeCerrar`. | **Comprobado**: la corrida de abrir, excepciones y cierre pasó leyendo esos campos. | Campo ausente: **defecto de HU18** (la app depende de los mismos campos). |
| 2 | Una fila de `administradores` con `rol: 'soporte'` es válida. | **Comprobado**: el administrador desechable se creó y se borró en las dos corridas (también lo usan `test:hu09`, `hu13` y `hu15`). | **Supuesto del script**, no de HU18: cambia el valor como en los otros scripts. |
| 3 | Tras un `cambiar_estado_servicio` sin `ES425` (antes de C) el servicio de prueba puede devolverse a `en_camino_regreso` con un `UPDATE` directo. | **Comprobado** en T38 antes de C: la comprobación salió omitida, no falló, y la corrida siguió. | Si el `UPDATE` falla: supuesto del script; el servicio de prueba igual se borra al final. |
| 4 | Retirar una excepción que no existe responde 4xx. | **Comprobado** (la comprobación pasó; el script exige «4xx» y el código lee 404, `H1806`). | Un 5xx o un 200: **defecto de HU18**. |
| 5 | El administrador sin motivo, o con uno de menos de 10 caracteres, recibe 400; con motivo pasa. | **Comprobado** (`E41` en la base y las comprobaciones del bypass en el script). | Si un motivo corto pasa: tema de HU09 (motor de estados), no de HU18. |
| 6 | El historial guarda el motivo de la entrega del administrador. | **Comprobado** (`E42` y la comprobación del script sobre `historial_estados`). | Es de HU09/HU18 según el caso; revisar `E42`. |
| 7 | Las fotos sintéticas pasan la validación de calidad (o piden «Usar de todas formas»). | **Comprobado**: se subieron y confirmaron. | Una falla dura (`FOTO_*`): supuesto del script (la calidad la mide HU13). |
| 8 | `GET …/angulos/:angulo/foto-inicial` devuelve `disponible: true` para el primer ángulo exigido. | **Comprobado**. | Si dice `false`: revisa que la inicial sembrada esté cerrada con sus objetos en el bucket. |
| 9 | `DELETE /cuenta` responde `200 {estado: 'completada'}` con la final cerrada y el servicio finalizado, y la final permanece. | **Comprobado** (paso de eliminación en T38 y `E60`–`E63` en la base). | `409 SERVICIO_EN_CURSO`: supuesto del script (estado del servicio). Un 500, o una final que cambió o desapareció: **defecto de HU18** (trigger D21, `anonimizar_cuenta`). |
| 10 | Las dos capas del candado devuelven el mismo 409, y `ES425` se prueba llamando a `cambiar_estado_servicio` directo. | **Comprobado**: omitida antes de C y en PASS después de C. | Con C ejecutada y sin `ES425`: **defecto de la migración C**. |
| 11 | Excepción en ángulo con foto confirmada → 409 `EXCEPCION_NO_PERMITIDA`; tope → 409 `TOPE_EXCEPCIONES`. | **Comprobado**. | Otro código: **defecto de HU18** (contradice los requisitos de excepciones). |

Si un `FAIL` no encaja en esta tabla, no lo corrijas tú ni el script: pega el bloque del FAIL y lo analizamos.
