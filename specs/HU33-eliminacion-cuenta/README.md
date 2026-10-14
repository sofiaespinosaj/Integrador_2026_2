# HU33 — Eliminación de cuenta y revocación de la autorización biométrica

Como usuario, quiero eliminar mi cuenta y revocar la autorización de mis datos, para ejercer mis derechos como titular. **Should Have; Must antes de publicar en Google Play.**

- **Estado: entregas 1 y 2 hechas y verificadas con pruebas automáticas; faltan las pruebas manuales en el celular (T23, T29) y el cierre (T24). El enlace web público (entrega 3) NO está hecho.** (2026-10-06)
- **Rama:** `feature/HU33-eliminacion-cuenta`, creada desde `develop` @ `1914d49` (con la HU28 ya fusionada).
- **Documentos:** [diagnostico.md](diagnostico.md) · [requirements.md](requirements.md) · [design.md](design.md) · [tasks.md](tasks.md) · [aviso-migracion-2.md](aviso-migracion-2.md) · [sql/](sql/).
- **Cambia la base compartida:** migraciones 1 y 2 **ya ejecutadas** (ver «Base de datos»). `legal/` no se tocó.

## Qué hace

| Entrega | Qué | Estado |
|---|---|---|
| **1** | **Eliminar mi cuenta** desde «Mi perfil»: aviso de lo que se borra y de lo que se conserva, confirmación escribiendo `ELIMINAR`, bloqueos con mensaje, anonimización, solicitud registrada para el administrador, tokens previos rechazados, volver a registrarse con el mismo correo y cédula, reintento si queda a medias. | Hecha |
| **2** | **Revocar la autorización biométrica** (desactiva la cuenta, no la elimina), pantalla «Tu cuenta está desactivada», **reaceptar** la autorización, **verificar** la identidad y **reactivar**. Una cuenta desactivada también puede eliminarse. | Hecha |
| **3** | **Enlace web público** (sin la app), con inicio de sesión de Google y de correo y contraseña. | **Pendiente** (depende de dónde se despliegue el backend) |

## Qué se borra y qué se conserva (y por qué)

Al eliminar, **una sola función SQL transaccional** (`anonimizar_cuenta`) hace toda la parte de base de datos; después se borra el usuario en Auth.

| Dato | Tratamiento | Razón |
|---|---|---|
| Usuario, correo, identidades de Google, `user_metadata` | **Se elimina** (Auth) | Backlog; libera el correo |
| Nombre, apellido, cédula, correo, teléfono, fechas, tipo de sangre, sexo, fotos | **Anonimiza** (valores neutros **únicos** `E-<hex>`, `e-<hex>@eliminada.invalid`) | Libera los índices únicos para volver a registrarse; las filas se conservan porque los servicios apuntan a ellas |
| Verificaciones faciales, licencia y categorías, verificaciones del conductor | **Se borran** | Son solo de la persona |
| GPS del conductor | **Se borra**: del conductor que se elimina y, si se elimina un **cliente**, el de los servicios de ese cliente | Decisión: el rastro GPS termina en la dirección del cliente |
| Vehículos **sin** servicios | **Se borran** | Nada que conservar |
| Vehículos **con** servicios | **Anonimiza**: placa `X000001…`, sin propietario, cédula del propietario, VIN, chasis, motor ni licencia de tránsito; conserva marca, línea, modelo, color y clase | `servicios.vehiculo_id` impide borrarlos; la placa identifica al dueño |
| Dirección, coordenadas e indicaciones de los servicios | **Anonimiza** (solo en los servicios donde la persona es el **cliente**) | Datos personales; el servicio se conserva |
| Precio, tipo de lavado, estado, fechas, historial de estados | **Se conserva** | Sin datos personales; es el historial |
| Mensajes | El texto **de la persona** queda «Mensaje eliminado»; el de la otra parte **no cambia** | El contenido libre puede traer datos personales |
| Evidencias, inspecciones | Se borra el **texto libre de la persona**; se conservan archivos, fotos y reporte | Evidencia del servicio, también de la otra parte |
| PQRS | La **cerrada** se conserva con el texto neutralizado; la **abierta queda intacta** (con su `usuario_id` huérfano) y **no bloquea** | Decisión de Sofía: no se puede responder, y la pantalla lo avisa |
| Pagos | **Se conservan** | Posible deber fiscal (pendiente de legal y de la HU21) |
| Evidencia de aceptación de políticas | Hoy **se borra con el usuario** (opción A); ver «Para legal» | Pendiente de legal |
| Solicitud de eliminación | **Se conserva sin datos personales** (sin UUID, correo ni nombre) | Backlog: el administrador la audita |

**No se puede eliminar** con: un servicio en curso (`SERVICIO_EN_CURSO`: cualquier estado distinto de solicitado, finalizado y cancelado, incluido `vehiculo_entregado`), un servicio `solicitado` (`SERVICIOS_SOLICITADOS`: «cancélalo antes»; si falta menos de 2 h, podrá cancelarlo cuando pase la hora) o un pago pendiente del cliente (`PAGO_PENDIENTE`). **La PQRS abierta no bloquea.** El administrador no puede eliminarse.

## Cómo funciona (backend)

| Ruta | Quién | Qué |
|---|---|---|
| `DELETE /cuenta` | cliente, conductor, cuenta sin rol o sin perfil; **sin parámetros ni cuerpo** (el id sale solo del token) | Eliminar. Repetirla continúa donde quedó. 429 tras 5 intentos cada 15 min por IP |
| `POST /cuenta/biometria/revocar` | cliente, conductor | Borra los biométricos y desactiva la cuenta |
| `POST /cuenta/biometria/reaceptar` `{ version }` | cuenta desactivada | Nueva aceptación, con fecha y versión como evidencia |
| `POST /cuenta/reactivar` | cuenta desactivada | Solo si hay reaceptación **y** una verificación de identidad **posterior** |
| `GET /admin/solicitudes-eliminacion` | solo administrador | Solicitudes y su resultado (sin UUID ni ids de Didit) |
| `GET /me` y la sesión | todos | Ahora traen `estadoCuenta` (`activa`, `desactivada`, `eliminando`) |

- **Guard de estado de cuenta** (el segundo guard global, tras el del token): lee `estado_cuenta` en cada petición y **falla cerrado** (503 `ESTADO_CUENTA_NO_DISPONIBLE`). Una cuenta eliminada recibe 401 con cualquier token anterior (la marca dura 8 días, `CUENTA_MARCA_DIAS`: duración del JWT + 1). Una cuenta desactivada solo puede: `/me`, cerrar sesión, leer y aceptar documentos, `/cuenta/*` y la verificación de identidad **después** de reaceptar.
- **Orden de la eliminación:** validar y bloquear (`iniciar_eliminacion`, atómico) → borrar en Didit (mejor esfuerzo) → anonimizar (una transacción) → borrar el usuario de Auth → cerrar la solicitud. Cualquier fallo deja la cuenta en «eliminando» y la **misma llamada reintenta**. Dos llamadas simultáneas son seguras (la que llega tarde recibe 200 o 401, no un 500).
- **Didit:** los ids de sesión se guardan en la solicitud **antes** de borrar las filas; si Didit falla no se bloquea nada, la solicitud queda `completada` con `didit_pendiente` visible para el administrador y una tarea (al arrancar y a las 3:30 a. m.) reintenta hasta confirmar; a los 7 días enciende `didit_requiere_atencion`. La app **no afirma** que Didit ya borró las fotos.
- **Códigos de error** (`{ statusCode, message, code }`): `SERVICIO_EN_CURSO`, `SERVICIOS_SOLICITADOS`, `PAGO_PENDIENTE`, `ELIMINACION_EN_CURSO`, `ELIMINACION_FALLIDA`, `ELIMINACION_NO_DISPONIBLE`, `CUENTA_DESACTIVADA`, `REACEPTACION_BIOMETRICA_PENDIENTE`, `REACTIVACION_INCOMPLETA`, `ESTADO_CUENTA_NO_DISPONIBLE`.

## Cómo funciona (app)

«Mi perfil» (**solo con el perfil creado**) muestra «Revocar autorización biométrica» (solo con la identidad verificada) y «Eliminar mi cuenta» (nunca al administrador). Estados nuevos: `eliminacionPendiente` («Tu eliminación quedó a medias», con «Terminar de eliminar») y `cuentaDesactivada`. Decisión de Sofía tras probarlo en el celular: el enlace **no** aparece antes de tener perfil (elegir rol, políticas, verificar identidad).

## Base de datos

| Migración | Qué hace | Estado |
|---|---|---|
| **1** `20261006000000_hu33_a_cuenta.sql` | `estado_cuenta`, `solicitudes_eliminacion` (RLS: solo el administrador lee), secuencia de placas y 13 funciones (solo `service_role`). **Empieza con una verificación que aborta sin cambiar nada** si el esquema real no coincide. | **Ejecutada** y verificada |
| **2** `20261006000100_hu33_b_quitar_fk_auth.sql` | Quita las FK hacia `auth.users` de `clientes.user_id`, `conductores.user_id`, `servicios.cancelado_por`, `historial_estados.cambiado_por`, `mensajes.remitente_id`, `pqrs.usuario_id` y `evidencias_lavado.subido_por`. Sin esto, borrar el usuario de Auth borra el perfil en cascada o falla. | **Ejecutada** y verificada (las 20 FK entre tablas de `public` quedaron idénticas) |
| **3** `sql/pendientes/…c_quitar_fk_aceptaciones.sql` | Quita la FK de `aceptaciones_politica.user_id` (conserva la evidencia). | **Pendiente de legal**; antes, la tarea T18b |

Reversas en `sql/reversas/` (la 1) y `sql/pendientes/` (la 2 y la 3). `sql/` también tiene las consultas de solo lectura de diagnóstico y verificación.

## Para legal y Credilondon (no son de esta HU)

1. **Evidencia de aceptación de políticas (`aceptaciones_politica.user_id` es `CASCADE`).** Hoy se **borra con el usuario** (opción A). La opción B (migración 3) la conserva sin vínculo con Auth durante el plazo legal. **Decide legal.** Si se elige la B, primero la tarea T18b: los scripts `test:rls` de HU32 y HU28 y `test:hu28` dejarían aceptaciones sin borrar y su «limpieza en 0» fallaría.
2. **Conservación tras eliminar.** `politica-tratamiento-datos.md` (§10 y §14) habla de conservar «cuenta e identidad» **[PLAZO]** después de eliminar; eso **contradice** la eliminación inmediata. Hay que definirlo. Además, **Google Play pide informar** qué se conserva (historial de servicios y pagos anonimizados, evidencias del servicio, evidencia de aceptación) en la política de privacidad.
3. **`inspeccion_fotos` y `evidencias_lavado` se conservan y pueden mostrar la placa del vehículo.** ¿Debe desvincularse o borrarse tras un plazo?
4. **Pagos y facturas:** posible deber de conservación fiscal; si la factura está a nombre de la persona, choca con anonimizar (HU21).
5. **Plazo de atención:** hoy la eliminación es inmediata; un caso `fallida` que requiera revisión se atendería en **15 días hábiles** (Ley 1581, art. 15). Pendiente de confirmar.
6. Los textos legales mandan a revocar en «la sección PQRS de la app», que no existe; ahora existe «Revocar autorización biométrica».

## Google Play (verificado en la ayuda oficial el 2026-10-06)

Si la app permite crear la cuenta dentro de la app: (1) **ruta dentro de la app** «intuitiva y prominente» **o un enlace dentro de la app a la página web de eliminación**, y (2) **siempre un enlace web** funcional que nombre la app y permita pedir la eliminación sin reinstalarla. «Mi perfil» cumple la ruta. **Falta la página web (entrega 3)**; cuando exista, conviene un enlace discreto en las pantallas previas al perfil que abra esa página. Una cuenta sin perfil **hoy no tiene cómo eliminarse en la app**. Hay que responder además las preguntas de eliminación de datos del formulario «Seguridad de los datos». Fuente: <https://support.google.com/googleplay/android-developer/answer/13327111>.

## Lo que queda fuera o con límites

- **Enlace web público (entrega 3), aplazado al siguiente sprint:** propuesta lista en [entrega-3-enlace-web.md](entrega-3-enlace-web.md) (página servida por el backend, tareas T32 a T37). Es requisito de Google Play, no de la demo. Con **Google desde la primera versión** (15 de 22 identidades son de Google y no tienen contraseña) y correo y contraseña; reutiliza `DELETE /cuenta` con el token de esa sesión. Necesita una URL estable (decidir dónde se despliega el backend) y la URL de redirección en Supabase y Google.
- **Archivos de Storage:** la eliminación **no** borra archivos; el bucket `identidad` está vacío por diseño (las fotos viven en Didit). Si algún día se guardan ahí, hay que agregar el borrado.
- **Didit:** el reintento y la retención solo corren con el backend encendido (hoy corre en un computador, DD-6).
- **Volver a entrar con Google tras eliminar crea una cuenta nueva** (otro UUID); no recupera nada de la anterior. El correo ya quedó libre. Se prueba a mano (`test:hu33` no puede iniciar sesión con Google).
- **Solicitudes de prueba:** `test:hu33` deja solicitudes de eliminación sin datos personales (≈13 por corrida) porque no se pueden atribuir con certeza a las cuentas de prueba; borrarlas podría borrar una real.

## Cómo probar

- **Backend** (desde `backend/`): `npx vitest run` (**691**), `npm run test:e2e` (**302 de 303**; el único fallo es el 429 del registro número 11, previo), `npm run lint` (3 advertencias de siempre), `npx tsc --noEmit`. **App** (desde `frontend/`): `npx tsc --noEmit`, `npx vitest run` (**412**), `npx expo lint` (3 errores y 7 advertencias de siempre), `npx expo export --platform android`.
- **De punta a punta (`npm run test:hu33`)**, **escribe en la base compartida y borra lo suyo**. Solo con cuentas temporales que crea el propio script (`hu33-<corrida>-<n>@example.com`, `app_metadata.hu33_prueba`); antes de cada borrado una guardia exige que la cuenta sea de esa corrida; no recibe correos, ids ni tokens de fuera; limpia en `finally` y con SIGINT/SIGTERM. Se corre contra un backend **de prueba**: `CUENTA_ELIMINAR_LIMITE=100 PORT=3100 node dist/main.js` y, desde `backend/`, `HU33_API_URL=http://localhost:3100 npm run test:hu33` (pide escribir `SI`; sin terminal interactiva solo escribe con `--confirmo`, que solo se usa con la confirmación escrita de la persona responsable). `-- --didit-simulado` levanta un Didit falso (el backend de prueba con `DIDIT_API_URL=http://localhost:4010`) y prueba el borrado pendiente. **Resultado (2026-10-06): 107/107, 0 saltadas, limpieza en 0; Didit simulado 8/8** (el reintento programado se comprobó a mano reiniciando el backend).
- **Manual en Expo Go** con una **cuenta desechable** (nunca una real): lista en [design.md](design.md) §8.4. **Parte hecha por Sofía:** humo con el guard nuevo, el enlace, la pantalla, el 503 de «no disponible» y el modo avión; eliminó una cuenta de **conductor** y verificó en la base que no queda su información. **Faltan:** bloqueos con cada mensaje, eliminación exitosa con aviso, volver a registrar el mismo correo y cédula, entrar con Google tras eliminar, «Tu eliminación quedó a medias», **la entrega 2 completa con Didit real**, Android y ~320 dp.

## Variables de entorno nuevas (backend)

`CUENTA_MARCA_DIAS` (8 por omisión: duración del JWT en Supabase + 1; confirmar el valor configurado) y `CUENTA_ELIMINAR_LIMITE` (5 por omisión; **solo** se sube en un backend de prueba; no definirla en producción).

## Qué avisar al equipo

1. **El conductor anonimizado queda `inactivo`** (el enum `estado_conductor` solo tiene `disponible`, `ocupado` e `inactivo`). La asignación de conductores ya debe excluir a los inactivos y conviene que excluya también las cuentas no `activa` en `estado_cuenta`. **Un administrador no debe poner `disponible` a un conductor cuya cédula empiece por `E-`.**
2. **Borrar un usuario desde el panel de Supabase ya no borra su perfil** (migración 2): sus scripts de prueba deben limpiar por id. Texto completo en [aviso-migracion-2.md](aviso-migracion-2.md).
3. **`es_admin()` es `SECURITY DEFINER` sin `SET search_path` fijo y ejecutable por `anon`** (las demás sí lo fijan): endurecimiento pendiente del equipo de base de datos. **No se tocó.**
4. **`AuthGateway.deleteUser` ahora ignora `user_not_found`** (hace idempotente la eliminación; el deshacer-registro no cambia).
5. **`/me` y la sesión devuelven `estadoCuenta`** (campo nuevo y aditivo).
6. **Hay un guard global nuevo (el segundo)** que lee `estado_cuenta` en cada petición y **falla cerrado** (503); el filtro de errores compartido ahora lleva más `code`.
7. **`test/helpers.ts` (compartido) cambió:** `crearApp` sustituye por fakes el estado de cuenta, el repositorio de cuenta y los dos servicios del scheduler; cualquier e2e nuevo que use `crearApp` los hereda (sin ellos, el guard respondería 503).
8. **Hay que reconstruir y reiniciar el backend** (`npm run build`; `dist` se monta como volumen).
9. **`test:hu33` escribe en la base compartida** (cuentas temporales que borra): corre solo con la confirmación de quien lo ejecuta.
10. **Una cuenta sin perfil no tiene cómo eliminarse en la app** hasta el enlace web (entrega 3).
11. **Hallazgos ajenos a esta HU:**
    - `estado_verificacion` solo tiene `pendiente`, `verificado` y `rechazado`; **no existe `aprobado`**, y el código lo compara con `'aprobado'` (`didit-licencia.service.ts:107`, los tipos de la app y las pantallas de licencia de `perfil.tsx`): esa condición nunca se cumple.
    - Los tipos de la app suponen `estado_disponibilidad` `no_disponible` y `bloqueado`, que no existen en el enum.
    - **Desfase entre `supabase/migrations/` y la base:** la migración HU03 del repo define `vehiculos.user_id` (que no existe en la base real) y la HU04 declara `estado_disponibilidad` como `varchar` con default `'bloqueado'` (en la base es un enum); además 15 tablas, funciones y triggers de la base no están en ningún archivo del repo. Conviene versionar un volcado del esquema real.
    - `perfil.tsx` muestra «Rol de cuenta» al cliente, contra la regla de no mostrar el rol.

## Texto sugerido para el PR

**HU33 — Eliminación de cuenta y revocación de la autorización biométrica (entregas 1 y 2)**

Permite eliminar la cuenta desde «Mi perfil» (anonimiza en lugar de borrar cuando hay historial, bloquea con servicios en curso, solicitados o pago pendiente, registra la solicitud para el administrador y rechaza los tokens anteriores) y revocar la autorización biométrica (desactiva la cuenta; se reactiva aceptando de nuevo y verificando la identidad). El borrado en Didit no bloquea y se reintenta hasta confirmar.

**Cambia la base compartida:** migraciones 1 y 2 **ya ejecutadas**; la 3 (evidencia de aceptación) queda pendiente de legal. **No toca `legal/`.** Falta el enlace web público (entrega 3), requisito de Google Play, y las pruebas manuales completas en el celular.

Verificación: backend 691 unitarias y e2e 302/303 (el fallo es el previo del registro número 11), lint sin advertencias nuevas; app 412 pruebas y bundle de Android; `test:hu33` 107/107 y Didit simulado 8/8, con limpieza en 0. **Avisos al equipo:** ver README de la HU (conductor anonimizado `inactivo`, borrar usuarios en el panel ya no borra el perfil, reconstruir y reiniciar el backend, `es_admin()` sin `search_path`).
