# HU45 — Aviso de privacidad y términos de uso del chat · Requisitos (Fase 1)

Base: `design.md` §1 (diagnóstico) y las propuestas de Sofía del encargo del 2026-11-05 (§2, no se reabren; donde vi un problema lo marco como **riesgo** en `design.md` §9). Los requisitos van en EARS; cada uno trae criterios numerados Dado/Cuando/Entonces.

**Origen:** criterio «M2» del cliente. **Número de HU:** HU45 (el backlog llega a HU42; HU43 la absorbió HU22; HU44 está fusionada en `develop`, PR #52). Carpeta `specs/HU45-aviso-chat/`, rama `feature/HU45-aviso-chat`.

**Historia (propuesta para el backlog, la agrega Sofía):**
> Como administrador necesito que el cliente acepte un aviso de términos específico antes de su primera conversación por chat con un conductor, para garantizar que entiende que las conversaciones son monitoreadas, almacenadas y auditadas por la administración para seguridad, soporte y cumplimiento.

**Revisión de Sofía (2026-11-05):** spec aprobada. Q-01 (a), con la cláusula del conductor (T-28) para después · Q-02 sí · Q-03 sí · Q-04 sí · Q-05 no exigir en solo lectura · Q-06 conservar sin tocar · Q-07 `chat` / `aviso-chat.md` · Q-08 solo el aviso del chat (`--excluir privacidad,aviso`) · Q-09 **sin interruptor**.

**Marcas de estado** (frente a `develop` en `a26b499`): ⬜ falta · 🟡 parcial · ✅ ya existe.

---

## 1. Requisitos funcionales

### RF-01 Tipo de documento «chat» y su versión — ⬜
**EARS:** La Plataforma SHALL tener un documento legal de tipo `chat` («Aviso de Privacidad y Términos de Uso del Chat») con versión, texto y fecha de vigencia propios, publicado con `legal:sync` y aceptable solo por el rol `cliente`.
1. **Dado** `legal/aviso-chat.md` con su versión, **cuando** Sofía corre `legal:sync`, **entonces** `documentos_legales` guarda la versión y queda activa una sola por tipo.
2. **Dado** un cliente, **cuando** llama `POST /aceptaciones` con `{ tipo: 'chat' }`, **entonces** se registra la aceptación de la versión vigente (la versión la pone el servidor).
3. **Dado** un conductor, un lavadero o un administrador, **cuando** llama `POST /aceptaciones` con `{ tipo: 'chat' }`, **entonces** responde 400 «Ese documento no aplica para tu cuenta».
4. **Dado** que el tipo `chat` existe, **cuando** un cliente inicia sesión, **entonces** NO aparece como política pendiente (no entra en `DOCUMENTOS_REGISTRO`; `GET /aceptaciones/pendientes` no lo lista).

### RF-02 Aceptación por versión, no «una vez para siempre» — ⬜
**EARS:** WHEN el cliente intenta usar un chat activo, IF no tiene aceptada la versión vigente del aviso del chat THEN el sistema SHALL exigir la aceptación antes de permitir enviar.
1. **Dado** un cliente que nunca aceptó, **cuando** abre un chat activo, **entonces** se le exige el aviso.
2. **Dado** un cliente que aceptó la versión 1.0, **cuando** se publica la 1.1, **entonces** se le exige de nuevo la próxima vez que use el chat (no antes, ni en el inicio de sesión).
3. **Dado** un cliente que aceptó la versión vigente, **cuando** abre cualquier chat de cualquier servicio, **entonces** no se le muestra el aviso (una aceptación sirve para todos sus servicios).
4. La aceptación queda con `user_id`, `tipo`, `version` y `aceptado_at` (la fecha la pone la base de datos) en `aceptaciones_politica`; no se guarda IP ni dispositivo.

### RF-03 Contextual: se pide al abrir el chat — ⬜
**EARS:** The aviso SHALL pedirse solo al abrir un chat activo del cliente; NOT al iniciar sesión, NOT en el registro, NOT en el resumen del servicio.
1. **Dado** un cliente que inicia sesión o se registra, **entonces** no ve el aviso del chat.
2. **Dado** un cliente con un servicio sin conductor asignado (chat `deshabilitado`), **cuando** abre la pantalla del chat, **entonces** ve el mensaje «Chat no disponible aún» y no el aviso.
3. **Dado** un servicio en solo lectura (`servicio_finalizado` o `cancelado`), **cuando** el cliente abre el chat, **entonces** no se le pide el aviso (no puede enviar; ver RF-06 y Q-05).

### RF-04 Modal bloqueante — ⬜
**EARS:** WHEN se exige el aviso, la app SHALL mostrar un modal que bloquea toda la vista del chat, con el título «Aviso de Privacidad y Términos de Uso del Chat», el texto vigente y el botón principal «Aceptar y continuar».
1. **Dado** el modal, **entonces** cubre la pantalla completa del chat (lista, barra de escribir y encabezado); detrás no se puede tocar nada.
2. **Dado** el modal, **cuando** la persona toca fuera, **entonces** no se cierra.
3. **Dado** el modal en Android, **cuando** presiona Atrás, **entonces** sale de la pantalla del chat (vuelve al detalle del servicio) y **nunca** habilita el chat; la próxima vez que abra el chat el modal reaparece.
4. **Dado** el modal en iOS, **cuando** hace el gesto de volver o toca «Ahora no» (salida explícita), **entonces** sale de la pantalla del chat con el mismo efecto que Atrás.
5. **Dado** el modal, **entonces** el texto sale del servidor (`GET /legal/aviso-chat`), con la versión y la vigencia visibles; la app no lleva copia del texto.
6. **Dado** que el texto no carga, **entonces** el modal muestra el error con «Reintentar» y «Aceptar y continuar» permanece deshabilitado (no se puede aceptar lo que no se pudo leer).
7. El botón tiene `accessibilityRole="button"`, área táctil ≥ 44 dp y el modal es legible con lector de pantalla (título como encabezado).
8. No se obliga a desplazar el texto hasta el final para aceptar (mismo criterio de HU28).

### RF-05 Aceptar y continuar — ⬜
**EARS:** WHEN la persona toca «Aceptar y continuar», la app SHALL registrar la aceptación de la versión que mostró y, si el servidor la confirma, cerrar el modal de inmediato y habilitar el chat.
1. **Dado** que toca el botón, **entonces** la app llama `POST /aceptaciones` con `{ tipo: 'chat', version }` (la versión que mostró) y el botón pasa a «Guardando…» y se deshabilita.
2. **Dado** que el servidor responde 201, **entonces** el modal se cierra, se carga el historial, se abre el canal en tiempo real y el botón de enviar queda habilitado.
3. **Dado** un doble toque, **entonces** se registra una sola aceptación (el botón se deshabilita en el primer toque; además `POST /aceptaciones` es idempotente).
4. **Dado** que el registro falla (red o servidor), **entonces** el modal sigue abierto, aparece «No pudimos guardar tu aceptación. Inténtalo de nuevo» y el chat sigue bloqueado.
5. **Dado** que la versión mostrada ya no es la vigente (409 `VERSION_NO_VIGENTE`), **entonces** la app vuelve a cargar el texto, lo muestra con aviso «El aviso se actualizó. Léelo y acéptalo para continuar» y no registra nada.

### RF-06 Se exige en el servidor — ⬜
**EARS:** IF un cliente sin aceptación de la versión vigente envía un mensaje a un chat activo THEN el servidor SHALL rechazarlo con 403 y el código estable `AVISO_CHAT_PENDIENTE`, sin guardar nada.
1. **Dado** un cliente sin aceptación vigente, **cuando** llama `POST /servicios/:id/chat/mensajes`, **entonces** responde `{ statusCode: 403, message: 'Debes aceptar el aviso de privacidad y términos de uso del chat para enviar mensajes', code: 'AVISO_CHAT_PENDIENTE' }` y no se inserta el mensaje.
2. **Dado** un cliente con aceptación vigente, **entonces** el envío funciona como hoy (sin cambios).
3. **Dado** un conductor, **cuando** envía, **entonces** nunca se le exige el aviso.
4. **Dado** un cliente que no es participante del servicio, **entonces** sigue recibiendo su 403 de participante (no el del aviso): el aviso se evalúa después de existencia, participación y modo del chat.
5. **Dado** el orden actual del envío, **entonces** el nuevo control va **después** de comprobar el modo (`deshabilitado` y `solo_lectura` conservan su mensaje) y antes de guardar.
6. **Dado** que el cliente pega el token y llama directo a la API de Supabase (`mensajes`), **entonces** no puede insertar: la inserción por RLS se cierra (ver `design.md` §4.2 y Q-03).

### RF-07 Lectura bloqueada hasta aceptar — ⬜ (decidido, Q-02)
**EARS:** IF un cliente sin aceptación vigente pide el historial o marca como leído un chat activo THEN el servidor SHALL responder 403 con `AVISO_CHAT_PENDIENTE`.
1. **Dado** un cliente sin aceptación, **cuando** llama `GET /servicios/:id/chat` o `PATCH /servicios/:id/chat/leido` de un chat activo, **entonces** 403 con el código y no se marca ningún mensaje como leído (el conductor no ve «leído» antes de que el cliente haya aceptado y visto algo).
2. **Dado** un cliente sin aceptación, **cuando** llama `GET /servicios/:id/chat/estado`, **entonces** responde 200 como hoy (la app necesita el modo y el otro participante).
3. **Dado** el conductor o el administrador, **entonces** la lectura no cambia.
4. La app no abre el canal de tiempo real hasta que se acepta.

### RF-08 Atrás o cierre sin aceptar — ⬜
**EARS:** The chat SHALL NOT habilitarse por cerrar o salir del modal; IF la persona sale sin aceptar THEN la próxima apertura del chat SHALL volver a mostrar el modal.
1. **Dado** que sale con Atrás, **cuando** vuelve a abrir el chat, **entonces** el modal aparece de nuevo.
2. **Dado** que mata la app con el modal abierto, **cuando** la reabre y entra al chat, **entonces** el modal aparece de nuevo (el estado vive en el servidor, no en el teléfono).
3. La app no guarda en disco ninguna marca de «ya aceptó».

### RF-09 Cambio de versión con el chat abierto — ⬜
**EARS:** WHEN el servidor rechaza un envío con `AVISO_CHAT_PENDIENTE` estando el chat abierto, la app SHALL mostrar el modal sobre el chat, conservar lo que la persona escribió y no dejar un mensaje «fallido» en la lista.
1. **Dado** una nueva versión publicada mientras el chat está abierto, **cuando** el cliente envía, **entonces** aparece el modal, el texto escrito sigue en la caja y no se duplica ni se pierde.
2. **Dado** que acepta, **entonces** puede enviar de nuevo el mensaje que había escrito.

### RF-10 Cobertura del conductor — ⬜ (decidido, Q-01 = a; publicación diferida a T-28)
**EARS:** The Plataforma SHALL informar al conductor, en sus términos y condiciones (documento `terminos_conductor`), que las conversaciones del chat son monitoreadas, almacenadas y auditadas por la administración.
1. **Dado** el texto de la cláusula (`legal-borrador.md` §3), **cuando** Sofía lo apruebe y publique, **entonces** los conductores lo aceptan por el mecanismo de re-aceptación existente (HU32, RF-12).
2. El conductor no ve el modal ni se le exige nada en el chat (RF-06.3).
3. La cláusula se publica **más adelante** (T-28), junto con los textos corregidos de HU44 y **antes de que conductores reales usen el chat**; HU45 no la publica.

### RF-11 Texto legal del aviso — ⬜
**EARS:** The aviso SHALL cubrir: monitoreo, almacenamiento y auditoría por la administración con fines de seguridad, soporte y cumplimiento; la regla de no compartir teléfonos; la conservación; y los derechos del titular.
1. **Dado** `legal-borrador.md` aprobado por Sofía, **cuando** se copia a `legal/aviso-chat.md`, **entonces** conserva el estilo de los documentos actuales (segunda persona, frases cortas, `**[VERIFICAR]**`/`**[REVISIÓN LEGAL]**` donde un abogado decide, `[PLAZO]` donde falta decisión de negocio).
2. Hasta esa aprobación **no se toca `legal/`** ni se corre `legal:sync`.

### RF-12 Tipo de documento genérico (extensible) — ⬜
**EARS:** The mecanismo para agregar un tipo de documento aceptable SHALL ser el mismo para `chat` y para el futuro `resumen_verificacion` de HU44, sin cambiar la lógica de aceptación.
1. **Dado** un tipo nuevo, **entonces** se agrega con: una migración que reescribe los dos `CHECK`, una línea en `TIPOS_DOCUMENTO`, una en `ACEPTABLES_POR_ROL`, una en `TIPO_POR_ARCHIVO`, una en el tipo `TipoDocumento` de la app y, si la ruta lo exige, una entrada en `MENSAJES`/`CODIGOS` del guard.
2. **Dado** que se olvida alguno de esos pasos, **entonces** una prueba de coherencia falla (`design.md` §5.4).

### RF-13 Mensajes y cuentas existentes — ⬜
**EARS:** The migración y la publicación SHALL NOT borrar, editar ni marcar los mensajes existentes.
1. **Dado** una conversación anterior a HU45, **cuando** el cliente abre el chat por primera vez tras el despliegue, **entonces** ve el modal; los mensajes anteriores se conservan intactos (ver Q-06 sobre su cobertura legal).
2. **Dado** una cuenta eliminada (HU33), **entonces** sus mensajes siguen anonimizados por `anonimizar_cuenta` como hoy; HU45 no cambia esa función.

---

## 2. Casos borde

| # | Caso | Comportamiento esperado |
|---|---|---|
| CB-01 | **Sin conexión al aceptar** | Modal abierto, mensaje de red con «Reintentar»; chat bloqueado; nada se guarda en el teléfono. |
| CB-02 | **Doble toque en «Aceptar y continuar»** | Una sola aceptación; el botón se deshabilita al primer toque; la API es idempotente (`upsert … ignoreDuplicates`). |
| CB-03 | **Falla el registro (5xx)** | El modal sigue; el chat sigue bloqueado; «Inténtalo de nuevo». El servidor no deja aceptación a medias (es una sola fila). |
| CB-04 | **Segundo dispositivo** | La aceptación es del usuario, no del dispositivo: si aceptó en A, en B no hay modal. Si B ya tenía el modal abierto y acepta, la API lo trata como repetida (200/201 sin duplicar) y B continúa. |
| CB-05 | **Versión nueva** | RF-02.2 y RF-09. Entre que el modal carga y se toca el botón puede cambiar: 409 `VERSION_NO_VIGENTE` (RF-05.5). |
| CB-06 | **Cuenta eliminada o en eliminación** | `EstadoCuentaGuard` ya impide usar la API; el modal no llega a mostrarse. Las aceptaciones de una cuenta eliminada siguen la regla de HU33 (migración 3, pendiente; ver `design.md` §9 R-07). |
| CB-07 | **Cliente sin servicio con conductor** | Chat `deshabilitado`: «Chat no disponible aún», sin modal (RF-03.2). |
| CB-08 | **Servicio terminado o cancelado (solo lectura)** | Sin modal; historial legible; no se puede enviar. Decidido (Q-05). |
| CB-09 | **Conductor escribe antes de que el cliente acepte** | Se permite (el conductor no necesita el aviso). El mensaje se guarda; el cliente no lo ve ni se marca leído hasta que acepta (RF-07). La notificación en la app puede mostrar el texto del conductor (ver Q-04). |
| CB-10 | **Mensajes ya existentes** | RF-13. |
| CB-11 | **El texto legal no está publicado (`legal:sync` pendiente)** | `POST /aceptaciones` responde 404 «No hay una versión vigente de ese documento» y el guard del envío rechaza (`aceptoVigente` es falso sin versión vigente): **ningún cliente puede enviar** hasta correr `legal:sync`. Por eso el orden de salida es: migración → despliegue → `legal:sync` (ver `tasks.md` y `design.md` R-01). |
| CB-12 | **El modal falla al cargar el texto** | RF-04.6. |
| CB-13 | **Rotación de pantalla / app en segundo plano con el modal abierto** | El modal sigue ahí al volver; no se acepta nada solo. |
| CB-14 | **Dos servicios simultáneos del mismo cliente** | Una sola aceptación sirve para ambos (RF-02.3). |
| CB-15 | **Administrador** | Sin modal; su acceso al historial (`/admin/servicios/:id/chat`) no cambia. |

---

## 3. Requisitos de privacidad y seguridad

| ID | Requisito |
|---|---|
| RS-01 | La exigencia vive en el **servidor**; la interfaz solo la refleja. Sin aceptación vigente no se guarda ningún mensaje del cliente. |
| RS-02 | La **versión** que se acepta la fija el servidor (la que la persona vio se verifica con `version`, mismo patrón de HU28). |
| RS-03 | La prueba de la autorización es la fila de `aceptaciones_politica` (usuario, tipo, versión, fecha) más el texto exacto en `documentos_legales`. No se guardan IP, dispositivo ni geolocalización de la aceptación. |
| RS-04 | La inserción directa en `mensajes` con el token del usuario (RLS) se cierra: el único escritor es la API (llave de servicio), que aplica el aviso, el límite de 30 mensajes por minuto y el filtro de teléfonos. |
| RS-05 | El aviso no puede acceder al contenido de los mensajes ni cambia quién puede leerlos: sigue siendo participantes y administrador (`AdministradorGuard`). |
| RS-06 | La app no guarda en disco la aceptación ni el texto del aviso. |
| RS-07 | El código `AVISO_CHAT_PENDIENTE` y el mensaje no revelan datos de otras personas ni del servicio. |
| RS-08 | La regla de teléfonos que el aviso describe es la que ya aplica el sistema (filtro en la API y trigger en la base de datos): el texto no promete más de lo que se hace. |
| RS-09 | El texto del aviso no promete plazos de conservación que no estén decididos: se deja `[PLAZO]` donde falta la decisión (igual que la política de datos §10). |

---

## 4. Fuera de alcance

- Cualquier cambio en cómo el administrador consulta el chat (el monitoreo ya existe: `GET /admin/servicios/:id/chat`; HU45 no agrega pantallas ni alertas).
- Moderación automática, detección de palabras o bloqueo de contenido.
- Aviso para el conductor en el chat (se cubre con sus términos, RF-10).
- Cambios en `terminos-clientes.md`, la política de tratamiento de datos o el aviso de privacidad (ver `design.md` §6: no se tocan ahora para no forzar una re-aceptación general).
- El tipo `resumen_verificacion` de HU44 (solo se deja el camino abierto, RF-12).
- Políticas de retención o borrado de mensajes (`[PLAZO]` de la política de datos §10; no es HU45).
- Cambios de rutas, de notificaciones push o del formato de los mensajes.
- Pagos, estados del servicio y cualquier otro flujo.

---

## 5. Decisiones sobre las preguntas abiertas

Todas cerradas el 2026-11-05 (tabla en `design.md` §10): Q-01 (a) con T-28 diferido · Q-02 sí · Q-03 sí · Q-04 sí · Q-05 no en solo lectura · Q-06 conservar · Q-07 `chat` · Q-08 solo el aviso del chat · Q-09 sin interruptor.
