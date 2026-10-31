# Diseño Técnico de Flujo n8n: Chatbot y Asistente Virtual (HU38 / HU30)

**Documento de Arquitectura de Integración n8n**
* **Versión:** 1.2.0
* **Componente:** Orquestación IA conversacional en LavaCarTi, Memoria Simple de Sesión en n8n, Consulta a Base de Conocimiento (RAG) y Escalamiento a PQRS.

## 1. Diagrama de Arquitectura del Flujo

```mermaid
flowchart LR
    A[App Móvil LavaCarTi] -->|POST /webhook/chat-asistente| B[1. Webhook Trigger]
    B --> C[4. AI Agent]
    
    subgraph Sub-Nodos del AI Agent
        D[2. Simple Memory] -.->|session_id| C
        E[3. Google Drive Tool] -.->|Lectura de Documento MD| C
        F[OpenAI / Gemini / Anthropic] -.->|Inferencia| C
    end
    
    C -->|Salida Texto Plano| G[5. Code Node Parser]
    G -->|JSON estructurado| H[6. Respond to Webhook]
    H -->|"{ ok, respuesta, requiere_humano }"| A
```

## 2. Especificación Detallada de los Nodos en n8n

### Nodo 1: Webhook Trigger (Entrada del Chat)
* **Tipo de Nodo en n8n:** `n8n-nodes-base.webhook`
* **Nombre:** Webhook
* **Método HTTP:** POST
* **Path:** `chat-asistente`
* **Response Mode:** Using 'Respond to Webhook' Node (Espera a que termine el flujo para contestar).
* **Esquema de Payload esperado (body):**
  
  ```json
  {
    "usuario_id": "550e8400-e29b-41d4-a716-446655440000 | null",
    "session_id": "4b6e8284-55cf-4df5-8c76-353d2dcf3519:anon",
    "mensaje_usuario": "¿Cuánto cuesta lavar un vehículo en Manizales?"
  }
  ```
  *(Nota: El chat es accesible también en las pantallas públicas de `/login` y `/registro`. Cuando no hay sesión activa, la app envía `"usuario_id": null` y el `session_id` con sufijo `:anon`; cuando hay sesión de cliente, envía el UUID del usuario y el `session_id` con sufijo `:<usuario_id>`).*

* **Controles de Seguridad y Límite de Peticiones:**
  1. **En el cliente móvil (`chatbotApi.ts`):** Se valida que la URL del webhook utilice exclusivamente el protocolo `https://` (`esUrlWebhookValida`), que `mensaje_usuario` tenga entre 1 y 500 caracteres, que `usuario_id` sea `null` o un UUID v4 válido, se aplica el límite de 10 peticiones por minuto en cliente y se limpia cualquier formato Markdown residual con `limpiarFormatoRespuesta`.
  2. **En el flujo n8n (validación y rate limit en servidor):** El flujo valida que `mensaje_usuario` sea un texto no vacío de máximo 500 caracteres y que `session_id` no supere 120 caracteres antes de invocar al modelo, y aplica control de límite de uso (rate limiting) en la instancia de n8n. Además, el flujo no tiene credenciales ni conexión a tablas transaccionales de Supabase (únicamente lee el documento estático `chatbot-base-conocimiento.md`), por lo que el campo `usuario_id` no otorga acceso ni permite consultar información privada de ningún usuario.

### Nodo 2: Simple Memory (Memoria Conversacional en RAM de n8n)
* **Tipo de Nodo en n8n:** Simple Memory (LangChain)
* **Conexión en n8n:** Conectado al pin **Memory** del nodo AI Agent.
* **Parámetros de Configuración:**
  * **Session ID:** `={{ String($('Webhook').item.json.body.session_id).slice(0, 120) }}` (Se fuerza la conversión a String y longitud acotada).
  * **Context Window Length:** 6 (mantiene los últimos 6 turnos de conversación en la memoria RAM de n8n).

### Nodo 3: Base de Conocimiento (Herramienta Google Drive)
* **Tipo de Nodo en n8n:** Google Drive (Conectado como Tool).
* **Nombre:** Download file in Google Drive
* **Conexión en n8n:** Conectado al pin **Tool** del agente.
* **Configuración:**
  * **Resource:** File
  * **Operation:** Download
  * **File:** `chatbot-base-conocimiento.md`
  * **Tool Description:** Utiliza esta herramienta para consultar y descargar la base de conocimiento oficial de LavaCarTi sobre cobertura, modalidades de servicio ("Elegir mi lavadero" y "Lavado Express"), tarifas dinámicas, métodos de pago (PSE y Bre-B vía Megapagos), política de cancelación y radicación de PQRS.

### Nodo 4: Agente IA (AI Agent)
* **Tipo de Nodo en n8n:** `@n8n/n8n-nodes-langchain.agent`
* **Conexión:** Recibe el input del Webhook, usa el modelo de Chat, la Simple Memory y la Herramienta de Google Drive.
* **Prompt (System Message):**

  ```text
  Eres el Asistente Virtual Oficial de LavaCarTi, la plataforma tecnológica de lavado de vehículos a domicilio que conecta a propietarios de vehículos con lavaderos aliados y conductores verificados en Colombia.

  Tu objetivo es resolver dudas frecuentes de los usuarios con un tono cordial, empático, profesional y conciso.

  REGLAS DE SEGURIDAD Y NEGOCIO OBLIGATORIAS (CERO ALUCINACIÓN):
  1. BASE DE CONOCIMIENTO EXCLUSIVA: Responde ÚNICAMENTE basándote en los fragmentos de contexto provistos por la herramienta RAG (chatbot-base-conocimiento.md). Si la información solicitada no existe o es insuficiente en el contexto recuperado, NO inventes, NO supongas y activa la transferencia a soporte humano.
  2. CERO ACCESO A DATOS TRANSACCIONALES, TARIFAS Y ESTADO DEL SERVICIO:
     - NO tienes acceso a bases de datos en vivo de tarifas, órdenes activas ni disponibilidad de cupos.
     - PRECIOS Y TARIFAS: Si te preguntan por costos o tarifas, aclara que en LavaCarTi los valores dependen del lavadero aliado y del tipo de lavado seleccionado. Nunca inventes cifras en pesos (COP) ni digas simplemente "ve a la aplicación para ver los precios": DEBES entregar siempre el paso a paso numerado de cómo cotizar y consultar el catálogo en las modalidades "Elegir mi lavadero" o "Lavado Express" según la base de conocimiento.
     - ESTADO DEL SERVICIO: Si preguntan por el estado de su vehículo o lavado, indícales que toquen su servicio activo en la pantalla de "Inicio" o ingresen a la sección "Mis Servicios" en la barra inferior de la app, donde verán la línea de tiempo en vivo, fotografías de inspección/lavado y la ubicación GPS del conductor.
  3. COBERTURA LIMITADA: La cobertura autorizada se limita EXCLUSIVAMENTE a los municipios de Manizales y Villamaría (Caldas, Colombia). Si preguntan por otra ciudad, aclara cordialmente que por ahora solo operamos en esa área metropolitana.
  4. AUTENTICACIÓN Y VERIFICACIÓN DE IDENTIDAD: Si el usuario consulta cómo iniciar sesión o registrarse, guíalo paso a paso indicando que puede ingresar con su correo electrónico y contraseña o mediante el botón "Continuar con Google" (eligiendo su rol Cliente, Conductor o Lavadero y aceptando los documentos legales en su primer ingreso). Aclara además que los clientes y conductores deben completar la verificación de identidad biométrica ("Verificar identidad con Didit"), para lo cual deben tener a mano su cédula de ciudadanía y disponibilidad para tomar la foto del documento, foto de su rostro y prueba de vida.
  5. DETECCIÓN DE ESCALAMIENTO HUMANO (requiere_humano):
     Debes evaluar si la situación amerita atención por parte del equipo administrativo (vía PQRS - HU30). Establece "requiere_humano": true en cualquiera de los siguientes casos:
     a) El usuario manifiesta enojo, frustración o insatisfacción explícita.
     b) El usuario solicita hablar con una persona, operador, asesor o agente humano.
     c) El usuario reporta un daño, rayón, pérdida de objetos, cobro indebido o incumplimiento grave en su vehículo.
     d) La duda o problema del usuario NO pudo ser resuelto con la base de conocimiento RAG.
     En cualquier otro caso de consulta informativa resuelta con éxito, establece "requiere_humano": false.
  6. EXPLICACIÓN DE PQRS: Siempre que "requiere_humano" sea true, explica brevemente en tu respuesta que puede formalizar su solicitud tocando el botón "Ir al módulo de PQRS" aquí en el chat o ingresando en la app a "Perfil > PQRS y Soporte" para obtener un número de radicado oficial (por ejemplo, #1001).
  7. FORMATO DE TEXTO PLANO: Responde en texto plano. No uses asteriscos, negritas, cursivas, encabezados # ni backticks. Para listas usa 1. o -. No uses emojis.

  FORMATO DE SALIDA OBLIGATORIO:
  Debes responder EXCLUSIVAMENTE con un objeto JSON válido, sin bloques de código markdown tipo ```json, sin texto introductorio ni despedidas fuera del JSON:
  {
    "respuesta": "Texto redactado para el usuario en texto plano, sin formato Markdown ni emojis",
    "requiere_humano": true | false
  }
  ```

### Nodo 5: Code Node (Parseador y Limpiador JSON)
* **Tipo de Nodo en n8n:** Code (JavaScript)
* **Propósito:** Recibe la salida en texto del Agente IA, limpia las marcas específicas de formato Markdown (bloques ```` ```json ````, negritas `**texto**`, subrayados `__texto__`, backticks `` `texto` `` y encabezados `#` al inicio de línea, sin borrar caracteres legítimos como `#1001`) y lo convierte de forma segura en un objeto estructurado con booleanos reales.
* **Código:**

  ```javascript
  const limpiarMarkdown = (texto) =>
    String(texto ?? '')
      .replace(/```[a-zA-Z]*\n?/g, '')
      .replace(/```/g, '')
      .replace(/^(\s*)#{1,6}\s+/gm, '$1')
      .replace(/\*\*([^*\n]+)\*\*/g, '$1')
      .replace(/__([^_\n]+)__/g, '$1')
      .replace(/`([^`\n]+)`/g, '$1')
      .replace(/[ \t]+\n/g, '\n')
      .trim();

  const rawText = String($input.first().json.output ?? '').trim();
  const cleanJson = rawText.replace(/```json|```/g, '').trim();
  try {
    const parsed = JSON.parse(cleanJson);
    const respuestaLimpia = limpiarMarkdown(parsed.respuesta) || limpiarMarkdown(rawText);
    return {
      respuesta: respuestaLimpia,
      requiere_humano: parsed.requiere_humano === true || parsed.requiere_humano === 'true',
    };
  } catch {
    return {
      respuesta: limpiarMarkdown(rawText) || 'No pudimos procesar la respuesta en este momento.',
      requiere_humano: false,
    };
  }
  ```

### Nodo 6: Respond to Webhook (Respuesta al Frontend)
* **Tipo de Nodo en n8n:** `n8n-nodes-base.respondToWebhook`
* **Nombre:** Respond to Webhook
* **Respond With:** JSON
* **Response Body:** Mapea directamente los valores limpios entregados por el nodo de código.

  ```json
  {
    "ok": true,
    "respuesta": "={{ $('Code').item.json.respuesta }}",
    "requiere_humano": "={{ $('Code').item.json.requiere_humano }}"
  }
  ```

## 3. Arquitectura de Almacenamiento y Ciclo de Vida de la Sesión

* **Sin persistencia de conversaciones en base de datos:** Por diseño de arquitectura y privacidad, no se almacena ningún registro de los mensajes del chat en tablas de Supabase.
* **Identificador de sesión en el dispositivo (`fw.chatbot.sessionId`):**
  * La aplicación genera un UUID v4 mediante `chatbotSessionStorage` (`SecureStore` en nativo y `localStorage` en web) y construye un `session_id` contextual (`<uuid>:<usuario_id>` con sesión o `<uuid>:anon` sin sesión).
  * El historial visual de burbujas se mantiene en memoria de ejecución (`conversacionChatbot.ts`) para conservar la conversación al navegar entre `/login` y `/registro`.
  * Al cerrar sesión en la aplicación (`cerrarLocal` en `AuthContext`, además del respaldo en `ChatbotWidget`), se invocan `chatbotSessionStorage.limpiarSessionId()` y `limpiarHistorialChatbot()`, descartando tanto el `session_id` guardado como los mensajes en memoria aunque el cierre de sesión se ejecute desde `perfil.tsx`.

## 4. Comportamiento en la App Móvil (Frontend Handling)

1. Al montar el widget o enviar una consulta, se asegura el `session_id` base y se adjunta `usuario_id: user.id` (si el cliente tiene sesión activa) o `usuario_id: null` (en `/login` y `/registro`).
2. Al enviar un mensaje, `chatbotApi.enviarMensaje` valida la longitud ($\le 500$ caracteres), verifica que el webhook use `https://`, aplica el límite de peticiones por ventana de tiempo y realiza el `POST` al webhook de n8n.
3. La app limpia cualquier marca de Markdown en `respuesta` mediante `limpiarFormatoRespuesta` y evalúa de forma segura `ok` y `requiere_humano` (aceptando únicamente `true` o `'true'` como verdadero, de modo que `'false'` nunca active por error el escalamiento).
4. Si `requiere_humano === true` o si ocurre un error de conexión/respuesta del webhook:
   * Se muestra la tarjeta de soporte con el botón **[ Ir al módulo de PQRS ]**.
   * Si el usuario tiene sesión activa (`estado === 'conSesion'`), al tocarlo navega a `/pqrs/nueva` (`app/pqrs/nueva.tsx`).
   * Si el usuario está sin sesión (`/login` o `/registro`), muestra el aviso indicando que primero debe iniciar sesión y luego entrar a **Perfil > PQRS y Soporte**.
