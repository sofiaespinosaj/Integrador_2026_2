# HU33 · Entrega 3 — Página web pública para eliminar la cuenta

- **Estado:** **aplazada al siguiente sprint** (decisión de Sofía, 2026-10-06). Propuesta lista, sin aprobar y sin código. La HU33 se cierra con las entregas 1 y 2.
- **Cuándo retomarla:** al decidir publicar en Google Play y dónde se despliega el backend. Sin esa URL estable la página no sirve para Play Console.
- **Qué pasa mientras tanto:** una cuenta sin perfil (entró con Google y no eligió rol) no puede eliminarse dentro de la app. Si se publica en Play sin este enlace, no se cumple la política de eliminación de cuentas (ver [README.md](README.md)).
- **Decisiones de Sofía (2026-10-06):** la página la **sirve el backend**; se **construye y prueba en local primero**, el hosting se decide después.
- **Requisitos que cumple:** RF-60, RF-61, RF-62 de [requirements.md](requirements.md) y la exigencia de Google Play (enlace web funcional que nombre la app y permita pedir la eliminación sin reinstalarla).

## 1. Diseño

**Ruta pública:** `GET /eliminar-cuenta` devuelve **una sola página HTML** (sin build, sin framework) con CSS y JS en línea. Misma URL en local y en producción; solo cambia el dominio.

**Flujo de la página (todo en español, nombra «LavaCarTi / FlashWash»):**
1. Explica qué se borra y qué se conserva (mismos textos de la app, tomados de una sola fuente en el backend para que no diverjan) y enlaza la política de privacidad.
2. Prueba de titularidad: botón **«Continuar con Google»** y formulario **correo y contraseña**, ambos con `@supabase/supabase-js` cargado desde un CDN permitido, que habla directo con Supabase. El backend no recibe contraseñas.
3. Con sesión iniciada, pide escribir `ELIMINAR` y llama a **`DELETE /cuenta/web`** con el token de esa sesión (mismo origen, **sin CORS**).
4. Muestra el resultado con los mismos mensajes que la app: éxito (con aviso de Didit pendiente si aplica), bloqueos 409 con su texto, 403 administrador, error genérico.

**Backend:**
- `CuentaController` gana `DELETE /cuenta/web`: **el mismo caso de uso**, con `canal = 'web'` (la tabla ya lo admite). Mismos decoradores y mismo límite por IP que `DELETE /cuenta`. **No hay otro camino de borrado**: el id sale solo del token.
- Nuevo `PaginaEliminacionController` (público) que sirve el HTML e inyecta `SUPABASE_URL` y `SUPABASE_PUBLISHABLE_KEY` desde el entorno. La llave publicable es pública por diseño; **no se escribe en el repo** y la llave de servicio nunca sale del backend.
- Cabeceras de la página: `Content-Security-Policy` restrictiva (scripts solo propios en línea y el CDN elegido, `connect-src` solo Supabase y el propio origen), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store`.

**Uniformidad (RF-62):** no existe campo «correo a eliminar»: se elimina la cuenta con la que se inicia sesión, así que no se puede averiguar si un correo existe. Los errores de inicio de sesión muestran siempre «Correo o contraseña incorrectos».

**Ajustes de Supabase/Google (los haces tú, cuando haya URL final):** agregar `<URL>/eliminar-cuenta` a las *Redirect URLs* de Supabase. Para pruebas locales, `http://localhost:3000/eliminar-cuenta`. El cliente de Google en Google Cloud ya redirige a Supabase; no cambia.

**Enlace en la app (después, con la URL real):** enlace discreto «Eliminar mi cuenta» en las pantallas previas al perfil que abre la página con `Linking.openURL`. URL por variable `EXPO_PUBLIC_URL_ELIMINAR_CUENTA`; si no está definida, el enlace no se muestra.

## 2. Tareas

| # | Tarea | Verificación |
|---|---|---|
| T32 | Spec aprobada (este archivo) | Sofía aprueba |
| T33 | `DELETE /cuenta/web` + pruebas unitarias y e2e (canal `web`, mismos bloqueos, 401 sin token, admin 403, límite) | `tsc`, unitarias, e2e sin empeorar la línea base |
| T34 | `PaginaEliminacionController` + HTML + cabeceras + variables de entorno en `.env.example`; prueba e2e (200, HTML en español, sin llaves de servicio, cabeceras, sin `undefined`) | e2e + inspección del HTML servido |
| T35 | Prueba local con cuenta **desechable** (Google y correo/contraseña) en el puerto 3100, con redirect URL local registrada por Sofía | 👤 Sofía confirma antes de escribir en la base; solo cuentas temporales |
| T36 | Enlace en la app hacia la página (variable de entorno) + prueba de contrato | `tsc`, pruebas y lint de la app sin empeorar |
| T37 | README y aviso al equipo; lista de lo que hay que hacer al desplegar (URL en Play Console, Supabase, formulario «Seguridad de los datos») | Revisión |

## 3. Fuera de alcance / pendientes ajenos
- Elegir hosting del backend (sin él la URL no es estable y Play Console no puede usarla).
- Texto legal de la política de privacidad sobre lo que se conserva (`legal/` no se toca).
- Una página de «solicitar por correo» para quien no puede iniciar sesión: **no se propone** (obliga a verificar titularidad por otro canal y a enviar correos; sin SMTP).

## 4. Dos puntos a confirmar
1. **CDN de `supabase-js`:** `cdn.jsdelivr.net/npm/@supabase/supabase-js@2` (con integridad SRI fijada a una versión exacta). Alternativa: copiar el archivo al backend para no depender de un CDN. Recomiendo el CDN con versión fija y SRI.
2. **Quien inicia sesión con Google y nunca creó perfil** es el caso principal de esta página; `DELETE /cuenta` ya lo admite (RF-06), no requiere cambios.
