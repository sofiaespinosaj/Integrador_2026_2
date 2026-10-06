# HU28 — Política de servicio: aceptación previa a solicitar el lavado

Como cliente, quiero leer y aceptar la política del servicio antes de solicitar el lavado, para conocer mis compromisos durante el proceso. **Must Have.**

- **Estado: COMPLETADA, LISTA PARA PR (2026-10-05).** Verificada con pruebas unitarias, e2e, `test:rls`, `test:hu28` (32/32 y 41/41) y pruebas manuales en iPhone y Android real.
- **Rama:** `feature/HU28-politica-servicio`, creada desde `develop` @ `3768440` (con la HU05 y la HU06 ya unidas).
- **Documentos:** [diagnostico.md](diagnostico.md) · [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md) · [sql/](sql/) (plan B, ver «Cómo probar»).
- **Sin migración.** `tipo = 'servicio'` ya era válido en `aceptaciones_politica` y `documentos_legales`, la política RLS de inserción ya exigía el usuario y la versión activa, y el documento `servicio` 1.0 ya estaba activo. **`legal/` no se tocó.**

## Qué hace (y qué no)

Para **crear** una solicitud, el cliente debe haber aceptado la **versión vigente** de la política de servicio y cancelación. En el resumen de la solicitud (`solicitar/resumen`):

1. Siempre se ve la línea «**Puedes cancelar sin cargo hasta 2 horas antes de la recogida.**».
2. Si todavía no aceptó la versión vigente: una **casilla sin marcar** («Acepto la política de servicio y cancelación») y el enlace «Leer la política completa» (abre el visor con el texto que entrega el servidor). El botón **«Solicitar servicio»** queda deshabilitado hasta marcarla.
3. Si ya aceptó la vigente: «Aceptaste la política de servicio v1.0 el 5 de octubre de 2026» y el enlace; sin casilla, y el botón habilitado.
4. La aceptación se registra **al pulsar «Solicitar servicio»**, con la versión que se mostró, y **solo si se registró** se envía la solicitud.
5. Si la política cambia de versión (mientras la persona lee o antes de confirmar), la app vuelve a consultar, **desmarca la casilla**, avisa («La política de servicio se actualizó (versión X). Léela y acéptala para continuar») y **conserva todo lo escrito**.

**Editar, consultar y cancelar un servicio NO exigen la política**: un cliente con un servicio debe poder cancelarlo aunque la política haya cambiado. **Los servicios creados antes de la HU28 no se tocan.**

**Fuera de alcance:** el cobro y el comportamiento de cancelar con o sin cargo (HU29), el reporte de estado inicial y su aceptación (HU15), pagos, cambios a `legal/`, y mostrar con qué versión se pidió cada servicio.

## Cómo funciona la puerta (backend)

### En `POST /servicios`

`servicios.controller.ts` lleva `@RequiereAceptacion('servicio')` **solo en `crear`**. El guard `RequiereAceptacionGuard` (el de la HU32; global, el cuarto en el orden) corre **antes** del caso de uso y consulta `AceptacionesService.aceptoVigente`, que lee **en cada petición** la versión vigente de `documentos_legales` y las aceptaciones del usuario (no hay caché: un cambio de versión se nota al instante).

Orden de evaluación en `POST /servicios`: JWT → rol `cliente` → políticas generales pendientes (términos y privacidad) → **política de servicio** → caso de uso (identidad verificada, `id` repetido, vehículo, tipo, hora, límite, creación).

| Situación | Respuesta |
|---|---|
| Sin sesión | 401 |
| Conductor, administrador o sin rol | 403 con **su** mensaje de rol (sin `code`) |
| Políticas generales pendientes | 403 «Debes aceptar la nueva versión de nuestras políticas» (sin `code`) |
| **Sin aceptar la versión vigente de la política de servicio** | **403** `{ statusCode: 403, message: 'Debes aceptar la política de servicio y cancelación', code: 'POLITICA_SERVICIO_PENDIENTE' }` |
| Aceptó, pero la identidad no está verificada | 403 «Verifica tu identidad para solicitar un servicio» (sin `code`) |
| Todo bien | 201 (200 si es el reintento idempotente) |

Si el documento no tuviera versión vigente, `aceptoVigente` devuelve falso para todos y el 403 es el mismo: **nadie puede crear servicios** hasta que haya una versión activa (hoy está la 1.0).

### Códigos de error (solo estos dos errores llevan `code`)

El filtro de errores (`common/http-exception.filter.ts`) es **compartido**: ahora deja pasar un `code` opcional **solo cuando la excepción lo trae**. Todos los demás errores conservan **exactamente** `{ statusCode, message }` (hay una prueba que lo fija). Los códigos viven en `backend/src/legal/domain/codigos.ts`.

| Código | Estado | Cuándo |
|---|---|---|
| `POLITICA_SERVICIO_PENDIENTE` | 403 | `POST /servicios` sin la versión vigente aceptada |
| `VERSION_NO_VIGENTE` | 409 | `POST /aceptaciones` con una `version` que ya no es la vigente |

### `POST /aceptaciones` con `version` opcional

Cuerpo: `{ tipo, version? }`. `version` es **la que la persona vio al aceptar**; el **servidor sigue decidiendo cuál es la vigente**:

- Con `version` igual a la vigente → se registra (201). Con otra → **409** `VERSION_NO_VIGENTE`, mensaje «La versión que viste ya no es la vigente. Léela de nuevo y acéptala», **sin registrar nada** (así no queda una aceptación de un texto que la persona no vio).
- Formato inválido (`^[0-9A-Za-z.-]{1,20}$`) → 400 «La versión no es válida».
- **Sin `version` el comportamiento es el de siempre** (registra la vigente): el registro, «Completa tu registro», la autorización biométrica, la re-aceptación de políticas y el conductor no cambian (la app envía exactamente `{ tipo }`; hay pruebas en backend y app).
- `GET /aceptaciones/estado` sigue rechazando `version` en la consulta.

### `GET /aceptaciones/estado` con `aceptadoAt`

La respuesta agrega `aceptadoAt` (fecha y hora de la aceptación **de la versión vigente**; `null` si no la aceptó, aunque haya aceptado una anterior). No se quita ni se renombra nada.

## Cómo funciona en la app

- `domain/politica-servicio.ts`: constantes (`TEXTO_CANCELACION`, etiqueta, slug del documento, códigos) y funciones puras (`esPoliticaPendiente`, `esVersionNoVigente`, `puedeSolicitarPolitica`, `mensajeVersionNueva`, `textoAceptada`).
- `application/usePoliticaServicio.ts`: consulta el estado, lleva la casilla (**siempre sin marcar al empezar**), registra la aceptación con la versión mostrada y reacciona al 409 y al 403 con código. No guarda nada en disco ni usa el reloj del teléfono.
- `presentation/PoliticaServicio.tsx`: la línea fija, la casilla o «Aceptaste…», el enlace (área táctil de 44 dp) y el aviso. `Casilla` (compartida) tiene ahora `minHeight: 44`.
- `solicitar/resumen.tsx`: el botón dice «Solicitar servicio» (y «Reintentar» tras un fallo). El texto de la política **no** se copia en la app: el visor lo pide al servidor.

### Idempotencia de la HU06 intacta

El UUID de la solicitud, la huella y las reglas de reintento no cambian, con **una excepción acotada**: el 403 con `POLITICA_SERVICIO_PENDIENTE` **conserva el `id`** (`idempotencia.ts`). Motivo: el guard responde antes de mirar el `id`, así que ese 403 no dice que el intento anterior no se haya creado (la respuesta pudo perderse y la política cambiar después). Con el `id` conservado, tras aceptar el reintento devuelve **200 con el servicio ya creado** y no se duplica. Los demás 4xx siguen renovándolo.

## Notas importantes

- **La línea de cancelación es texto de la app, no del documento legal.** Vive en una constante (`TEXTO_CANCELACION`), **la cambiará la HU29** (cobro de la tarifa en lugar de bloqueo) y está **pendiente de Credilondon**. No promete nada para menos de 2 horas.
- **La aceptación se registra antes de crear el servicio.** Si la creación falla después (límite de activas, hora que ya no vale, etc.), **la aceptación queda registrada, y es correcto**: la persona sí aceptó esa versión.
- **Límite de la huella de la HU06 (ya existía):** si, tras el 403 de aceptación, la persona vuelve atrás y **cambia datos** de la solicitud, la huella cambia y el `id` se **renueva**; si el servicio anterior sí se había creado, **podría duplicarse**. La conservación del `id` solo cubre el caso en que no se cambia nada.
- **Residuo aceptado:** si se perdió la respuesta de un envío que sí creó el servicio, la política cambia y la persona **decide no aceptar**, el servicio queda creado en «solicitado»: lo verá y podrá cancelarlo en «Mis servicios».
- **Para la HU33 y legal: `aceptaciones_politica.user_id` tiene `ON DELETE CASCADE`.** Al borrar una cuenta se borra también su evidencia de aceptación. Hay que decidir si esa evidencia debe conservarse (por ejemplo, anonimizada) antes de implementar la eliminación de cuenta. No se cambió nada.
- **Evidencia sin columna en `servicios`:** la versión aceptada al crear se deduce de `aceptaciones_politica` (usuario, tipo, versión, fecha: la aceptación es anterior o igual a `servicios.created_at`). Una columna exigiría una migración y una segunda fuente de verdad; se reconsideraría solo si Credilondon o legal piden evidencia directa por servicio.
- **No correr `legal:sync` mientras se prueba un cambio de versión:** activaría la versión de `legal/politica-servicio-cancelacion.md` (la 1.0) y desactivaría la de prueba a mitad de la prueba.
- **Hay que reconstruir el backend** (`npm run build` en `backend/` y reiniciar el contenedor, que monta `./backend/dist`): sin eso la app nueva envía `version` a un backend que aún no la conoce y recibe «El campo "version" no está permitido».

## Pendientes de Credilondon y del responsable legal (no son de esta HU)

- **El texto de la política** (`legal/politica-servicio-cancelacion.md`, versión 1.0): sigue con el aviso «Borrador para revisión legal» y con **marcadores sin completar** (`[FECHA DE ENTRADA EN VIGENCIA]`, `[RAZÓN SOCIAL]`, `[TARIFA DE DESPLAZAMIENTO]`, `[DEFINIR]`, `[REVISIÓN LEGAL]`, `[VERIFICAR]`). El cliente lo ve así al abrir el enlace y acepta un documento marcado como borrador.
- **Compromisos de funciones que todavía no existen:** el texto habla de Mercado Pago, reembolsos, tarifa de desplazamiento y del reporte de estado inicial (HU15).
- **La tensión del bloqueo de 2 horas de la HU06** con lo que el texto promete: el documento permite cancelar con menos de 2 h (con cobro de la tarifa si ya hay conductor, sin cobro si no), y la app **bloquea** esa cancelación. La política sí dice lo que pide el backlog (reporte inicial obligatorio y política de cancelación); la línea fija del resumen describe solo lo que la app hace hoy.
- **La línea «Puedes cancelar sin cargo hasta 2 horas antes de la recogida.»** (texto de la app): pendiente de Credilondon y de la HU29.
- Los riesgos de la HU06 que siguen abiertos (`cancelar_servicio` con `EXECUTE` para clientes, políticas de conductor) están en `specs/HU06-solicitud-servicio/README.md`.

## Cómo probar

### Unitarias, e2e y compilación

Backend (desde `backend/`): `npx vitest run` (**560** pruebas), `npm run test:e2e` (**257 de 258**; el único fallo es el 429 del registro número 11, que ya fallaba antes), `npm run lint` (3 advertencias de siempre), `npx tsc --noEmit`. App (desde `frontend/`): `npx tsc --noEmit`, `npx vitest run` (**335**), `npx expo lint` (3 errores y 7 advertencias de siempre), `npx expo export --platform android`.

### RLS contra la base real (`npm run test:rls`, con confirmación)

Encadena HU32, HU05, HU06 y **HU28** (`scripts/probar-rls-hu28.mjs`: para el tipo `servicio`, no se puede aceptar a nombre de otro, ni una versión inactiva o inexistente, ni sin sesión; la aceptación propia de la versión vigente funciona; la evidencia **no se puede modificar ni borrar**; cada quien ve solo las suyas). Resultado: **15/15** en la HU28, limpieza en 0. Crea cuentas y una versión inactiva temporales y los borra.

### De punta a punta por HTTP (`npm run test:hu28`)

Prueba la política contra el backend en marcha (el contenedor `lavacarti-backend`; por omisión `http://localhost:3000`, configurable con `HU28_API_URL`). Usa **solo cuentas temporales** que crea el script (correo verificado) y las borra al terminar, también ante un error y con SIGINT o SIGTERM. Si el backend no responde, aborta sin tocar nada.

**Modo por defecto** (`npm run test:hu28`): no cambia la política vigente. Comprueba: cuenta nueva sin aceptación; 403 con el cuerpo exacto y sin servicio creado; 409 `VERSION_NO_VIGENTE` sin registrar nada; 400 con versión inválida; aceptar la vigente (201) y el estado con `aceptadoAt`; repetir sin duplicar; crear (201) con la aceptación anterior o igual al `created_at`; mismo UUID sin segundo servicio; **editar, consultar y cancelar sin la política** (con un servicio creado por el administrador); los flujos sin `version` (cliente y conductor); y que otros errores conservan el cuerpo `{ statusCode, message }` sin `code`. **Resultado: 32/32 PASS, limpieza en 0.**

**Modo con cambio de versión** (`npm run test:hu28 -- --con-cambio-de-version`): reproduce los **escenarios A y B**. Es el único que cambia la política vigente en la base compartida:

- **Antes de activar**, imprime una advertencia (durante esa ventana ningún cliente puede solicitar servicios, y nadie debe correr `legal:sync`) y **pide escribir `SI`**. Sin una terminal interactiva, o con otra respuesta, no cambia nada.
- Prepara las cuentas **fuera** de la ventana, crea una copia temporal `1.1-prueba` del documento activo, desactiva la 1.0 y activa la copia, hace solo las llamadas del escenario y **cierra la ventana enseguida**.
- **Escenario B:** quien aceptó la 1.0 recibe el 403 con código, acepta la nueva versión y se crea **un solo** servicio con el mismo `id`. **Escenario A:** quien leyó la 1.0 recibe el 409 al aceptar y no se registra nada.
- **Siempre revierte** (al terminar, ante un error, SIGINT y SIGTERM) y después **relee y verifica** que la 1.0 vuelve a estar activa con su fecha de vigencia original. Borra la copia de prueba al final (si otra persona no la aceptó mientras tanto).
- **Resultado (ejecutado por Sofía): 41/41 PASS**, con la ventana cerrada y la 1.0 activa con su fecha original verificada, la copia borrada y la limpieza en 0. Los escenarios A (409 al aceptar) y B (403, aceptar la nueva, un solo servicio con el mismo `id`) quedaron cubiertos de punta a punta. Para este cierre se usó el script **en lugar de los SQL 02 y 03**.
- ⚠ **Limitación: no usa una transacción.** El cliente de Supabase no tiene transacciones y el backend no tiene acceso directo a Postgres (no hay cadena de conexión ni librería `pg`). El script hace los **mismos pasos y en el mismo orden que los SQL 02 y 03** (primero se desactiva la vigente y después se activa la copia, por el índice de una sola versión activa por tipo), con las mismas precondiciones, **uno por uno**: hay un instante de milisegundos sin política activa. Si el proceso se **mata a la fuerza** (`kill -9`, corte de luz) puede quedar la política cambiada. **Por eso los SQL 02/03 quedan como plan B.**

### Plan B con SQL (`specs/HU28-politica-servicio/sql/`)

Solo si se pide o si el script no pudo restaurar la política. Los ejecuta Sofía en el SQL Editor, **avisando al equipo**:

| Archivo | Para qué |
|---|---|
| `01-verificar-antes.sql` | Solo lectura: debe haber una sola versión activa de `servicio` (la 1.0). Se corre **después** de 02 y de 03 y se pega ese resultado. |
| `02-activar-1.1-prueba.sql` | Activa una copia temporal `1.1-prueba` (en transacción, con precondiciones). |
| `03-revertir-1.1-prueba.sql` | **Revierte** y deja la 1.0 activa. Es el que se corre si el script no pudo restaurar. |
| `04-limpieza-opcional.sql` | Borra la versión de prueba y sus aceptaciones (solo cuentas de prueba). |
| `05-reiniciar-aceptaciones-cuenta-de-prueba.sql` | Reinicia las aceptaciones de `servicio` de **una cuenta de prueba** (una sola sentencia con CTE; `borrar = false` es ensayo). **SOLO cuentas de prueba.** |
| `06-ver-aceptacion-y-servicios-cuenta-de-prueba.sql` | Solo lectura: la aceptación y los servicios de una cuenta de prueba. |

### Pruebas manuales en Expo Go (celular físico)

La lista está en [design.md](design.md) §7.1. **Hecha por Sofía el 2026-10-05 en iPhone y Android real: todo funciona** (no se puede comprobar desde el script). Cubre: la casilla **sin marcar** y el botón **deshabilitado**; la falla de red al aceptar (mensaje y «Reintentar» sin perder lo escrito); el doble toque (una sola aceptación y un solo servicio); el texto de la política sin cargar; la interfaz sin desbordes en iPhone y **Android real**; y **`Casilla` en el registro, la autorización biométrica y la re-aceptación de políticas** (por el cambio de `minHeight`).

## Estado de la verificación

| Qué | Estado |
|---|---|
| Unitarias, e2e, lint, `tsc`, bundle de Android | ✔ (cifras arriba) |
| `test:rls` (HU28: 15/15) | ✔ 2026-10-05 |
| `test:hu28`, modo por defecto: 32/32 | ✔ |
| `test:hu28 -- --con-cambio-de-version`: **41/41 PASS** (escenarios A y B de punta a punta; ventana cerrada con la 1.0 activa y su `vigente_desde` original verificado; copia borrada; limpieza en 0) | ✔ |
| Confirmación de Sofía con `01-verificar-antes.sql`: una sola versión de `servicio` activa, la 1.0, con `vigente_desde` 2026-09-30 17:47:58.136+00 (el original) | ✔ 2026-10-05 |
| Pruebas manuales en el celular (casilla sin marcar con el botón deshabilitado, falla de red al aceptar, doble toque, Android, `Casilla` en registro, biometría y re-aceptación) | ✔ 2026-10-05 (Sofía, iPhone y Android real: todo funciona) |

## Qué avisar al equipo

1. **El filtro de errores es compartido** (`common/http-exception.filter.ts`) y ahora puede llevar un `code`: solo lo llevan dos errores nuevos; los demás conservan `{ statusCode, message }`.
2. **`POST /aceptaciones` acepta `version` opcional** (la que la persona vio); con otra distinta de la vigente responde 409 `VERSION_NO_VIGENTE`. Los flujos que no la envían (registro, biometría, re-aceptación, conductor) siguen igual. *Cambió una prueba de la HU32* que exigía 400 al enviar `version`.
3. **`GET /aceptaciones/estado` devuelve `aceptadoAt`** (campo nuevo).
4. **`Casilla` tiene `minHeight: 44`**: mirar el registro, la autorización biométrica y la re-aceptación de políticas.
5. **A partir de esta HU un cliente debe aceptar la política de servicio para crear un servicio**, por la app o llamando al endpoint (403 con código si no). Editar, consultar y cancelar no la exigen.
6. **Hay que reconstruir el backend** (`npm run build` y reiniciar el contenedor); sin eso la app nueva recibe «El campo "version" no está permitido».
7. **No correr `legal:sync` durante pruebas de cambio de versión** (`test:hu28 -- --con-cambio-de-version`): durante esa ventana ningún cliente puede solicitar servicios.
8. **El texto legal sigue pendiente de Credilondon y legal** (aviso de borrador, marcadores sin completar, funciones aún inexistentes, tensión con el bloqueo de 2 h); y la línea de cancelación del resumen es texto de la app que cambiará la HU29.
9. Hay un script nuevo, `npm run test:hu28` (separado de `test:rls`), que escribe cuentas temporales en la base compartida y las borra; el modo `--con-cambio-de-version` cambia la política vigente unos segundos y pide escribir SI.
10. Nota para la HU33: `aceptaciones_politica.user_id` tiene `ON DELETE CASCADE`.
