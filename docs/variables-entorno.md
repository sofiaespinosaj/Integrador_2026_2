# Variables de entorno

> Salen del código y de los `.env.example` (nunca se muestran valores). «Secreta» = no puede ir al repositorio ni a un bundle público.
> «Si falta» describe lo que hace el código; lo no confirmado lleva **(por confirmar)**.

## Dónde se configura cada componente

| Componente | Archivo real (ignorado por git) | Plantilla | Cómo se carga |
|---|---|---|---|
| Backend NestJS | `backend/.env` (si no existe, `.env` de la raíz) | `backend/.env.example` | `ConfigModule` con `envFilePath: ['.env','../.env']`; en Docker, `env_file: ./backend/.env` |
| `runt_service` | Las mismas variables, **tomadas del mismo `backend/.env`** (`env_file` en `docker-compose.yml`) | (ninguna propia) | `os.getenv` en `runt_service/app/config.py` y workers |
| `ocr_service` | Ninguna | — | No lee variables de entorno (solo `PORT` fija en el Dockerfile) |
| App móvil (Expo) | `frontend/.env.local` | `frontend/.env.example` | Variables `EXPO_PUBLIC_*` incrustadas en el bundle al compilar/iniciar |
| Panel admin (Vite) | `dashboard/.env` | `dashboard/.env.example` | `import.meta.env.VITE_*`, incrustadas en el build |
| Sitio legal | — | — | No usa variables (`legal/site/build.mjs`) |

> Ojo: el `.env.example` **de la raíz** quedó desactualizado (ver §7). La plantilla vigente del backend es `backend/.env.example`.

## 1. Backend (`backend/.env`)

El API **no arranca** si falta una variable obligatoria (`config/env.validation.ts`); con `NODE_ENV=test` solo se exigen las tres de Supabase.

### Núcleo

| Variable | Para qué sirve | Obligatoria | Defecto en el código | Secreta | Si falta | Valor recomendado en producción |
|---|---|---|---|:-:|---|---|
| `SUPABASE_URL` | URL del proyecto Supabase | **Sí** | — | No | No arranca | URL del proyecto de producción |
| `SUPABASE_PUBLISHABLE_KEY` | Clave pública (login, refresh, operaciones con el token del usuario) | **Sí** | — | No (pública por diseño) | No arranca | La del proyecto de producción |
| `SUPABASE_SERVICE_ROLE_KEY` | Clave de servicio: salta RLS | **Sí** | — | **Sí** | No arranca | La del proyecto de producción; solo en el backend y en `runt_service`; rotarla si se filtra |
| `PORT` | Puerto HTTP | No | `3000` | No | Usa 3000 | `3000` |
| `NODE_ENV` | Modo de ejecución | No | — (no está en `.env.example`) | No | Ver nota | **`production`**. De esto depende que el webhook de Didit exija su secreto (ver `DIDIT_WEBHOOK_SECRET`). El Dockerfile y el Compose no lo fijan |
| `DASHBOARD_ORIGIN` | Origen(es) del panel permitidos por CORS, separados por coma | No | — | No | CORS apagado: el panel no puede llamar a la API desde otro origen | Solo el dominio HTTPS del panel (sin comodín) |
| `REDIS_URL` | Redis para ofertas y lock de asignación | No | `redis://127.0.0.1:6379` | Si lleva contraseña, sí | Cae a memoria del proceso (sin lock compartido entre instancias) | `redis://redis:6379` en Compose; con contraseña si Redis se expone. **No está en `.env.example` ni en el Compose del backend**: dentro del contenedor, `127.0.0.1` no es el Redis, así que sin definirla opera en memoria **(por confirmar)** en el despliegue real |
| `OCR_SERVICE_URL` | URL del microservicio OCR | No | `http://localhost:8000` | No | Usa localhost (falla en contenedor) | El Compose la fija en `http://ocr-service:8000` |
| `RUNT_SERVICE_URL` | URL del microservicio RUNT | No (ver nota) | `http://localhost:8001` | No | Usa localhost | El Compose la fija en `http://runt-service:8001` |
| `RUNT_SERVICE_API_KEY` | Clave que el backend envía en `X-API-Key` al RUNT; también la valida `runt_service` | No (**riesgo**) | **Tiene un valor por defecto escrito en el código** (backend y `runt_service`) | **Sí** | Backend y servicio usan el mismo valor por defecto, que es público en el repositorio | Definir un valor largo y aleatorio **igual en ambos** (se comparten por el mismo `.env`) |

### Identidad (Didit)

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `DIDIT_API_URL` | URL de la API de Didit | No | `https://verification.didit.me` | No | Usa el defecto | El defecto |
| `DIDIT_API_KEY` | Clave de API | Sí para verificar identidad | cadena vacía | **Sí** | Las sesiones de verificación fallan (**por confirmar** el mensaje) | Clave de producción |
| `DIDIT_WORKFLOW_ID` | Flujo de verificación de cédula/rostro | Sí para verificar | vacía | No | Idem | El de producción |
| `DIDIT_LICENSE_WORKFLOW_ID` | Flujo de licencia de conducción | Sí para licencias | vacía | No | Idem | El de producción |
| `DIDIT_WEBHOOK_SECRET` | Secreto del webhook entrante | **Sí en producción** | — | **Sí** | Con `NODE_ENV=production`: rechaza el webhook; en otro modo: lo acepta sin verificar | Definirlo y configurarlo igual en el panel de Didit |
| `RETENCION_BIOMETRICOS_DIAS` | Días que se conservan fotos de cédula y rostro | No | `30` | No | 30 | `30` (coincide con la política legal) |

### Cuenta y retención

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `CUENTA_MARCA_DIAS` | Días que se conserva la marca de una cuenta eliminada | No | `8` | No | 8 | `8` (duración del JWT + 1 día, según `.env.example`) |
| `CUENTA_ELIMINAR_LIMITE` | Intentos de `DELETE /cuenta` por IP cada 15 min | No | `5` | No | 5 | **No definirla** (el propio `.env.example` lo indica; solo para `test:hu33`) |

### Pagos y datos bancarios

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `MEGAPAGOS_API_URL` | URL base de la API de Megapagos | **Sí** (fuera de `test`) | — | No | No arranca. Debe empezar por `https://` o el arranque falla | URL de producción |
| `MEGAPAGOS_USER` | Usuario del comercio | **Sí** | — | **Sí** | No arranca | De producción |
| `MEGAPAGOS_PASS` | Contraseña del comercio (si lleva `$`, escribir `$$`) | **Sí** | — | **Sí** | No arranca | De producción |
| `MEGAPAGOS_RETURN_URL` | URL **pública** de `GET /pagos/megapagos/retorno` de este backend | **Sí** | — | No | No arranca | `https://<dominio-api>/pagos/megapagos/retorno` |
| `MEGAPAGOS_USER_ID` | Id de comercio | No | El que devuelve el login | No | Usa el del login | Solo si Megapagos lo exige |
| `BANCARIO_ENCRYPTION_KEY` | Clave AES-256-GCM (64 caracteres hex) para cifrar números de cuenta | **Sí** (fuera de `test`) | — | **Sí** | No arranca | Generada aleatoriamente y **respaldada**: perderla deja ilegibles las cuentas guardadas |

### Notificaciones por correo y SMS

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Cuenta de Twilio (SMS/correo vía SendGrid) | No | — | **Sí** (`AUTH_TOKEN`) | Sin Twilio no se envían esos avisos (**por confirmar** si cae a otro canal) | Según proveedor elegido |
| `TWILIO_FROM_EMAIL` | Remitente de los correos | No | `SMTP_USER`, y si no, un correo fijo escrito en el código | No | Usa el respaldo | Un remitente propio verificado |
| `SENDGRID_API_KEY` | Opción 1 de correo | No | — | **Sí** | Se prueba la siguiente opción | Una sola opción de correo |
| `RESEND_API_KEY` | Opción 2 de correo | No | — | **Sí** | Idem | — |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Opción 3 (SMTP) | No | `smtp.gmail.com`, `465`, —, — | **Sí** (`SMTP_PASS`) | Sin correo si no hay ninguna opción completa **(por confirmar)** | Un proveedor transaccional, no una cuenta personal de Gmail |
| `ADMIN_ALERT_EMAIL` | Destinatario de alertas al administrador (p. ej. devoluciones) | No | Cadena de respaldo: `ADMIN_NOTIFICATION_EMAIL` → `ADMIN_EMAIL` → `SMTP_USER` → **un correo fijo escrito en el código** | No | Las alertas van a ese correo fijo | Definirlo siempre |
| `ADMIN_NOTIFICATION_EMAIL`, `ADMIN_EMAIL` | Alias antiguos de la anterior | No | — | No | Ver arriba | No usar; **no están en `.env.example`** |

### IA y visión (apagadas por defecto)

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `VISION_BASE_URL`, `VISION_MODEL`, `VISION_API_KEY` | Proveedor de visión compatible con OpenAI | No | — | **Sí** (`API_KEY`) | Revisión de contenido y detector de daños quedan apagados | Dejar **vacías** hasta tener respuesta escrita del proveedor y textos legales (según el propio `.env.example`) |
| `VISION_ACTIVA` | Interruptor de la revisión «¿es un vehículo?» (HU13) | No | Activo si las tres `VISION_*` están completas; solo `false` lo apaga | No | — | `false` |
| `DANOS_IA_ACTIVA` | Detector de daños del reporte inicial (HU15) | No | apagado | No | Reportes en modo manual | **No definirla** / `false` |
| `DANOS_TIMEOUT_MS` | Tiempo máximo por llamada (1000–90000) | No | `60000` | No | 60000 | — |
| `DANOS_MAX_LLAMADAS` | Llamadas por servicio (1–100) | No | `6` | No | 6 | — |
| `DANOS_MAX_TOKENS` | Tokens por servicio (1000–1 000 000) | No | `40000` | No | 40000 | — |
| `DANOS_MAX_RONDAS` | Rechazos del cliente antes de escalar (1–10) | No | `3` | No | 3 | — |
| `DANOS_PRECIO_USD_POR_MILLON`, `DANOS_ALERTA_MENSUAL_USD` | Alerta mensual de gasto (hacen falta las dos) | No | — | No | Sin alerta | Definir ambas si se enciende la IA |
| `COMPARATIVO_IA_ACTIVA` | Comparador inicial vs. final (HU19) | No | apagado | No | Modo manual | **No definirla** / `false` |
| `COMPARATIVO_PROMPT_CALIBRADO` | Versión de prompt calibrada (p. ej. `comparativo-v1`) | Solo si se enciende | — | No | Comparador apagado (`COMPARATIVO_PROMPT_SIN_CALIBRAR`) | — |
| `COMPARATIVO_IA_CLIENTES_PERMITIDOS` | Ids de cliente a los que se aplica; vacío = ninguno; `*` = todos | No | vacío | No | La IA no se aplica a nadie | Vacío hasta autorización explícita |
| `COMPARATIVO_MAX_LLAMADAS`, `COMPARATIVO_MAX_TOKENS` | Topes por servicio | No | `20`, `90000` | No | Los defectos | — |

### Funciones con interruptor

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `RESUMEN_REGULATORIO_ACTIVO` | Resumen de verificación del conductor visible al cliente (hoy **simulado**) | No | apagado (solo el valor exacto `true` lo enciende) | No | Apagado | `false` hasta tener texto legal y un puerto real. Cambiarla exige **recrear** el contenedor |
| `FOTO_CONDUCTOR_OBLIGATORIA` | Foto de perfil obligatoria del conductor (RF-15) | No | apagado | No | Apagado | `false` hasta correr el conteo previo de conductores sin foto; la cláusula legal ya está publicada (`terminos_conductor 1.1`). Recrear el contenedor al cambiarla |
| `OPENWEATHER_API_KEY` | Clima para recordatorios predictivos | No | vacía | **Sí** | Sin clima, los recordatorios no se pueden evaluar por lluvia **(por confirmar)** | La clave real |
| `UMBRAL_PROBABILIDAD_LLUVIA` | Umbral (0–1) para posponer | No | `0.5` | No | 0.5 | `0.5` |
| `SIMULAR_CLIMA_FAVORABLE` | Fuerza clima favorable para pruebas | No | apagado | No | Apagado | **No definirla** en producción |

## 2. `runt_service` (microservicio Python)

Lee las variables del mismo `backend/.env` y las siguientes (valores en `runt_service/app/config.py` y workers):

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `REDIS_URL` | Cola de trabajos | Sí | `redis://redis:6379/0` | Si tiene clave | Sin Redis no procesa | El del Compose |
| `PORT` | Puerto | No | `8001` | No | 8001 | `8001` |
| `NUM_WORKERS` | Trabajadores en paralelo (el Compose pone 10) | No | `10` | No | 10 | Ajustar a la memoria disponible |
| `JOB_TIMEOUT_SEC`, `JOB_TTL_SEC` | Tiempo máximo y vida del trabajo en Redis | No | `120`, `86400` | No | Defectos | — |
| `RUNT_SERVICE_API_KEY` | Clave que exige en `X-API-Key` | No (**riesgo**) | Valor por defecto escrito en el código | **Sí** | Acepta el valor público por defecto | Aleatoria y igual a la del backend |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Guardar resultados en `verificaciones_conductor` | Sí para guardar | vacías (acepta `SUPABASE_ANON_KEY` como respaldo) | **Sí** | No guarda **(por confirmar)** | Las del proyecto |
| `CAPTCHA_API_KEY` | Anti-Captcha para el portal de la Policía | Sí para la consulta de la Policía | vacía | **Sí** | La consulta de la Policía no se resuelve (`policia_extractor.py:94`) | Clave real. **No está en `backend/.env.example`** |
| `SESSION_TIMEOUT_SEC`, `MAX_BROWSER_SESSIONS` | Sesión RUNT: tiempo y navegadores simultáneos | No | `90`, `3` | No | Defectos | — |
| `SIMIT_SESSION_TIMEOUT_SEC`, `SIMIT_MAX_SESSIONS` | Ídem SIMIT | No | `60`, `3` | No | Defectos | — |
| `RUNT_LICENCIA_SESSION_TIMEOUT_SEC`, `RUNT_LICENCIA_MAX_SESSIONS` | Ídem licencia RUNT | No | `120`, `3` | No | Defectos | — |
| `POLICIA_SESSION_TIMEOUT_SEC`, `POLICIA_MAX_SESSIONS` | Ídem Policía | No | `120`, `2` | No | Defectos | — |
| `HEADLESS` | Navegador sin ventana | No | `false` si hay `DISPLAY`, si no `true` | No | Automático | El Compose fija `DISPLAY=:99` (Xvfb) |
| `DISPLAY` | Pantalla virtual | No | `:99` (Dockerfile) | No | — | `:99` |

## 3. `ocr_service`

Sin variables de entorno de aplicación. El Dockerfile fija `PORT=8000`, `PYTHONUNBUFFERED=1` y `PYTHONDONTWRITEBYTECODE=1`.

## 4. App móvil (`frontend/.env.local`)

Todo `EXPO_PUBLIC_*` **queda dentro del bundle**: nunca poner secretos.

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `EXPO_PUBLIC_API_URL` | URL del backend | No (en desarrollo) | La IP del computador que Expo ya conoce (`http://<IP>:3000`) | No | En producción no hay IP de Expo: **sin ella la app no llega a la API** | `https://<dominio-api>` |
| `EXPO_PUBLIC_SUPABASE_URL` | Supabase (solo «Continuar con Google») | No | — | No | El botón de Google muestra un aviso | URL de producción |
| `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Clave pública de Supabase | No | — | No (pública) | Idem | La de producción |
| `EXPO_PUBLIC_LEGAL_URL` | Sitio legal público («Ver en la web») | No | — | No | El visor solo muestra el documento dentro de la app | `https://lavado-legal.vercel.app` (según `legal/README.md`) |
| `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN` | Token **público** de Mapbox (`pk.`) | No | **Hay un token escrito como respaldo en `frontend/src/core/config/mapbox.ts`** | No (pública), pero conviene restringirla por URL/paquete | Usa el token del código | Definir uno propio restringido |
| `EXPO_PUBLIC_CHATBOT_WEBHOOK_URL` | Webhook de n8n del asistente virtual | No | — | No (pero es un endpoint abierto) | El asistente no funciona | URL de n8n de producción |

## 5. Panel admin (`dashboard/.env`)

Las variables `VITE_*` quedan dentro del build público.

| Variable | Para qué sirve | Obligatoria | Defecto | Secreta | Si falta | Producción |
|---|---|---|---|:-:|---|---|
| `VITE_API_URL` | URL del backend | Sí (**por confirmar** el defecto: no se leyó) | — | No | El panel no llega a la API | `https://<dominio-api>`; debe coincidir con `DASHBOARD_ORIGIN` del backend |
| `VITE_SUPABASE_URL` | Supabase | Sí | — | No | Sin login/Realtime | De producción |
| `VITE_SUPABASE_ANON_KEY` | Clave pública de Supabase | Sí | — | No (pública) | Idem | De producción. **Nunca** la de servicio |
| `VITE_MAPBOX_ACCESS_TOKEN` | Mapa de conductores en vivo | No | — | No (pública) | Mapa deshabilitado **(por confirmar)** | Token propio restringido por dominio |

## 6. Interruptores: valores seguros para producción

| Interruptor | Valor seguro (apagado) |
|---|---|
| `DANOS_IA_ACTIVA` | sin definir o `false` |
| `COMPARATIVO_IA_ACTIVA` | sin definir o `false`; `COMPARATIVO_IA_CLIENTES_PERMITIDOS` vacío |
| `VISION_ACTIVA` | `false` (y las `VISION_*` vacías) |
| `RESUMEN_REGULATORIO_ACTIVO` | `false` |
| `FOTO_CONDUCTOR_OBLIGATORIA` | `false` hasta cumplir los pasos previos |
| `SIMULAR_CLIMA_FAVORABLE` | sin definir |
| `CUENTA_ELIMINAR_LIMITE` | sin definir |
| `NODE_ENV` | `production` (encendido, no apagado) |

## 7. Revisión de los `.env.example` contra el código

**El código lee y la plantilla no lo trae:**

| Variable | Dónde se lee | Plantilla que debería tenerla |
|---|---|---|
| `REDIS_URL` | `backend/src/common/redis/redis.service.ts` | `backend/.env.example` (y pasarla en el Compose) |
| `OCR_SERVICE_URL` | `backend/src/ocr/infrastructure/http-ocr.gateway.ts` | `backend/.env.example` (el Compose ya la fija) |
| `NODE_ENV` | `config/env.validation.ts`, `didit-licencia.service.ts` | `backend/.env.example` (y el Compose) |
| `ADMIN_NOTIFICATION_EMAIL`, `ADMIN_EMAIL` | `notificador-devolucion-admin.service.ts` | Mejor retirarlas del código y quedarse con `ADMIN_ALERT_EMAIL` |
| `CAPTCHA_API_KEY` y los `*_SESSION_TIMEOUT_SEC` / `*_MAX_SESSIONS` | `runt_service` | `backend/.env.example` (o una plantilla propia de `runt_service`) |
| `SUPABASE_ANON_KEY` | `runt_service/app/config.py` (respaldo) | No hace falta si se usa la clave de servicio |

**La plantilla las trae y ningún código las lee** (sobran):

- `.env.example` **de la raíz**, completo: `MERCADOPAGO_API_KEY`, `PAYU_API_KEY`, `OCR_PROVIDER`, `OCR_API_KEY`, `OCR_API_URL`, `MAPS_API_KEY`, `PUSH_NOTIFICATIONS_KEY` (se buscó en `backend/src`, `frontend/src`, `dashboard/src`, `runt_service`, `ocr_service` y `docker-compose.yml`: nadie las lee). Es de la etapa «andamiaje»: el proyecto usa Megapagos, no Mercado Pago ni PayU. **(por confirmar)** si se borra o se reemplaza por una plantilla vigente; no se tocó.
- En `backend/.env.example` todas las variables tienen lector en el código.

**Otros hallazgos de configuración:**

- `frontend/.env.example` trae `EXPO_PUBLIC_MAPBOX_ACCESS_TOKEN=pk.ey...` (un valor truncado de ejemplo, sin valor real).
- `docker-compose.yml` pasa a `runt_service` **todo** `backend/.env` (incluida la clave de servicio de Supabase, la de Megapagos, etc.). Funciona, pero amplía la exposición de secretos a un servicio que solo necesita cinco variables.

## Cómo se verificó

| Bloque | Cómo |
|---|---|
| Variables del backend, defectos y comportamiento | Leído en el código: `config/env.validation.ts`, `main.ts`, `redis.service.ts`, `didit-api.client.ts`, `didit-licencia.service.ts`, `megapagos.client.ts`, `twilio-notification.service.ts`, `notificador-devolucion-admin.service.ts`, `configuracion-danos.ts`, `configuracion-comparativo.ts`, `inspecciones.module.ts`, `evaluar-recordatorios.use-case.ts`, `purgar-eliminadas.service.ts`, `retencion-biometricos.service.ts` y los `configuracion-*-entorno.ts` de `perfil-foto` |
| Defectos de `DANOS_*` y `COMPARATIVO_*` | Tomados de los comentarios de `backend/.env.example` (los números entre paréntesis); el código los resuelve en `domain/limites.ts` y no se leyó línea a línea **(por confirmar)** |
| `runt_service` | Leído en el código: `runt_service/app/config.py` y los cuatro workers |
| App y panel | Leído en el código: `grep` de `process.env.EXPO_PUBLIC_*` e `import.meta.env.VITE_*`; `frontend/src/core/config/mapbox.ts` |
| «Sobran / faltan» | Cruce por `git grep` de cada nombre contra `backend/src`, `frontend/src`, `dashboard/src`, `runt_service`, `ocr_service` y `docker-compose.yml` |
| Efecto real al arrancar con una variable ausente | **No ejecutado**: no se arrancó ningún servicio |
