# HU45 — Aviso de privacidad y términos de uso del chat

Rama: `feature/HU45-aviso-chat` · Specs: [requirements](requirements.md) · [design](design.md) · [tasks](tasks.md) · [legal-borrador](legal-borrador.md) · [revision-final](revision-final.md) · SQL: [`sql/`](sql/)

> Como administrador necesito que el cliente acepte un aviso de términos específico antes de su primera conversación por chat con un conductor, para garantizar que entiende que las conversaciones son monitoreadas, almacenadas y auditadas por la administración para seguridad, soporte y cumplimiento.

## Qué hace

1. **Tipo de documento legal `chat`** («Aviso de Privacidad y Términos de Uso del Chat», `legal/aviso-chat.md`, v1.0) con el mecanismo de HU32: versionado, texto en `documentos_legales` y aceptación en `aceptaciones_politica`. **Lo acepta solo el cliente y no es una política pendiente al iniciar sesión** (no está en `DOCUMENTOS_REGISTRO`): se pide al abrir un chat activo.
2. **El servidor lo exige.** Si el cliente no aceptó la versión vigente, en un chat **activo**: enviar, ver el historial y marcar leído responden **403** con `code: 'AVISO_CHAT_PENDIENTE'`, sin guardar ni marcar nada. El conductor y el administrador no se ven afectados; el chat sin conductor, el de solo lectura y `GET …/chat/estado` tampoco.
3. **La app muestra un modal a pantalla completa** con el texto del servidor y «Aceptar y continuar». Tocar fuera no lo cierra; Atrás, la flecha y «Ahora no» salen de la pantalla del chat y **nunca lo habilitan**; el modal reaparece la próxima vez. Mientras está pendiente no se marca leído ni se abre el canal en tiempo real. Si cambia la versión con el chat abierto, el modal vuelve y el texto escrito se conserva.
4. **Se cierra la inserción directa en `mensajes`** con el token de un usuario (migración B): la API, con la llave de servicio, es el único escritor, y por eso el aviso, el límite de 30 mensajes por minuto y el filtro de teléfonos no se pueden saltar.
5. **El tipo es genérico.** Una prueba de coherencia falla si al agregar un tipo (p. ej. `resumen_verificacion` de HU44) se olvida alguno de los 6 pasos; la receta está en [`legal/README.md`](../../legal/README.md).

## Mapa del código

| Dónde | Qué |
|---|---|
| `supabase/migrations/20261105000000_hu45_a_tipo_chat.sql` | Amplía los dos `CHECK` de tipo con `chat`; antes compara el conjunto **exacto** de tipos y falla con «esperado / encontrado» si difiere. **Ejecutada** |
| `supabase/migrations/20261105000100_hu45_b_cerrar_insercion_mensajes.sql` | Elimina **las dos** políticas `INSERT` de `mensajes` (la de HU23 y `participantes_escriben_si_servicio_activo`, que solo existía en la base) y verifica que no queda ninguna. **Ejecutada** |
| `backend/src/legal/domain/{documento,codigos}.ts` | Tipo `chat` (solo cliente) y `CODIGO_AVISO_CHAT_PENDIENTE` |
| `backend/src/chat/` | Puerto `ConsultaAvisoChat` + `AvisoChatAdapter` (sobre `AceptacionesService.aceptoVigente`), `avisoChatPendiente()` y el control en `EnviarMensaje`, `ListarMensajes` y `MarcarLeido`. `ChatModule` importa `LegalModule` |
| `backend/scripts/legal-sync.ts` | `'aviso-chat': 'chat'` en `TIPO_POR_ARCHIVO` |
| `legal/aviso-chat.md` · `legal/README.md` | El texto (v1.0) y la receta para agregar tipos |
| `frontend/src/features/chat/` | `domain/aviso-chat.ts`, `application/useAvisoChat.ts`, `presentation/AvisoChatModal.tsx`; `useChatServicio.ts` reconoce el 403 |
| `frontend/src/core/legal/MarkdownLegal.tsx` | Renderizador de documentos legales, **movido** del visor `app/legal/[doc].tsx` (sin cambiar su comportamiento) para reutilizarlo |
| `backend/scripts/probar-flujo-hu45.mjs` · `probar-rls-hu45.mjs` · `hu45-entorno.mjs` · `hu45-pruebas.mjs` | `npm run test:hu45` y `npm run test:rls:hu45` (`--confirmo`) |

## Contrato

| Ruta | Quién | Condición | Respuesta |
|---|---|---|---|
| `POST /servicios/:id/chat/mensajes` | Cliente | Chat activo, sin aceptación vigente | `403 { statusCode, message, code: 'AVISO_CHAT_PENDIENTE' }` |
| `GET /servicios/:id/chat` · `PATCH …/leido` | Cliente | Ídem | Ídem |
| `POST /aceptaciones { tipo: 'chat', version? }` | Cliente | — | 201 (idempotente); `409 VERSION_NO_VIGENTE` si la versión ya no es la vigente |
| `POST /aceptaciones { tipo: 'chat' }` | Conductor, lavadero, admin | — | 400 «Ese documento no aplica para tu cuenta» |

## Orden de salida (obligatorio)

**Migración A (y B) → `legal:sync -- --excluir privacidad,aviso` → build y reinicio del backend → app.** Si el backend con el control arranca antes de que exista la versión `chat` vigente, **nadie puede enviar mensajes**. No hay interruptor (decisión de Sofía). *Estado: todo ejecutado en la base compartida el 2026-11-05/06.*

## Cómo se prueba

- `npm run test:hu45 -- --confirmo` (38/38) y `npm run test:rls:hu45 -- --confirmo` (22/22): las corre Sofía; crean cuentas `hu45-…@example.com` y las borran.
- Pruebas manuales en Android, hechas por Sofía: modal, tocar fuera, Atrás/flecha, aceptar, otro servicio sin modal, conductor sin modal, casos sin modal (solo lectura y sin conductor). **iOS y lector de pantalla: cuando haya dispositivo.**

## Pendiente y riesgos conocidos

| Qué | Por qué importa |
|---|---|
| ~~T-28 — cláusula del conductor~~ **Publicada el 2026-11-06** | `terminos_conductor` **1.1** (sección 6 «Chat con el cliente»). Los conductores la aceptan al iniciar sesión (re-aceptación de HU32). Cuando HU44 corrija sus textos de los términos de conductores subirá a 1.2 |
| **Revisión legal del texto** (aviso del chat 1.0 **y** cláusula del conductor en `terminos-conductores` 1.1) | Los 4 `[VERIFICAR]` y 3 `[REVISIÓN LEGAL]` de `legal/aviso-chat.md` (base legal del monitoreo, personas autorizadas y registro de accesos —hoy no existe—, plazo de conservación y borrado —hoy no existe el proceso—) siguen abiertos para Santiago |
| **No publicar la política 2.1 ni el aviso de privacidad 1.3 tal cual** | Dicen «opcional … quitarla» para todos y no es exacto para el conductor (HU44). `legal:sync` publica todo `legal/`: usar siempre `--simular` y `--excluir privacidad,aviso` mientras tanto |
| **R-12 (de HU23, no de HU45)** | Las políticas de UPDATE de `mensajes` limitan filas, no columnas: un receptor podría editar el contenido del mensaje ajeno con su token. Propuesta: dejar el UPDATE solo sobre `leido_at` |
| **R-11** | La base tiene políticas y la función `servicio_activo()` que no están en ninguna migración del repositorio |
| **`terminos-clientes` §11 y la política de datos** | Dicen «queda guardado»; el aviso amplía a «monitoreado y auditado». Se corrige en la próxima publicación regular (subirles la versión obliga a todos a re-aceptar) |
| Mensajes anteriores a HU45 | Se conservan sin tocar (Q-06); el cliente ve el modal la primera vez que abre un chat activo |
