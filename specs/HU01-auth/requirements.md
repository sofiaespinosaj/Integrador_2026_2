# HU01 — Registro e inicio de sesión · Requisitos

- **Historia:** Como usuario, quiero registrarme e iniciar sesión con correo/contraseña o Google para acceder de forma segura.
- **Prioridad:** Must Have
- **Criterios del backlog:** (1) JWT con *refresh tokens*; (2) RBAC; (3) aceptación explícita de términos y política de privacidad.
- **Estado:** Aprobado (Fase 1 SDD), con los cambios del 2026-09-24: bloque de Google (sección 2, «Inicio de sesión con Google») y decisiones de la sección 8.
- **Orden de implementación:** primero todo el flujo de correo/contraseña (RF-01 a RF-24); el bloque de Google (RF-25 a RF-32) se implementa después, cuando lo anterior funcione.

## 1. Glosario

| Término | Significado |
|---|---|
| **App** | Aplicación móvil Expo (React Native), ejecutada en Expo Go. |
| **API** | Backend NestJS. Única pieza que conoce la *service role key*. |
| **Supabase Auth** | Servicio que crea usuarios y emite los tokens. |
| **Access token** | JWT de Supabase, corta duración. Incluye `app_metadata.role`. |
| **Refresh token** | Token opaco de Supabase, un solo uso (rota en cada renovación). |
| **Rol** | `cliente`, `conductor` o `admin`, guardado en `app_metadata.role`. |
| **Usuario sin rol** | Cuenta autenticada cuyo token no trae `app_metadata.role` (por ejemplo, primer ingreso con Google). |
| **Publishable key** | Clave pública de Supabase (`sb_publishable_...`). Es pública por diseño; RLS protege los datos. |
| **Ruta protegida** | Endpoint de la API que exige un access token válido. |

## 2. Requisitos funcionales (EARS)

### Registro

- **RF-01** — Cuando la persona envía el formulario de registro con correo, contraseña, rol (`cliente` o `conductor`) y ambas casillas marcadas, el sistema debe crear la cuenta en Supabase Auth, asignar el rol en `app_metadata.role`, registrar las dos aceptaciones y devolver una sesión (access token + refresh token).
- **RF-02** — El formulario de registro de la App debe mostrar dos casillas **no premarcadas**: una para los términos y condiciones y otra para la política de privacidad, cada una con enlace al texto correspondiente.
- **RF-03** — Si la solicitud de registro llega a la API sin `aceptaTerminos = true` o sin `aceptaPrivacidad = true`, entonces el sistema debe rechazarla con `400` y no crear la cuenta. (La validación en la App no sustituye a la de la API.)
- **RF-04** — Cuando se crea la cuenta, el sistema debe insertar dos filas en `aceptaciones_politica` con el `user_id` del nuevo usuario: `tipo = 'terminos'`, `version = '1.0'` y `tipo = 'privacidad'`, `version = '1.0'`, sin desactivar RLS.
- **RF-05** — Si falla la asignación del rol o el registro de las aceptaciones después de crear el usuario, entonces el sistema debe eliminar el usuario recién creado y responder con error, de modo que no quede una cuenta sin rol o sin aceptaciones.
- **RF-06** — Si el rol enviado no es `cliente` ni `conductor` (incluido `admin`), entonces el sistema debe rechazar el registro con `400` y no crear la cuenta.
- **RF-07** — Si el correo ya pertenece a una cuenta, entonces el sistema debe rechazar el registro con `409` y el mensaje «Ya existe una cuenta con este correo».
- **RF-08** — Si la contraseña tiene menos de 8 caracteres o no contiene al menos una letra y un número, entonces el sistema debe rechazar el registro con `400` indicando la regla incumplida. La App debe validar la misma regla antes de enviar.
- **RF-09** — El sistema debe normalizar el correo (quitar espacios y pasar a minúsculas) antes de registrar o autenticar.

### Inicio de sesión

- **RF-10** — Cuando la persona envía correo y contraseña válidos, el sistema debe devolver una sesión con access token, refresh token, tiempo de expiración y los datos básicos del usuario (`id`, `email`, `role`).
- **RF-11** — Si el correo no existe o la contraseña no coincide, entonces el sistema debe responder `401` con el mismo mensaje en ambos casos: «Correo o contraseña incorrectos».
- **RF-12** — Si se supera el límite de intentos de inicio de sesión (ver RNF-05), entonces el sistema debe responder `429` con el mensaje «Demasiados intentos. Intenta de nuevo en unos minutos» sin consultar Supabase Auth.

### Sesión y renovación

- **RF-13** — Cuando la App recibe los tokens, debe guardarlos únicamente en `expo-secure-store`.
- **RF-14** — Cuando una petición de la App a una ruta protegida recibe `401`, la App debe llamar una sola vez a `POST /auth/refresh` con el refresh token, guardar los nuevos tokens y reintentar la petición original una vez.
- **RF-15** — Si la renovación falla (refresh token inválido, vencido, ya usado o revocado), entonces la App debe borrar los tokens del dispositivo y llevar a la pantalla de inicio de sesión con el mensaje «Tu sesión expiró. Inicia sesión de nuevo».
- **RF-16** — Mientras varias peticiones reciben `401` al mismo tiempo, la App debe hacer una sola renovación y reutilizar su resultado para todas (evita gastar el refresh token dos veces).
- **RF-17** — Cuando se abre la App y existe una sesión guardada, la App debe validar la sesión (renovándola si el access token venció) y entrar directo al Home del rol; si no se puede validar, debe mostrar el inicio de sesión.

### Cierre de sesión

- **RF-18** — Cuando la persona cierra sesión, la App debe llamar a `POST /auth/logout`, el sistema debe revocar en Supabase el refresh token de esa sesión, y la App debe borrar los tokens del dispositivo aunque la llamada a la API falle.

### Control de acceso por roles (RBAC)

- **RF-19** — El sistema debe verificar la firma, emisor, audiencia y expiración del JWT de Supabase en cada ruta protegida; si el token falta o no es válido, debe responder `401`.
- **RF-20** — El sistema debe tomar el rol exclusivamente de `app_metadata.role` del token (nunca de `user_metadata` ni del cuerpo de la petición).
- **RF-21** — Si una ruta exige un rol y el rol del token no está entre los permitidos, entonces el sistema debe responder `403` con el mensaje «No tienes permiso para esta acción».
- **RF-22** — El sistema debe exponer `GET /me` (cualquier usuario autenticado; devuelve `id`, `email`, `role`) y `GET /admin/ping` (solo `admin`) como rutas de prueba del RBAC.
- **RF-23** — Cuando se inicia sesión, la App debe mostrar el Home correspondiente al rol (`cliente`, `conductor` o `admin`). Los Home de esta HU son pantallas mínimas con saludo, rol y botón de cerrar sesión.

### Usuario sin rol

- **RF-33** — Mientras el token de la persona no traiga `app_metadata.role`, el sistema solo debe permitirle llamar a `POST /auth/complete-registration` y `POST /auth/logout`; cualquier otra ruta protegida debe responder `403` con el mensaje «Completa tu registro para continuar».

### Administrador inicial

- **RF-24** — La cuenta existente `flashwashlavaautos@gmail.com` debe quedar con `app_metadata.role = 'admin'` mediante un script SQL de una sola vez, que se ejecuta solo con aprobación explícita (se incluirá en `tasks.md`).

### Inicio de sesión con Google (se implementa después del flujo de correo/contraseña)

- **RF-25** — Cuando la persona toca «Continuar con Google», la App debe iniciar el flujo OAuth web con PKCE de Supabase (`signInWithOAuth` con `skipBrowserRedirect`) y abrir la pantalla de Google con `expo-web-browser`, usando como `redirectTo` la URL que genera `expo-auth-session` para Expo Go. No se usa `@react-native-google-signin`.
- **RF-26** — Cuando Google devuelve el código de autorización, la App debe canjearlo con `exchangeCodeForSession` y guardar el access token y el refresh token resultantes en `expo-secure-store`, igual que en el login con contraseña. A partir de ahí, la renovación y el cierre de sesión usan la API (RF-14 a RF-18).
- **RF-27** — La App debe usar `supabase-js` únicamente para `signInWithOAuth` y `exchangeCodeForSession`, sin persistir ni renovar sesiones por su cuenta.
- **RF-28** — Si la persona cancela o cierra la pantalla de Google, entonces la App debe quedarse en el login sin crear sesión y sin mostrar un error.
- **RF-29** — Cuando la sesión obtenida con Google no trae `app_metadata.role`, la App debe mostrar la pantalla «Completa tu registro», con la elección `cliente` / `conductor` y las dos casillas no premarcadas de RF-02. La pantalla también ofrece cerrar sesión.
- **RF-30** — Cuando la persona envía «Completa tu registro», el sistema debe exponer `POST /auth/complete-registration`, que valida el rol (`cliente` o `conductor`) y las dos aceptaciones con las mismas reglas de RF-03 y RF-06, inserta las dos filas de RF-04 y asigna el rol en `app_metadata.role`. Después, la App debe renovar la sesión (`POST /auth/refresh`) para que el nuevo JWT traiga el rol, y entrar al Home del rol.
- **RF-31** — Si una cuenta que ya tiene rol llama a `POST /auth/complete-registration`, entonces el sistema debe responder `409` con el mensaje «Tu registro ya está completo» sin cambiar el rol.
- **RF-32** — Cuando una persona con cuenta de correo/contraseña entra con Google usando el mismo correo, el sistema debe tratarla como la misma cuenta (vinculación automática de identidades de Supabase): mismo `id`, mismo rol y sin pasar por «Completa tu registro».

## 3. Criterios de aceptación (Dado / Cuando / Entonces)

**CA-01 — Registro exitoso de cliente** *(RF-01, RF-04)*
- **Dado** un correo no registrado, una contraseña `Lavado2026`, rol `cliente` y ambas casillas marcadas
- **Cuando** envío el registro
- **Entonces** recibo `201` con access y refresh token, el usuario existe en `auth.users` con `app_metadata.role = 'cliente'`, hay dos filas en `aceptaciones_politica` (`terminos` y `privacidad`, versión `1.0`) con su `user_id`, y la App me lleva al Home de cliente.

**CA-02 — Registro exitoso de conductor** *(RF-01, RF-04)*
- **Dado** los mismos datos con rol `conductor`
- **Cuando** envío el registro
- **Entonces** ocurre lo mismo que en CA-01 con `role = 'conductor'` y la App me lleva al Home de conductor.

**CA-03 — Registro sin aceptar términos** *(RF-02, RF-03)*
- **Dado** el formulario con la casilla de términos sin marcar
- **Cuando** intento registrarme
- **Entonces** la App deshabilita el envío o muestra «Debes aceptar los términos y condiciones»; y si la petición llega a la API con `aceptaTerminos = false`, recibo `400` y no se crea el usuario ni ninguna fila en `aceptaciones_politica`.

**CA-04 — Registro sin aceptar privacidad** *(RF-03)*
- Igual que CA-03 con la política de privacidad; mensaje «Debes aceptar la política de privacidad».

**CA-05 — Casillas no premarcadas** *(RF-02)*
- **Dado** que abro la pantalla de registro
- **Entonces** ambas casillas aparecen sin marcar.

**CA-06 — Correo ya registrado** *(RF-07)*
- **Dado** un correo que ya tiene cuenta
- **Cuando** intento registrarme con él (en cualquier combinación de mayúsculas/minúsculas)
- **Entonces** recibo `409` «Ya existe una cuenta con este correo» y no se crean filas nuevas.

**CA-07 — Contraseña débil** *(RF-08)*
- **Dado** las contraseñas `abc123` (corta), `abcdefgh` (sin números) o `12345678` (sin letras)
- **Cuando** intento registrarme
- **Entonces** recibo `400` con el mensaje «La contraseña debe tener mínimo 8 caracteres e incluir letras y números» y no se crea la cuenta.

**CA-08 — Intento de registrarse como admin** *(RF-06)*
- **Dado** una petición directa a la API con `rol = 'admin'` (o cualquier valor distinto de `cliente`/`conductor`)
- **Cuando** la envío
- **Entonces** recibo `400` y no se crea la cuenta. La App no ofrece la opción `admin`.

**CA-09 — Login correcto** *(RF-10, RF-13)*
- **Dado** una cuenta existente
- **Cuando** inicio sesión con su correo y contraseña
- **Entonces** recibo `200` con la sesión, los tokens quedan en SecureStore y entro al Home de mi rol.

**CA-10 — Login incorrecto sin revelar el correo** *(RF-11)*
- **Dado** (a) un correo inexistente, o (b) un correo existente con contraseña equivocada
- **Cuando** inicio sesión
- **Entonces** en ambos casos recibo `401` con exactamente el mismo cuerpo: «Correo o contraseña incorrectos».

**CA-11 — Límite de intentos de login** *(RF-12)*
- **Dado** que ya hice 5 intentos de login desde el mismo origen en menos de 15 minutos
- **Cuando** hago el sexto
- **Entonces** recibo `429` con el mensaje de demasiados intentos, aunque la contraseña sea correcta.

**CA-12 — Access token vencido se renueva solo** *(RF-14)*
- **Dado** una sesión con access token vencido y refresh token válido
- **Cuando** la App llama a `GET /me`
- **Entonces** la App recibe `401`, llama a `POST /auth/refresh`, guarda el nuevo par de tokens, reintenta `GET /me` y la persona ve el resultado sin notar el cambio. El refresh token anterior deja de servir en cuanto se usa el nuevo (ver L-05).

**CA-13 — Refresh token inválido o revocado cierra la sesión** *(RF-15)*
- **Dado** un access token vencido y un refresh token revocado (por ejemplo, tras un logout) o ya usado
- **Cuando** la App hace una petición protegida
- **Entonces** `POST /auth/refresh` responde `401`, la App borra los tokens y muestra el login con «Tu sesión expiró. Inicia sesión de nuevo». No hay un segundo intento de renovación.

**CA-14 — Cliente o conductor en ruta de admin** *(RF-21)*
- **Dado** una sesión válida con rol `cliente` o `conductor`
- **Cuando** llamo a `GET /admin/ping`
- **Entonces** recibo `403` «No tienes permiso para esta acción».

**CA-15 — Admin en ruta de admin** *(RF-21, RF-24)*
- **Dado** la sesión de `flashwashlavaautos@gmail.com` después de ejecutar el script de rol
- **Cuando** llamo a `GET /admin/ping`
- **Entonces** recibo `200`.

**CA-16 — Ruta protegida sin token o con token alterado** *(RF-19)*
- **Dado** una petición a `GET /me` sin cabecera `Authorization`, con un token mal formado o con la firma alterada
- **Entonces** recibo `401`.

**CA-17 — Entrada directa al abrir la App** *(RF-17)*
- **Dado** que inicié sesión y cerré la App sin cerrar sesión
- **Cuando** la vuelvo a abrir (aunque el access token haya vencido, si el refresh token sigue válido)
- **Entonces** entro directo al Home de mi rol sin ver el login.

**CA-18 — Cerrar sesión** *(RF-18)*
- **Dado** una sesión activa
- **Cuando** toco «Cerrar sesión»
- **Entonces** vuelvo al login, SecureStore queda vacío y, si alguien intenta usar el refresh token anterior en `POST /auth/refresh`, recibe `401`.

**CA-19 — El rol no se puede manipular** *(RF-20)*
- **Dado** un usuario `cliente`
- **Cuando** intenta cambiar su rol (por ejemplo, actualizando `user_metadata.role = 'admin'` con la clave pública de Supabase)
- **Entonces** su token sigue indicando `app_metadata.role = 'cliente'` y `GET /admin/ping` sigue respondiendo `403`.

**CA-20 — Primer ingreso con Google** *(RF-25, RF-26, RF-29, RF-30, RF-33)*
- **Dado** una cuenta de Google cuyo correo no existe en LavaCarTi
- **Cuando** toco «Continuar con Google», elijo la cuenta y autorizo
- **Entonces** vuelvo a la App y veo «Completa tu registro»; mientras tanto, `GET /me` responde `403` «Completa tu registro para continuar».
- **Y cuando** elijo `conductor`, marco ambas casillas y envío
- **Entonces** `POST /auth/complete-registration` responde `200`, el usuario queda con `app_metadata.role = 'conductor'`, hay dos filas en `aceptaciones_politica` (`terminos` y `privacidad`, versión `1.0`), la App renueva la sesión y entro al Home de conductor.

**CA-21 — Completar registro sin casillas o con rol inválido** *(RF-30)*
- **Dado** que estoy en «Completa tu registro»
- **Cuando** envío sin alguna casilla marcada, o llamo a la API con `rol = 'admin'`
- **Entonces** recibo `400`, no se asigna rol y no se crean filas en `aceptaciones_politica`.

**CA-22 — Ingreso posterior con Google** *(RF-26, RF-31)*
- **Dado** una cuenta de Google que ya completó su registro como `cliente`
- **Cuando** vuelvo a entrar con Google
- **Entonces** entro directo al Home de cliente sin ver «Completa tu registro», y no se crean filas nuevas en `aceptaciones_politica`. Si llamo a `POST /auth/complete-registration`, recibo `409`.

**CA-23 — Cancelar en la pantalla de Google** *(RF-28)*
- **Dado** que toqué «Continuar con Google»
- **Cuando** cierro la pantalla de Google o toco «Cancelar»
- **Entonces** vuelvo al login, no se guarda ningún token en SecureStore y no aparece un mensaje de error.

**CA-24 — Correo con contraseña que luego entra con Google** *(RF-32)*
- **Dado** una cuenta registrada con correo/contraseña y rol `cliente`, cuyo correo es también una cuenta de Google
- **Cuando** entro con Google usando ese correo
- **Entonces** entro directo al Home de cliente; en `auth.users` sigue existiendo un solo usuario con ese correo (mismo `id`), ahora con las identidades `email` y `google`; y puedo seguir entrando también con mi contraseña.

**CA-25 — Usuario sin rol no pasa de «Completa tu registro»** *(RF-17, RF-33)*
- **Dado** que entré con Google por primera vez y cerré la App sin completar el registro
- **Cuando** la vuelvo a abrir
- **Entonces** veo otra vez «Completa tu registro» (no el Home), y puedo cerrar sesión desde ahí.

## 4. Requisitos no funcionales

### Seguridad
- **RNF-01** — La *service role key* solo existe en el backend (`.env` fuera del repositorio). La App solo conoce `EXPO_PUBLIC_API_URL`, la URL de Supabase y la *publishable key* (pública por diseño, necesaria para el flujo de Google). Ninguna llave secreta va en el bundle de la App.
- **RNF-02** — Los tokens de la App se guardan solo en `expo-secure-store`, nunca en AsyncStorage ni en logs.
- **RNF-03** — Los tokens los emite Supabase Auth; la API no firma JWT propios. RLS permanece activo en todas las tablas.
- **RNF-04** — La API no registra en logs contraseñas, tokens ni el cuerpo completo de las peticiones de `/auth/*`.
- **RNF-05** — *Rate limit*: máximo **5 intentos de login por IP en 15 minutos** y **10 registros por IP por hora**; al exceder, `429`. (Se suma a los límites propios de Supabase Auth.)
- **RNF-06** — El access token dura lo configurado en Supabase (por defecto 1 hora); el refresh token rota en cada uso (comportamiento nativo de Supabase).
- **RNF-07** — La API rechaza campos no declarados en los DTO (lista blanca), para que no se pueda colar `role` o `app_metadata` en el cuerpo.

### Mensajes e idioma
- **RNF-08** — Todos los mensajes visibles para la persona (App y respuestas de error de la API) están en español, son claros y no exponen detalles internos (trazas, mensajes crudos de Supabase).
- **RNF-09** — Las respuestas de error de la API tienen un formato uniforme: `{ statusCode, message }`.

### Compatibilidad y operación
- **RNF-10** — La App funciona en Expo Go en un celular físico; solo usa librerías compatibles con Expo Go.
- **RNF-11** — La App se conecta a la API por la IP de red local definida en `EXPO_PUBLIC_API_URL`.
- **RNF-12** — Las pruebas unitarias (guards y servicio de auth) y e2e (endpoints) del backend pasan con `npm test` / `npm run test:e2e`.

## 5. Fuera de alcance

- OCR de cédula (HU02), reconocimiento facial (HU31) y creación del perfil en `clientes` / `conductores`.
- Aprobación del conductor por el administrador (HU04).
- Cambios en el esquema de la base de datos.

## 6. Mejoras futuras

- **Recuperación de contraseña** por correo (requiere *deep link* de vuelta a la App).
- Cierre de sesión en todos los dispositivos.
- Re-aceptación de términos cuando cambie la versión (`version` > `1.0`).
- Revocación inmediata del access token al cerrar sesión (ver L-01).
- Verificación del correo con código OTP de 6 dígitos en el registro con contraseña (mitiga L-02; requiere configurar un SMTP propio en Supabase).
- Pantalla o endpoint para crear administradores (hoy se hace por SQL; ver design.md §2.1).

## 7. Supuestos y limitaciones conocidas

- **S-00** — Las cuentas de correo/contraseña se crean ya confirmadas (`email_confirm: true`), sin correo de verificación (decisión 8.1).
- **S-01** — El registro revela que un correo ya existe (RF-07), porque el backlog pide ese caso. El login sí oculta si el correo existe (RF-11). El *rate limit* de registro reduce el riesgo de enumeración.
- **S-02** — Una cuenta recién registrada queda sin fila en `clientes` / `conductores` hasta HU02; los módulos siguientes deben tolerarlo.
- **L-01** — Al cerrar sesión se revoca el refresh token, pero el access token ya emitido sigue siendo válido hasta que vence (máx. 1 hora), porque la API lo verifica localmente con JWKS. La App lo borra, así que solo importaría si el token se hubiera filtrado.
- **L-02** — Riesgo de *pre-account takeover* por combinar la decisión 8.1 con la vinculación automática de RF-32: como no se verifica el correo en el registro con contraseña, alguien podría registrar primero el correo de otra persona; si esa persona después entra con Google, la cuenta queda vinculada y quien la registró conserva acceso con su contraseña. **Aceptado para el MVP** (2026-09-24); la mitigación es la verificación del correo con OTP (mejora futura).
- **L-03** — Como la App tiene la *publishable key*, alguien podría crear una cuenta llamando directamente a Supabase Auth, sin pasar por la API. Esa cuenta queda sin rol, así que RF-33 la obliga a pasar por «Completa tu registro» (rol permitido + aceptaciones) antes de usar cualquier otra ruta.
- **L-04** — El *rate limit* de RNF-05 aplica al login con contraseña (pasa por la API). El login con Google va directo a Supabase y queda sujeto a los límites propios de Supabase Auth.
- **L-05** — Comportamiento nativo de Supabase: el refresh token **anterior** sigue siendo aceptado mientras el nuevo no se haya usado (tolerancia a respuestas perdidas en la red). En cuanto se usa el nuevo, el anterior se rechaza (`refresh_token_already_used` → `401`). Verificado en T11 (2026-09-24).
- **L-06** — Supabase Auth rechaza cualquier dirección de regreso cuyo host sea una IP (salvo `127.0.0.1`), antes de revisar la lista de Redirect URLs, y manda a su *Site URL* (`localhost`) (código de `IsRedirectURLValid` en `supabase/auth`). En Expo Go por red local la dirección es `exp://<IP>:8081`, así que **el inicio con Google en Expo Go exige `npx expo start --tunnel`** (`exp://<id>.exp.direct`, cubierta por `exp://**`). Con túnel la App no deduce la IP del backend, así que se define `EXPO_PUBLIC_API_URL`. Si se intenta con IP, la App avisa antes de abrir Google. Descubierto el 2026-09-25.

## 8. Decisiones tomadas (2026-09-24)

1. **Confirmación de correo:** opción (a). La API crea el usuario ya confirmado y el registro devuelve la sesión de inmediato. Ver L-02.
2. **Rate limit:** 5 logins cada 15 minutos y 10 registros por hora, por IP (RNF-05).
3. **Textos legales:** todavía no existen. La App muestra un texto provisional, marcado visiblemente como «Texto provisional — no válido legalmente», para términos y para privacidad.
4. **Google:** se incluye en esta HU como bloque aparte (RF-25 a RF-32), implementado después del flujo de correo/contraseña.
