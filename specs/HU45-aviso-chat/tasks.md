# HU45 — Aviso de privacidad y términos de uso del chat · Tareas (Fase 3)

Base: `requirements.md` y `design.md` (pendientes de aprobación). Una tarea = un commit (Conventional Commits, en español, rama `feature/HU45-aviso-chat`), push al terminar cada bloque.

**Leyenda:** 👤 acción de Sofía · 🚧 **punto de control** (me detengo y espero tu «adelante») · RF/RS/CB = `requirements.md` · D-/R-/Q- = `design.md` · ☐ pendiente · ✅ se marca al terminar cada tarea.

**Decisiones de Sofía (2026-11-05):** Q-01 (a) con T-28 para después · Q-02 sí · Q-03 sí · Q-04 sí · Q-05 no en solo lectura · Q-06 conservar · Q-07 `chat` · Q-08 solo el aviso (`--excluir privacidad,aviso`) · Q-09 **sin interruptor**. Orden de ejecución pedido: T-00 → T-02 (🚧 espero el resultado) → T-03..T-08 con pruebas primero → 🚧 antes de T-09.

**Reglas que siguen vigentes:**
- Las migraciones y los `.sql` los escribo yo y **no los ejecuto**; los ejecuta Sofía. No toco Docker ni la base compartida.
- Las suites (`vitest`, `tsc`, `lint`) corren **de una en una y solas**. Los `test:hu*` y `test:rls:hu45` los corre Sofía.
- Tras cambiar el backend: `npm run build` y aviso a Sofía; **ella** hace `docker restart lavacarti-backend` (el `dist` se monta). Aquí el reinicio solo se pide **después** de `legal:sync` (R-01).
- No corro `legal:sync` ni toco `legal/` hasta que Sofía apruebe el borrador (T-14). No imprimo claves.
- Las pruebas manuales usan cuentas desechables que crea y limpia Sofía («Eliminar mi cuenta»). Yo no creo cuentas, servicios ni mensajes en la base compartida.
- Los avisos al equipo los envía Sofía (lista al final).
- **Línea base a medir en T-00** antes de cambiar código. Ninguna medición puede empeorar.

**Orden de salida (R-01, obligatorio):** migración A → `legal:sync` (solo `chat`) → build y reinicio del backend → app. Si el backend con el control se reinicia antes de que exista la versión vigente de `chat`, **nadie puede enviar mensajes**.

**Entregas:** E0 verificación · E1 datos y tipo · E2 backend del chat · E3 texto legal y publicación · E4 app · E5 pruebas · E6 cierre.

---

## Entrega 0 — Verificación previa

| ID | Tarea | Hecho cuando | Cubre |
|---|---|---|---|
| **T-00** ✅ | **Línea base** medida el 2026-11-05 en `feature/HU45-aviso-chat` (= `develop` en `a26b499` + solo documentos), una suite a la vez; resultados en «Mediciones». | Tabla de línea base llena | RNF |
| **T-01** ✅ | Spec revisada y aprobada por Sofía (2026-11-05); Q-01..Q-09 cerradas. | «Adelante» recibido | Todas |
| **T-02** ✅ | **Consultas de solo lectura** ejecutadas por Sofía el 2026-11-05 (`sql/A-verificar.sql`, `sql/B-verificar.sql`, una fila JSON cada una). **A:** los dos `CHECK` tienen exactamente los 7 y 6 tipos esperados; la extracción por comillas da la lista correcta con el formato real; no existe `chat` ni `resumen_verificacion`; documentos activos: `terminos` 2.0, `privacidad` 2.0, `aviso` 1.2, el resto 1.0 (política 2.1 y aviso 1.3 **sin sincronizar**, como se esperaba). **B:** **dos** políticas `INSERT` (una solo en la base; ver `design.md` §4.2), `admin_todo` (`ALL`), trigger de teléfonos habilitado, Realtime activo, RLS activa y 25 mensajes en 7 servicios de 6 remitentes. | Resultado recibido; la migración B pasa a eliminar **las dos** políticas | RF-01, RF-13, R-04 |

---

## Entrega 1 — Datos y tipo de documento

| ID | Tarea | Archivos | Hecho cuando | Cubre |
|---|---|---|---|---|
| **T-03** ✅ | **Migración A** `20261105000000_hu45_a_tipo_chat.sql` (**NO EJECUTADA — la ejecuta Sofía**) con `sql/A-reversa.sql` (borra antes las filas `chat`); `A-verificar.sql` ya existía. | `supabase/migrations/`, `specs/HU45-aviso-chat/sql/` | Escritos, sin ejecutar | RF-01, RF-12 |
| **T-04** ✅ | **Comparación exacta de tipos en la migración A** (conjunto de literales de `pg_get_constraintdef`, sin repetir y ordenado, contra el esperado; falla con «esperado / encontrado» y no cambia nada). Confirmada contra las definiciones reales de T-02. Probada en `tipos-coherencia.spec.ts` con esas definiciones: pasa con las de hoy y falla si sobra (`resumen_verificacion`, `chat`) o falta un tipo. | Migración A y `backend/src/legal/tipos-coherencia.spec.ts` | Verde | R-04 |
| **T-05** ✅ | **Migración B** `20261105000100_hu45_b_cerrar_insercion_mensajes.sql` (**NO EJECUTADA**): elimina **las dos** políticas `INSERT` (la de HU23 y `participantes_escriben_si_servicio_activo`, que solo existe en la base) y comprueba al final que no queda ninguna `INSERT`. `sql/B-reversa.sql` recrea las dos (la de HU23 copiada del archivo; la otra con la expresión de `B-verificar.sql`). Cubierta por pruebas de texto en `tipos-coherencia.spec.ts`. | Ídem | Escritos, sin ejecutar | RS-04, R-02 |
| **T-06** ✅ | **Backend legal:** `'chat'` en `TIPOS_DOCUMENTO` y en `ACEPTABLES_POR_ROL.cliente` (no en `DOCUMENTOS_REGISTRO`); `MSG_FALTA['chat']`; `CODIGO_AVISO_CHAT_PENDIENTE`. Pruebas primero (rojo confirmado): `aceptaciones-chat.service.spec.ts` (10 pruebas: cliente acepta; conductor, lavadero y admin → 400; versión vieja → 409; sin versión → 404; no es política pendiente; `aceptoVigente`; versión nueva). | `backend/src/legal/domain/{documento,codigos}.ts`, `application/aceptaciones.service.ts` | `vitest` de `legal/` en verde | RF-01, RF-02, RS-02 |
| **T-07** ✅ | **`legal:sync`:** `'aviso-chat': 'chat'` en `TIPO_POR_ARCHIVO`. Pruebas primero en `scripts/legal-sync-chat.spec.ts` (4): tipo `chat`; `--excluir` lo acepta; con `--excluir privacidad,aviso` el plan muestra `chat: insertar_y_activar` y los otros «excluido»; cambiar el texto sin subir la versión falla. | `backend/scripts/legal-sync.ts` | Verde | RF-01, RF-12 |
| **T-08** ✅ | **Prueba de coherencia de tipos** (`backend/src/legal/tipos-coherencia.spec.ts`, 16 pruebas): `TIPOS_DOCUMENTO` = `TIPO_POR_ARCHIVO` = `TipoDocumento` de la app = `CHECK` de la migración A; `chat` solo lo acepta el cliente y no es documento de registro. Comprobado a mano: quitar `chat` de la app la pone en rojo. **Nota:** para que esta prueba sea verde, `'chat'` se agregó a `TipoDocumento` de la app (`frontend/src/core/legal/documentos.ts`) **ya en E1**; T-20 ya no lo hace. | `backend/src/legal/tipos-coherencia.spec.ts`, `frontend/src/core/legal/documentos.ts` | Verde y rojo probado | RF-12 |
| **T-09** ✅ **PC-1** | **Migraciones A y B ejecutadas por Sofía (2026-11-05)** con `A-verificar.sql` y `B-verificar.sql` antes y después. **A:** `chat` está en los dos `CHECK` (documentos 8 tipos, aceptaciones 7); 0 filas de `chat`; el resto de documentos y conteos sin cambios. **B:** desaparecieron `participantes_envian_mensajes_activos` y `participantes_escriben_si_servicio_activo`; quedan `admin_todo` (`ALL`), las lecturas y las dos de `leido_at`; sigue el trigger de teléfonos (`O`), `en_realtime: true` y los 25 mensajes. | — | Cumplido | RF-01, RS-04 |

**Fin de E1:** push y aviso «E1 lista».

---

## Entrega 2 — Backend del chat

| ID | Tarea | Archivos | Hecho cuando | Cubre |
|---|---|---|---|---|
| **T-10** ✅ | **Puerto y adaptador:** `ConsultaAvisoChat` (`chat/domain/`), `AvisoChatAdapter` sobre `AceptacionesService.aceptoVigente(userId,'chat')` (`chat/infrastructure/`), `avisoChatPendiente()` (403 con `code`, `chat/application/aviso-chat.ts`); `ChatModule` importa `LegalModule` y provee el puerto. **Sin interruptor** (Q-09). | `backend/src/chat/domain/consulta-aviso-chat.ts`, `application/aviso-chat.ts`, `infrastructure/aviso-chat.adapter.ts`, `chat.module.ts` | `tsc` limpio | D-4, R-01 |
| **T-11** ✅ | **Envío:** control del aviso tras comprobar el modo, solo para el cliente. Pruebas primero (rojo confirmado), en `chat-use-cases.spec.ts`: sin aceptación → 403 con `code` y **no se guarda**; con aceptación → guarda; conductor → guarda **sin consultar** el aviso; no participante → su 403 de participante; `solicitado`, `servicio_finalizado` y `cancelado` → su 403 de modo sin `code` y sin consultar; mensaje vacío → 400 antes de consultar. | `backend/src/chat/application/enviar-mensaje.use-case.ts` y `chat-use-cases.spec.ts` | Verde | RF-06, CB-09 |
| **T-12** ✅ | **Lectura y «leído»** (Q-02 = sí): `ListarMensajesUseCase` y `MarcarLeidoUseCase` comprueban el aviso **antes** de `marcarLeidos` y de listar, solo para el cliente y modo `activo`. Pruebas: 403 con `code` y **sin llamar** a `marcarLeidos` ni a `listarMensajes`; `estado` sigue respondiendo sin aceptación; conductor y administrador sin cambios (no se consulta el aviso); `solicitado`, `servicio_finalizado` y `cancelado` sin control (Q-05); no participante conserva su 403. | `list…use-case.ts`, `marcar-leido.use-case.ts`, `chat-use-cases.spec.ts` | Verde | RF-07 |
| **T-13** ✅ | **Una sola prueba del 403:** el cuerpo es exactamente `{ statusCode: 403, message, code: 'AVISO_CHAT_PENDIENTE' }` pasando por el filtro de errores (el filtro ya sabía llevar `code`: no se tocó). | `backend/src/common/http-exception.filter.spec.ts` | Verde | RS-07 |

**Línea base a vigilar:** `vitest` del backend no baja de la cifra de T-00 (solo sube).

---

## Entrega 3 — Texto legal y publicación

| ID | Tarea | Hecho cuando | Cubre |
|---|---|---|---|
| **T-14** ✅ | **Borrador aprobado** (2026-11-05): Sofía delegó la aprobación («haz las tareas que son mías también, lo del legal»). Se aprobó `legal-borrador.md` §1 con los ajustes de su revisión. **Los `[VERIFICAR]` (4) y `[REVISIÓN LEGAL]` (3) del texto siguen abiertos para Santiago**: aprobar el borrador no sustituye la revisión legal. La cláusula del conductor (§3) sigue diferida (T-28). | «Aprobado» | RF-11 |
| **T-15** ✅ | **`legal/aviso-chat.md`** (v1.0, 71 líneas, CRLF como los demás) copiado del borrador; `parsearDocumento` lo lee. Se actualizó la prueba de los documentos reales de `legal/` (ahora 8, con `chat: 1.0`). No se tocó ningún otro documento de `legal/`. | `legal/aviso-chat.md`, `backend/scripts/legal-sync.spec.ts` | Verde | RF-11 |
| **T-16** ✅ | **`legal/README.md`:** fila de `aviso-chat.md`; conteos de `[VERIFICAR]` (22 → 26) y `[REVISIÓN LEGAL]` (12 → 15) con sus filas; la afirmación que depende del producto (monitoreo sin vista en vivo ni registro de accesos, borrado inexistente); «Enviar los 8 documentos»; y la sección **«Cómo agregar un tipo de documento aceptable»** (6 pasos y orden de salida). | `legal/README.md` | README actualizado | RF-12 |
| **T-17** ✅ | **`npm run legal:sync -- --simular --excluir privacidad,aviso`** (solo lee la base): `aviso-chat 1.0 insertar_y_activar`; `aviso-privacidad 1.3` y `politica-tratamiento-datos 2.1` **excluidos**; los otros cinco `sin_cambios`. Plan correcto. | Plan correcto | R-03 |
| **T-18** ✅ **PC-2** | **`legal:sync` real ejecutado por Sofía (2026-11-06)** con `--excluir privacidad,aviso`: solo `aviso-chat 1.0 insertar_y_activar`; `aviso-privacidad 1.3` y `politica-tratamiento-datos 2.1` excluidos; el resto sin cambios. Versiones activas: antecedentes 1.0 · aviso 1.2 · biometria 1.0 · **chat 1.0** · privacidad 2.0 · servicio 1.0 · terminos 2.0 · terminos_conductor 1.0. | `chat 1.0` activa | R-01 |
| **T-19** ✅ (build) / 👤☐ (reinicio) | **Build hecho** el 2026-11-06 tras T-18 (`npm run build`, exit 0; `dist` trae `aviso-chat.js`, `aviso-chat.adapter.js` y `AVISO_CHAT_PENDIENTE`). **Pendiente: Sofía levanta/reinicia el backend** (con Docker arriba: `docker compose up -d --no-build` o `docker restart lavacarti-backend`). | Backend arriba con el control | R-01 |

---

## Entrega 4 — Aplicación

Se hace con el backend ya arriba. Pruebas de la lógica pura primero (`vitest`), luego la pantalla.

| ID | Tarea | Archivos | Hecho cuando | Cubre |
|---|---|---|---|---|
| **T-20** ✅ | **Dominio** `features/chat/domain/aviso-chat.ts` (+ `.test.ts`, 11 pruebas): `esAvisoChatPendiente(error)` (403 con `code`), `esVersionNoVigenteChat` (409), `puedeAceptarAviso(fase)`, textos y nombres fijos. `'chat'` en `TipoDocumento` ya estaba desde T-08. | `features/chat/domain/aviso-chat.ts` y test | Verde | RF-04, RF-05 |
| **T-21** ✅ | **Hook `useAvisoChat`:** pide `obtenerDocumento('aviso-chat')`, acepta con `aceptar('chat', documento.version)`, cerrojo contra el doble toque, 409 recarga el texto con aviso, error de red/5xx deja el modal abierto con «Inténtalo de nuevo»; no usa disco ni reloj. **Cambio frente al diseño:** no llama a `GET /aceptaciones/estado?tipo=chat`: no hace falta, porque llegar al modal ya significa que el servidor pidió el aviso, y `POST /aceptaciones` es idempotente (segundo dispositivo). Cubierto por pruebas de fuente. | `features/chat/application/useAvisoChat.ts` | Verde | RF-05, CB-01..03 |
| **T-22** ✅ | **Componente `AvisoChatModal`:** `Modal` a pantalla completa (`presentationStyle="fullScreen"`), `onRequestClose={onSalir}`, sin capa tocable, título con `accessibilityRole="header"`, texto con `MarkdownLegal`, «Aceptar y continuar» / «Guardando…» / «Ahora no». **Para reutilizar el renderizador de tablas del visor sin duplicarlo, se movió (sin cambiar su comportamiento) a `core/legal/MarkdownLegal.tsx`**; `app/legal/[doc].tsx` ahora lo importa (−79 líneas). Pruebas de fuente en `AvisoChatModal.fuente.test.ts`. | `features/chat/presentation/AvisoChatModal.tsx`, `core/legal/MarkdownLegal.tsx`, `app/legal/[doc].tsx` | Verde | RF-04, RF-08 |
| **T-23** ✅ | **Integración:** `useChatServicio` expone `avisoPendiente`/`alAceptarAviso`; reconoce el 403 al cargar y al enviar; al enviar quita el mensaje temporal y relanza (el texto vuelve a la caja); **no llama a `marcarLeido` ni abre el canal** con el aviso pendiente. **Cambio de orden:** ahora primero se carga el historial y solo si cargó se abre el canal (antes iban en paralelo), y tras abrir el canal se recarga una vez para no perder un mensaje intermedio. `chat.tsx` muestra el modal con `onSalir={volver}`. `ChatNotificacionesContext` no cambia (Q-04). | `useChatServicio.ts`, `chat.tsx`, `AvisoChatModal.fuente.test.ts` | Verde | RF-07, RF-09 |
| **T-24** ✅ | **Mediciones de E4** frente a T-00: ver el párrafo al final. | Medido | RNF |

**Fin de E4:** push y aviso «E4 lista». 🚧 **Punto de control 3.**

---

## Entrega 5 — Pruebas

| ID | Tarea | Hecho cuando |
|---|---|---|
| **T-25** ✅ | **`scripts/probar-flujo-hu45.mjs` + `npm run test:hu45 -- --confirmo`** (HTTP contra el backend con el build de HU45; `HU45_API_URL` opcional). Cuentas temporales `hu45-<corrida>-<n>@example.com` con la marca `hu45_prueba` (guardia de seguridad con prueba sin red: `hu45-pruebas.spec.ts`, 24 pruebas), 3 clientes, 1 conductor, 1 lavadero y 5 servicios. Cubre 19 escenarios (≈ 45 comprobaciones): el aviso no es política pendiente; el conductor escribe antes de que el cliente acepte; cliente sin aceptar → 403 con el cuerpo EXACTO al enviar, ver el historial y marcar leído, sin guardar nada y sin marcar leído; `estado` responde; chat deshabilitado y solo lectura sin el código del aviso; no participante; 400 para conductor y lavadero; 409 con versión vieja; 400 con formato inválido; aceptar, repetir (una fila), estado con fecha; tras aceptar envía, lee, marca leído y una aceptación sirve para todos sus servicios; otro cliente sin aceptar sigue bloqueado; el teléfono se sigue enmascarando; **limpieza en 0**. **No cambia la política ni publica versiones.** **La corre Sofía.** | **Ejecutado por Sofía (2026-11-06): 38/38 pruebas en verde** |
| **T-26** ✅ | **`scripts/probar-rls-hu45.mjs` + `npm run test:rls:hu45 -- --confirmo`** (tokens de usuarios contra Supabase; no llama al backend): cliente y conductor participantes, otro usuario, un anónimo y una suplantación **no insertan** en `mensajes` y no queda ningún mensaje; la llave de servicio sí escribe; el participante lee, el receptor marca `leido_at`, el remitente y quien no participa no; el trigger enmascara el teléfono; el tipo `chat` se acepta con la versión activa y se rechazan versión inexistente, tipo inventado y aceptar a nombre de otra persona; limpieza en 0. Incluye un **hallazgo informativo** (no cuenta como fallo): las políticas de UPDATE de `mensajes` limitan filas, no columnas (ver R-12). **La corre Sofía.** | **Ejecutado por Sofía (2026-11-06): 22/22 pruebas en verde** |
| **T-27** ✅ | **Pruebas manuales en Android (Sofía, 2026-11-06): pasan bien.** Modal a pantalla completa, tocar fuera, Atrás, aceptar y poder enviar, otro servicio sin modal, conductor sin modal, casos sin modal. En la primera prueba Sofía notó que **faltaba la flecha atrás** en el modal: se agregó (commit `5514a01`) y se volvió a probar. Se repitió la prueba borrando la aceptación de un cliente con SQL. **Pendiente «cuando haya dispositivo»:** iOS (M-13) y lector de pantalla (M-14). **No se hizo:** M-09 (versión 1.1 con el chat abierto): una 1.1 de prueba no se puede deshacer; está cubierto por pruebas automáticas. **Medición de rendimiento (R-06):** sin quejas en las pruebas; no se midió formalmente. | Hecho |

### Pruebas manuales (las hace Sofía; yo no puedo)

Cuentas desechables: un cliente, un conductor, un servicio en estado con conductor asignado.

| ID | Plataforma | Prueba | Esperado |
|---|---|---|---|
| **M-01** | Android | Cliente nuevo abre el chat de su servicio activo | Aparece el modal a pantalla completa con el título y el texto; la barra de escribir no se alcanza |
| **M-02** | Android | Tocar fuera del modal | No se cierra |
| **M-03** | Android | Presionar Atrás con el modal | Sale al detalle del servicio y no se pudo escribir |
| **M-04** | Android | «Aceptar y continuar» con red | El modal se cierra de inmediato, se ve el historial y se puede enviar |
| **M-05** | Android | «Aceptar y continuar» con el modo avión | Error con reintento; el modal sigue; el chat no se habilita |
| **M-06** | Android | Doble toque rápido en «Aceptar y continuar»; y, con un cliente que **no** aceptó, cerrar la app con el modal abierto y volver a abrir el chat | Una sola fila nueva en `aceptaciones_politica` (conteo de Sofía); el modal reaparece |
| **M-07** | Android | Cliente que ya aceptó abre otro servicio con chat activo | No hay modal |
| **M-08** | Android | Cliente sin aceptar; el conductor ya le escribió | El cliente ve el modal; tras aceptar ve el mensaje; el conductor ve «leído» solo después |
| **M-09** | Android | Publicar una versión 1.1 de prueba con el chat abierto y enviar | Aparece el modal, el texto escrito sigue en la caja y no queda mensaje «fallido» |
| **M-10** | Android | Conductor abre el chat | **Nunca** ve el modal y puede enviar |
| **M-11** | Android | Servicio finalizado con cliente que nunca aceptó; y cliente sin conductor asignado | Finalizado: sin modal, historial legible, no puede enviar. Sin conductor: «Chat no disponible aún», sin modal |
| **M-12** | Ambas | Segundo dispositivo: aceptar en A, abrir el chat en B | B no muestra modal |
| **M-13** | iOS — **cuando haya dispositivo** (R-10) | M-01, M-02, M-04 y gesto de volver/«Ahora no» | Mismo resultado que Android; el gesto no habilita el chat |
| **M-14** | Ambas — **cuando haya dispositivo** | Lector de pantalla | El título se lee como encabezado y el botón como botón |

---

## Entrega 6 — Cierre

| ID | Tarea | Hecho cuando |
|---|---|---|
| **T-28** ✅ | **Cláusula del conductor publicada (2026-11-06), a pedido de Sofía y sola (sin esperar los textos de HU44):** sección nueva **«6. Chat con el cliente»** en `legal/terminos-conductores.md` (guardado, monitoreo y auditoría por la administración para seguridad, soporte y cumplimiento; sin expectativa de privacidad frente a la administración; no compartir teléfonos; respeto; mensajes no editables ni borrables; conservación `[PLAZO]`), con un `[REVISIÓN LEGAL]` sobre la naturaleza de la relación; se renumeraron las secciones 6 a 11 (ahora 7 a 12) y se agregó el uso indebido del chat a las causales de suspensión. **`terminos_conductor` 1.0 → 1.1.** `legal:sync -- --excluir privacidad,aviso` (simulación y real): solo `terminos-conductores 1.1 insertar_y_activar (reemplaza a 1.0)`; versiones activas: … chat 1.0 · … terminos_conductor 1.1. **Efecto:** todos los conductores deben aceptar la 1.1 al iniciar sesión (re-aceptación de HU32). Cuando HU44 corrija sus textos de los términos de conductores, subirá a 1.2. | Cláusula vigente | RF-10 |
| **T-29** ✅ | **Revisión final:** `README.md` de la HU (qué cambia, mapa del código, contrato, orden de salida, pendientes y riesgos) y `revision-final.md` (descripción del PR, archivos compartidos y mediciones). Medición final: backend 5634 pruebas, frontend 2715, `expo export` exit 0; ninguna empeora. | Documentos listos |
| **T-30** 👤☐ | **Enviar los avisos** (tabla siguiente), abrir el PR a `develop` y, tras fusionar, actualizar la memoria de progreso. | PR abierto |

---

## Archivos compartidos y avisos al equipo (los envía Sofía)

| Aviso | Para | Contenido |
|---|---|---|
| **A-1** | Quien mantenga el chat (HU23, HU22, HUM4) | `EnviarMensaje`, `ListarMensajes` y `MarcarLeido` del módulo `chat` pasan a exigir el aviso para el cliente en chat activo (403 `AVISO_CHAT_PENDIENTE`); hay un puerto nuevo y `ChatModule` importa `LegalModule`. La app agrega un modal en `chat.tsx`. |
| **A-2** | **HU44** (y quien haga `resumen_verificacion`) | Los dos `CHECK` de tipo se reescriben con `chat`; el tipo `resumen_verificacion` debe partir de la lista vigente en la base. Receta de seis pasos en `legal/README.md`; la prueba de coherencia de tipos falla si falta uno. **Coordinar la versión de `terminos_conductor`** (cláusula del chat + cambios de HU44) para una sola re-aceptación. |
| **A-3** | **Santiago / equipo legal** | Revisar `legal/aviso-chat.md` (v1.0) y la cláusula del conductor; puntos `[REVISIÓN LEGAL]` (base legal del monitoreo, personas autorizadas y registro de accesos, plazo de conservación, proveedor como encargado). **No correr `legal:sync` sin `--excluir privacidad,aviso`** mientras la política 2.1 y el aviso 1.3 sigan sin corregir. |
| **A-4** | Quien ejecute migraciones y despliegue | Orden: migración A (y B) → `legal:sync -- --excluir privacidad,aviso` → build y reinicio del backend → app. Si el backend se reinicia antes de `legal:sync`, nadie puede enviar mensajes. |
| **A-5** | Equipo de la app | Modal nuevo en el chat del cliente; `TipoDocumento` suma `chat`; no hay almacenamiento local de la aceptación. |
| **A-6** | Equipo del panel de administrador / pruebas | La inserción directa en `mensajes` con el token de un usuario queda rechazada (migración B); el panel y la app no la usan. El monitoreo del administrador no cambia. |

---

## Mediciones (se llenan en T-00, T-24 y T-29)

| Medición | Línea base (T-00) | E4 (T-24) | Final (T-29) |
|---|---|---|---|
| Backend `npx tsc --noEmit` | 0 errores | — | — |
| Backend `npx vitest run` | 272 archivos · **5551 pruebas** en verde | — | — |
| Backend `npx oxlint src/ test/` | exit 0, sin avisos | — | — |
| Frontend `npx tsc --noEmit` | 0 errores | — | — |
| Frontend `npx vitest run` | 175 archivos · **2690 pruebas** en verde | — | — |
| Frontend `npx expo lint` | exit 0, sin avisos | — | — |
| Frontend `npx expo export --platform android` | exit 0 (bundle Android 7,5 MB; salida a la carpeta temporal) | — | — |

**Mediciones de E1 (2026-11-05, frente a la línea base):** backend `tsc` 0 errores · `oxlint` exit 0 · `vitest` 275 archivos / **5581** pruebas en verde (+30 sobre 5551: 16 de coherencia y migraciones, 10 del servicio de aceptaciones, 4 de `legal:sync`) · frontend `tsc` 0 errores · `vitest` 175 archivos / **2690** pruebas (igual). Ninguna medición empeora.

**Mediciones de E2 (2026-11-05):** backend `tsc` 0 errores · `oxlint` exit 0 · `vitest` 275 archivos / **5602** pruebas en verde (+21 sobre 5581: 20 del aviso en el chat y 1 del filtro). No hubo build ni reinicio (T-19 va después de `legal:sync`).

**Mediciones de E4 (2026-11-05):** frontend `tsc` 0 errores · `expo lint` exit 0 sin avisos · `vitest` 177 archivos / **2714** pruebas en verde (+24 sobre 2690: 11 del dominio y 13 de fuente) · `expo export --platform android` exit 0 (bundle 7,5 MB, igual). Backend sin cambios desde E2 (5602 pruebas). Ninguna medición empeora.

**Mediciones de E5 (2026-11-06, tras fusionar `develop` HU-M5 sin conflictos):** backend `tsc` 0 errores · `oxlint` exit 0 · `vitest` 276 archivos / **5634** pruebas en verde (+24 de `hu45-pruebas.spec.ts` y +8 que trajo `develop`). Frontend sin cambios desde E4 (2715). Los scripts `test:hu45` y `test:rls:hu45` **no se han ejecutado** (escriben en la base compartida).

**Mediciones finales (2026-11-06):** backend `tsc` 0 · `oxlint` 0 · `vitest` 276 archivos / **5634** · frontend `tsc` 0 · `expo lint` 0 · `vitest` 177 archivos / **2715** · `expo export` Android exit 0 (7,5 MB) · `test:hu45` 38/38 · `test:rls:hu45` 22/22. Ninguna medición empeora.
