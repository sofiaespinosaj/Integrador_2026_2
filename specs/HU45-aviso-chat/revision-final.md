# HU45 — Revisión final y descripción del PR

**Rama:** `feature/HU45-aviso-chat` → `develop` · **Fecha:** 2026-11-06 · `develop` fusionado en la rama sin conflictos (HU-M5).

## Descripción del PR (para pegar)

### feat(chat): aviso de privacidad y términos de uso del chat (HU45)

El cliente debe aceptar un aviso específico antes de su primer mensaje con un conductor: las conversaciones se guardan, se monitorean y se auditan por la administración (seguridad, soporte y cumplimiento). La aceptación es **por versión** y **contextual** (al abrir el chat, no al iniciar sesión).

**Qué cambia**
- **Tipo de documento `chat`** (HU32): `legal/aviso-chat.md` v1.0; lo acepta solo el cliente; no es política pendiente global. Migración A amplía los dos `CHECK` comparando el conjunto exacto de tipos.
- **Servidor:** en un chat activo, el cliente sin la versión vigente recibe `403 AVISO_CHAT_PENDIENTE` al enviar, ver el historial y marcar leído (sin guardar ni marcar nada). Conductor, administrador, chat sin conductor, solo lectura y `GET …/estado` no cambian.
- **App:** modal a pantalla completa con el texto del servidor; tocar fuera no lo cierra; Atrás/flecha/«Ahora no» salen del chat sin habilitarlo. Sin aviso aceptado no se marca leído ni se abre el canal. Si cambia la versión con el chat abierto, el modal vuelve y se conserva el texto escrito.
- **Migración B:** elimina **las dos** políticas `INSERT` de `mensajes` (una solo existía en la base) para que el aviso, el límite de 30/min y el filtro de teléfonos no se salten con un token.
- **`MarkdownLegal`:** el renderizador de documentos legales se movió del visor a `core/legal/` para reutilizarlo; el visor no cambia de comportamiento.
- Receta de 6 pasos y prueba de coherencia para agregar tipos (p. ej. `resumen_verificacion` de HU44).

**Orden de salida (obligatorio):** migración A (y B) → `legal:sync -- --excluir privacidad,aviso` → build y reinicio del backend → app. *Ya ejecutado en la base compartida.* Sin interruptor.

**Pruebas**
- Backend: `tsc` 0 · `oxlint` 0 · `vitest` 276 archivos / **5634** (base 5551).
- Frontend: `tsc` 0 · `expo lint` 0 · `vitest` 177 archivos / **2715** (base 2690) · `expo export` Android 7,5 MB.
- `test:hu45`: **38/38** · `test:rls:hu45`: **22/22** (contra Supabase real, cuentas desechables, limpieza en 0).
- Manual en Android (Sofía): modal, tocar fuera, Atrás y flecha, aceptar, otro servicio sin modal, conductor sin modal, solo lectura y sin conductor sin modal. iOS y lector de pantalla: cuando haya dispositivo.

**Fuera de este PR / pendiente**
- ~~T-28~~ **Publicada el 2026-11-06:** cláusula del conductor en `terminos-conductores` **1.1** (sección 6). Todos los conductores la aceptan al iniciar sesión.
- Revisión legal del texto (`[VERIFICAR]`/`[REVISIÓN LEGAL]`) por Santiago.
- No correr `legal:sync` sin `--excluir privacidad,aviso` mientras la política 2.1 y el aviso 1.3 (HU44) sigan sin corregir.
- R-12 (de HU23): las políticas de UPDATE de `mensajes` no limitan columnas.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

## Archivos compartidos tocados

| Área | Archivos | Avisar a |
|---|---|---|
| Chat (backend) | `backend/src/chat/**` (3 casos de uso, módulo, puerto/adaptador) | Quien mantenga HU23/HU22/HUM4 |
| Legal | `backend/src/legal/domain/{documento,codigos}.ts`, `application/aceptaciones.service.ts`, `backend/scripts/legal-sync.ts`, `legal/aviso-chat.md`, `legal/README.md` | HU32, HU28, HU33, **HU44**, Santiago |
| Base de datos | 2 migraciones nuevas (ya ejecutadas) | Quien ejecute migraciones; **HU44** (tipo nuevo después) |
| App | `frontend/src/features/chat/**`, `app/(app)/servicios/[id]/chat.tsx`, `core/legal/{documentos,MarkdownLegal}.ts(x)`, `app/legal/[doc].tsx` (código movido) | Equipo de la app |
| Pruebas | `backend/scripts/{probar-flujo,probar-rls,hu45-*}` y `package.json` | Quien corra las suites |

Mensajes de aviso A-1 a A-6: ver `tasks.md`.

## Mediciones frente a la línea base

| Medición | Base (T-00) | Final |
|---|---|---|
| Backend `tsc` | 0 errores | 0 errores |
| Backend `oxlint` | exit 0 | exit 0 |
| Backend `vitest` | 272 / 5551 | 276 / **5634** |
| Frontend `tsc` | 0 errores | 0 errores |
| Frontend `expo lint` | exit 0 | exit 0 |
| Frontend `vitest` | 175 / 2690 | 177 / **2715** |
| Frontend `expo export` Android | exit 0, 7,5 MB | exit 0, 7,5 MB |
| `test:hu45` / `test:rls:hu45` | — | 38/38 · 22/22 |

Ninguna medición empeora.
