# HU32 — Políticas legales y aceptación · Requisitos

- **Historia:** Como usuario, quiero leer y aceptar las políticas de la plataforma para saber cómo se usan y protegen mis datos personales y biométricos.
- **Prioridad:** Must Have (backlog v2.2)
- **Estado:** Aprobado (Fase 1 SDD) el 2026-09-30, con las decisiones de §10.
- **Rama:** `feature/HU32-politicas` (al día con `develop` @ `ecf40c4`, 2026-09-30)
- **Reemplaza:** los textos provisionales de la HU01 (`frontend/src/core/legal/textos.ts`, versión `1.0`).

> Este documento **no es asesoría jurídica**. Las citas normativas se incluyen para trazabilidad; lo marcado con **[VERIFICAR]** debe confirmarlo el equipo o un abogado antes de publicar.

---

## 1. Hallazgos de la revisión del código y de la base de datos

Revisé `backend/`, `frontend/`, el esquema de Supabase (solo lectura) y los flujos de HU01, HU02 y HU31. Estos hallazgos cambian supuestos de la HU o afectan lo que los documentos pueden prometer:

| # | Hallazgo | Impacto en la HU32 |
|---|---|---|
| H-1 | El `CHECK` de `aceptaciones_politica.tipo` hoy acepta **`terminos`, `privacidad` y `biometria`** (no `servicio`, como dice la instrucción). Alguien ya lo cambió. | La migración parte de este estado real. Se mantiene el nombre `biometria` para no romper datos existentes. |
| H-2 | Hay **18 tablas** (se agregó `verificaciones_rostro`), todas con RLS. | La política debe cubrir también esa tabla. |
| H-3 | **Las fotos de cédula y rostro no se guardan en nuestro almacenamiento**: el bucket `identidad` (privado) está vacío. Las columnas `clientes/conductores.foto_cedula_url`, `reconocimiento_facial_url` y `verificaciones_rostro.foto_path` guardan **URLs de imágenes alojadas por Didit**. El OCR propio de HU02 (PaddleOCR) procesa la foto sin guardarla. | La retención de 30 días tiene que (a) borrar las referencias en nuestra base, (b) pedir a Didit el borrado de sus copias y (c) borrar los objetos del bucket `identidad` si en el futuro se usan. |
| H-4 | La cédula colombiana incluye **tipo de sangre (RH)**, que es un **dato relativo a la salud**, es decir, un dato **sensible** (Ley 1581, art. 5). Se guarda en `clientes/conductores.tipo_sangre` y en `user_metadata`. | Debe tratarse como dato sensible en la autorización y la política. Recomendación de minimización: no guardarlo si no hay una finalidad (ver RL-6). |
| H-5 | Datos de identidad (nombre, cédula, fecha de nacimiento, RH, sexo) se **copian en `user_metadata`** de Supabase Auth. Ese campo **lo puede modificar el propio usuario** con la clave pública (verificado en HU01, CA-19) y viaja dentro del JWT. | Riesgo de integridad y de exposición. La política no puede afirmar que esos datos son «verificados» si están en un campo editable. Ver RL-7. |
| H-6 | El backend **registra en los logs respuestas completas de Didit y del OCR** (nombres, cédula, fechas, URLs de fotos): `didit.service.ts` líneas 36, 261 y 365; `didit-api.client.ts` línea 98; `http-ocr.gateway.ts` línea 68. **Sigue pendiente** en `ecf40c4`. | Contradice el principio de seguridad (Ley 1581, art. 4, lit. g) que la política va a declarar. |
| H-7 | ~~Si la llamada a Didit fallaba, se devolvía una verificación «aprobada» inventada.~~ **Corregido en `develop`** (commits `7cfaefa` y `8e01064`): se quitó la respuesta falsa y se valida que la sesión pertenezca al usuario (`vendor_data`). **Queda un rastro:** `didit.service.ts:227` guarda como foto de la persona una imagen de ejemplo de Didit (`sample_selfie.png`) si Didit no devuelve imágenes. | Se incluye en esta HU (RF-24). |
| H-8 | La API key de Didit estuvo escrita en el código (commit `8be797f`). **Corregido en el código en `develop`**: ahora solo se lee del `.env` y `backend/.env.example` la incluye vacía. **Pendiente:** la llave sigue en el historial de git. | Hay que **generar una llave nueva en Didit y revocar la anterior** (tarea 👤). |
| H-9 | El proyecto de Supabase está en la región **`us-west-2` (Oregón, EE. UU.)**. | Transmisión internacional de datos (ver §3). |
| H-10 | `pg_cron` **no** está habilitado en Supabase. | Afecta la opción técnica de la tarea de retención (se decide en `design.md`). |
| H-11 | `verificaciones_rostro` **no guarda el `session_id` de Didit**. | Sin él no se puede pedir a Didit el borrado de esa sesión a los 30 días: la migración debe agregarlo. |

### 1.1 Lecturas de datos «verificados» desde `user_metadata` (errores de seguridad, D-2)

`user_metadata` lo puede modificar el propio usuario con la clave pública, así que **nada que salga de ahí puede tratarse como verificado**. Se encontró:

| # | Dónde | Riesgo |
|---|---|---|
| S-1 | `jwks-token-verifier.ts:46`, `supabase-auth.gateway.ts:276` y `frontend/.../google.ts:50` toman `profileCompleted` de `user_metadata.profile_completed`; `frontend/src/app/(app)/index.tsx` y `(app)/_layout.tsx` deciden con eso si la persona entra al Home. | Una persona puede escribir `profile_completed: true` y **saltarse la verificación de identidad**. |
| S-2 | `didit.service.ts:157-198` y `291-293`: si Didit no devuelve un dato, se usa el de `user_metadata` (cédula, nombres, fechas, RH, sexo) y se guarda con `rostro_verificado: true`. | Se puede inyectar la cédula o el nombre de otra persona y quedar «verificado» con ellos. |
| S-3 | `supabase-auth.gateway.ts:145`: la verificación de cédula duplicada también compara contra `user_metadata`. | Control basado en un dato editable. |
| S-4 | `frontend/src/app/(app)/perfil.tsx:111-119` muestra los datos del JWT (`user_metadata`) bajo el título «Información personal verificada». | Presenta como verificado un dato editable. |

Se corrigen **en esta HU** (RF-26 a RF-29): la fuente de verdad de identidad y de «perfil completo» pasa a ser `clientes`/`conductores` (escritas solo por el backend). Quitar el tipo de sangre y dejar de copiar datos de identidad en `user_metadata` se hace en una **HU aparte** (D-2); la política describe el estado ya corregido.

**Alcance aprobado (D-1, D-2):** esta HU corrige H-6 (logs), el rastro de H-7 y S-1 a S-4, y deja como tarea 👤 la rotación de la llave de Didit (H-8). H-4 y H-5 (quitar el RH y la copia en `user_metadata`) van en una HU aparte.

---

## 2. Inventario de datos personales

Confirmado contra el esquema real y descrito en el **estado ya corregido** que asume la política (D-2): sin tipo de sangre guardado y sin datos de identidad en `user_metadata`. «Sensible» sigue la Ley 1581, art. 5.

| Categoría | Datos | Titular | Dónde está | ¿Sensible? |
|---|---|---|---|---|
| Cuenta | Correo, contraseña (hash en Supabase), rol, fecha de aceptación de políticas | Cliente, conductor, admin | `auth.users`, `aceptaciones_politica`, `administradores` | No |
| Identidad | Nombre, apellido, número de cédula, fecha y lugar de expedición, fecha de nacimiento, sexo | Cliente, conductor | `clientes`, `conductores` | No |
| Salud | Tipo de sangre (RH): aparece en la cédula y Didit lo lee, pero **no se guarda** (no tiene finalidad para el servicio; D-2) | Cliente, conductor | Solo en Didit, hasta el borrado de la sesión | **Sí** (dato de salud) |
| Biométricos | Foto de la cédula (incluye foto del rostro y, en la cédula amarilla, huella), foto del rostro (selfie), prueba de vida, porcentaje de coincidencia | Cliente, conductor | URLs de Didit en `clientes`, `conductores` y `verificaciones_rostro`; copias en Didit | **Sí** |
| Contacto | Teléfono, foto de perfil | Cliente, conductor | `clientes`, `conductores` | No |
| Conducción | Número y vencimiento de la licencia, foto de la licencia | Conductor | `conductores` | No |
| Antecedentes | Resultado de consultas en RUNT, Policía Nacional y SIMIT, detalle y evidencia | Conductor | `verificaciones_conductor` | **[REVISIÓN LEGAL]** (ver RL-4) |
| Ubicación | Direcciones y coordenadas de recogida y entrega, indicaciones de acceso; ubicación GPS del conductor durante el servicio | Cliente; conductor | `servicios`, `ubicaciones_conductor` | No |
| Vehículo | Placa, marca, línea, modelo, color, tipo, foto de la tarjeta de propiedad, si tiene seguro; fotos y kilometraje de las inspecciones; evidencias del lavado | Cliente | `vehiculos`, `inspecciones`, `inspeccion_fotos`, `evidencias_lavado` | No |
| Comunicaciones | Mensajes del chat del servicio; PQRS y sus respuestas | Cliente, conductor | `mensajes`, `pqrs` | No |
| Pagos | Monto, concepto, pasarela, referencia de la transacción, si requiere factura, factura | Cliente | `pagos` | No (los datos de la tarjeta los trata la pasarela, no FlashWash) |
| Operación | Estados del servicio, calificación promedio del conductor, cancelaciones y cobros de desplazamiento | Cliente, conductor | `servicios`, `historial_estados`, `conductores` | No |

La **póliza** del vehículo hoy solo se guarda como «tiene seguro» (sí/no); si más adelante se guarda el documento, hay que actualizar la política.

---

## 3. Encargados del tratamiento y transmisiones internacionales

| Encargado | Qué hace | Dónde procesa los datos | ¿Transmisión internacional? |
|---|---|---|---|
| **Supabase** | Base de datos, autenticación y almacenamiento | EE. UU., región `us-west-2` (Oregón), según la configuración del proyecto | Sí |
| **Didit** | Verificación de identidad: OCR de la cédula, rostro, prueba de vida y validación de edad | **Unión Europea, en servidores de AWS** («Data is processed and stored in the EU on AWS servers by default», docs.didit.me/getting-started/security-compliance). Ofrece DPA a solicitud. | Sí |
| **Google** | Inicio de sesión con Google (recibe el correo y el perfil básico) | EE. UU. y otros países donde opera Google **[VERIFICAR]** | Sí |
| **Mercado Pago** | Cobros y reversiones (D-6) | **[VERIFICAR]** países de procesamiento en su política de privacidad para Colombia | Probablemente sí **[VERIFICAR]** |
| **Consulta de antecedentes** | RUNT, Policía Nacional y SIMIT (proveedor **por definir**) | **[VERIFICAR]** | **[VERIFICAR]** |
| **Expo / servicios de la app** | Distribución y actualización de la app **[VERIFICAR]** si recibe datos personales | **[VERIFICAR]** | **[VERIFICAR]** |

A un **encargado** se le hace una **transmisión** (no una transferencia). Para las transmisiones internacionales se necesita un **contrato de transmisión** con cada encargado (Decreto 1377 de 2013, art. 25, compilado en el DUR 1074 de 2015 **[VERIFICAR]** el artículo exacto). La lista de países con nivel adecuado de protección la publica la SIC (Circular Externa 005 de 2017 **[VERIFICAR]** vigencia y si incluye a EE. UU. y España).

---

## 4. Documentos y quién los acepta

| Documento (`legal/`) | Tipo en `aceptaciones_politica` | Cliente | Conductor | Cuándo se acepta |
|---|---|---|---|---|
| `terminos-clientes.md` | `terminos` | Obligatorio | — | Registro o «Completa tu registro» |
| `terminos-conductores.md` | `terminos_conductor` (nuevo) | — | Obligatorio | Registro o «Completa tu registro» |
| `politica-tratamiento-datos.md` | `privacidad` | Obligatorio | Obligatorio | Registro o «Completa tu registro» |
| `politica-servicio-cancelacion.md` | `servicio` (nuevo) | Obligatorio **antes de la primera solicitud** | — | **No en el registro.** La primera vez que el cliente solicita un lavado (control de **HU28**, que consume las rutas de HU32); si cambia de versión, se pide en la siguiente solicitud |
| `autorizacion-biometricos.md` | `biometria` (ya existe) | Obligatorio para verificar identidad | Obligatorio para verificar identidad | Justo antes de la foto de la cédula o del rostro (HU02 y HU31), no en el registro |
| `autorizacion-antecedentes-conductores.md` | `antecedentes` (nuevo) | — | Obligatorio | Registro o «Completa tu registro» del conductor, antes de cualquier consulta (HU27) |
| `aviso-privacidad.md` | No se acepta | Se muestra | Se muestra | En cada pantalla donde se recogen datos, con enlace a la política |

**Documentos del registro y de la re-aceptación al iniciar sesión:** cliente → `terminos` y `privacidad`; conductor → `terminos_conductor`, `privacidad` y `antecedentes`. **`servicio` y `biometria` no forman parte** de esa re-aceptación: se piden en su momento (solicitud de lavado y verificación de identidad).

**Versiones iniciales:** los documentos que reemplazan a los provisionales (`terminos`, `privacidad`) empiezan en **`2.0`**, para que las aceptaciones de los textos provisionales (`1.0`) queden invalidadas y todas las cuentas existentes deban aceptar los definitivos. Los demás empiezan en **`1.0`**.

---

## 5. Requisitos funcionales (EARS)

### Documentos y publicación
- **RF-01** — El sistema debe tener un único origen de cada documento legal en `legal/*.md`, versionado en git.
- **RF-02** — El sistema debe saber, para cada documento, cuál es su **versión vigente**, desde qué fecha rige y si está activo.
- **RF-03** — Cuando alguien consulta `GET /legal/:documento`, el sistema debe devolver el texto de la versión vigente con su versión y fecha de vigencia, **sin exigir sesión**.
- **RF-04** — El sistema debe publicar cada documento vigente en una **URL pública accesible desde internet** sin iniciar sesión (requisito de Google Play), aunque la API siga corriendo en red local.
- **RF-05** — Si se pide un documento que no existe o que no está activo, el sistema debe responder `404` con un mensaje en español.

### Visor en la app
- **RF-06** — La app debe mostrar cada documento vigente en un visor, con su versión y fecha de vigencia, en lugar de los textos provisionales de la HU01, que se eliminan.
- **RF-07** — Cuando la app empieza a recoger datos de la persona (**registro** y **«Completa tu registro»**), debe mostrar el **aviso de privacidad** con un enlace a la política completa, una sola vez en ese recorrido. En la **verificación de identidad** ese papel lo cumple la autorización de datos biométricos (qué datos, que son sensibles y facultativos, dónde se tratan y cuánto se conservan, con enlace al documento completo), para no repetir el aviso en cada pantalla.

### Aceptación en el registro
- **RF-08** — Cuando una persona se registra (correo y contraseña, o «Completa tu registro» con Google), la app debe mostrar una casilla **no premarcada** por cada documento del registro de su rol (§4: cliente → términos y política de tratamiento; conductor → términos de conductores, política de tratamiento y autorización de antecedentes), cada una con enlace a su documento.
- **RF-09** — Si la API recibe un registro sin la aceptación de algún documento obligatorio del rol, entonces debe rechazarlo con `400` y no crear la cuenta ni asignar el rol.
- **RF-10** — Cuando se registra la aceptación, el sistema debe guardar en `aceptaciones_politica` una fila por documento, con `user_id`, `tipo`, **versión vigente** y `aceptado_at` (fecha y hora del servidor), con RLS activo.
- **RF-11** — El sistema debe tomar la versión aceptada del **servidor** (la versión vigente), nunca del cliente, para que no se pueda registrar la aceptación de una versión distinta.

### Re-aceptación por cambio de versión
- **RF-12** — Cuando la persona inicia sesión, renueva la sesión o abre la app, y no ha aceptado la versión vigente de algún documento del registro de su rol (sin incluir `servicio` ni `biometria`), la app debe llevarla a una pantalla de re-aceptación antes de dejarla continuar (análogo al estado `sinRol` de la HU01).
- **RF-13** — Mientras tenga documentos obligatorios pendientes, la API solo debe permitirle consultar los documentos, registrar aceptaciones, completar el registro y cerrar sesión; cualquier otra ruta protegida debe responder `403` con el mensaje «Debes aceptar la nueva versión de nuestras políticas».
- **RF-14** — La pantalla de re-aceptación debe explicar qué documento cambió, mostrar la versión nueva y ofrecer «Cerrar sesión» como alternativa.

### Verificación de identidad obligatoria
- **RF-37** — Mientras la persona tenga rol y las políticas al día pero su identidad no esté verificada (`identidadVerificada = false`, leído de `clientes`/`conductores`), la app debe llevarla a una pantalla obligatoria «Verifica tu identidad» antes de dejarla continuar (estado `sinVerificar`).
- **RF-38** — Las HU que usan el servicio deben exigir la identidad verificada en su endpoint; en particular, **HU06 (solicitar servicio) debe responder `403` si `identidadVerificada` es `false`** (se documenta para esa HU).

### Aceptaciones para otras HU (contrato estable desde la primera semana)
- **RF-30** — El sistema debe exponer `GET /aceptaciones/estado?tipo=<tipo>` para la persona autenticada, que responda `{ aceptada, versionVigente, versionAceptada }` (`versionAceptada` es `null` si nunca aceptó).
- **RF-31** — El sistema debe exponer `POST /aceptaciones` con cuerpo `{ tipo }`, que registre la aceptación de la **versión vigente** que pone el servidor, con fecha y hora del servidor, y responda con la versión registrada.
- **RF-32** — Si el `tipo` no existe o no corresponde al rol de la persona (por ejemplo, un cliente que acepta `terminos_conductor`), la API debe responder `400`.
- **RF-33** — Aceptar dos veces la misma versión no debe duplicar filas ni fallar.
- **RF-34** — `GET /legal/:documento`, `GET /aceptaciones/estado` y `POST /aceptaciones` quedan **documentados en `design.md` como contrato para HU28** (política de servicio) y no cambian de forma sin avisar a quien los consume.

### Autorización biométrica antes de Didit
- **RF-15** — Antes de iniciar cualquier flujo que capture la foto de la cédula o del rostro (OCR de HU02 y verificación con Didit de HU31), la app debe pedir la **autorización de datos biométricos** en una casilla no premarcada, separada de los demás documentos.
- **RF-16** — La API debe negarse a crear una sesión de Didit (`POST /didit/session`) o a procesar una foto de cédula (`POST /ocr/process-id`) si la persona no tiene registrada la autorización biométrica vigente, respondiendo `403`.
- **RF-17** — Si la persona no otorga la autorización biométrica, la app debe explicarle que responder es **facultativo**, que sin la autorización **no se puede verificar su identidad** y que, por lo tanto, no puede usar el servicio; y debe permitirle cerrar sesión o volver más tarde.
- **RF-18** — El cambio para exigir la autorización debe hacerse **sin reescribir** los componentes de HU02 y HU31: un paso previo que los envuelve y una validación en la API.

### Mayoría de edad
- **RF-35** — Si la fecha de nacimiento que devuelve la verificación de identidad indica menos de **18 años**, el sistema debe marcar la verificación como rechazada, no completar el perfil y mostrar «FlashWash es solo para mayores de 18 años».
- **RF-36** — El flujo de Didit debe tener configurada la restricción de edad por país (Colombia: mínimo 18, acción *Decline*; aviso `MIN_AGE_NOT_REACHED`) como primera barrera, y el backend debe validar la fecha de nacimiento como segunda barrera.

### Autorización de antecedentes (conductores)
- **RF-19** — El sistema no debe consultar RUNT, Policía Nacional ni SIMIT de un conductor (HU27) sin su autorización de antecedentes vigente registrada.

### Retención de 30 días
- **RF-20** — Cuando han pasado **30 días** desde que se completó la verificación de identidad de una persona, el sistema debe eliminar sus fotos de cédula y rostro: borrar las URLs de nuestras tablas, pedir a Didit el borrado de la sesión (`DELETE /v3/session/{session_id}/delete/`, que borra imágenes, datos extraídos y la plantilla facial) y borrar los objetos del bucket `identidad` si existen. Para eso se guarda el `session_id` de cada verificación (H-11).
- **RF-20b** — Como respaldo, la retención de datos en la consola de Didit debe quedar configurada en su mínimo (1 mes) y la retención de plantillas biométricas desactivada (tarea 👤).
- **RF-21** — El sistema debe registrar cada borrado (qué persona, qué se borró y cuándo) sin guardar la imagen ni su URL.
- **RF-22** — Si el borrado en Didit falla, el sistema debe reintentarlo en la siguiente ejecución y dejar constancia del error.

### Seguridad y hallazgos (aprobados en el alcance)
- **RF-23** — El sistema no debe escribir en los logs datos personales de Didit ni del OCR (H-6).
- **RF-24** — Si Didit o el OCR fallan, o Didit no devuelve imágenes, el sistema debe responder con error y **no** marcar a nadie como verificado ni guardar imágenes de ejemplo como si fueran de la persona (H-7 y su rastro).
- **RF-25** — La API key de Didit solo debe existir en el `.env` del backend (H-8; ya se cumple en el código; falta rotar la llave, 👤).
- **RF-26** — El sistema debe decidir si el perfil está completo y verificado a partir de `clientes`/`conductores` (escritas solo por el backend), **nunca** de `user_metadata` (S-1).
- **RF-27** — El backend no debe usar datos de `user_metadata` como respaldo de lo que devuelve la verificación de identidad; si falta un dato obligatorio, la verificación no se completa (S-2).
- **RF-28** — La verificación de cédula duplicada debe hacerse solo contra `clientes`/`conductores` (S-3).
- **RF-29** — La pantalla de perfil debe mostrar los datos de identidad desde la API (tomados de `clientes`/`conductores`), no desde el JWT (S-4).

---

## 6. Criterios de aceptación

**CA-01 — Registro de cliente con aceptación**
- **Dado** una persona que se registra como cliente
- **Cuando** marca las casillas de términos de clientes y política de tratamiento de datos, y envía
- **Entonces** se crea la cuenta y hay **2 filas** en `aceptaciones_politica` (`terminos` y `privacidad`) con la versión vigente de cada una y la fecha y hora del servidor. **No** se registra `servicio` (se acepta en la primera solicitud, HU28).

**CA-02 — Registro de conductor con aceptación**
- **Dado** una persona que se registra como conductor
- **Cuando** marca términos de conductores, política de tratamiento de datos y autorización de antecedentes, y envía
- **Entonces** se crea la cuenta y hay 3 filas (`terminos_conductor`, `privacidad`, `antecedentes`) con sus versiones vigentes.

**CA-03 — Casillas no premarcadas**
- **Dado** las pantallas de registro, «Completa tu registro», re-aceptación y autorización biométrica
- **Cuando** se abren
- **Entonces** todas las casillas de aceptación aparecen sin marcar.

**CA-04 — Falta una aceptación**
- **Dado** un registro de cliente sin la aceptación de la política de tratamiento de datos (por ejemplo, enviado directo a la API)
- **Cuando** llega a la API
- **Entonces** responde `400`, no se crea la cuenta y no hay filas nuevas.

**CA-05 — Autorización biométrica antes de Didit**
- **Dado** una persona sin autorización biométrica registrada
- **Cuando** toca «Verificar identidad con Didit» o «Escanear cédula»
- **Entonces** la app muestra primero la autorización biométrica con la casilla sin marcar; al aceptarla se registra una fila `biometria` con su versión y fecha, y **solo después** se abre Didit o la cámara.

**CA-06 — La API bloquea Didit sin autorización**
- **Dado** una persona sin autorización biométrica
- **Cuando** llama directamente a `POST /didit/session` o `POST /ocr/process-id`
- **Entonces** recibe `403` y no se contacta a Didit ni al OCR.

**CA-07 — No otorga la autorización biométrica**
- **Dado** la pantalla de autorización biométrica
- **Cuando** la persona no marca la casilla y decide no continuar
- **Entonces** la app explica que es facultativo y que sin ella no puede verificar su identidad ni usar el servicio; no se abre Didit, no se registra ninguna aceptación y puede cerrar sesión.

**CA-08 — Cambio de versión obliga a re-aceptar**
- **Dado** un cliente que aceptó la versión `2.0` de la política de tratamiento de datos
- **Cuando** se publica la `2.1` y el cliente abre la app o inicia sesión
- **Entonces** la app lo lleva a la re-aceptación mostrando la versión nueva; `GET /me` y las demás rutas protegidas responden `403` hasta que acepta; al aceptar se registra `privacidad 2.1` y entra al Home.

**CA-09 — Cuentas existentes con textos provisionales**
- **Dado** una cuenta que solo aceptó los textos provisionales (`terminos 1.0`, `privacidad 1.0`)
- **Cuando** entra después de publicar los documentos definitivos
- **Entonces** debe aceptar todos los documentos obligatorios de su rol antes de continuar.

**CA-10 — URL pública sin sesión**
- **Dado** una persona sin cuenta, desde cualquier red con internet
- **Cuando** abre la URL pública de cualquiera de los documentos
- **Entonces** ve el documento vigente con su versión y fecha, sin iniciar sesión.

**CA-11 — API pública**
- **Dado** una petición sin token a `GET /legal/politica-tratamiento-datos`
- **Entonces** responde `200` con el texto, la versión y la fecha de vigencia; y con un documento inexistente responde `404`.

**CA-12 — Registro con fecha, hora y versión**
- **Dado** cualquier aceptación
- **Entonces** la fila en `aceptaciones_politica` tiene `tipo`, `version` igual a la vigente en ese momento y `aceptado_at` con fecha y hora del servidor, y el usuario no puede insertar una versión distinta (RLS y validación en la API).

**CA-13 — Borrado a los 30 días**
- **Dado** una persona cuya verificación se completó hace 30 días o más (fecha simulada en la prueba)
- **Cuando** corre la tarea de retención
- **Entonces** sus URLs de fotos quedan vacías en `clientes`/`conductores`/`verificaciones_rostro`, se pidió a Didit el borrado, se registró el borrado y su verificación sigue constando como aprobada.

**CA-14 — No borra antes de tiempo**
- **Dado** una verificación completada hace 29 días
- **Cuando** corre la tarea
- **Entonces** no se borra nada de esa persona.

**CA-16 — Contrato para HU28: estado y aceptación de `servicio`**
- **Dado** un cliente que nunca aceptó la política de servicio
- **Cuando** llama a `GET /aceptaciones/estado?tipo=servicio`
- **Entonces** recibe `{ aceptada: false, versionVigente: "1.0", versionAceptada: null }`; después de `POST /aceptaciones { tipo: "servicio" }` recibe `{ aceptada: true, versionVigente: "1.0", versionAceptada: "1.0" }` y hay una fila `servicio 1.0` con fecha y hora del servidor.

**CA-17 — La re-aceptación al iniciar sesión no incluye `servicio`**
- **Dado** un cliente que aceptó `terminos` y `privacidad` vigentes pero nunca `servicio`
- **Cuando** abre la app
- **Entonces** entra al Home sin pantalla de re-aceptación.

**CA-18 — Tipo no permitido para el rol**
- **Dado** un cliente
- **Cuando** envía `POST /aceptaciones { tipo: "terminos_conductor" }` o un tipo inexistente
- **Entonces** recibe `400` y no se registra nada.

**CA-19 — Menor de 18 años**
- **Dado** una verificación de identidad cuya fecha de nacimiento indica 17 años
- **Cuando** se consulta el resultado
- **Entonces** la verificación queda rechazada, el perfil no se completa y la app muestra «FlashWash es solo para mayores de 18 años».

**CA-20 — No se puede saltar la verificación editando `user_metadata`**
- **Dado** una cuenta sin verificación de identidad
- **Cuando** la persona escribe `profile_completed: true` (y una cédula cualquiera) en su `user_metadata` con la clave pública y renueva la sesión
- **Entonces** la API y la app la siguen tratando como perfil incompleto, y la cédula escrita no aparece como verificada en ninguna parte.

**CA-21 — Verificación obligatoria**
- **Dado** un cliente con rol y políticas al día, sin identidad verificada
- **Cuando** abre la app
- **Entonces** ve «Verifica tu identidad» (no el Home), con la autorización biométrica antes de los botones de Didit y de cédula; al verificarse, entra al Home.

**CA-15 — Textos provisionales eliminados**
- **Entonces** ya no existe `frontend/src/core/legal/textos.ts` ni el aviso «Texto provisional».

---

## 7. Requisitos no funcionales

- **RNF-01** — RLS activo en todas las tablas; el usuario solo inserta y ve sus propias aceptaciones.
- **RNF-02** — La service role key y la API key de Didit solo en el backend; nada secreto en la app.
- **RNF-03** — Documentos en lenguaje claro, en español, con títulos y secciones cortas, para mayores de 18 años.
- **RNF-04** — Cada documento empieza con su versión, fecha de vigencia y la leyenda «Borrador para revisión legal. No publicar sin revisión de la empresa aliada o de un abogado.» hasta que se apruebe.
- **RNF-05** — La tarea de retención es idempotente y se puede probar con una fecha simulada.
- **RNF-06** — Pruebas unitarias y e2e del backend para versionado, aceptación, re-aceptación y retención.

---

## 8. Trazabilidad legal

| Exigencia | Norma | Dónde se cumple |
|---|---|---|
| Derecho de habeas data | Constitución, art. 15 | Política de tratamiento (derechos, procedimiento) |
| Principios del tratamiento (legalidad, finalidad, libertad, veracidad, transparencia, acceso y circulación restringida, seguridad, confidencialidad) | Ley 1581, art. 4 | Política de tratamiento; RLS; RF-23 a RF-29 |
| Datos sensibles: biométricos y de salud; autorización explícita; informar que responder es facultativo y cuáles datos son sensibles | Ley 1581, arts. 5 y 6; Decreto 1377, art. 6 **[VERIFICAR]** | Autorización de biométricos; RF-15 a RF-17; CA-05 a CA-07 |
| Menores de edad | Ley 1581, art. 7 | Términos (solo mayores de 18); RF-35, RF-36; CA-19 |
| Derechos del titular | Ley 1581, art. 8 | Política de tratamiento |
| Autorización previa, expresa e informada | Ley 1581, art. 9 | Casillas no premarcadas; RF-08 a RF-11 |
| Deber de informar al recoger los datos | Ley 1581, art. 12 | Aviso de privacidad; RF-07 |
| Consultas: 10 días hábiles, prorrogables 5 | Ley 1581, art. 14 | Política de tratamiento (procedimiento) |
| Reclamos: 15 días hábiles, prorrogables 8 | Ley 1581, art. 15 | Política de tratamiento (procedimiento) |
| Deberes del responsable y del encargado | Ley 1581, arts. 17 y 18 | Política de tratamiento; contratos de transmisión (RL-2) |
| Transferencia y transmisión internacional | Ley 1581, art. 26; Decreto 1377, arts. 24 y 25 **[VERIFICAR]** | Política de tratamiento; autorización de biométricos; §3 |
| Contenido mínimo de la política | Decreto 1377, art. 13 (DUR 1074 de 2015 **[VERIFICAR]** artículo) | Política de tratamiento |
| Aviso de privacidad | Decreto 1377, arts. 14 y 15 **[VERIFICAR]** | Aviso de privacidad |
| Prueba de la autorización | Decreto 1377, art. 8 **[VERIFICAR]** | `aceptaciones_politica` con versión y fecha (RF-10, RF-11) |
| Registro Nacional de Bases de Datos | Decreto 090 de 2018 **[VERIFICAR]** | Instrucción en la política; ver RL-3 |
| Información clara, veraz y suficiente | Ley 1480, arts. 3 y 23 **[VERIFICAR]** | Términos; política de servicio y cancelación |
| Cláusulas abusivas | Ley 1480, arts. 42 y 43 | Revisión de términos (RL-1) |
| Comercio electrónico | Ley 1480, arts. 49 a 54 | Términos (identificación del proveedor, precios, PQRS, reversión del pago) |
| Derecho de retracto | Ley 1480, art. 47 | Política de servicio y cancelación (no aplica a servicios cuya prestación ya empezó con el acuerdo del consumidor **[VERIFICAR]**) |
| Validez de la aceptación electrónica | Ley 527 de 1999, arts. 5 y 14 **[VERIFICAR]** | Términos; registro de aceptaciones |
| Horarios y canales de contacto publicitario | Ley 2300 de 2023 **[VERIFICAR]** alcance | **No aplica en esta versión:** no se envían comunicaciones comerciales (la política lo declara). Mejora futura con autorización opcional propia |
| Plazo de respuesta a PQRS | Ley 1755 de 2015, art. 32 **[VERIFICAR]** (derecho de petición ante particulares) | Términos de clientes, sección 13 |
| Autoridad de control | SIC | Política de tratamiento (derecho de queja) |
| Conservación limitada de biométricos | Ley 1581, art. 4 (finalidad) y art. 11 del Decreto 1377 **[VERIFICAR]** | RF-20 a RF-22 (30 días) |

---

## 9. Fuera de alcance

- Implementar la consulta de antecedentes (HU27), la PQRS (HU30), la eliminación de cuenta (HU33) y los cobros de cancelación (HU28, HU29). Los documentos los describen; esas HU los implementan.
- **El control de la política de servicio en la solicitud de lavado** (mostrarla la primera vez y deshabilitar «Solicitar servicio» hasta aceptarla, y volver a pedirla si cambia la versión) es de **HU28** (Santiago), usando `GET /legal/politica-servicio-cancelacion`, `GET /aceptaciones/estado?tipo=servicio` y `POST /aceptaciones`.
- **Quitar el tipo de sangre y la copia de datos de identidad en `user_metadata`** (H-4, H-5): HU aparte (D-2).
- Firmar los contratos de transmisión con los encargados y registrar las bases ante la SIC (tareas 👤 del equipo).
- Cambiar el esquema salvo por la migración propuesta y aprobada.

---

## 10. Decisiones tomadas (2026-09-30)

| # | Decisión |
|---|---|
| D-1 | Se incluye H-6 (logs sin datos personales) y el rastro de H-7 (imagen de ejemplo). H-7 y H-8 quedaron corregidos en `develop`; la rotación de la llave de Didit es tarea 👤. |
| D-2 | Quitar el tipo de sangre y la copia de identidad en `user_metadata` es una **HU aparte**; la política describe el estado ya corregido. Las lecturas de datos «verificados» desde `user_metadata` (S-1 a S-4) se tratan como error de seguridad **dentro de esta HU**. |
| D-3 | La política de servicio y cancelación **no** se acepta en el registro. HU32 es dueña del documento y del mecanismo (versionar, publicar, registrar con tipo `servicio`, rutas `GET /legal/:documento`, `GET /aceptaciones/estado` y `POST /aceptaciones`); **HU28** es dueña del control en la solicitud. La re-aceptación al iniciar sesión no incluye `servicio`. |
| D-4 | Se mantiene el tipo `biometria`. |
| D-5 | Se rechaza la verificación si la persona tiene menos de 18 años: restricción de edad por país en Didit (Colombia, mínimo 18, *Decline*) y validación de la fecha de nacimiento en el backend. |
| D-6 | Pasarela de pago: **Mercado Pago**. |

## 11. Datos que el equipo debe completar (marcadores)

| Marcador | Dónde aparece |
|---|---|
| `[NOMBRE COMERCIAL]` | Todos (la instrucción dice «FlashWash», la app muestra «LavaCarTi» y «FlashWash» es una marca existente) |
| `[RAZÓN SOCIAL]` | Todos los documentos |
| `[NIT]` | Todos |
| `[DOMICILIO]` (ciudad) | Todos |
| `[DIRECCIÓN FÍSICA]` | Política de tratamiento, términos |
| `[TELÉFONO DE CONTACTO]` | Política de tratamiento, términos |
| `[CORREO DE PROTECCIÓN DE DATOS]` | Política, aviso, autorizaciones |
| `[CORREO DE ATENCIÓN AL CLIENTE]` | Términos, política de servicio |
| `[REPRESENTANTE LEGAL]` | Política de tratamiento |
| `[ÁREA O PERSONA RESPONSABLE DE DATOS]` | Política de tratamiento |
| `[URL PÚBLICA DE LOS DOCUMENTOS]` | **Definida en T19:** `https://lavado-legal.vercel.app`. Solo la citaba el aviso de privacidad (versión 1.1) |
| `[PROVEEDOR DE CONSULTA DE ANTECEDENTES]` | Términos de conductores, autorización de antecedentes |
| `[TARIFA DE DESPLAZAMIENTO]` o dónde se informa | Política de servicio y cancelación |
| `[FECHA DE ENTRADA EN VIGENCIA]` | Todos |
| `[PLAZO PARA RECLAMAR DAÑOS]`, `[PLAZO DE REEMBOLSO]` | Términos de clientes, política de servicio |
| `[PLAZO]` de conservación por tipo de dato | Política de tratamiento, autorización de antecedentes |
| `[MODELO DE REMUNERACIÓN DEL CONDUCTOR]`, `[DEFINIR CON ASESORÍA LEGAL]` | Términos de conductores |
| `[CRITERIOS DE APROBACIÓN]`, `[PERIODICIDAD DE LA CONSULTA]` | Términos de conductores, autorización de antecedentes |
| `[NÚMERO O FECHA DE INSCRIPCIÓN]` (RNBD) | Política de tratamiento |
| `[DEFINIR]` cliente ausente en la recogida; quién hace la consulta de antecedentes | Política de servicio, autorización de antecedentes |
| `[VIGENCIA DE LA BASE DE DATOS]` | Política de tratamiento |

---

## 12. Puntos que requieren revisión legal

| # | Punto |
|---|---|
| RL-1 | Revisión completa de términos para evitar cláusulas abusivas (Ley 1480, arts. 42 y 43), en especial los límites de responsabilidad por daños al vehículo. |
| RL-2 | Contratos de transmisión con Supabase, Didit, Google, la pasarela y el proveedor de antecedentes; confirmar países y si están en la lista de nivel adecuado de la SIC. |
| RL-3 | Si FlashWash (o Credilondon) está obligada a inscribir las bases en el **RNBD**, según su naturaleza jurídica y activos (Decreto 090 de 2018 **[VERIFICAR]**). |
| RL-4 | Si los resultados de antecedentes judiciales se tratan como dato sensible o requieren una base legal especial, y si la consulta es proporcional a la finalidad. |
| RL-5 | **[REVISIÓN LEGAL OBLIGATORIA]** Naturaleza de la relación entre los conductores y la plataforma (independiente, laboral u otra). |
| RL-6 | Si hay finalidad legítima para guardar el tipo de sangre; si no, eliminarlo (principio de finalidad y necesidad). |
| RL-7 | Que los datos de identidad no queden en un campo que el usuario puede modificar (`user_metadata`) si se presentan como verificados. |
| RL-8 | ~~Alcance de la Ley 2300 de 2023 para los recordatorios de lavado.~~ Aplazado: las comunicaciones comerciales salieron del alcance (mejora futura). |
| RL-9 | Aplicación del derecho de retracto (Ley 1480, art. 47) a un servicio agendado que aún no ha empezado. |
| RL-10 | Responsabilidad por la custodia del vehículo y los objetos dejados en él; seguros aplicables. |
