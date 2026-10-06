# HU33 — Eliminación de cuenta · Diagnóstico (Fase 0)

- **Estado:** Borrador v2 para aprobación, 2026-10-06. Sin cambios de código ni de base.
- **Fuentes:** el código del repo y el **resumen** que Sofía hizo del resultado de [sql/00-consulta-diagnostico.sql](sql/00-consulta-diagnostico.sql). **No tengo el JSON completo en mi contexto**: todo lo que cito de la base viene de ese resumen. Las columnas exactas de tablas que el repo no define quedan marcadas **(?)** y se confirman con el JSON o con la segunda consulta [sql/01-consulta-funciones-y-enums.sql](sql/01-consulta-funciones-y-enums.sql).
- **Pendiente:** el resultado de la segunda consulta (triggers, funciones, enums) antes de escribir `requirements.md`.

## 1. Estado de la rama

| Verificación | Resultado |
|---|---|
| `origin/develop` contiene la HU28 | Sí: `1914d49` es el merge del PR #13. |
| Trabajo previo de la HU33 en remoto | Ninguno. |
| Rama | `feature/HU33-eliminacion-cuenta`, desde `develop` @ **`1914d49`**, subida a `origin`. |
| Árbol de trabajo | Arrastra cambios previos que no son de esta HU y no entran en mis commits: `.gitignore` modificado, `.agents/` y `skills-lock.json`. |
| Línea base (lint/pruebas) | **No medida aún** (se mide en la primera tarea). Referencia: README de la HU28 (560 unitarias; e2e 257/258; lint con 3 advertencias; app: 335 pruebas, 3 errores y 7 advertencias). |

## 2. Hallazgos del código

| Tema | Qué hay hoy |
|---|---|
| **Identificar al usuario** | `JwtAuthGuard` (global) valida el JWT **localmente** con JWKS y deja `req.user = { id, email, role }`; no consulta a Supabase ni a la base. Orden: JWT → `RolesGuard` → `PoliticasGuard` → `RequiereAceptacionGuard`. |
| **Consecuencia** | Tras borrar el usuario en Auth, su access token **sigue valiendo hasta que expira**. Hace falta un chequeo propio de estado de cuenta (§5, decisión 9). |
| **Cuenta/perfil** | `AuthService` + `AuthGateway` (puerto) + `SupabaseAuthGateway` (llave de servicio). Ya existen `deleteUser` (para deshacer un registro a medias), `signOut`, `getPerfil`, `updateUserProfile`. **No hay módulo de cuenta**: lo nuevo iría en `cuenta/`. |
| **Escrituras de identidad** | `DiditService` (clientes/conductores `upsert`, `verificaciones_rostro` `insert`), `DiditLicenciaService` (`conductores`, `licencias_conduccion`, `licencia_categorias_autorizadas`). `updateProfile` copia nombre/cédula a `user_metadata` de Auth. |
| **Unicidad de cédula** | La valida el código (`updateProfile` → 409) **y** hay índices únicos en la base (§3.3). |
| **Estados de servicio** | Enum `estado_servicio` con **12 valores** (segunda consulta): `solicitado`, `conductor_asignado`, `en_camino_recogida`, `inspeccion_inicial`, `en_camino_lavadero`, `en_lavadero`, `lavado_en_proceso`, `lavado_terminado`, `en_camino_regreso`, `vehiculo_entregado`, `servicio_finalizado`, `cancelado`. **Terminales: `servicio_finalizado` y `cancelado`.** «Vencida» no es estado: es `solicitado` con la hora pasada. |
| **Otros enums** | `estado_pago`, `estado_pqrs` (`abierto`, `en_proceso`, `resuelto`, `cerrado`) y `estado_verificacion`. `pagos.estado = 'pendiente'` es el valor que importa aquí. |
| **Cancelar (app, HU06)** | Solo desde `solicitado` y con ≥ 2 h de margen; la solicitud vencida sí se cancela (RF-47). Un `solicitado` a menos de 2 h de la recogida **no se puede cancelar ni eliminar** hasta que pase la hora. |
| **Cancelar (RPC `cancelar_servicio(uuid)`)** | `SECURITY DEFINER`, ejecutable por `authenticated`; exige `es_cliente_de(servicio) or es_admin()` con `auth.uid()`. Con la llave de servicio fallaría con «No autorizado», así que **esta HU no cancela en nombre de la persona**. La RPC permite cancelar desde `solicitado`, `conductor_asignado` y `en_camino_recogida`, **más amplio que el bloqueo de 2 h de la HU06**. El mensaje de `SERVICIO_EN_CURSO` **no debe prometer** que un servicio con conductor se pueda cancelar hasta que exista la HU29. |
| **Autorización biométrica** | Es **una fila de `aceptaciones_politica` con `tipo='biometria'`**, de solo inserción. No existe «revocar» ni «cuenta desactivada». Los textos legales mandan a revocar en una «sección PQRS de la app» **que no existe**; sí existe la tabla `pqrs` (§3.2). |
| **Borrado a los 30 días (HU32)** | `RetencionScheduler` (`@nestjs/schedule`, al arrancar y a las 3 a. m. Bogotá; el backend corre en un computador que no siempre está encendido, DD-6) → `RetencionBiometricosService`. Lee `verificaciones_rostro` vencidas, borra fotos propias y llama `DiditApiClient.deleteSession` (**404 cuenta como borrado**; otro error se lanza). Reintenta porque deja `fotos_eliminadas_at` en `null` mientras falle. **Si se borran las filas de `verificaciones_rostro`, este reintento se pierde** (clave para §6). |
| **Menú/ajustes** | No hay ajustes; `(app)/perfil.tsx` cierra con «Cerrar sesión», en el modo «perfil completo» y en el de «perfil incompleto». Lugar natural del botón. |
| **Cerrar sesión hoy** | `AuthContext.logout`: `authApi.logout().catch(() => {})` + `cerrarLocal` (borra tokens, `sinSesion`). Sirve como último paso tras eliminar. |
| **Errores con `code`** | `common/http-exception.filter.ts` ya deja pasar `code` opcional (HU28). |
| **Límites de intentos** | `ThrottlerModule` con límites nombrados por IP (`login`, `registro`, `didit_session`); se agrega uno. |
| **Sitio público de legal** | `vercel.json` publica `legal/site/dist`; **`legal/` no se toca**, así que el enlace web no vive ahí. |
| **Correo** | El repo no envía correo. Supabase usa su SMTP incorporado, muy limitado **(?: verificar en Authentication → Emails)**. |
| **Ajeno a esta HU** | `perfil.tsx` muestra «Rol de cuenta» al cliente (líneas 474 y 957), contra la regla. No lo toco. |

## 3. Hallazgos de la base real (la base manda sobre el repo)

### 3.1 Desfase entre `supabase/migrations/` y la base

| Dónde | Qué dice el repo | Qué hay en la base | Evidencia |
|---|---|---|---|
| `20261003000000_hu03_vehiculos.sql` (líneas 7, 26, 100, 138-154) | `vehiculos.user_id uuid not null references auth.users on delete cascade`, índice `vehiculos_user_id_idx` y **cuatro políticas RLS** `using (user_id = auth.uid())` | **`vehiculos` no tiene `user_id`**; tiene `cliente_id → clientes` (CASCADE) | El código (`supabase-vehiculos.repositorio.ts`) y `probar-rls-hu05.mjs` usan solo `cliente_id`; la migración HU05 (`cliente_ve_sus_vehiculos`) usa `cliente_id = mi_cliente_id()`. La migración HU03 del repo **quedó obsoleta**: alguien la reemplazó en la base sin dejar archivo. |
| `clientes`, `conductores`, `servicios`, `verificaciones_rostro`, `aceptaciones_politica`, `pagos`, `mensajes`, `pqrs`, `inspecciones`, `inspeccion_fotos`, `evidencias_lavado`, `historial_estados`, `ubicaciones_conductor`, `verificaciones_conductor`, `es_usuario_app()`, `es_admin()`, `mi_cliente_id()`, `cancelar_servicio()`, los triggers `*_proteger` y `servicios_historial` | **No están en ninguna migración del repo** (solo `infra/migrations/20260927_...` agrega columnas a `clientes`/`conductores`) | Existen | El esquema base se creó fuera del repo. |

**Consecuencia para esta HU:** no puedo basar la migración en los archivos del repo; la base manda. La migración de la HU33 debe escribirse **idempotente** (`drop constraint if exists`, comprobar columnas) y con un encabezado que diga que parte de un esquema no versionado. **Sugerencia aparte (no la hago):** versionar un volcado del esquema real.

### 3.2 Claves foráneas hacia `auth.users` (lista completa) y qué hago con cada una

Regla general: **solo toco FK hacia `auth.users`. No toco las FK entre tablas de `public`** (`servicios→clientes`, `servicios→vehiculos`, `vehiculos→clientes`…): PostgREST las usa en los joins de la app.

| FK (tabla.columna → `auth.users`) | Regla hoy | ¿Bloquea borrar el usuario? | Tratamiento propuesto |
|---|---|---|---|
| `clientes.user_id` | CASCADE | **Borraría la fila** (y `servicios.cliente_id` es NO ACTION → el borrado de Auth fallaría) | **Quitar la FK**; la columna queda como UUID huérfano (índice único se conserva) y la fila se anonimiza |
| `conductores.user_id` | CASCADE | Igual | **Quitar la FK**; igual que clientes |
| `aceptaciones_politica.user_id` | CASCADE | Borraría la evidencia | **Quitar la FK** y conservar (opción B de la pregunta 7), **pendiente de legal**. Si legal elige A, se deja la FK y se borra con el usuario |
| `servicios.cancelado_por` | NO ACTION | **Sí** | **Quitar la FK**; UUID huérfano (es el actor; queda como seudónimo). Si la columna admite `NULL`, podría ponerse `NULL`: lo decide la pregunta 2 |
| `historial_estados.cambiado_por` | NO ACTION | **Sí** | **Quitar la FK**; UUID huérfano (el historial se conserva) |
| `mensajes.remitente_id` (NOT NULL) | NO ACTION | **Sí** | **Quitar la FK**; UUID huérfano (no admite `NULL`) |
| `pqrs.usuario_id` (NOT NULL) | NO ACTION | **Sí** | **Quitar la FK**; UUID huérfano |
| `evidencias_lavado.subido_por` | NO ACTION | **Sí** | **Quitar la FK**; UUID huérfano |
| `verificaciones_conductor.revisado_por` | NO ACTION | Solo si se borra un **administrador** | **Dejar la FK** (el admin no se elimina en esta HU) |
| `verificaciones_rostro.revisado_por` | NO ACTION | Solo si se borra un administrador | **Dejar la FK** |
| `verificaciones_rostro.user_id` y otras CASCADE que no estaban en mi lista | **(?)** | Confirmar con el JSON completo | Se borran las filas de la persona de todos modos (§4) |

**Mi razonamiento sobre el «UUID huérfano»:** tras borrar el usuario de Auth, ese UUID ya no identifica a nadie por sí solo; funciona como seudónimo que mantiene la coherencia del historial (quién escribió qué, sin saber quién es). Es una decisión con matiz legal (¿seudonimizado o anonimizado?) y la dejo señalada para legal/Credilondon. La alternativa es cambiar el UUID por uno aleatorio en **todas** esas tablas dentro de la misma transacción: rompe el vínculo con la evidencia de aceptación y cuesta más. **Recomiendo huérfano.**

Las FK que se quitan se reemplazan por **ninguna** (no `SET NULL`): `SET NULL` fallaría en las columnas `NOT NULL` y borraría el vínculo del historial.

### 3.3 Índices únicos reales (qué libera la anonimización)

`clientes.cedula`, `clientes.correo`, `clientes.user_id`; `conductores.cedula`, `conductores.licencia_conduccion`, `conductores.user_id`; `licencias_conduccion upper(numero_licencia)`; `vehiculos upper(placa)`.

**Regla:** la anonimización escribe valores **neutros y únicos**, nunca una constante: p. ej. `'ELIMINADA-' || <8 primeros caracteres de md5 de la id de la fila>` (la id interna de la fila, no el UUID de Auth), respetando longitudes de columna **(?)** y los `NOT NULL` (`cedula`, `correo`, `nombre`, `apellido`, `licencia_conduccion`, `direccion_recogida`/`entrega`, `latitud`/`longitud`). Para `correo` un valor con forma de correo no entregable (`eliminada-xxxxxxxx@invalido`) por si hay un `CHECK`. Coordenadas neutras: `0, 0` si no hay `CHECK` de rango **(?)**.

### 3.4 Triggers que pueden bloquear a la función de anonimización

| Trigger | Qué impide | Riesgo |
|---|---|---|
| `clientes_proteger`, `conductores_proteger` (`proteger_campos_perfil`) | Cambiar `rostro_verificado`, `rostro_verificado_at` y `user_id` **a usuarios de la app** | **No bloquean.** `es_usuario_app()` es `select current_user in ('authenticated','anon')`: con la llave de servicio (`service_role`) o dentro de una función `SECURITY DEFINER` (corre como su dueño) da falso. Además **no se toca `user_id`** (solo se quita la FK). |
| `servicios_proteger` | Cambiar `cliente_id`, `vehiculo_id`, `precio`, etc. | **No bloquea**, por el mismo motivo; y la anonimización no toca esas columnas. |
| `servicios_historial` | Inserta en `historial_estados` con `cambiado_por = auth.uid()` al cambiar `estado` | Solo se dispara si cambia `estado`; la anonimización **no lo cambia**. |

**Estado: supuesto a comprobar, no certeza.** La conclusión sale de leer las definiciones, no de ejecutarlas. `test:hu33` debe **demostrar** que `anonimizar_cuenta` no falla por estos triggers, con los triggers reales de la base y filas temporales (cliente, conductor, servicio, historial). Si fallara, se corrige la función, no se desactiva ningún trigger.

### 3.5 Storage y Didit

- El bucket `identidad` tiene **0 objetos**. Las fotos de cédula, rostro y licencia **viven solo en Didit**; la base guarda URLs. No recibí el listado de otros buckets: **(?)** si existe alguno con `foto_perfil_url`/evidencias.
- **Consecuencia:** el borrado en Didit es **el único borrado real de los biométricos**. Reabre la pregunta 6 (ver §6).

### 3.6 Auth y datos de prueba

- **15 identidades de Google y 7 de correo; 22 identidades frente a 5 clientes.** Muchas cuentas no tienen perfil: **eliminar con perfil incompleto o sin rol es un caso frecuente**, con pruebas propias.
- Servicios en la base de pruebas: **3 `solicitado` y 7 `cancelado`**; no existe ningún estado posterior. Las tablas de conductor, chat, evidencias, inspecciones y pagos están vacías hoy: **el diseño y `test:hu33` deben sembrar filas temporales** en cada una.

## 4. Inventario de datos personales

«Persona» = quien elimina la cuenta. «Otra parte» = el cliente o conductor del mismo servicio, cuyos derechos también protegemos.

| Dato | Dónde vive | De quién | Tratamiento | Razón |
|---|---|---|---|---|
| Usuario, correo, identidades (Google/correo), `user_metadata` | Auth | Persona | **Eliminar** (`deleteUser`) | Backlog; libera correo. |
| Correo | `clientes.correo` (único) | Persona | **Anonimizar** (neutro único) | Backlog; libera el índice. |
| Nombre, apellido, cédula | `clientes`, `conductores` (cédula única) | Persona | **Anonimizar** (neutro único si `NOT NULL`) | Backlog; libera la cédula. |
| Teléfono | `clientes.telefono` (`conductores` no tiene) | Persona | **Anonimizar** (`NULL`) | Backlog; confirmado por Sofía. |
| Nacimiento, expedición, tipo de sangre, sexo | `clientes`, `conductores` | Persona | **Anonimizar** (`NULL`) | Sensibles. |
| `foto_perfil_url` | `clientes`, `conductores` | Persona | **Eliminar** (`NULL`) | Imagen de la persona. |
| `foto_cedula_url`, `reconocimiento_facial_url`, `rostro_verificado`, `rostro_verificado_at` | `clientes`, `conductores` | Persona | **Eliminar** URLs; `rostro_verificado=false`, `…_at=NULL` | Biométricos; el trigger `*_proteger` debe permitirlo (§3.4). |
| Verificación facial (`foto_path`, `didit_session_id`, `coincidencia`, `resultado`) | `verificaciones_rostro` | Persona | **Eliminar filas**, **guardando antes los `didit_session_id` pendientes en la solicitud** (§6) | Sin historial que conservar. |
| Licencia: número, vencimiento, `foto_licencia_url`, `licencia_conduccion` | `conductores`; `licencias_conduccion` (`foto_frontal_url`, `foto_reverso_url`, `didit_session_id`, `numero_licencia` único) y `licencia_categorias_autorizadas` | Persona | **Eliminar** `licencias_conduccion` (categorías en cascada); **anonimizar** columnas de `conductores`; sesiones Didit a §6 | Libera el número único. |
| Verificaciones del conductor | `verificaciones_conductor` (`detalle` jsonb, `evidencia_url`, `revisado_por`) | Persona | **Eliminar filas** (la FK de `revisado_por` se deja) | Antecedentes/validaciones propias (HU27). |
| **Vehículos** | `vehiculos` (placa única, propietario, cédula del propietario, VIN, chasis, motor, licencia de tránsito, SOAT/RTM) | Persona | **Sin servicios: eliminar.** **Con servicios: anonimizar** (placa neutra única; borrar propietario, cédula, VIN, chasis, motor, licencia; conservar marca, línea, modelo, color, clase) | `servicios.vehiculo_id` es NO ACTION; la placa identifica al dueño. |
| Dirección, coordenadas, indicaciones de acceso (recogida y entrega) | `servicios` | Persona (cliente) | **Anonimizar**: texto neutro, coordenadas neutras, indicaciones `NULL` | Datos personales; el servicio se conserva (backlog). |
| `servicios.cancelado_por` | `servicios` | Persona | UUID huérfano (§3.2) | Seudónimo. |
| Precio, tipo de lavado, estado, fechas | `servicios` | — | **Conservar** | Sin datos personales; historial y base de pagos. |
| **Mensajes** (contenido libre, `remitente_id`) | `mensajes` | **Ambas partes** | Mensajes **escritos por la persona**: reemplazar el contenido por un texto neutro («Mensaje eliminado»), FK fuera. Los de la **otra parte** se conservan | El contenido libre puede traer nombre, teléfono, dirección. La conversación sigue siendo evidencia del servicio de la otra parte. **Límite:** la otra parte pudo citar datos de la persona; no es corregible. |
| **PQRS** (`asunto`, `descripcion`, `respuesta`, `usuario_id` NOT NULL) | `pqrs` | Persona | **Abierta** (`abierto`, `en_proceso`): **no bloquea** la eliminación; la fila queda **intacta** (con `usuario_id` huérfano) y la pantalla avisa que no podrá responderse. **Cerrada** (`resuelto`, `cerrado`): se conserva la fila como constancia y **se neutraliza el texto libre** | Decisión final de Sofía (corrige la versión anterior de este diagnóstico, que bloqueaba). |
| **Inspecciones** (`observaciones_conductor`, `correcciones_cliente`, `reporte_ia`) | `inspecciones` | **Ambas** | Borrar **solo el texto libre escrito por la persona** (la columna según su rol); conservar `reporte_ia` | Evidencia del estado del vehículo, también de la otra parte; plazo de conservación: legal. |
| **Fotos de inspección** | `inspeccion_fotos` (+ archivo) | **Ambas** | **Conservar** (muestran el vehículo, no a la persona), pendiente de legal | Evidencia en reclamos por daños; **puede mostrar la placa**: si legal exige, se desvincula del vehículo anonimizado. |
| **Evidencias de lavado** (`archivo_url`, `nota`, `subido_por`) | `evidencias_lavado` | **Ambas** | **Conservar** `archivo_url`; neutralizar `nota` si la escribió la persona; FK fuera | Evidencia del servicio. |
| **GPS del conductor** | `ubicaciones_conductor` | Conductor | **Eliminar filas** | Es rastreo de una persona; no hay obligación de conservarlo. |
| **Historial de estados** | `historial_estados` (`cambiado_por`) | **Ambas** | **Conservar**; FK fuera, UUID huérfano | Auditoría del servicio. |
| **Pagos** | `pagos` (`referencia_pasarela`, `factura_url`) | **Ambas** | **Conservar**; sin vínculo a persona más allá de `servicio_id` | Posible deber de **conservación fiscal**: pendiente de legal y de la HU21. Si la factura está a nombre de la persona, choca con anonimizar: **decisión de legal**. |
| Evidencia de aceptación de políticas | `aceptaciones_politica` | Persona | **Conservar** quitando la FK (opción B) | Pendiente de legal (pregunta 7). |
| Solicitud de eliminación | Tabla nueva | — | **Conservar** sin datos personales | Backlog. |
| Registros del servidor | Logs de NestJS | — | Solo identificadores (verifico en la revisión final) | Privacidad. |

## 5. Decisiones propuestas (sección 4 del prompt): veredicto

| # | Decisión | Veredicto |
|---|---|---|
| 1 | Borrado en backend, id del token | **De acuerdo.** `DELETE /cuenta`, sin cuerpo con ids; solo `@Roles('cliente','conductor')`. |
| 2 | Anonimizar, no borrar filas | **De acuerdo**, con **una función SQL transaccional** (`SECURITY DEFINER`, ejecutable solo por `service_role`) que hace toda la parte de base de datos. Inventario en §4. |
| 3 | Bloqueos de la eliminación (**aprobados**) | Tres códigos, evaluados en este orden: `SERVICIO_EN_CURSO` (cualquier estado que **no** sea `solicitado`, `servicio_finalizado` ni `cancelado`; incluye `vehiculo_entregado`, que aún espera pago y finalización), `SERVICIOS_SOLICITADOS` (`solicitado`, vencido o no: «cancélalos antes») y `PAGO_PENDIENTE` (algún `pagos.estado = 'pendiente'` de sus servicios **como cliente**; una cancelación con `cobro_desplazamiento` puede dejarlo). **La PQRS abierta no bloquea.** El conductor solo se bloquea por `SERVICIO_EN_CURSO`. La función SQL **vuelve a comprobar todo con bloqueo de filas** (carrera con una asignación). Hoy solo existen `solicitado` y `cancelado` y `pagos` está vacía: se prueba con filas temporales. |
| 4 | Revocar biometría desactiva la cuenta | Máquina de estado de cuenta compartida: `activa` → `desactivada` → `activa` o `eliminada`. «Desactivada» = puede iniciar sesión pero el backend responde 403 `CUENTA_DESACTIVADA` salvo `/me`, `/cuenta/*`, `/legal`, `/aceptaciones`. Revocar **no** es paso previo a eliminar. Al revocar se piden borrar los biométricos en Didit (§6). |
| 5 | Tabla `solicitudes_eliminacion` | **De acuerdo**, con columnas ampliadas en §6. Lectura solo `admin`. |
| 6 | Enlace web | Ver nota de diseño en §7. **Fuera de esta rama.** |
| 7 | Evidencia de aceptación | Decisión de legal; recomiendo B. |
| 8 | Orden e idempotencia | (1) validar; (2) registrar solicitud `en_proceso`, **guardar ids de sesión de Didit** y marcar la cuenta `eliminando`; (3) borrar en Didit (mejor esfuerzo); (4) función SQL transaccional; (5) **borrar el usuario de Auth al final**; (6) cerrar la solicitud. Un fallo deja la cuenta en `eliminando` y se reintenta; cada paso es repetible. |
| 9 | Tokens ya emitidos | Guard nuevo tras `JwtAuthGuard` que consulta `estado_cuenta(user_id pk, estado)`; marca mínima (solo UUID y fecha) para cuentas eliminadas, purgada a las 24 h. **(?)** duración del JWT en Supabase. |
| 10 | Volver a registrarse | Se liberan correo (Auth y `clientes.correo`), cédula, número de licencia y placa (por la anonimización con neutros únicos). |
| 11 | Roles | Cliente y conductor sí; admin no. Con perfil incompleto o sin rol: **sí** (caso frecuente), con `@AllowWithoutRole`. |
| 12 | Corte por entregas | §8. |

## 6. Borrado en Didit: diseño que no pierde el intento

**Problema:** Didit es la única copia real de fotos de cédula, rostro y licencia. Hoy el reintento vive en `verificaciones_rostro` (`fotos_eliminadas_at` en `null`), que esta HU **borra**; y la licencia no tiene reintento. Un fallo de red al borrar dejaría biométricos en Didit **sin que nadie lo sepa**.

**Diseño propuesto**

1. **Reunir los ids antes de borrar nada.** Los `didit_session_id` de `verificaciones_rostro` **(todas las filas, también las que ya tienen `borrado_didit_at`: solo se omiten las confirmadas)** y de `licencias_conduccion`.
2. **Guardarlos en la solicitud** (opacos; un id de sesión no revela a la persona por sí mismo) en `didit_sesiones_pendientes text[]`, en la **misma escritura** que marca la cuenta `eliminando`. Desde ahí el intento no se pierde aunque se borren las filas o se caiga el proceso.
3. **Intentar borrar cada una** con `DiditApiClient.deleteSession` (404 = ya borrada = éxito). Las exitosas se quitan del arreglo. No bloquea: sigue con los pasos 4 y 5.
4. **Columnas en `solicitudes_eliminacion`:** `didit_pendiente boolean`, `didit_sesiones_pendientes text[]`, `didit_intentos int`, `didit_ultimo_error text` (solo el código corto, como hoy), `didit_confirmado_at timestamptz`, `didit_requiere_atencion boolean` (se enciende tras **N intentos o 7 días** sin éxito: valor por confirmar).
5. **Reintento:** una tarea nueva en `RetencionScheduler` (misma mecánica, al arrancar y a diario; ojo con DD-6: **solo corre si el backend está encendido**) recorre las solicitudes con `didit_pendiente = true`, reintenta y, al lograrlo, deja `didit_pendiente=false` y `didit_confirmado_at`. Al terminar limpia el arreglo de ids.
6. **Estados.** La solicitud pasa a **`completada` cuando la persona ya no tiene datos nuestros** (Auth borrado, base anonimizada), **aunque `didit_pendiente` siga en `true`**, y esa marca es **visible para el administrador** (filtro «Didit pendiente»). Alternativa más estricta (un estado `completada_didit_pendiente`) que no recomiendo: confunde. Lo que se le dice a la persona: «Tu cuenta y tus datos fueron eliminados. Solicitamos a nuestro proveedor de verificación borrar tus fotos; ese paso puede tardar»: **no afirmar** que ya se borraron.
7. **Revocación de biometría** usa el mismo mecanismo (solicitud `tipo='revocacion'`).
8. **Prueba:** `test:hu33` **no puede llamar al Didit real** con ids reales; usa un cliente de Didit simulado (variable para apuntar a un servidor local falso) y verifica: 200/404 → quitado; 500 → permanece pendiente, la solicitud queda `completada` con `didit_pendiente=true`, y el reintento lo resuelve.

Decisión que necesito: **¿aceptas «completada con la marca visible» (recomendado)** o prefieres el estado estricto?

## 7. Nota de diseño del enlace web (entrega 3, no se implementa en esta rama)

Sofía corrigió mi respuesta anterior: **no puede ser solo contraseña**. 15 de 22 identidades son de Google y esas cuentas no tienen contraseña. La primera versión del enlace debe incluir **inicio de sesión con Google en el navegador** (Supabase OAuth, sin SMTP) además de correo y contraseña. Implicaciones que dejo anotadas: URL de redirección permitida en Supabase y en la consola de Google; la página recibe el token y llama al mismo endpoint `DELETE /cuenta`; respuesta uniforme que no revela si un correo existe; `Throttler` propio por IP; una URL estable de producción para Google Play (requiere decidir dónde se despliega el backend). Como el endpoint solo acepta el token de la propia sesión, el flujo web **no necesita un camino de borrado distinto**: reutiliza el de la app.

## 8. Preguntas abiertas (con recomendación)

1. **Fila anonimizada y FK hacia Auth** (§3.2): quitar las FK listadas y dejar UUID huérfano. **Recomiendo sí.** ¿Aceptas?
2. **`servicios.cancelado_por` y `historial_estados.cambiado_por`: ¿UUID huérfano o `NULL`?** Recomiendo huérfano (coherencia del historial); si legal prefiere, `NULL` donde la columna lo admita.
3. **Plazo y si es inmediata.** El texto legal (§10 y §14) habla de conservar «cuenta e identidad» **[PLAZO]** tras eliminar, lo que **contradice** un borrado inmediato; los reclamos de la Ley 1581 se atienden en 15 días hábiles (+8). Recomiendo **eliminación inmediata**, con **15 días hábiles como plazo máximo** solo para solicitudes `fallida` que requieran revisión. **Pendiente de Credilondon y legal.** No toco `legal/`.
4. **Mensajes, inspecciones, evidencias y pagos (otra parte):** el tratamiento de §4 es mi propuesta; **plazos y deber fiscal son de legal**. Lo dejo documentado como pendiente, sin implementar nada que cambie esas tablas más allá de quitar la FK y neutralizar texto libre de la persona.
5. ~~PQRS~~ **Resuelta (Sofía, decisión final):** la PQRS abierta **no bloquea**; queda intacta; la cerrada se neutraliza.
6. **Didit** (§6): ¿«completada con marca visible»? *(sin respuesta explícita: la doy por aprobada como recomendé, ya que Sofía aprobó el diagnóstico v2)*.
7. **Evidencia de aceptación** (`aceptaciones_politica`): A) borrar con el usuario; **B) quitar la FK y conservar (recomiendo)**. Decisión de legal; se implementa B salvo que legal diga lo contrario.
8. ~~Servicios `solicitado`~~ **Resuelta:** «cancélalos antes»; no se cancela en nombre de la persona (la RPC `cancelar_servicio` falla con la llave de servicio).
9. **Dónde se llega en la app:** pantalla `/cuenta/eliminar` desde un botón al final de `perfil.tsx`, con confirmación escribiendo `ELIMINAR`.
10. **Migración:** un solo archivo idempotente con: `solicitudes_eliminacion`, `estado_cuenta`, quitar las FK de §3.2, la función `anonimizar_cuenta(uuid)`, RLS y concesiones. La ejecutas tú; **no la escribo hasta tener la segunda consulta**.

## 9. Corte por entregas (recomendación)

| Entrega | Contenido |
|---|---|
| **1** | Eliminación desde la app, función SQL, solicitudes, estado de cuenta y guard, bloqueo por servicios, borrado en Didit con reintento, `test:hu33`. |
| **2** | Revocar autorización biométrica → cuenta **desactivada**, reactivación. |
| **3** | Enlace web con **Google + correo/contraseña** (§7). Fuera de esta rama. |

Recomiendo 1 y 2 en esta rama. Google Play exige el enlace web: la HU **no queda cerrada** hasta la entrega 3.

## 10. Qué necesito de ti

1. 👤 Ejecutar [sql/01-consulta-funciones-y-enums.sql](sql/01-consulta-funciones-y-enums.sql) en el SQL Editor y pegarme la celda `diagnostico_hu33_b`.
2. Responder las preguntas de §8 (las que marques «como recomiendas» las doy por aprobadas).
3. Si puedes, pegarme el JSON completo de la primera consulta (solo lo tengo resumido).
4. Aprobar este diagnóstico para pasar a `requirements.md`.

## 11. Hallazgo ajeno a la HU33 (para el README y el equipo; no se toca)

`es_admin()` es `SECURITY DEFINER` **sin `SET search_path` fijo** y ejecutable por `anon`; las demás funciones `SECURITY DEFINER` sí lo fijan. Es un endurecimiento pendiente del equipo de base de datos. La HU33 no lo modifica.
