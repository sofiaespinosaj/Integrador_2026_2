# Plan de Implementación — HU34: Automatización de Consulta en Policía Nacional, Orquestación Concurrente (SIMIT + RUNT + Policía) y Alertas Twilio

## 1. Diagnóstico y Verificación del Microservicio `runt_service`

Se realizó la inspección técnica exhaustiva de la arquitectura del microservicio `runt_service` y su enlace con el backend:

### 1.1 Variables de Entorno Verificadas
En el archivo `backend/.env` y la configuración de `runt_service/app/config.py`:
- `RUNT_SERVICE_URL=http://runt-service:8001` (para red interna Docker) y fallback `http://localhost:8001` (para ejecución local en desarrollo).
- `RUNT_SERVICE_API_KEY=lavacarti-internal-secret-key-2026`: Clave simétrica de servicio validada en FastAPI mediante el middleware/dependencia `verificar_api_key_interna` con el header HTTP `X-API-Key`.
- `CAPTCHA_API_KEY=53325c0a8671a44b62db90cb80f95c7a`: Credencial activa de Anti-Captcha.
- `TWILIO_ACCOUNT_SID=ACe2e2e0d69267feada2f18372b900f781`: Identificador de cuenta de Twilio.
- `TWILIO_AUTH_TOKEN=b5deea998cf33719ed3ba043392a62da`: Token de autenticación de Twilio.

### 1.2 Funcionamiento Actual de `runt_service`
1. **Pila Tecnológica:** Python con FastAPI, Playwright (navegación headless), Redis como broker de colas asíncronas, y clientes HTTP asíncronos (`httpx`) hacia Supabase REST API.
2. **Endpoints Expuestos y Protegidos:**
   - `POST /simit/consultar` → Encola solicitud SIMIT para un `conductor_id` y `cedula`, genera `job_id` y retorna estado `Pendiente`.
   - `GET /simit/status/{job_id}` → Monitorea el ciclo del job (`Pendiente`, `Procesando`, `Procesado`, `Error`).
   - `POST /runt-licencia/consultar` → Encola solicitud de validación de licencia en RUNT para `conductor_id`, `cedula` y `primer_apellido`.
   - `GET /runt-licencia/status/{job_id}` → Consulta estado de la verificación de licencia.
3. **Persistencia Actual en Base de Datos:**
   - En `runt_service/app/core/db_client.py:guardar_verificacion_conductor()`, los resultados de SIMIT y RUNT se persisten directamente en la tabla `public.verificaciones_conductor`.
   - **Restricción de esquema validada en Supabase:**
     - Columna `fuente`: Enum PostgreSQL con valores permitidos: `'simit'`, `'runt'`, `'policia'`.
     - Columna `resultado`: Enum PostgreSQL con valores permitidos: `'aprobado'`, `'con_hallazgos'`, `'error_consulta'`.
     - Campos adicionales: `id` (UUID), `conductor_id` (UUID FK), `detalle` (Text), `evidencia_url` (Text), `consultado_at` (Timestamptz), `revisado_por` (UUID nullable), `revisado_at` (Timestamptz nullable).

### 1.3 Brecha Identificada en el Backend Actual
En `backend/src/didit/application/didit-licencia.service.ts`:
- Tras validar la licencia física con Didit (`procesarResultadoLicencia`), el backend encola SIMIT y RUNT mediante `fire-and-forget` independiente.
- **Falta:** 
  1. No existe el módulo de consulta automatizada de antecedentes judiciales en la Policía Nacional.
  2. No existe una barrera de sincronización / orquestación concurrente que espere a que las 3 consultas finalicen para tomar una decisión consolidada de negocio.
  3. No está implementada la integración con Twilio para el despacho de correos electrónicos de aprobación o alerta administrativa.

---

## 2. Arquitectura de Solución Propuesta para la HU34

```
                                [ Escaneo Didit Licencia Completado ]
                                                  │
                                                  ▼
                       [ VerificacionesOrchestratorService (Node.js) ]
                                                  │
                ┌─────────────────────────────────┼─────────────────────────────────┐
                ▼                                 ▼                                 ▼
    [ PoliciaNacionalService ]           [ SIMIT Consultation ]            [ RUNT Licencia ]
     (Puppeteer/Playwright Node)          (POST /simit/consultar)       (POST /runt-licencia/consultar)
                │                                 │                                 │
     1. Acepta Términos                           │                                 │
     2. Cédula Conductor                          │                                 │
     3. Resuelve Anti-Captcha                     ▼                                 ▼
     4. Extrae Texto y Captura           [ Polling job status ]            [ Polling job status ]
                │                                 │                                 │
                ▼                                 ▼                                 ▼
    [ Guarda en DB Policia ]            [ Guarda en DB SIMIT ]            [ Guarda en DB RUNT ]
                │                                 │                                 │
                └─────────────────────────────────┼─────────────────────────────────┘
                                                  ▼
                                 [ Evaluación Consolidada de 3 Fuentes ]
                                                  │
                    ┌─────────────────────────────┴─────────────────────────────┐
                    ▼                                                           ▼
         [ CASO A: Todas Aprobadas ]                               [ CASO B: Alguna con Hallazgo o Error ]
                    │                                                           │
        - conductor.estado_verificacion = 'aprobado'               - conductor.estado_verificacion = 'en_revision'
        - Habilitado para ponerse disponible                      - conductor.estado_disponibilidad = 'bloqueado'
        - Email Conductor vía Twilio:                              - Registro en bandeja de alertas del admin
          "¡Aprobado! Ya puedes operar"                            - Email Conductor vía Twilio:
                                                                     "Perfil escalado a revisión"
                                                                   - Email Administrador vía Twilio:
                                                                     "ALERTA: Conductor requiere revisión"
```

---

## 3. Plan de Trabajo por Fases

### Fase 1: Módulo de Automatización Web de la Policía Nacional (`policia-nacional.service.ts`)
1. **Navegación Headless con Puppeteer/Playwright:**
   - Iniciar navegador con configuración robusta (argumentos `--no-sandbox`, `--disable-setuid-sandbox`, etc.).
   - Cargar `https://antecedentes.policia.gov.co:7005/WebJudicial/index.xhtml`.
   - **Paso 1 (Términos):** Seleccionar el radio botón "Acepto" (`#aceptaOption:0`), esperar activación del botón y hacer clic en `#continuarBtn` ("Enviar").
   - **Paso 2 (Formulario):** Esperar carga de `antecedentes.xhtml`, seleccionar "Cédula de Ciudadanía" en el selector de tipo de documento e ingresar la cédula del conductor.
2. **Integración con Anti-Captcha (reCAPTCHA Enterprise):**
   - Extraer dinámicamente el `websiteKey` (sitekey) de reCAPTCHA Enterprise presente en la página.
   - Enviar tarea a Anti-Captcha (`https://api.anti-captcha.com/createTask`) tipo `RecaptchaV2EnterpriseTaskProxyless` utilizando `process.env.CAPTCHA_API_KEY`.
   - Realizar polling periódico (`getTaskResult`) hasta recibir el token de solución `g-recaptcha-response`.
   - Inyectar el token en el campo correspondiente del DOM y ejecutar el submit ("Consultar").
3. **Extracción y Generación de Evidencia Digital:**
   - Detectar respuesta del portal:
     - Si contiene `"NO TIENE ASUNTOS PENDIENTES CON LAS AUTORIDADES JUDICIALES"` → `resultado = 'aprobado'`.
     - Si contiene antecedentes o anotaciones judiciales → `resultado = 'con_hallazgos'`.
     - Si hay fallo técnico, timeout o bloqueo del portal → `resultado = 'error_consulta'` (manejado como error).
   - Capturar screenshot de alta resolución con fecha y hora del sistema como soporte probatorio.
   - Guardar evidencia en Supabase Storage (bucket `evidencias-verificaciones`) para obtener su URL pública.
4. **Persistencia en `verificaciones_conductor`:**
   - Insertar registro en Supabase con: `id`, `conductor_id`, `fuente = 'policia'`, `resultado`, `detalle`, `evidencia_url`, `consultado_at`.

### Fase 2: Módulo de Integración con Twilio (`twilio-notification.service.ts`)
1. **Configuración y Cliente Twilio:**
   - Configurar cliente Twilio utilizando `TWILIO_ACCOUNT_SID` y `TWILIO_AUTH_TOKEN`.
   - Configurar remitente oficial y correo de destino del administrador (`admin@lavacarti.com` o configurable en `.env`).
2. **Plantillas de Correo Electrónico:**
   - **Plantilla A (Conductor Aprobado):** Notificación de bienvenida y confirmación de que sus antecedentes (Policía, SIMIT, RUNT) fueron superados con éxito y ya puede activar su disponibilidad en la app móvil.
   - **Plantilla B (Conductor en Revisión):** Notificación transparente indicando que su perfil pasó a verificación manual por parte del equipo de operaciones de Lavacarti.
   - **Plantilla C (Alerta para el Administrador):** Resumen detallado con ID de conductor, nombre, cédula, fuente(s) con hallazgos o error, detalles textuales extraídos y enlace directo a la evidencia para su decisión.

### Fase 3: Orquestador Concurrente de Verificaciones (`verificaciones-orchestrator.service.ts`)
1. **Ejecución Paralela:**
   - Lanzar concurrentemente mediante `Promise.allSettled`:
     - Tarea 1: Ejecución de `PoliciaNacionalService.consultar(conductorId, cedula)`.
     - Tarea 2: `dispararConsultaSimit()` + sondeo a `runt_service` (`/simit/status/:jobId`).
     - Tarea 3: `dispararConsultaRuntLicencia()` + sondeo a `runt_service` (`/runt-licencia/status/:jobId`).
2. **Evaluación Consolidada:**
   - Si las 3 fuentes resultan en `resultado === 'aprobado'`:
     - Actualizar conductor a `estado_verificacion = 'aprobado'`.
     - Despachar correo de aprobación al conductor mediante Twilio.
   - Si alguna fuente arroja `con_hallazgos`, `error_consulta` o timeout:
     - Actualizar conductor a `estado_verificacion = 'en_revision'`.
     - Mantener conductor en `estado_disponibilidad = 'bloqueado'`.
     - Registrar alerta en bandeja administrativa y despachar correo de alerta al admin y notificación al conductor vía Twilio.

### Fase 4: Enlace en el Flujo de Licencia Didit y Pruebas
1. **Integración en `DiditLicenciaService`:**
   - Conectar la llamada del orquestador concurrente en el paso final de `procesarResultadoLicencia`.
2. **Pruebas Automatizadas y End-to-End:**
   - Pruebas unitarias de parsing y reglas de decisión de Policía Nacional.
   - Pruebas de integración simulando respuestas exitosas y con hallazgos.
   - Verificación de persistencia en `verificaciones_conductor`.
