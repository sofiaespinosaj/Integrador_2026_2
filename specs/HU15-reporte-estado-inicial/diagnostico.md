# HU15 — Diagnóstico (Fase 0)

Solo lectura: no se cambió código ni base. Fecha: 2026-10-15. **Estado: esperando tu OK a la rama y el resultado de `consultas/00-diagnostico.sql`.**

## 1. Estado de ramas y de HU13

| Hallazgo | Evidencia |
|---|---|
| **HU13 NO está en `develop`.** Está 71 commits por delante y 2 por detrás. | `git rev-list --left-right --count origin/develop...feature/HU13-fotos-guiadas` → `2 71`; no es ancestro de `origin/develop`. |
| `develop` ya trae HU23 (PR #30), HU14, HU37, HU10. | `git log origin/develop`. |
| Fusionar HU13 y `develop` hoy da **1 conflicto**: `frontend/src/features/conductor/presentation/PanelConductor.tsx` (el resto se mezcla solo, incluidos `app.module.ts` y `_layout.tsx`). | `git merge-tree` (sin tocar el árbol de trabajo). |
| Migraciones A, B, C y D de HU13 **ya ejecutadas** en la base real (C incluida: el cliente ya no lee las tablas de HU13). | `specs/HU13-…/resultado-migraciones.md`. |
| No hay trabajo previo de reportes, daños, IA ni PDF en ninguna rama de `origin`. | Ramas listadas; el único código de IA es la revisión «¿es vehículo?» de HU13. |

**Propuesta de rama:** `feature/HU15-reporte-estado-inicial` **desde la punta de `feature/HU13-fotos-guiadas`** (HU15 no compila sin `inspeccion_fotos`, URL firmadas ni el módulo `inspecciones`), y **sin fusionar `develop` en ella** (en una sesión anterior esa fusión ya se revirtió por el conflicto del panel). Cuando HU13 se fusione a `develop`, la HU15 se rebasa o se fusiona una sola vez. Riesgo: si el PR de HU13 se demora, la HU15 queda apilada; el PR de HU15 debe apuntar a la rama de HU13 o esperar. **Necesito tu OK (pregunta P0).**

## 2. Mapa: cómo se llega hoy a `en_camino_lavadero`

1. La matriz vive en `transiciones_estado` (86 filas, `supabase/migrations/20261007130100_hu09_b_transicion.sql`). El conductor asignado puede avanzar de a un paso de `conductor_asignado` a `vehiculo_entregado`: **`inspeccion_inicial → en_camino_lavadero` ya está permitida al conductor, sin condición alguna.**
2. Se aplica con `cambiar_estado_servicio(...)` (`SECURITY DEFINER`, solo `service_role`), llamada desde `SupabaseMotorEstadosGateway`. El candado de HU09 (migración 3, `…130300_hu09_c_candado.sql`) impide que cualquier usuario de la app cambie `estado` por su cuenta, así que **ese es el único camino**.
3. En el backend existe el gancho `PRECONDICIONES_TRANSICION` (`backend/src/servicios/application/precondiciones-transicion.ts`), hecho para HU15 (destino `en_camino_lavadero`) y hoy **vacío**. Su límite documentado: se comprueba **antes** de la base y **no es atómico**.
4. **La app no tiene botón** para ese paso: `frontend/src/features/conductor/domain/accionesTarjeta.ts` deja `principal: null` con la inspección cerrada (pendiente RF-54).

**Consecuencia para el candado (decisión 7):** con solo la precondición del backend, cualquier otro cliente de la llave de servicio, un script o una ruta futura puede saltarla. Para que sea «en servidor y en base» hay que **tocar `cambiar_estado_servicio`** (cambio mínimo: al inicio de la rama de transición, si el destino es `en_camino_lavadero`, exigir un reporte `aceptado` de la inspección inicial del servicio; error propio `ES4xx` con hint `reporte_no_aceptado`). Eso **toca un objeto compartido de HU09** y obliga a: guarda de md5 de la función vigente, reversa, y aviso al responsable de HU09. **Te lo digo antes de diseñar, como pediste; recomiendo hacerlo** (capa 1: precondición en el backend para dar el mensaje claro; capa 2: la función como red de seguridad). La matriz no cambia.

## 3. Lo reutilizable

- **`inspecciones` / `inspeccion_fotos`** y sus candados (HU13): evidencia inmutable. Las fotos se leen por URL firmada de 180 s (`ObtenerUrlFotoUseCase`, `supabase-almacen-fotos.ts`).
- **Cliente HTTP ya probado contra el proveedor de visión:** `RevisorContenidoVision` (`backend/src/inspecciones/infrastructure/revisor-contenido-vision.ts`) hace `POST {VISION_BASE_URL}/chat/completions` con la foto como data URL, `AbortController`, y nunca registra la llave, la foto ni la respuesta. **Es el molde del adaptador real**; sirve `fetch` nativo, **sin dependencias nuevas**.
- Variables `VISION_BASE_URL`, `VISION_MODEL`, `VISION_API_KEY`, `VISION_ACTIVA` ya existen en `.env.example` (proveedor Kavanti, API compatible con OpenAI, `deepseek-v4.1-flash`, región `ap-southeast-1`).
- Fotos de prueba sintéticas (`backend/src/inspecciones/testing/imagenes-sinteticas.ts`) y repositorio en memoria (`repositorio-en-memoria.ts`): base para las pruebas sin base real.
- Patrones de seguridad HU13: `limitador-subidas.ts` (límite en memoria), `filtro-errores-inspeccion.ts`, pruebas de contrato de fuente.
- `HU33`: `anonimizar_cuenta` ya borra el **texto libre** de `inspecciones` y conserva reporte y fotos; los comentarios nuevos del cliente y del conductor deben entrar en esa misma regla.

## 4. Discrepancias

1. **`inspecciones` ya tiene columnas de HU15 sin usar:** `reporte_ia`, `nivel_confianza`, `requiere_revision_humana`, `observaciones_conductor`, `correcciones_cliente`, `aceptado_cliente_at`, `porcentaje_coincidencia` (README HU13, diagnóstico P-adenda). HU13 prometió no tocarlas. **Recomiendo no reutilizarlas** (jsonb sin esquema, un solo registro, sin versiones ni origen por hallazgo) y crear tablas nuevas; dejarlas intactas porque `probar-flujo-hu33.mjs` las escribe. Quedan sin uso: a documentar, no borrar.
2. **Política de servicio (HU28) y términos** (`legal/politica-servicio-cancelacion.md` §2, `legal/terminos-clientes.md` §6) describen el reporte como «fotos, kilometraje y observaciones» del conductor. **No mencionan detección automática ni que las fotos salen a un tercero.** El kilometraje no está en el MVP (HU14 fuera). Debe cuadrarse con Credilondon (§7).
3. **El diagrama del flujo** (`lavado.pdf`) manda la discrepancia al conductor «en sitio»; el criterio de la HU dice que el estado queda bloqueado hasta aceptar. Sin conflicto: son un solo ciclo (§5.6 del prompt).
4. **Notificaciones (HU23):** la «notificación en la app» de `develop` **no es genérica**. `ListarNotificacionesNoLeidasUseCase` solo devuelve **mensajes de chat no leídos**; no hay tabla de notificaciones. Los recordatorios del reporte necesitan un mecanismo propio (ver P6). La tabla `notificaciones` exacta se confirma con la consulta, sección 6.
5. **Redis:** el servicio de Redis existe (`common/redis/redis.service.ts`) pero en Docker puede no haber `REDIS_URL`. No se usa.
6. La **README de HU13** dice que el cliente «ya no lee» las tablas; correcto con C aplicada. HU15 **no necesita cambiar RLS**: el cliente accede por el backend con URL firmadas (sin migración nueva de permisos). Esto resuelve la coordinación con C: **el orden ya no es un problema, C está ejecutada**; la consulta lo confirma.

## 5. Proveedor y modelo — qué está confirmado y qué no

**Importante:** el proveedor ya configurado en HU13 es **Kavanti** (revendedor), no DeepSeek directo. Los datos oficiales de abajo son de **DeepSeek**; **no verifiqué nada oficial de Kavanti** (precios, retención, regiones, límites).

### DeepSeek V4.1 Flash — fuente oficial (`api-docs.deepseek.com`)

| Dato | Estado | Fuente |
|---|---|---|
| Modelo `deepseek-flash` (V4.1-Flash) **acepta imágenes** («Vision ✓»); `deepseek-v4-pro` **no**. | ✅ confirmado | [quick_start/pricing](https://api-docs.deepseek.com/quick_start/pricing) |
| Precio por 1M de tokens: entrada (cache miss) **US$0,30** en hora pico y **US$0,15** fuera de pico; salida **US$1,20 / US$0,60**; cache hit US$0,006 / US$0,003. Pico = lun–vie 01:00–04:00 y 06:00–10:00 UTC. La página no trae fecha. | ✅ confirmado | idem |
| Hasta **600 imágenes** por petición; **32 MiB** por imagen; **48 MiB** de cuerpo con base64; 8192 px por lado (**4096 si hay 15 o más imágenes**); JPEG/PNG/GIF/WebP; imagen redimensionada a ~1300×1300 y **máximo 1024 tokens por imagen**; imágenes solo en mensajes `user`. | ✅ confirmado | [guides/vision](https://api-docs.deepseek.com/guides/vision) |
| Concurrencia: 2500 peticiones simultáneas por cuenta (429 si se excede); si la inferencia no arranca en 10 min se cierra la conexión. No hay otro límite de tasa publicado. | ✅ confirmado | [rate_limit](https://api-docs.deepseek.com/quick_start/rate_limit) |
| Los términos de la plataforma **no dicen** si las entradas/salidas de la API se usan para entrenar, **no dicen** cuánto se retienen, **no dicen** dónde están los servidores; se rigen por ley de la RPC (§10.1) y remiten a una Política de Privacidad aparte que **no leí**. El cliente es responsable (controlador) de informar a sus usuarios (§5.5). | ⚠️ **NO verificado: entrenamiento, retención, ubicación** | [Terms of Service](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html) |
| No existe, que yo haya visto, retención cero ni configuración de «no entrenar». | ❌ no confirmado | — |

Notas: un blog de terceros afirma que los términos no dan derecho de entrenar con la API; **no lo doy por válido**. La cifra «máx. 384 tokens por imagen» de blogs es de un modelo anterior y contradice la página oficial (1024).

### Alternativa A — OpenAI API (modelo con visión; `developers.openai.com`)

- ✅ «data sent to the OpenAI API is not used to train or improve OpenAI models» salvo opt-in; retención de registros de abuso hasta 30 días; **retención cero** solo para clientes aprobados; residencia de datos (EE. UU., UE, etc.) con aprobación comercial. [your-data](https://developers.openai.com/api/docs/guides/your-data)
- ✅ Hasta 1500 imágenes y 512 MB por petición; JPEG/PNG/WebP/GIF. [images-vision](https://developers.openai.com/api/docs/guides/images-vision)
- ⚠️ **No verifiqué** el precio ni el nombre exacto del modelo con visión más barato hoy; se confirma antes de la prueba comparativa.

### Alternativa B — Claude (Anthropic API)

- ⚠️ **No consulté** su documentación en esta fase (precios, límites de imágenes, retención). Propongo consultarla en la Fase 2, antes de la prueba comparativa; las opciones A y B son las dos candidatas para comparar contra DeepSeek.

**Lectura honesta:** DeepSeek gana en precio y es de lejos el más barato, pero **hoy no puedo darte por escrito su política de entrenamiento ni de retención, y los servidores quedan fuera de Colombia** (Kavanti: Singapur). Con fotos con placas y la Ley 1581, eso es la dependencia de negocio más seria de esta HU.

## 6. Costo y latencia (estimación; cambia al elegir proveedor)

Con precios oficiales de DeepSeek (hora pico, el caso malo) y 13 fotos por servicio (10 obligatorias + 3 opcionales):

- **Por lotes (recomendado):** 1 petición con 13 imágenes ≤ 1024 tokens c/u ≈ **13 312 tokens** de entrada + ~1 500 de salida (el modelo razona, como en HU13 con `max_tokens: 600` ya hubo que subirlo). ≈ 13 312 × 0,30/1M + 1 500 × 1,20/1M ≈ **US$0,006 por servicio** (US$0,003 fuera de pico). Una sola llamada: una latencia (HU13 midió 1,3–8 s por foto sola; una de 13 fotos puede tardar decenas de segundos, **sin medir**).
- **Foto por foto:** 13 llamadas con ~1 400 tokens cada una; costo similar (~US$0,006), pero **13× más viajes, reintentos y concurrencia**, y un daño que sale en dos fotos no se puede relacionar. Ventaja: un fallo afecta solo a una foto y se reintenta barato.
- **Recomendación:** lotes de 4–5 fotos relacionadas (frontal+capó, laterales, ruedas, interior) = 3 llamadas; compromiso entre contexto y reintento. Es una decisión que la prueba comparativa debe confirmar.
- **Proyección:** 500 servicios al mes ≈ **US$3** con DeepSeek. **Demo de 20 servicios ≈ US$0,12.** Aun con un modelo 50× más caro serían US$150 al mes: **el costo no es el riesgo; la privacidad sí.** Aun así habrá tope configurable por servicio (llamadas y tokens) y alerta de gasto mensual.
- **Storage extra:** casi nulo (el reporte es JSON; las fotos ya están por HU13).

## 7. Riesgos

| Riesgo | Mitigación propuesta |
|---|---|
| La IA inventa o pierde daños y queda como «verdad». | Esquema estricto, bandas de confianza, auditoría del conductor y aceptación del cliente; la IA nunca decide. |
| **Privacidad:** fotos con placas a un tercero fuera de Colombia, sin retención ni entrenamiento verificables. | Mínimo necesario (1600 px, ya sin EXIF), nombres opacos, sin datos en logs; **consentimiento y política = decisión tuya con Credilondon**; opción de apagar la IA (modo manual). |
| Inyección de instrucciones dentro de la foto. | Instrucciones fijas en el servidor; salida solo JSON validado; ningún texto libre sin sanear; límites de longitud. |
| Latencia/caída bloquea el servicio. | Estado `generando`, tiempos máximos, reintentos limitados, modo manual. |
| Análisis repetidos que gasten presupuesto. | Idempotencia por inspección+versión, un análisis por cierre, tope por servicio, límite de tasa por usuario. |
| El candado cambia `cambiar_estado_servicio` (compartido). | Cambio mínimo, guarda de md5, reversa, aviso a HU09. |
| El cliente nunca responde y el servicio queda detenido. | Recordatorios y un plazo de vencimiento a decidir (P6). |

## 8. Dependencias de negocio

Proveedor y presupuesto de IA · texto de privacidad y consentimiento (transferencia internacional, Ley 1581; **no toco `legal/`**) · plazo de conservación de reportes y fotos · **vencimiento y frecuencia de recordatorios** · rondas máximas antes de escalar · PDF sí/no · qué hacer con reportes de cuentas eliminadas (HU33) · kilometraje (HU14, fuera).

## 9. Preguntas abiertas, con recomendación

- **P0 — Rama.** Crear desde `feature/HU13-fotos-guiadas` sin fusionar `develop`. *Recomiendo sí.*
- **P1 — Proveedor (decisión 1).** Código con puerto `DetectorDanos` y adaptador compatible con OpenAI (reutiliza la configuración `VISION_*`, Kavanti/DeepSeek). Prueba comparativa con tus fotos contra OpenAI y Claude antes de decidir; **no se envían fotos reales hasta que lo confirmes**. *Recomiendo así; para producción exigiría por escrito retención y no-entrenamiento al proveedor que quede.*
- **P3 — Confianza.** Bandas baja / media / alta, con un único archivo de umbrales (hoy `0,4` y `0,75`, provisionales). *Recomiendo.*
- **P5 — Asíncrono sin Redis.** Estado `generando` en la tabla del reporte + trabajo en proceso en el backend (promesa con tope de concurrencia 2) y **reanudación**: un barrido al arrancar y al consultar retoma reportes `generando` con más de N minutos. Idempotencia por clave única (`inspeccion_id`, versión) y reintentos máximos 2. *Recomiendo; su límite es que si el contenedor se reinicia a medias se reintenta, no se pierde nada porque la clave es única.*
- **P7 — Candado en base.** Tocar `cambiar_estado_servicio` como en §2. *Recomiendo sí.*
- **P9 — Privacidad.** Qué debe decir la política: tratamiento por un encargado, transferencia internacional (Singapur/EE. UU./China según proveedor), finalidad (detectar daños), no usar para entrenar, plazo. Plazo de conservación: *propongo igual al de las fotos de HU13, a definir*. Cuenta eliminada: *conservar el reporte sin vínculo a la identidad, como HU33 ya hace con fotos; los comentarios libres se borran.* **Tu decisión con Credilondon.**
- **P12 — Costo.** Tope por servicio (p. ej. 6 llamadas y 40 000 tokens) y alerta mensual por variable de entorno; al superarlo, modo manual. *Recomiendo.*
- **P14 — Entregas.** *Recomiendo tu corte propuesto de 5 entregas*, con el cambio de que la **entrega 1 incluya el candado en base** (es lo que más importa para evitar disputas y no depende de la IA) y el **PDF quede fuera** (pantalla como entrega mínima; PDF sin librerías exigiría armar el PDF a mano en el backend: viable pero mejora aparte).
- **P6 — Recordatorios y vencimiento.** Sin push ni tabla genérica de notificaciones. *Propongo*: un banner en la app del cliente mientras el reporte esté `enviado_cliente`, más recordatorio cada 10 min mientras la app esté abierta, y correo (hoy hay MJML/Twilio) como segundo canal solo si lo apruebas. Vencimiento: *propongo ninguno automático; escalar a administración tras 24 h sin respuesta*. **Decisión de negocio.**

## 10. Archivos y objetos compartidos que la HU15 tocaría (aviso al equipo)

`cambiar_estado_servicio` (migración, HU09) · `PRECONDICIONES_TRANSICION` y `servicios.module` (HU09, registrar la precondición) · `app.module.ts` (importar el módulo) · `accionesTarjeta.ts`, `ModuloServiciosAsignados.tsx`, `PanelConductor.tsx` (HU25/HU13: botón «Llevar al lavadero» y estado del reporte; **PanelConductor ya es el archivo en conflicto con `develop`**) · pantalla de inspección de HU13 (acceso a la auditoría) · `cuenta.controller.ts` solo si se agrega un `@Throttle` con nombre (`SkipThrottle` de `DELETE /cuenta`) · app del cliente (detalle del servicio). Cualquier tabla nueva de HU15 cae también en `anonimizar_cuenta` (HU33) si guarda texto libre.

## 11. Pendientes para continuar

1. Tu OK a la rama (P0). 2. Pegar el JSON de [`consultas/00-diagnostico.sql`](consultas/00-diagnostico.sql) (solo lectura; sin datos personales; casteos `::text`; no la he podido validar con `pglast` porque no hay Python en esta máquina, la revisé a mano). 3. Aprobar este diagnóstico y las respuestas a P1, P3, P5, P7, P9, P12 para pasar a `requirements.md`.

---

## 12. Adenda — respuestas aprobadas y resultado de la consulta (2026-10-15)

**Resultado de `00-diagnostico.sql` (confirma el diagnóstico):**
- Migración C aplicada: solo `SELECT` para `authenticated` (conductor asignado y admin); `anon` sin privilegios; `service_role` conserva escritura. `es_admin` md5 `53517ae9…` y `es_conductor_de` md5 `be693843…`.
- `cambiar_estado_servicio`: md5 **`61bc7d8169dbe53d675c8dc7a5ae5de6`**, `SECURITY DEFINER`, `search_path = public, pg_temp`, ejecutable solo por `service_role`. Esa es la guarda de la migración del candado.
- **No existe tabla de notificaciones** (solo `mensajes` y `parametros_cancelacion`). Hay 1 inspección inicial cerrada y 1 servicio en `inspeccion_inicial`: es el de la prueba manual de HU13; **no se modifica sin tu confirmación**.
- Discrepancia menor: las funciones `hu13_*` están como **`SECURITY INVOKER`** (no `DEFINER`). Lo decide el diseño (§2 del prompt pide `DEFINER` para lo nuevo).

**Quién llega hoy a `en_camino_lavadero` (de `transiciones_estado`):**

| Rol | Orígenes | Motivo |
|---|---|---|
| `conductor` | **solo `inspeccion_inicial`** | no |
| `admin` | `conductor_asignado`, `en_camino_recogida`, `inspeccion_inicial`, `en_camino_regreso`, `en_lavadero`, `lavado_en_proceso`, `lavado_terminado`, `vehiculo_entregado` (8) | **sí, obligatorio (≥ 10 caracteres)**; queda en el historial |
| `sistema` | ninguno | — |

**Consecuencia (P7):** el candado se aplica **solo al rol `conductor`**. El **admin conserva su salida con motivo** (es la vía cuando el cliente no responde) y queda registrado por el historial de HU09. El admin puede además saltarse el reporte desde otros orígenes; es una corrección administrativa, no un hueco: queda con actor, rol y motivo.

**Nota de privacidad que faltaba:** **HU13 ya envía fotos con placa al proveedor** en la revisión «¿es vehículo?» (`RevisorContenidoVision`, foto limpia de EXIF, 1600 px, a Kavanti/`ap-southeast-1`). `VISION_ACTIVA=false` (o dejar sin llave) la apaga. La política de privacidad debe cubrir **también** esa revisión, no solo la HU15. Decisión de privacidad (P9): **IA apagada por defecto en producción** (modo manual); solo se enciende en pruebas con consentimiento.

**Respuestas aprobadas:** P0 rama desde HU13 sin `develop` · P1 puerto `DetectorDanos` con adaptador compatible con OpenAI reutilizando `VISION_*`; en la Fase 2 consultar documentación **oficial** de Claude y OpenAI (modelo con visión más barato y su precio), averiguar qué es Kavanti y qué dicen sus términos; **no se envían fotos reales sin tu confirmación** · P3 bandas baja/media/alta con umbrales 0,4 y 0,75 en un solo archivo, provisionales · P5 asíncrono sin Redis, con **reclamo por actualización condicional** (clave única `inspeccion_id` + versión), 2 reintentos y concurrencia 2 · P6 banner + recordatorio cada 10 min con la app abierta; correo solo si lo apruebas; sin vencimiento automático y a las 24 h «sin respuesta» visible para conductor y administración · P7 candado solo para `conductor`, guarda md5, reversa, verificación, código de error nuevo y aviso a HU09 · P9 IA apagada por defecto; cuenta eliminada: se conserva el reporte sin vínculo y se borran los comentarios libres (`anonimizar_cuenta`); plazo igual al de las fotos de HU13 · P12 tope de 6 llamadas y 40 000 tokens por servicio y alerta mensual por variable de entorno; al superarlo, modo manual · P14 las 5 entregas, con el candado en la entrega 1 y **sin PDF**.

**Proceso:** las migraciones de HU15 llevan marca de tiempo posterior a `20261015120000` (HU23) y a las de HU13; no se toca `develop` ni el lint ajeno; las correcciones de HU13 van en su rama y luego se fusiona HU13 en HU15 con `merge`.
