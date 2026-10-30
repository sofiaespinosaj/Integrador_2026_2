# Diseño Técnico de Flujo n8n: Chatbot y Asistente Virtual (HU38 / HU30)

**Documento de Arquitectura de Integración n8n**
* **Versión:** 1.1.0 (Actualizada para chat efímero)
* **Componente:** Orquestación IA conversacional, Memoria Simple de Sesión, Consulta en vivo a Google Drive (Base de conocimiento) y Escalamiento a PQRS.

## 1. Diagrama de Arquitectura del Flujo

```mermaid
flowchart LR
    A[App Móvil / Interfaz Pública] -->|POST /webhook/chat-asistente| B[1. Webhook Trigger]
    B --> C[4. AI Agent]
    
    subgraph Sub-Nodos del AI Agent
        D[2. Simple Memory] -.->|session_id| C
        E[3. Google Drive Tool] -.->|Lectura de Documento MD| C
        F[OpenAI / Gemini / Anthropic] -.->|Inferencia| C
    end
    
    C -->|Salida Texto Plano| G[5. Code Node Parser]
    G -->|JSON estructurado| H[6. Respond to Webhook]
    H -->|"{ respuesta, requiere_humano }"| A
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
    "usuario_id": "anonimo_o_uuid",
    "session_id": "uuid-generado-localmente",
    "mensaje_usuario": "¿Cuánto cuesta lavar una camioneta en Manizales?"
  }
  ```
  *(Nota: El chat es accesible incluso antes del login. Si no hay sesión, la app móvil genera un `session_id` temporal para mantener el contexto de la conversación mientras la app esté abierta).*

### Nodo 2: Simple Memory (Memoria Conversacional Efímera)
* **Tipo de Nodo en n8n:** Simple Memory (LangChain)
* **Conexión en n8n:** Conectado al pin **Memory** del nodo AI Agent.
* **Parámetros de Configuración:**
  * **Session ID:** `={{ String($('Webhook').item.json.body.session_id) }}` (Se fuerza la conversión a String para evitar errores del nodo).
  * **Context Window Length:** 6 (mantiene los últimos 6 turnos de conversación en la memoria RAM de n8n).

### Nodo 3: Base de Conocimiento (Herramienta Google Drive)
* **Tipo de Nodo en n8n:** Google Drive (Conectado como Tool).
* **Nombre:** Download file in Google Drive
* **Conexión en n8n:** Conectado al pin **Tool** del agente.
* **Configuración:**
  * **Resource:** File
  * **Operation:** Download
  * **File:** `chatbot-base-conocimiento.md`
  * **Tool Description:** Utiliza esta herramienta para consultar y descargar la base de conocimiento oficial sobre cobertura, tarifas, formas de pedir servicio, proceso de inicio de sesión y políticas de PQRS.

### Nodo 4: Agente IA (AI Agent)
* **Tipo de Nodo en n8n:** `@n8n/n8n-nodes-langchain.agent`
* **Conexión:** Recibe el input del Webhook, usa el modelo de Chat, la Simple Memory y la Herramienta de Google Drive.
* **Prompt (System Message):**

  ```text
  Eres el Asistente Virtual Oficial de FlashWash, la plataforma tecnológica de lavado de vehículos.
  Tu objetivo es resolver dudas frecuentes de los usuarios con un tono cordial, empático, profesional y conciso.

  REGLAS DE SEGURIDAD Y NEGOCIO OBLIGATORIAS:
  1. BASE DE CONOCIMIENTO: Responde basándote en el archivo descargado de Google Drive. Si la información no existe, no la inventes.
  2. REGLA DE PRECIOS Y NAVEGACIÓN: Nunca digas simplemente "ve a la aplicación para ver los precios". Si un usuario pregunta por costos, tarifas o cómo iniciar sesión, DEBES entregarle siempre el paso a paso numerado de cómo encontrar esa información dentro de la interfaz de la app FlashWash, basándote en la base de conocimiento.
  3. DETECCIÓN DE ESCALAMIENTO HUMANO (requiere_humano):
     Establece "requiere_humano": true si:
     a) El usuario manifiesta enojo o insatisfacción.
     b) Solicita hablar con un humano.
     c) Reporta un daño o problema grave.
     d) La duda no pudo ser resuelta.
     En cualquier otro caso, establece "requiere_humano": false.
  4. EXPLICACIÓN DE PQRS: Siempre que "requiere_humano" sea true, explica que puede radicar su caso en "Perfil > PQRS y Soporte".

  FORMATO DE SALIDA OBLIGATORIO (SOLO JSON VÁLIDO):
  {
    "respuesta": "Texto redactado para el usuario con lenguaje claro y emojis moderados",
    "requiere_humano": true | false
  }
  ```

### Nodo 5: Code Node (Parseador y Limpiador JSON)
* **Tipo de Nodo en n8n:** Code (JavaScript)
* **Propósito:** Recibe la salida en texto del Agente IA, limpia cualquier marca de formato Markdown (como ```json ```) y lo convierte en un objeto estructurado utilizable por los siguientes nodos.
* **Código:**

  ```javascript
  const rawText = String($input.first().json.output ?? '').trim();
  const cleanJson = rawText.replace(/```json|```/g, '').trim();
  try {
    return JSON.parse(cleanJson);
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

## 3. Arquitectura de Almacenamiento (Chat Efímero)

**Eliminación de la Base de Datos:**
Por decisión de arquitectura y privacidad, no se guardará ningún registro de las conversaciones en bases de datos (Supabase).
* El chat funciona de manera 100% efímera.
* La memoria de contexto a corto plazo se mantiene viva únicamente en el nodo Simple Memory de n8n gracias al `session_id` temporal que envía la aplicación.
* Una vez el usuario cierra la aplicación o recarga la sesión, el historial del chat se descarta automáticamente.

## 4. Comportamiento en la App Móvil (Frontend Handling)

Al abrir la aplicación (incluso en la pantalla pública de Login/Registro):
1. La app genera un `session_id` temporal (UUID) y lo guarda en el estado local.
2. Al enviar un mensaje, se hace la petición al webhook de n8n.
3. La app renderiza la burbuja de chat con el contenido extraído de la variable `respuesta`.
4. Si `requiere_humano === true`:
   * Si el usuario está autenticado, muestra el botón **[ Ir al módulo de PQRS ]** que redirige a `/pqrs/nueva` (`app/pqrs/nueva.tsx`).
   * Si el usuario no está autenticado (pantalla de login/registro), muestra un aviso indicando que debe iniciar sesión para poder radicar una PQRS formal en **Perfil > PQRS y Soporte**.