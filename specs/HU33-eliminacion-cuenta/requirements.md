# HU33 — Eliminación de cuenta · Requisitos (Fase 1)

- **Estado:** **Aprobado con ajustes por Sofía (2026-10-06)**; ajustes a–j y las correcciones posteriores al diseño (PQRS no bloquea, pago solo como cliente, purga a 8 días, salida de `eliminando`) ya aplicados. Parte de [diagnostico.md](diagnostico.md) v2 (aprobado por Sofía).
- **Historia:** Como usuario, quiero eliminar mi cuenta y revocar la autorización de mis datos desde la app o desde un enlace web, para ejercer mis derechos como titular. (Should Have; Must antes de publicar en Google Play.)
- **Alcance de esta rama:** **entregas 1 y 2** (eliminación desde la app, solicitudes, estado de cuenta, revocación de biometría y desactivación). **Entrega 3 (enlace web): fuera de esta rama**, ver RF-60 a RF-62.
- **Convención de estado:** **Ya** = existe y se reutiliza · **Parcial** = existe algo reutilizable · **Falta** = nuevo.
- **Términos:** *persona* = quien elimina su cuenta; *otra parte* = el cliente o conductor del mismo servicio; *neutro único* = valor distinto por fila, sin dato personal (p. ej. `ELIMINADA-` + fragmento del id de la fila).

## 1. Requisitos funcionales (EARS)

### A. Acceso y confirmación en la app

| ID | Requisito | Estado |
|---|---|---|
| RF-01 | La app debe ofrecer la opción **«Eliminar mi cuenta»** desde `Mi perfil`, **solo cuando el perfil ya está creado** (decisión de Sofía, 2026-10-06, tras probarlo en el celular: en las pantallas previas distraía y se repetía). Una cuenta sin perfil no tiene ruta en la app para eliminarse (el endpoint sí la admite, RF-06); la cubrirá el enlace web de la entrega 3. | Parcial (decisión cambiada tras la prueba) |
| RF-02 | **Cuando** la persona abre esa opción, el sistema debe mostrar en una pantalla propia **qué se borra** y **qué se conserva sin datos personales**, y que **no se puede deshacer**. | Falta |
| RF-03 | **Mientras** la persona no escriba la palabra `ELIMINAR` (sin distinguir mayúsculas ni espacios al borde), el botón de confirmar debe estar deshabilitado. | Falta |
| RF-04 | **Cuando** la persona confirma, el sistema debe pedir la eliminación con una sola llamada, mostrar el estado de carga y **evitar el doble envío** (el botón se deshabilita y una referencia impide una segunda llamada). | Falta |
| RF-05 | **Cuando** la eliminación termina bien, la app debe **cerrar la sesión local**, llevar a la pantalla de inicio de sesión y mostrar un aviso «Tu cuenta fue eliminada» (sin afirmar que Didit ya borró las fotos, ver RF-80). | Falta (cierre local: **Ya** en `AuthContext.logout`) |
| RF-06 | **Si** la persona tiene `role = null` (cuenta sin rol o sin registro completo), el sistema debe permitirle eliminar su cuenta igualmente. | Falta |

### B. Bloqueos (evaluados en este orden; el primero que aplique responde; **hay tres**)

| ID | Requisito | Estado |
|---|---|---|
| RF-10 | **Si** la persona tiene algún servicio en un estado que **no** es `solicitado`, `servicio_finalizado` ni `cancelado` (incluye `vehiculo_entregado`), **entonces** el sistema debe rechazar con **409** y `code = SERVICIO_EN_CURSO`. El mensaje **no debe prometer** que se pueda cancelar (la cancelación con conductor depende de la HU29). | Falta |
| RF-11 | **Si** la persona (cliente) tiene algún servicio `solicitado`, vencido o no, **entonces** el sistema debe rechazar con **409** y `code = SERVICIOS_SOLICITADOS`, indicando que debe cancelarlos antes. **Si alguno aún no se puede cancelar por la regla de 2 h de la HU06**, el mensaje debe decir que podrá hacerlo **cuando pase la hora de recogida**. | Falta |
| RF-12 | **Si** algún servicio de la persona **como cliente** tiene un pago con `estado = 'pendiente'`, **entonces** el sistema debe rechazar con **409** y `code = PAGO_PENDIENTE`. | Falta |
| RF-13 | **Si** la persona tiene una PQRS en estado `abierto` o `en_proceso`, el sistema **no debe bloquear** la eliminación ni la revocación: la PQRS **queda intacta** (con su `usuario_id` huérfano) y la pantalla de confirmación debe avisar que **no podrá responderse**. | Falta |
| RF-14 | Para el **conductor**, RF-10 aplica a los servicios en los que figura como conductor; **RF-11 y RF-12 no aplican** (no es quien los solicita ni quien paga: el pago pendiente se evalúa solo como cliente). | Falta |
| RF-15 | **Cuando** el sistema decide eliminar, debe **volver a comprobar RF-10 a RF-12 dentro de la transacción de base de datos, con bloqueo de filas**, de modo que un servicio asignado o un pago creado entre la comprobación y el borrado aborte la operación sin cambios. | Falta |
| RF-16 | La app debe mostrar cada bloqueo con un **mensaje en español** distinto según el `code` y **sin borrar nada**; y la pantalla de confirmación debe avisar de que **las PQRS abiertas no podrán responderse**. | Falta |

### C. Qué se elimina y qué se conserva (inventario aprobado en [diagnostico.md](diagnostico.md) §4)

| ID | Requisito | Estado |
|---|---|---|
| RF-20 | **Cuando** se elimina una cuenta, el sistema debe **eliminar el usuario de Auth** (correo, identidades de Google y `user_metadata`). | Parcial (`AuthGateway.deleteUser` existe) |
| RF-21 | El sistema debe **anonimizar** en `clientes`/`conductores`: nombre, apellido, cédula, correo (clientes), teléfono (columna de `clientes`; `conductores` no la tiene), nacimiento, expedición, lugar, tipo de sangre, sexo, número y fotos de licencia (columnas del conductor), y poner `foto_perfil_url`, `foto_cedula_url` y `reconocimiento_facial_url` en `NULL`, `rostro_verificado = false` y `rostro_verificado_at = NULL`; y, en `conductores`, `estado_disponibilidad = 'inactivo'` (el enum `estado_conductor` solo tiene `disponible`, `ocupado` e `inactivo`). Las columnas `NOT NULL` o únicas reciben un **valor neutro único**; nunca una constante compartida. | Falta |
| RF-22 | El sistema debe **eliminar** las filas de `verificaciones_rostro`, `licencias_conduccion` (y sus categorías), `verificaciones_conductor` y `ubicaciones_conductor` de la persona. | Falta |
| RF-23 | El sistema debe **eliminar** los vehículos de la persona que **no** tienen servicios, y **anonimizar** los que sí (placa neutra única; borrar propietario, cédula del propietario, VIN, chasis, motor y licencia de tránsito; conservar marca, línea, modelo, color y clase). | Falta |
| RF-24 | El sistema debe **anonimizar** en los servicios de la persona: dirección de recogida y de entrega, coordenadas (valor neutro) e indicaciones de acceso (`NULL`), y **conservar** precio, tipo de lavado, estado, fechas y `servicios.cliente_id`/`vehiculo_id`/`conductor_id`. Además, **para el cliente**, el sistema debe **eliminar** de `ubicaciones_conductor` las filas de los servicios del cliente (**decisión: el rastro GPS termina en la dirección del cliente**). Esto aplica **solo a los servicios donde la persona es el cliente**: si es el conductor, los servicios que atendió **conservan intactos** los datos del cliente. | Falta |
| RF-25 | El sistema debe **conservar** `historial_estados`, `evidencias_lavado` (archivo), `inspeccion_fotos`, `inspecciones.reporte_ia` y `pagos`; **neutralizar** el texto libre que la persona escribió en `mensajes`, `evidencias_lavado.nota`, `inspecciones` (`observaciones_conductor` o `correcciones_cliente`, según su rol) y en las PQRS **cerradas** (`resuelto`, `cerrado`); dejar **intactas** las PQRS abiertas; y **no tocar** los mensajes de la otra parte. | Falta |
| RF-26 | El sistema debe **quitar las claves foráneas hacia `auth.users`** de `clientes.user_id`, `conductores.user_id`, `aceptaciones_politica.user_id`, `servicios.cancelado_por`, `historial_estados.cambiado_por`, `mensajes.remitente_id`, `pqrs.usuario_id` y `evidencias_lavado.subido_por`, dejando el UUID como **valor huérfano**, y **no debe tocar** ninguna clave foránea entre tablas de `public` ni las de `revisado_por`. | Falta |
| RF-27 | El sistema debe **conservar** la evidencia de aceptación de políticas sin vínculo con Auth (opción B), **salvo que legal decida lo contrario** (pendiente). | Falta (pendiente de legal) |
| RF-28 | Tras eliminar, el sistema **no debe conservar** nombre, cédula, teléfono, correo, foto ni acceso de esa cuenta en ninguna tabla propia, salvo lo que el inventario marca como conservado sin datos personales. | Falta |

### D. Orden, fallos e idempotencia

| ID | Requisito | Estado |
|---|---|---|
| RF-30 | El sistema debe ejecutar la eliminación en este orden: (1) validar; (2) registrar la solicitud `en_proceso`, guardar los ids de sesión de Didit pendientes y marcar la cuenta `eliminando`; (3) pedir el borrado en Didit; (4) anonimizar en **una sola transacción**; (5) borrar el usuario de Auth; (6) cerrar la solicitud. | Falta |
| RF-31 | **Mientras** la cuenta esté `eliminando`, el sistema debe rechazar toda petición salvo `GET /me`, el reintento de eliminación y el cierre de sesión, con **409** `code = ELIMINACION_EN_CURSO`. | Falta |
| RF-32 | **Si** falla un paso, el sistema debe dejar la solicitud `fallida` con el **código del paso** (sin datos personales), la cuenta en `eliminando` y devolver **500** con un mensaje en español; **no** debe dejar a la persona con datos borrados y sesión útil, ni con datos intactos y sin acceso. | Falta |
| RF-33 | **Cuando** la persona repite la eliminación (después de un fallo, de un corte de red o de un doble toque), el sistema debe **continuar** desde donde quedó y terminar con el mismo resultado final, sin duplicar solicitudes ni fallar por pasos ya hechos. | Falta |
| RF-34 | **Si** no hay red o el servidor no responde, la app debe mostrar un mensaje, conservar la sesión y ofrecer **«Reintentar»**. | Falta |
| RF-36 | **Si** la comprobación dentro de la transacción de anonimización encuentra un bloqueo (carrera con una petición en vuelo, p. ej. un `POST /servicios`), el sistema debe **devolver la cuenta a su estado anterior** (`activa` o `desactivada`), cerrar la solicitud como `rechazada` con el `code`, **no anonimizar nada**, dejar registradas en la solicitud las sesiones de Didit ya borradas y responder **409** con ese `code`. | Falta |
| RF-35 | **Si** el usuario de Auth ya no existe pero la solicitud quedó `en_proceso`, el reintento debe tratarlo como éxito en ese paso (idempotencia). | Falta |

### E. Sesión y tokens

| ID | Requisito | Estado |
|---|---|---|
| RF-40 | Un guard nuevo, **después** de `JwtAuthGuard`, debe consultar el estado de cuenta del usuario de cada petición no pública. | Falta |
| RF-41 | **Si** la cuenta está `eliminada`, el sistema debe responder **401** «Tu sesión expiró. Inicia sesión de nuevo» a **cualquier token emitido antes**, en cualquier dispositivo, hasta que el token expire. El sistema debe conservar para eso una **marca mínima** (UUID y fecha, sin datos personales) y **purgarla a los 8 días** de la eliminación (duración configurada del JWT + 1 día; 8 mientras no se confirme el valor, que Supabase permite hasta 7 días) y **también al arrancar el backend**. | Falta |
| RF-42 | **Si** la cuenta es antigua y no tiene fila de estado, el sistema debe tratarla como `activa` (no debe bloquear a nadie por la migración). | Falta |
| RF-44 | **Si** el sistema no puede leer `estado_cuenta` (error de base, red), el guard debe **fallar cerrado**: responder **503** con `code = ESTADO_CUENTA_NO_DISPONIBLE` y **no dejar pasar** la petición (tampoco a rutas de una cuenta eliminada o desactivada). | Falta |
| RF-43 | **Cuando** el usuario de Auth ya no existe, el inicio de sesión y la renovación con el refresh token deben fallar con el mismo mensaje de credenciales o sesión de siempre. | Ya (Supabase) |

### F. Volver a registrarse

| ID | Requisito | Estado |
|---|---|---|
| RF-50 | Tras eliminar, el sistema debe permitir registrar de nuevo **el mismo correo**, **la misma cédula**, **el mismo número de licencia** y **la misma placa** (por Auth y por los valores neutros únicos que liberan los índices únicos de `clientes.correo`, `clientes.cedula`, `conductores.cedula`, `conductores.licencia_conduccion`, `licencias_conduccion.numero_licencia` y `vehiculos.placa`). | Falta |

### G. Roles y propiedad

| ID | Requisito | Estado |
|---|---|---|
| RF-51 | El sistema debe tomar el id de la persona **solo del token** (`req.user.id`): ni el cuerpo ni la URL pueden indicar otra cuenta. La ruta no debe aceptar ningún identificador. | Falta |
| RF-52 | **Cuando** un cliente llama el endpoint con su token, solo puede eliminar **su** cuenta; **no** hay forma de eliminar la de otra persona, ni con un token de otro rol. | Falta |
| RF-53 | **Si** quien llama es **administrador**, el sistema debe responder **403** «Un administrador no puede eliminar su cuenta desde la app», y la app **no debe mostrar** la opción. | Falta |
| RF-54 | **Si** no hay sesión, el sistema debe responder **401**. | Ya (`JwtAuthGuard`) |

### H. Solicitud registrada y administrador

| ID | Requisito | Estado |
|---|---|---|
| RF-55 | El sistema debe registrar **cada solicitud** (`tipo` eliminación o revocación; `canal` `app` o `web`; `estado` `en_proceso`, `completada`, `fallida` o `rechazada`; `code` del bloqueo si se rechazó; `paso_fallido`; fechas de solicitud y de atención) en la tabla `solicitudes_eliminacion`. | Falta |
| RF-56 | **Cuando** una solicitud de **eliminación** queda `completada` o `rechazada`, el registro **no debe contener datos personales** (ni correo, ni nombre, ni cédula, ni el UUID de la persona). Mientras está `en_proceso` o `fallida`, solo el UUID, para poder reintentar. Las solicitudes de **revocación y reactivación** conservan el UUID **mientras la cuenta exista** (son la evidencia, RF-74) y **se anula al eliminar la cuenta**. | Falta |
| RF-57 | El **administrador** debe poder **leer** las solicitudes (política RLS de `select` solo para `es_admin()`); **nadie más**, y **nadie** escribe con un token (solo el backend con la llave de servicio). Si es barato: `GET /admin/solicitudes-eliminacion` solo `admin`. La pantalla es de la HU26. | Falta |
| RF-58 | **Plazo de atención:** la eliminación desde la app debe ser **inmediata**; una solicitud `fallida` debe quedar visible al administrador y atenderse en **máximo 15 días hábiles** (Ley 1581, art. 15). **Pendiente de confirmar con Credilondon y legal.** | Falta (pendiente de legal) |

### I. Datos biométricos en Didit

| ID | Requisito | Estado |
|---|---|---|
| RF-80 | **Cuando** se elimina la cuenta, el sistema debe pedir a Didit borrar **todas** las sesiones de la persona (`verificaciones_rostro.didit_session_id` y `licencias_conduccion.didit_session_id`), y **no debe afirmar** ante la persona que Didit ya las borró. | Parcial (`DiditApiClient.deleteSession`; 404 = borrada) |
| RF-81 | El sistema debe **guardar los ids de sesión pendientes en la solicitud** (`didit_sesiones_pendientes`), **antes** de borrar las filas que los contienen, para que el intento **no se pierda**. | Falta |
| RF-82 | **Si** Didit falla, la eliminación **no debe bloquearse**: la solicitud queda `completada` con `didit_pendiente = true`, visible para el administrador. | Falta |
| RF-83 | El sistema debe **reintentar** los borrados pendientes con una tarea programada (al arrancar y a diario) hasta confirmar; al lograrlo, `didit_pendiente = false`, `didit_confirmado_at` y el arreglo de ids vacío. Tras **N intentos o 7 días** (valor por confirmar), debe encender `didit_requiere_atencion`. | Falta |

### J. Revocación de la autorización biométrica y cuenta desactivada

| ID | Requisito | Estado |
|---|---|---|
| RF-70 | La app debe ofrecer **«Revocar autorización biométrica»** en `Mi perfil`, con aviso de sus consecuencias y confirmación. | Falta |
| RF-71 | **Cuando** la persona revoca, el sistema debe registrar la solicitud `tipo = revocacion`, **borrar los biométricos** (URLs de fotos, `rostro_verificado = false`, sesiones de Didit con la misma garantía de RF-81 a RF-83) y marcar la cuenta **`desactivada`**. | Falta |
| RF-72 | **Mientras** la cuenta esté `desactivada`, el sistema debe responder **403** `code = CUENTA_DESACTIVADA` a toda petición no pública salvo: `GET /me`; `/cuenta/*`; `GET /aceptaciones/estado`, `GET /aceptaciones/pendientes` y `POST /aceptaciones`; los endpoints de verificación de identidad `POST /didit/session` y `POST /didit/verify-status`; y `POST /auth/logout`. `POST /auth/refresh` y `POST /auth/login` son públicos y no pasan por el guard. Los endpoints `/didit/licencia/*` **no** se permiten. La persona **puede iniciar sesión** (no se usa `ban` de Auth). | Falta |
| RF-73 | **Cuando** la cuenta está desactivada, la app debe mostrar una pantalla «Tu cuenta está desactivada» con dos opciones: **reactivar** y **eliminar la cuenta**. | Falta |
| RF-74 | **Cuando** la persona reactiva, el sistema debe exigir una **nueva aceptación registrada** de la autorización biométrica vigente (con su fecha y versión) y **verificar su identidad** otra vez, y rechazar `POST /didit/*` con `REACEPTACION_BIOMETRICA_PENDIENTE` mientras falte la primera; solo entonces la cuenta vuelve a `activa`. `aceptaciones_politica` **no se modifica**; el mecanismo exacto está en [design.md](design.md) §5.6. | Falta |
| RF-75 | La revocación **no es requisito previo** de la eliminación: son acciones distintas, y una cuenta desactivada **puede eliminarse** (RF-10 a RF-12 siguen aplicando). | Falta |
| RF-76 | **Si** la persona tiene un servicio en curso (RF-10), servicios `solicitado` (RF-11) o un pago pendiente (RF-12), el sistema debe **rechazar la revocación** con los mismos `code`; con el **mismo criterio** que la eliminación (la PQRS abierta tampoco bloquea). Razón: una cuenta desactivada no puede cancelar un servicio solicitado ni pagar. | Falta |

### K. Enlace web público (entrega 3, **no se implementa en esta rama**)

| ID | Requisito | Estado |
|---|---|---|
| RF-60 | Debe existir una **página pública en español, sin la app**, con URL estable apta para Google Play. | Falta (entrega 3) |
| RF-61 | La página debe probar la titularidad con **inicio de sesión de Google en el navegador y con correo y contraseña**, y **reutilizar** `DELETE /cuenta` con el token de esa sesión (sin camino de borrado distinto). | Falta (entrega 3) |
| RF-62 | La página debe responder **igual** exista o no el correo, **limitar los intentos por IP** y no permitir borrar cuentas ajenas. | Falta (entrega 3) |

## 2. Criterios de aceptación (Dado / Cuando / Entonces)

**CA-01 · Acceso y aviso (RF-01 a RF-03).** *Dado* un cliente con sesión, *cuando* abre `Mi perfil` y toca «Eliminar mi cuenta», *entonces* ve la pantalla con lo que se borra, lo que se conserva anonimizado y «no se puede deshacer», y el botón «Eliminar definitivamente» está deshabilitado hasta escribir `ELIMINAR`.

**CA-02 · Eliminar la propia cuenta (RF-20 a RF-24, RF-28).** *Dado* un cliente sin bloqueos, con perfil, vehículos con y sin servicios y servicios cancelados, *cuando* confirma, *entonces* recibe **200**, no queda en ninguna tabla propia su nombre, cédula, correo, teléfono ni fotos, el usuario de Auth no existe, los servicios siguen con precio, tipo, estado y fechas **y con dirección y coordenadas neutras**, y los vehículos sin servicios desaparecen.

**CA-03 · Bloqueos (RF-10 a RF-16).** *Dado* un cliente con un servicio en `en_lavadero`, *cuando* intenta eliminar, *entonces* recibe **409** `SERVICIO_EN_CURSO` y **nada cambió**. Igual con `solicitado` → `SERVICIOS_SOLICITADOS` y con un pago `pendiente` (como cliente) → `PAGO_PENDIENTE`. *Dado* servicios solo `servicio_finalizado` o `cancelado`, una PQRS `abierto` o `en_proceso` y otra `resuelto` o `cerrado`, *entonces* puede eliminar, la **abierta queda intacta** (con `usuario_id` huérfano) y la cerrada queda con el texto neutralizado; la pantalla de confirmación avisó que las PQRS abiertas no podrán responderse.

**CA-04 · Carrera (RF-15).** *Dado* que entre la comprobación y el borrado se asigna un conductor a un servicio de la persona, *cuando* corre la transacción, *entonces* (RF-36) la función **no anonimiza nada**, la cuenta vuelve a su estado anterior, la solicitud queda `rechazada` con `SERVICIO_EN_CURSO` y la respuesta es **409**; la persona no queda atrapada en `eliminando`. Igual si lo que aparece en vuelo es un servicio `solicitado`.

**CA-05 · Solo la propia (RF-51, RF-52).** *Dado* un cliente A con token válido, *cuando* llama `DELETE /cuenta` con el id de B en la URL, el cuerpo o un parámetro, *entonces* la ruta no acepta ningún id (404 o 400 por propiedad no permitida) y la cuenta de B queda intacta; con su propio token solo se elimina la de A.

**CA-06 · Roles (RF-53, RF-54, RF-06).** *Dado* un administrador, *entonces* **403** con su mensaje y la app no muestra la opción. *Dado* una petición sin token, *entonces* **401**. *Dado* una cuenta con `role = null`, *entonces* puede eliminarse.

**CA-07 · Cuentas sin perfil (RF-06, RF-21).** *Dado* una cuenta de Auth **sin fila** en `clientes` ni `conductores` (caso frecuente), *cuando* elimina, *entonces* se borra el usuario de Auth, se registra la solicitud y no falla por falta de perfil.

**CA-08 · Tokens previos (RF-40 a RF-43).** *Dado* un access token emitido antes de eliminar, *cuando* se usa en cualquier endpoint después, *entonces* **401** «Tu sesión expiró. Inicia sesión de nuevo» mientras la marca exista; *y* el login con el mismo correo y contraseña falla con «Correo o contraseña incorrectos»; *y* el refresh token falla con sesión expirada.

**CA-09 · Registrarse de nuevo (RF-50).** *Dado* una cuenta eliminada, *cuando* se registra de nuevo el mismo correo y la misma cédula, *entonces* el registro termina bien y no hay 409 por duplicado. *Dado* que la persona eliminada vuelve a entrar **con Google** y el mismo correo, *entonces* se crea una **cuenta nueva con otro UUID** (no recupera la anterior, ni su perfil, ni sus servicios), el correo ya estaba libre y debe completar el registro desde cero.

**CA-10 · Fallo a medias y reintento (RF-30 a RF-35).** *Dado* que falla el paso de Auth (o cualquier otro) después de anonimizar, *entonces* la solicitud queda `fallida` con el código del paso, la persona ve un mensaje con «Reintentar», y *cuando* reintenta, *entonces* termina con el mismo resultado final sin duplicar la solicitud ni fallar por lo ya hecho; mientras tanto toda otra petición recibe `ELIMINACION_EN_CURSO`.

**CA-11 · Sin red (RF-34).** *Dado* modo avión al confirmar, *entonces* la app muestra el error, conserva la sesión y «Reintentar» funciona; con **doble toque** se crea **una sola** solicitud.

**CA-12 · Registro administrable (RF-55 a RF-58).** *Dado* una solicitud completada, *cuando* un administrador consulta `solicitudes_eliminacion`, *entonces* ve canal, estado, fechas y `didit_pendiente`, **sin datos personales**; *y cuando* un cliente o conductor consulta la tabla con su token, *entonces* no ve filas ni puede escribir.

**CA-13 · Didit (RF-80 a RF-83).** *Dado* un Didit que responde 500, *cuando* se elimina la cuenta, *entonces* la eliminación **no se bloquea**, la solicitud queda `completada` con `didit_pendiente = true` y la persona no recibe la afirmación de que sus fotos ya fueron borradas; *y cuando* Didit vuelve a responder, la tarea programada confirma y deja `didit_pendiente = false`. Un 404 cuenta como borrado.

**CA-14 · Revocación (RF-70 a RF-76).** *Dado* un cliente con identidad verificada, *cuando* revoca la autorización, *entonces* `rostro_verificado = false`, las URLs de fotos quedan en `NULL`, la cuenta pasa a `desactivada`, `POST /servicios` responde `CUENTA_DESACTIVADA`, `GET /me` sigue respondiendo, y la app muestra «Tu cuenta está desactivada» con «Reactivar» y «Eliminar mi cuenta»; *y cuando* reactiva (acepta de nuevo y verifica), vuelve a `activa`.

**CA-15 · Conductor (RF-14, RF-22).** *Dado* un conductor sin servicios en curso, con licencia, categorías, GPS y verificaciones, *cuando* elimina, *entonces* esas filas desaparecen, su fila de `conductores` queda anonimizada (cédula y licencia neutras y únicas) y los servicios que atendió conservan sus datos sin vínculo a él; con un servicio en curso, **409** `SERVICIO_EN_CURSO`.

**CA-16 · Mensajes, evidencias e historial (RF-25).** *Dado* un servicio con mensajes de ambas partes, evidencias e historial, *cuando* una de las partes elimina su cuenta, *entonces* sus mensajes quedan con texto neutro, los de la otra parte no cambian y el historial y las evidencias se conservan.

**CA-17 · Triggers (supuesto a comprobar).** *Dado* los triggers reales de la base (`clientes_proteger`, `conductores_proteger`, `servicios_proteger`, `servicios_historial`), *cuando* corre `anonimizar_cuenta` con filas temporales, *entonces* **no falla** por ellos y no crea filas nuevas en `historial_estados`.

## 3. Requisitos no funcionales

| ID | Requisito | Estado |
|---|---|---|
| RNF-01 | **Seguridad.** El id sale solo del token; la función `anonimizar_cuenta` es `SECURITY DEFINER`, con `search_path` fijo y `execute` **solo para `service_role`** (ni `anon` ni `authenticated`); el borrado **no se puede disparar** con una llamada ajena. | Falta |
| RNF-02 | **Privacidad en logs.** Los registros llevan solo identificadores (id de solicitud, código de paso), **nunca** correo, nombre, cédula, dirección, ni los ids de sesión de Didit. | Falta |
| RNF-03 | **Mensajes en español**, con `code` donde la app deba distinguirlos, usando el filtro de errores compartido; los demás errores conservan `{ statusCode, message }`. | Parcial (filtro con `code`: Ya) |
| RNF-04 | **Ningún script de prueba puede borrar una cuenta real.** `test:hu33` crea sus propias cuentas temporales, las identifica por una marca que **él mismo** escribe al crearlas, rechaza cualquier id o correo que no haya creado, no acepta un correo digitado a mano, y limpia en `finally` y con SIGINT/SIGTERM. Ningún SQL de apoyo acepta una cuenta por correo sin esa verificación. | Falta |
| RNF-05 | **Compatibilidad con Expo Go** sin llaves de pago ni módulos nativos nuevos. | Falta |
| RNF-06 | **Interfaz:** tipografía de `tema.ts`, encabezado `FondoLavado` con safe area y flecha de volver, sin texto desbordado, sin `NaN` ni `undefined`, sin mostrar el rol al cliente, todo en español; cambios mínimos en `Home`, `FondoLavado` y `perfil.tsx`. | Falta |
| RNF-07 | **Tres migraciones, en orden, cada una con su reversa**, idempotentes (`if exists`), que parten del esquema **real** (no del repo), sin cambiar políticas existentes ni claves foráneas entre tablas de `public`: (1) tablas nuevas + funciones (incluida `anonimizar_cuenta`) + concesiones, **aditiva**; (2) quitar las FK hacia `auth.users` de RF-26 **salvo** `aceptaciones_politica`; (3) quitar la FK de `aceptaciones_politica`, **sola** (depende de legal). **Cada una es puerta de aprobación; las ejecuta Sofía**; no se ejecutan desde código. | Falta |
| RNF-08 | **Límite de intentos** por IP para `DELETE /cuenta` (límite nombrado nuevo en `ThrottlerModule`). | Falta |
| RNF-09 | **Sin regresión:** no empeorar la línea base (backend lint 3 advertencias; e2e 1 fallo previo, el 429 del registro número 11; lint de la app 3 errores y 7 advertencias). | Falta |
| RNF-10 | **Sin cambios en `legal/`** y sin llaves en el repositorio. | Falta |
| RNF-11 | **RLS activo en las tablas nuevas.** `estado_cuenta`: **sin políticas** para usuarios (solo el backend con la llave de servicio). `solicitudes_eliminacion`: `select` **solo** para `es_admin()`; ningún `insert`, `update` ni `delete` con token. | Falta |

## 4. Pendientes que no son de esta HU (para el README)

- **Texto legal:** `politica-tratamiento-datos.md` (§10 y §14) habla de conservar «cuenta e identidad» **[PLAZO]** tras eliminar, lo que **contradice** la eliminación inmediata; y los textos mandan a revocar en una «sección PQRS de la app» que no existe. Decide legal; no se toca `legal/`.
- **Evidencia de aceptación** (RF-27), **conservación de pagos y facturas** (deber fiscal, HU21), **plazo de conservación de evidencias de inspección y chat**: pendientes de legal.
- **Hallazgo ajeno:** `es_admin()` es `SECURITY DEFINER` sin `SET search_path` fijo y ejecutable por `anon`; las demás sí lo fijan. Endurecimiento pendiente del equipo de base de datos.
- **Hallazgo ajeno:** `perfil.tsx` muestra «Rol de cuenta» al cliente.
- **Desfase** entre `supabase/migrations/` y la base (HU03 `vehiculos.user_id`; tablas no versionadas): conviene versionar un volcado del esquema real.
- **`cancelar_servicio(uuid)`** permite cancelar desde `solicitado`, `conductor_asignado` y `en_camino_recogida`, más amplio que el bloqueo de 2 h de la HU06; el mensaje de `SERVICIO_EN_CURSO` no promete cancelar hasta la HU29.
- **Volver a entrar con Google tras eliminar** crea una cuenta nueva (nuevo UUID); no recupera nada de la anterior. Va en el README y se prueba en `test:hu33`.
- **Borrado en Didit:** la retención y los reintentos solo corren con el backend encendido (DD-6).

## 5. Trazabilidad con el backlog

| Criterio del backlog | Requisitos |
|---|---|
| Opción «Eliminar mi cuenta» con confirmación y aviso | RF-01 a RF-05 |
| Enlace web público | RF-60 a RF-62 (entrega 3) |
| Anonimiza en lugar de borrar cuando hay historial | RF-20 a RF-28 |
| No se permite eliminar con un servicio en curso | RF-10 a RF-16, RF-36 |
| Revocar la autorización biométrica desactiva la cuenta | RF-70 a RF-76 |
| La solicitud y su resultado quedan registrados para el administrador | RF-55 a RF-57 |
| Plazo de atención (Ley 1581) | RF-58 |
| Verificación humana: el administrador audita las solicitudes | RF-57, RF-82 |

## 6. Decisiones tomadas en esta fase (Sofía, 2026-10-06)

1. **RF-76:** la revocación se bloquea con el criterio de RF-10, RF-11 y RF-12; **no** por PQRS.
2. **RF-83:** `didit_requiere_atencion` a los **7 días**, sin contar intentos.
3. **RF-03:** la palabra de confirmación es **`ELIMINAR`**.
4. **Migraciones:** tres, en orden, cada una con su reversa y como puerta de aprobación (RNF-07).
5. **Guard:** falla cerrado (RF-44). Marca de cuenta eliminada: **8 días** (JWT + 1; RF-41).
6. **PQRS abierta:** **no bloquea** ni la eliminación ni la revocación; queda intacta (RF-13).
7. **Pago pendiente:** solo como cliente (RF-12, RF-14).
8. **Bloqueo tardío:** la cuenta no queda atrapada; vuelve a su estado anterior (RF-36).
