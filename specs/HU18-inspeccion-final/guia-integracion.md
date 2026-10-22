# HU18 · Guía de integración para Sofía (T26, T37, T38)

> Esta guía **no se ha ejecutado**: es el paso a paso exacto para ti. Todo se corre desde `backend/`, en la terminal. El script (`probar-flujo-hu18.mjs`) escribe en la base y en Storage **compartidos** y lo ejecutas tú, no Claude.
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

**Salida esperada** (28 comprobaciones, todas `✔ PASS`):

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
PASS: 28/28 comprobaciones correctas (prueba en seco)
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

## 6. Supuestos sin comprobar y qué hacer si fallan

Son cosas que el script da por ciertas y que **no se han ejecutado**. Si una falla, **primero decide de quién es el fallo** y **no arregles el backend por eso**: avísanos con el FAIL y las peticiones recientes.

> **Cómo decidir:** compara lo que pasó con [requirements.md](requirements.md) (RH18-xx, CA-xx). Si el comportamiento contradice un requisito, es un **defecto de HU18**. Si el requisito no lo dice (o el código del backend dice otra cosa), es un **supuesto equivocado del script**: se corrige la comprobación, no el backend.

| # | Supuesto del script | Qué se leyó en el código | Si falla |
|---|---|---|---|
| 1 | La vista trae `angulos[].exigido`, `motivos[].codigo`, `maxExcepciones`, `faltan`, `puedeCerrar` (y ≥ 4 ángulos exigidos). | Está en `vista-inspeccion-final.ts` (y la app depende de los mismos campos). No se vio en una respuesta real. | Si falta un campo: **defecto de HU18** (la app depende de los mismos campos). Si la forma cambió a propósito: supuesto del script. |
| 2 | Una fila de `administradores` con `rol: 'soporte'` es válida. | La usan `test:hu09`, `test:hu13` y `test:hu15`, que ya corriste. La tabla no se crea en el repo, así que un `CHECK` de `rol` no se pudo leer. | **Supuesto del script** (no es de HU18). El script ya añade columnas obligatorias que falten; si rechaza `rol`, cambia el valor como en los otros scripts. |
| 3 | Tras un `cambiar_estado_servicio` sin ES425 (antes de C) el script puede devolver el servicio a `en_camino_regreso` con un `UPDATE` directo. | `proteger_campos_servicio` solo frena a usuarios de la app (`authenticated`/`anon`), no a la llave de servicio. La función antes de C **sí** cambia el estado y deja una fila extra en `historial_estados`. No se ejecutó. | Si el `UPDATE` falla: **supuesto del script**; el servicio de prueba igual se borra al final. La fila extra del historial desaparece con él (cascada). |
| 4 | Retirar una excepción que no existe responde 4xx (el código lee 404). | `H1806` → `NO_ENCONTRADO` (404) en `errores-inspeccion.ts`. El script exige solo «4xx». | Un 5xx (o un 200) es **defecto de HU18**. |
| 5 | El administrador sin motivo, o con uno de menos de 10 caracteres, recibe 400. | `ES400` con pista `motivo` → 400 (`MSG_MOTIVO_OBLIGATORIO`) y `MOTIVO_MIN = 10`. No se vio que la **base** rechace uno corto. | Si el motivo corto pasa (200): **no es de HU18**, es de HU09 (motor de estados). Avísanos; ajustaríamos la comprobación, no el backend. |
| 6 | Las fotos sintéticas pasan la validación de calidad (o piden «Usar de todas formas»). | Idénticas a las de `test:hu13` (ruido nítido). El script reintenta `confirmar` con `aceptoAdvertencias: true` si el servidor lo pide. | Una falla dura (`FOTO_*`, 4xx): supuesto del script (la calidad la mide HU13). |
| 7 | `GET …/angulos/:angulo/foto-inicial` devuelve `disponible: true` para el primer ángulo exigido. | La inicial sembrada tiene sus 10 obligatorias y los objetos existen en el bucket. | Si dice `false`: puede ser el script (la inicial no quedó cerrada) o **defecto de HU18**; revisa que `inspecciones` tenga la inicial cerrada de ese servicio. |
| 8 | `DELETE /cuenta` responde `200 {estado: 'completada'}` para cuentas de prueba con la final cerrada y el servicio finalizado. | Contrato leído en `cuenta.controller.ts` y `eliminar-cuenta.use-case.ts`; el servicio se deja finalizado para que `bloqueo_cuenta` no lo rechace. | **409 `SERVICIO_EN_CURSO`** u otro bloqueo: supuesto del script (estado del servicio). Un **error 500 o una final que cambió/ya no está**: **defecto de HU18** (trigger D21, `anonimizar_cuenta`). |
| 9 | Las dos capas del candado (backend y base) responden el mismo 409. | `MSG_INSPECCION_FINAL_NO_CERRADA` en ambas. Por eso ES425 se prueba llamando a `cambiar_estado_servicio` directo y no por HTTP. | Con C ejecutada y sin ES425: **defecto de la migración C**. |
| 10 | Una excepción registrada en un ángulo con foto confirmada → 409 `EXCEPCION_NO_PERMITIDA`; el tope → 409 `TOPE_EXCEPCIONES` (con `max` si viene). | Leído en los casos de uso y en `errores-inspeccion.ts`; `max` solo si la base informa el tope. | Otro código en estos casos: **defecto de HU18** (contradice los requisitos de excepciones de requirements.md). |

Si un `FAIL` no encaja en esta tabla, **no lo corrijas tú ni el script**: pega el bloque del FAIL con las peticiones recientes (sin tokens: el script no los imprime) y lo analizamos.
