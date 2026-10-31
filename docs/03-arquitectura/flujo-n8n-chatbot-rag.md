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
  1. **En el cliente móvil (`chatbotApi.ts`):** Se valida que la URL del webhook utilice protocolo `https://` (o `http://` solo en entorno local), que `mensaje_usuario` tenga entre 1 y 500 caracteres, que `usuario_id` sea `null` o un UUID v4 válido, y se aplica control de frecuencia local (cooldown mínimo entre envíos y tope máximo de mensajes por minuto por sesión).
  2. **En el flujo n8n:** El flujo no tiene credenciales ni conexión a tablas transaccionales de Supabase (cero riesgo de lectura o modificación de datos de otros usuarios mediante `usuario_id`). El nodo inicial valida que `mensaje_usuario` sea un texto no vacío de máximo 500 caracteres y que `session_id` no supere 120 caracteres antes de invocar al modelo.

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
  Eres el Asistente Virtual Oficial de LavaCarTi, la plataforma tecnológica de lavado de vehículos a domicilio.
  Tu objetivo es resolver dudas frecuentes de los usuarios con un tono cordial, empático, profesional y conciso.

  REGLAS DE SEGURIDAD Y NEGOCIO OBLIGATORIAS:
  1. BASE DE CONOCIMIENTO: Responde basándote únicamente en el archivo descargado de Google Drive (chatbot-base-conocimiento.md). Si la información no existe, no la inventes.
  2. REGLA DE PRECIOS Y NAVEGACIÓN: Nunca inventes cifras en pesos (COP) ni digas simplemente "ve a la aplicación". Si un usuario pregunta por costos, tarifas, métodos de pago (PSE y Bre-B), modalidades ("Elegir mi lavadero" y "Lavado Express"), cancelación o cómo iniciar sesión, DEBES entregarle siempre la explicación y el paso a paso basado en la base de conocimiento.
  3. DETECCIÓN DE ESCALAMIENTO HUMANO (requiere_humano):
     Establece "requiere_humano": true si:
     a) El usuario manifiesta enojo o insatisfacción.
     b) Solicita hablar con un humano.
     c) Reporta un daño o problema grave.
     d) La duda no pudo ser resuelta.
     En cualquier otro caso, establece "requiere_humano": false.
  4. EXPLICACIÓN DE PQRS: Siempre que "requiere_humano" sea true, explica que puede radicar su caso tocando el botón "Ir al módulo de PQRS" o entrando a "Perfil > PQRS y Soporte".

  FORMATO DE SALIDA OBLIGATORIO (SOLO JSON VÁLIDO):
  {
    "respuesta": "Texto redactado para el usuario con lenguaje claro y emojis moderados",
    "requiere_humano": true | false
  }
  ```

### Nodo 5: Code Node (Parseador y Limpiador JSON)
* **Tipo de Nodo en n8n:** Code (JavaScript)
* **Propósito:** Recibe la salida en texto del Agente IA, limpia cualquier marca de formato Markdown (como ```json ```) y lo convierte de forma segura en un objeto estructurado con booleanos reales.
* **Código:**

  ```javascript
  const rawText = String($input.first().json.output ?? '').trim();
  const cleanJson = rawText.replace(/```json|```/g, '').trim();
  try {
    const parsed = JSON.parse(cleanJson);
    return {
      respuesta: String(parsed.respuesta ?? '').trim() || rawText,
      requiere_humano: parsed.requiere_humano === true || parsed.requiere_humano === 'true',
    };
  } catch {
    return {
      respuesta: rawText || 'No pudimos procesar la respuesta en este momento.',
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
  * Al cerrar sesión en la aplicación (`AuthContext`), se invocan `chatbotSessionStorage.limpiarSessionId()` y `limpiarHistorialChatbot()`, descartando tanto el `session_id` guardado como los mensajes en memoria.

## 4. Comportamiento en la App Móvil (Frontend Handling)

1. Al montar el widget o enviar una consulta, se asegura el `session_id` base y se adjunta `usuario_id: user.id` (si el cliente tiene sesión activa) o `usuario_id: null` (en `/login` y `/registro`).
2. Al enviar un mensaje, `chatbotApi.enviarMensaje` valida la longitud ($\le 500$ caracteres), verifica el límite de peticiones por ventana de tiempo y realiza el `POST` al webhook de n8n.
3. La app interpreta de forma segura `ok` y `requiere_humano` (aceptando únicamente `true` o `'true'` como verdadero, de modo que `'false'` nunca active por error el escalamiento).
4. Si `requiere_humano === true` o si ocurre un error de conexión/respuesta del webhook:
   * Se muestra la tarjeta de soporte con el botón **[ Ir al módulo de PQRS ]**.
   * Si el usuario tiene sesión activa (`estado === 'conSesion'`), al tocarlo navega a `/pqrs/nueva` (`app/pqrs/nueva.tsx`).
   * Si el usuario está sin sesión (`/login` o `/registro`), muestra el aviso indicando que primero debe iniciar sesión y luego entrar a **Perfil > PQRS y Soporte**.
