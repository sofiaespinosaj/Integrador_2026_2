# HU33 — Eliminación de cuenta · Diagnóstico (Fase 0)

- **Estado:** Borrador para aprobación, 2026-10-06. Aún sin cambios de código ni de base.
- **Pendiente de la base real:** la consulta [sql/00-consulta-diagnostico.sql](sql/00-consulta-diagnostico.sql) (solo lectura, un JSON). Todo lo marcado **(?)** se confirma o corrige con su resultado.

## 1. Estado de la rama

| Verificación | Resultado |
|---|---|
| `origin/develop` contiene la HU28 | Sí: `1914d49` es el merge del PR #13 (`feature/HU28-politica-servicio`). |
| Trabajo previo de la HU33 en remoto | Ninguno: no hay ramas `*HU33*`; las remotas son HU01–HU06, HU28, HU31, HU32, dos `revert-*` de la HU32, `develop` y `main`. |
| Rama creada | `feature/HU33-eliminacion-cuenta`, desde `develop` @ **`1914d49`**, ya subida a `origin`. |
| Árbol de trabajo | Arrastra cambios que **ya estaban** y que no son de esta HU ni se tocaron: `.gitignore` modificado (agrega `.claude/`, `.opencode/` y `CLAUDE.md`), `.agents/` y `skills-lock.json` sin seguimiento. No entran en ningún commit mío. |
| Línea base (lint/tests) | **No medida todavía.** Uso las cifras del README de la HU28 (560 unitarias, e2e 257/258, lint con 3 advertencias; app: 335 pruebas, 3 errores y 7 advertencias). La mido en la primera tarea. |

## 2. Hallazgos del código (verificados)

| Tema | Qué hay hoy |
|---|---|
| **Identificar al usuario** | `JwtAuthGuard` (global) verifica el JWT **localmente** con las llaves públicas (`JwksTokenVerifier`) y deja `req.user = { id, email, role }`. **No consulta a Supabase ni a la base.** Orden de guards: JWT → `RolesGuard` → `PoliticasGuard` → `RequiereAceptacionGuard`. |
| **Consecuencia clave** | Al borrar el usuario en Auth, su access token **sigue siendo válido hasta que expira** (L-01 ya lo reconoce para el logout). Hace falta un chequeo propio de estado de cuenta (§4, decisión 9). |
| **Cuenta/perfil (backend)** | `AuthService` + `AuthGateway` (puerto) + `SupabaseAuthGateway` (adaptador con llave de servicio). Ya existen `deleteUser(userId)` (usado para deshacer un registro a medias), `signOut`, `getPerfil`, `updateUserProfile`. `MeController` (`GET /me`), `AuthController`. **No hay módulo de cuenta**: lo nuevo iría en un módulo `cuenta/`. |
| **Escrituras de identidad** | `DiditService` (clientes/conductores `upsert` por `user_id`, `verificaciones_rostro` `insert`) y `DiditLicenciaService` (`conductores`, `licencias_conduccion`, `licencia_categorias_autorizadas`). `updateProfile` también copia nombre/cédula/etc. a **`user_metadata` de Auth**. |
| **Unicidad de cédula** | La valida **el código** (`updateProfile`: busca la cédula en `clientes` y `conductores` con otro `user_id` → 409). Si además hay índice único en la base **(?)**. Por eso anonimizar la cédula la libera. |
| **Estados de servicio** | Vistos en código: `solicitado`, `conductor_asignado`, `en_camino_recogida`, `en_lavadero`, `servicio_finalizado`, `cancelado` (HU06 define activo = todo menos los dos últimos). **«Vencida» no es un estado**: es `solicitado` con la hora pasada. La lista real sale del `CHECK` **(?)**. |
| **Cancelar** | Solo desde `solicitado` y con ≥ 2 h de margen; una solicitud vencida sí se puede cancelar (RF-47). Ojo: un `solicitado` con recogida en menos de 2 h **no se puede cancelar ni eliminar** hasta que pase la hora. |
| **Autorización biométrica** | Es **una fila de `aceptaciones_politica` con `tipo = 'biometria'`**, de solo inserción (la evidencia no se puede modificar ni borrar por RLS). **No existe «revocar»** ni el concepto de cuenta desactivada. Los textos legales dicen que se revoca en «la sección PQRS de la app», que **no existe**. |
| **Borrado a los 30 días (HU32)** | Existe: `RetencionScheduler` + `RetencionBiometricosService` (`@nestjs/schedule`, dentro del backend, **no** pg_cron). Pone `foto_path=''` en `verificaciones_rostro`, `foto_cedula_url`/`reconocimiento_facial_url` en `null`, borra `identidad/<userId>/*` y llama a `DiditApiClient.deleteSession`. **Reutilizable casi tal cual.** |
| **Storage** | Único bucket conocido por código: `identidad`, ruta `identidad/<userId>/<archivo>` (la retención lista solo el primer nivel). **No encontré en backend ni en app ninguna subida a Storage**: las URLs de fotos que se guardan en `clientes`/`conductores` parecen ser de **Didit** (`didit.me/...`), no de Storage. Qué hay realmente en el bucket lo dice la consulta **(?)**. |
| **Menú/ajustes en la app** | No hay ajustes. La pantalla `(app)/perfil.tsx` (modo «perfil completado») cierra con el botón «Cerrar sesión» (`secundario`); es el lugar natural. En el «modo 2» (perfil incompleto) también hay «Cerrar sesión»: una cuenta recién creada también debe poder eliminarse. |
| **Cerrar sesión hoy** | `AuthContext.logout`: `authApi.logout().catch(() => {})` (revoca el refresh token en el servidor) y `cerrarLocal` (borra tokens y vuelve a `sinSesion`). Sirve tal cual como último paso tras eliminar. |
| **Errores con `code`** | `common/http-exception.filter.ts` ya deja pasar un `code` opcional (HU28; códigos en `legal/domain/codigos.ts`). Se reutiliza. |
| **Límites de intentos** | `ThrottlerModule` con límites por IP nombrados (`login` 5/15 min, `registro`, `didit_session`); aplican solo donde se pone `ThrottlerGuard`. Se agrega uno nuevo. |
| **Sitio público de legal** | `vercel.json` publica `legal/site/dist` (estático). **`legal/` no se toca**, así que el enlace web no puede vivir ahí. |
| **Correo** | El repo **no envía correo** y no hay proveedor propio. Supabase usa por defecto su SMTP incorporado, que según su documentación solo entrega a miembros del equipo del proyecto y con un tope muy bajo **(?: verificar en Authentication → Emails → SMTP)**. Un flujo web «por código al correo» exigiría SMTP propio (costo/configuración). |
| **Algo ajeno a tocar** | `perfil.tsx` muestra «Rol de cuenta» al cliente (líneas 474 y 957), contra la regla de no mostrar el rol. **No lo toco**; lo dejo anotado. |

## 3. Inventario de datos personales

Hipótesis de lo que existe, desde el código y las migraciones del repo (`clientes`, `conductores`, `servicios` y `verificaciones_rostro` no se crean en `supabase/migrations/`, así que sus columnas exactas y claves foráneas salen de la consulta **(?)**).

| Dato | Dónde vive | Tratamiento | Razón |
|---|---|---|---|
| Correo | Auth (`auth.users`, identidades Google), `clientes.correo` | **Eliminar** (usuario en Auth) / **anonimizar** columna | Pide el backlog; libera el correo para registrarse de nuevo. |
| Nombre, apellido, cédula | `clientes`/`conductores`; `user_metadata` de Auth | **Anonimizar** columnas (valor neutro único si hay `NOT NULL`/único) / **eliminar** con el usuario de Auth | Backlog. La cédula debe quedar libre. |
| Teléfono | **(?)** columna en `clientes`/`conductores` si existe | **Anonimizar** | Backlog lo nombra; no lo vi en el código. |
| Fecha y lugar de nacimiento/expedición, tipo de sangre, sexo | `clientes`/`conductores` | **Anonimizar** (`NULL`) | Datos personales (el tipo de sangre y el sexo, además, sensibles). |
| Fotos de cédula y rostro (URLs) | `clientes`/`conductores.foto_cedula_url`, `reconocimiento_facial_url` | **Eliminar** (`NULL`) | Biométricos; backlog. |
| Archivos en Storage | `identidad/<userId>/*` **(?)** | **Eliminar** | Biométricos; backlog. |
| Verificación facial | `verificaciones_rostro` (`foto_path`, `didit_session_id`, `coincidencia`, `resultado`, `user_id`) | **Eliminar filas** (solo son de la persona) | Sin historial que conservar; el resultado ya consta en el perfil que se anonimiza. |
| Sesión y copias en **Didit** | Didit (tercero) | **Pedir su borrado, sin bloquear** (el código ya existe) o solo documentar | Ver pregunta 6. |
| Rostro verificado | `rostro_verificado`, `rostro_verificado_at` | **Anonimizar** (`false`/`NULL`) | Deja de describir a una persona. |
| Licencia (conductor) | `conductores.licencia_conduccion`, `vencimiento_licencia`, `foto_licencia_url`, `estado_verificacion`; `licencias_conduccion` (`numero_licencia` único) y `licencia_categorias_autorizadas` | **Eliminar** `licencias_conduccion` (y categorías, en cascada) / **anonimizar** columnas | Libera el número único. HU27 (antecedentes) aún no existe. |
| Vehículos | `vehiculos`: placa (única), propietario, cédula del propietario, VIN, chasis, motor, licencia de tránsito, SOAT/RTM | **Eliminar** si no tiene servicios; **si tiene servicios, anonimizar** (placa a un valor neutro único, borrar propietario/cédula/VIN/chasis/motor/licencia) y conservar marca, línea, modelo, color y clase | `servicios.vehiculo_id` es `NO ACTION`: no se puede borrar un vehículo con historial. La placa identifica al dueño vía RUNT. |
| Dirección de recogida y entrega, coordenadas, indicaciones de acceso | `servicios` | **Anonimizar**: dirección a un texto neutro, coordenadas a un valor neutro, indicaciones `NULL` | Son datos personales; el servicio se conserva (backlog). Valores neutros si hay `NOT NULL`. |
| Quién canceló / actor | `servicios.cancelado_por` y posible historial de estados **(?)** | **Anonimizar** | Es el `user_id` de la persona. |
| Precio, tipo de lavado, estado, fechas | `servicios` | **Conservar** | Sin datos personales; es el historial y la base de pagos. |
| Pagos | **No existe tabla de pagos** (HU21 pendiente) **(?)** | **Conservar** cuando existan, sin vínculo a persona | El diseño no debe poner datos personales en ellos. |
| Evidencia de aceptación de políticas | `aceptaciones_politica` (`user_id` **`ON DELETE CASCADE`**, tipo, versión, `aceptado_at`) | **Decisión de legal** (pregunta 7) | Sin intervenir, se **borra** con el usuario. |
| Estado de la solicitud de eliminación | Tabla nueva | **Conservar** sin datos personales | Lo exige el backlog para el administrador. |
| Registros del servidor | Logs de NestJS | Solo identificadores (ya es la práctica; lo verifico en la revisión final) | Privacidad. |
| Vínculos `user_id` hacia `auth.users` | `clientes`, `conductores`, `vehiculos`, `aceptaciones_politica`, `verificaciones_rostro`… | **Hallazgo crítico (?)**: `vehiculos.user_id` es `ON DELETE CASCADE` hacia Auth (migración HU03). Si `clientes.user_id` también lo es, borrar el usuario de Auth **intenta borrar** `clientes`/`vehiculos` en cascada, y eso **falla** si tienen servicios (`NO ACTION`). | Requiere una migración que quite o cambie esas claves **antes** de poder borrar el usuario de Auth. |

## 4. Decisiones propuestas (sección 4 del prompt): confirmo o cuestiono

| # | Decisión | Veredicto y recomendación |
|---|---|---|
| 1 | Borrado en backend, id del token | **De acuerdo.** `DELETE /cuenta` sin cuerpo con ids; el id sale de `req.user`. Solo `@Roles('cliente','conductor')`. |
| 2 | Anonimizar, no borrar filas con historial | **De acuerdo**, con una precisión: la parte de base de datos se hace en **una función SQL transaccional** (`SECURITY DEFINER`, solo `service_role`), no con varias llamadas sueltas. Inventario en §3. |
| 3 | Bloqueo con servicios en curso | **De acuerdo con tu inclinación.** Dos códigos: `SERVICIO_EN_CURSO` (cualquier estado distinto de `solicitado`, `servicio_finalizado` y `cancelado`: hay conductor o el servicio avanza) y `SERVICIOS_SOLICITADOS` (hay `solicitado`/vencidos: cancélalos antes). Para el conductor, cualquier servicio asignado no finalizado. La función SQL **vuelve a comprobarlo con bloqueo de filas** (si asignan un conductor entre el chequeo y el borrado, se aborta). Nota: un `solicitado` a menos de 2 h de la recogida queda atrapado hasta que pase la hora; lo aviso en el mensaje. |
| 4 | Revocar biometría desactiva la cuenta | **Cuestiono el alcance.** Hoy no existe nada que revocar. Propuesta: una **máquina de estado de cuenta** compartida con la eliminación: `activa` → `desactivada` (biometría revocada) → `activa` (reactiva aceptando de nuevo la autorización y verificando identidad) o → `eliminada`. «Desactivada» = **puede iniciar sesión, pero el backend rechaza todo salvo** `/me`, `/cuenta/*`, `/legal` y `/aceptaciones` con 403 `CUENTA_DESACTIVADA`; así la persona ve una pantalla «Tu cuenta está desactivada: reactívala o elimínala» y no hay que usar `ban` de Auth. Revocar **no es paso previo** a eliminar: son acciones distintas. Al revocar se borran ya los biométricos (fotos, sesión Didit, `rostro_verificado=false`). |
| 5 | Tabla `solicitudes_eliminacion` | **De acuerdo.** Una sola tabla para eliminación y revocación (columna `tipo`), con `canal` (`app`/`web`), `estado` (`en_proceso`, `completada`, `fallida`, `rechazada`), `motivo_rechazo` (código), `solicitada_at`, `atendida_at`, `paso_fallido`. **Sin correo, nombre ni cédula**; el id de usuario solo mientras está en proceso (se anula al completar). RLS: lectura solo `admin`; escribe solo el backend. Plazo: ver pregunta 3. |
| 6 | Enlace web público | **De acuerdo en que es lo más delicado**; ver §5, pregunta 4. Recomiendo **entrega posterior**. |
| 7 | Evidencia de aceptación | **Decisión de legal** (pregunta 7). No cambio nada sin tu aprobación. |
| 8 | Orden, reintentos, idempotencia | Propuesta (se detalla en `design.md`): (1) validar y bloquear; (2) registrar la solicitud `en_proceso` y marcar la cuenta `eliminando` (**desde aquí el backend rechaza todo salvo reintentar**); (3) borrar Storage y pedir borrado a Didit (idempotente: borrar lo inexistente no falla); (4) función SQL transaccional que anonimiza y desvincula; (5) **borrar el usuario de Auth al final**; (6) cerrar la solicitud como `completada`. Un fallo deja la cuenta en `eliminando` (ni datos sin acceso ni acceso sin datos útiles) y la persona puede **reintentar**; cada paso se puede repetir. |
| 9 | Tokens ya emitidos | El JWT se valida sin consultar nada, así que hace falta una **consulta de estado de cuenta por petición** en un guard nuevo (después de `JwtAuthGuard`): tabla pequeña `estado_cuenta(user_id pk, estado, desde)`. Para una cuenta eliminada se deja una **marca mínima** (solo el UUID y la fecha, sin datos personales) que se purga pasadas 24 h (más que la vida del token). Sin caché al principio (una lectura por clave primaria). Cubre otros dispositivos. **(?)** Hay que confirmar en Supabase la duración del JWT (por defecto 1 h). |
| 10 | Volver a registrarse | Se libera: correo (usuario de Auth borrado), cédula (columna anonimizada en `clientes`/`conductores`; la validación es de código **(?)** más posible índice único), número de licencia (fila borrada). **Se mantiene ocupada la placa**, salvo que se anonimice como en §3: lo dejo así para que otra persona pueda registrar ese vehículo. |
| 11 | Alcance por rol | **De acuerdo.** Admin: 403 con mensaje propio y sin botón. Conductor: inventario de §3 (licencia incluida). |
| 12 | Corte por entregas | Ver §6. |

## 5. Preguntas abiertas (con mi recomendación)

1. **Anonimizar la fila de `clientes`/`conductores` o dejarla sin vínculo.** Para conservar `servicios.cliente_id` la fila debe seguir existiendo. Recomiendo **conservarla anonimizada** y **quitar la clave foránea hacia `auth.users`** (la columna `user_id` queda como UUID huérfano o `NULL`; si queda UUID, lo trato como seudónimo y lo documento). Necesita migración.
2. **Teléfono.** El backlog lo nombra y no lo vi en el código. ¿Existe en la base? Lo dirá la consulta.
3. **Plazo y si es inmediata.** El texto legal (`politica-tratamiento-datos.md`, §10 y §14) habla de conservar «cuenta e identidad» **[PLAZO] después de eliminarla** para atender reclamaciones, y los reclamos de la Ley 1581 (art. 15) se atienden en **15 días hábiles** (+8). **Recomiendo eliminación inmediata** desde la app (la persona ya se autenticó), con el registro anonimizado de la solicitud como evidencia, y **15 días hábiles como plazo máximo** solo para solicitudes que queden `fallida` y requieran revisión del administrador. **Pendiente de confirmar con Credilondon y legal**, y **hay una tensión que reporto, no resuelvo:** conservar identidad un tiempo después de eliminar contradice el borrado inmediato. No toco `legal/`.
4. **Enlace web: dónde vive y cómo se prueba la titularidad.** Recomiendo: **página HTML pública servida por el propio backend** (`GET /eliminar-cuenta`, en español, sin la app), que pide **correo y contraseña** y llama a un endpoint que reutiliza el mismo inicio de sesión: la prueba de titularidad es **conocer la contraseña**, sin enviar correos, el error es siempre «Correo o contraseña incorrectos» (no revela si existe) y se limita por IP con un `Throttler` nuevo. **Huecos:** (a) cuentas creadas **solo con Google** no tienen contraseña; para ellas habría que usar Google OAuth en el navegador (más configuración) o, mientras tanto, solo la app; (b) la URL pública requiere que el **backend esté desplegado** (hoy corre en Docker local; despliegue por decidir). La alternativa de código por correo exige SMTP propio. **¿Aceptas contraseña ahora y Google después?**
5. **Dónde se llega en la app.** Recomiendo una sección «Eliminar mi cuenta» al final de `perfil.tsx`, **como pantalla nueva** (`/cuenta/eliminar`) con el aviso, qué se borra y qué se conserva, y una confirmación fuerte (escribir la palabra `ELIMINAR`). Con el mínimo cambio en `perfil.tsx` (un botón).
6. **Didit (tercero).** El prompt dice que el borrado en terceros solo se documenta. Pero `DiditApiClient.deleteSession` ya existe y la retención de 30 días lo usa. Recomiendo **reutilizarlo en modo «lo mejor posible»**: si Didit falla, no se bloquea la eliminación; se anota `didit_pendiente` en la solicitud para el administrador y la retención diaria reintenta. ¿Lo incluyo o lo dejo solo documentado?
7. **Evidencia de aceptación (`aceptaciones_politica`, `CASCADE`).** Opciones: **A)** dejar que se borre con el usuario (simple; se pierde la prueba de que se aceptó la política de servicio de servicios que sí se conservan). **B)** quitar la clave foránea hacia Auth y conservar las filas con su UUID huérfano durante el plazo legal. **Recomiendo B**, pendiente de legal/Credilondon, y que sea una decisión suya; no cambio nada sin tu aprobación.
8. **Eliminar con el perfil incompleto o sin rol.** Recomiendo permitirlo (hay usuario en Auth y aceptaciones aunque no haya perfil). El caso sin rol (`role === null`) queda con el 403 «Completa tu registro»: habría que permitir la eliminación con `@AllowWithoutRole`. ¿De acuerdo?
9. **Servicios `solicitado` sin conductor:** ¿exigir cancelarlos (tu inclinación y mi recomendación) o cancelarlos automáticamente dentro de la eliminación? Cancelar automático evita el atasco de las 2 horas pero **cancela algo que la persona no pidió explícitamente**.
10. **Línea base.** Medir lint y pruebas en la primera tarea, antes de tocar nada. ¿Bien?

## 6. Corte por entregas (recomendación)

| Entrega | Contenido | Depende de |
|---|---|---|
| **1 (recomendada para empezar)** | Eliminación desde la app, función SQL de anonimización, `solicitudes_eliminacion`, estado de cuenta y guard (tokens previos), bloqueo por servicios, `test:hu33`. | Migración aprobada y ejecutada por ti. |
| **2** | Revocar autorización biométrica → cuenta **desactivada** y reactivación. Reutiliza el estado de cuenta de la entrega 1. | Entrega 1 y respuesta a la pregunta 4 de §4. |
| **3** | Enlace web público (contraseña). Google OAuth, después. | Dónde se despliega el backend (pregunta 4) y la URL final para Google Play. |

**Recomiendo** hacer 1 y 2 en esta rama (comparten el estado de cuenta) y dejar la 3 como segunda parte, cuando se decida el despliegue; Google Play exige el enlace web, así que la HU **no queda cerrada** hasta la entrega 3. Tú decides.

## 7. Qué necesito de ti

1. Ejecutar [sql/00-consulta-diagnostico.sql](sql/00-consulta-diagnostico.sql) en el SQL Editor y pegarme la única celda del resultado.
2. 👤 En Supabase (Authentication → Emails → SMTP, y Settings → JWT): decirme si hay SMTP propio y cuánto dura el JWT.
3. Responder las preguntas de §5 (las que marques «como recomiendas» las doy por aprobadas).
4. Aprobar este diagnóstico para pasar a `requirements.md`.
