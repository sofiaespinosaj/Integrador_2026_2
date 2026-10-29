# Diseño Técnico de Flujo n8n: Chatbot RAG y Asistente Virtual (HU38 / HU30)

> **Documento de Arquitectura de Integración n8n**  
> **Versión:** 1.0.0  
> **Componente:** Orquestación IA conversacional, Memoria de Sesión, Recuperación Vectorial (RAG), Auditoría en Supabase y Escalamiento a PQRS.

---

## 1. Diagrama de Arquitectura del Flujo

```mermaid
flowchart LR
    A[App Móvil FlashWash] -->|POST /webhook/chat-asistente| B[1. Webhook Trigger]
    B --> C[4. AI Agent / LLM Chain]
    
    subgraph Sub-Nodos del AI Agent
        D[2. Window Buffer Memory] -.->|session_id| C
        E[3. Vector Store Supabase pgvector] -.->|Contexto RAG| C
        F[OpenAI / Anthropic Model] -.->|Inferencia| C
    end
    
    C -->|JSON estructurado| G[5. Supabase Node INSERT]
    G --> H[6. Respond to Webhook]
    H -->|"{ respuesta, requiere_humano }"| A
```

---

## 2. Especificación Detallada de los Nodos en n8n

### Nodo 1: Webhook Trigger (Entrada del Chat)
- **Tipo de Nodo en n8n:** `n8n-nodes-base.webhook`
- **Nombre sugerido:** `Webhook - Entrada App Chat`
- **Método HTTP:** `POST`
- **Path:** `chat-asistente`
- **Authentication:** `Header Auth` (validación de token Bearer/API Key entre la App Móvil/BFF y n8n).
- **Response Mode:** `Using 'Respond to Webhook' Node` (permite responder asíncronamente al final de la cadena de procesamiento).
- **Esquema de Payload esperado (`body`):**
  ```json
  {
    "usuario_id": "4b6e8284-55cf-4df5-8c76-353d2dcf3519",
    "session_id": "sess_user_4b6e8284_20261028",
    "mensaje_usuario": "¿Cuánto cuesta lavar una camioneta en Manizales?"
  }
  ```

---

### Nodo 2: Window Buffer Memory (Memoria Conversacional)
- **Tipo de Nodo en n8n:** `@n8n/n8n-nodes-langchain.memoryBufferWindow`
- **Nombre sugerido:** `Window Buffer Memory`
- **Conexión en n8n:** Conectado al pin `Memory` del nodo `AI Agent`.
- **Parámetros de Configuración:**
  - **Session Key:** `={{ $json.body.session_id }}` (vinculado al identificador de sesión enviado por la app).
  - **Context Window Length:** `6` (mantiene los últimos 6 turnos de conversación: 3 del usuario y 3 del bot para balancear relevancia y consumo de tokens).
  - **Input Key:** `chat_input`
  - **Output Key:** `chat_output`

---

### Nodo 3: Vector Store - Recuperador RAG (Supabase / pgvector)
- **Tipo de Nodo en n8n:** `@n8n/n8n-nodes-langchain.vectorStoreSupabase` (o Tool de Recuperación Vectorial `Vector Store Tool`).
- **Nombre sugerido:** `Supabase pgvector Knowledge Base`
- **Conexión en n8n:** Conectado al pin `Tool` o `Vector Store` del agente.
- **Configuración de Conexión:**
  - **Credential:** `Supabase API Credential` (URL del proyecto y Service Role Key / Anon Key).
  - **Table Name:** `documentos_vector_rag`
  - **Query Name / RPC:** `match_documents`
  - **Top K (Resultados a recuperar):** `4` fragmentos más relevantes.
  - **Score Threshold (Umbral de similitud de coseno):** `0.72`
- **Embeddings Sub-Node:**
  - `@n8n/n8n-nodes-langchain.embeddingsOpenAI`
  - Modelo: `text-embedding-3-small` (o `text-embedding-3-large`).
- **Contenido Indexado:** Chunks del archivo [`docs/chatbot-base-conocimiento.md`](file:///c:/Carpeta/Universidad/proyectointegrador/Integrador_2026_2/docs/chatbot-base-conocimiento.md).

---

### Nodo 4: Agente IA (Advanced AI / LLM)
- **Tipo de Nodo en n8n:** `@n8n/n8n-nodes-langchain.agent` (o `Chain LLM with Output Parser`).
- **Nombre sugerido:** `Agente IA Soporte FlashWash`
- **Modelo LLM conectado:** `@n8n/n8n-nodes-langchain.lmChatOpenAI` (ej. `gpt-4o-mini` o `gpt-4o`) con `temperature: 0.1` (baja temperatura para evitar alucinaciones).
- **Prompt (User Message):** `={{ $('Webhook - Entrada App Chat').item.json.body.mensaje_usuario }}`

#### System Prompt Estricto del Agente

```text
Eres el Asistente Virtual Oficial de FlashWash, la plataforma tecnológica de lavado de vehículos que conecta usuarios con lavaderos aliados y conductores valet en Colombia.

Tu objetivo es resolver dudas frecuentes de los usuarios con un tono cordial, empático, profesional y conciso.

REGLAS DE SEGURIDAD Y NEGOCIO OBLIGATORIAS (CERO ALUCINACIÓN):
1. BASE DE CONOCIMIENTO EXCLUSIVA: Responde ÚNICAMENTE basándote en los fragmentos de contexto provistos por la herramienta RAG. Si la información solicitada no existe o es insuficiente en el contexto recuperado, NO inventes, NO supongas y activa la transferencia a soporte humano.
2. CERO ACCESO A DATOS TRANSACCIONALES:
   - NO tienes acceso a bases de datos en vivo de tarifas, órdenes activas ni disponibilidad de cupos.
   - PRECIOS Y TARIFAS: Si te preguntan por precios, aclara firmemente que los valores varían según el lavadero aliado, la categoría del vehículo y el tipo de lavado contratado. Nunca des valores fijos o inventados; indica que pueden cotizar con exactitud dentro de la app explorando el catálogo del lavadero.
   - ESTADO DEL SERVICIO: Si preguntan por el estado de su vehículo o lavado, indícales que ingresen al módulo "Mis Servicios" en la barra inferior de la app, donde verán la línea de tiempo en vivo, fotos de inspección y GPS del conductor.
3. COBERTURA LIMITADA: La cobertura autorizada se limita EXCLUSIVAMENTE a los municipios de Manizales y Villamaría (Caldas, Colombia). Si preguntan por otra ciudad, aclara que por ahora solo operamos en esa área.
4. DETECCIÓN DE ESCALAMIENTO HUMANO (requiere_humano):
   Debes evaluar si la situación amerita atención por parte del equipo administrativo (vía PQRS - HU30). Establece "requiere_humano": true en cualquiera de los siguientes casos:
   a) El usuario manifiesta enojo, frustración o insatisfacción explícita.
   b) El usuario solicita hablar con una persona, operador, asesor o agente humano.
   c) El usuario reporta un daño, rayón, pérdida de objetos, cobro indebido o incumplimiento grave en su vehículo.
   d) La duda o problema del usuario NO pudo ser resuelta con la base de conocimiento RAG.
   En cualquier otro caso de consulta informativa resuelta con éxito, establece "requiere_humano": false.
5. EXPLICACIÓN DE PQRS: Siempre que "requiere_humano" sea true, explica brevemente en tu respuesta que puede formalizar su requerimiento en la app ingresando a "Menú > Soporte y Ayuda > Radicar PQRS" para obtener un número de radicado oficial.

FORMATO DE SALIDA OBLIGATORIO:
Debes responder EXCLUSIVAMENTE con un objeto JSON válido, sin bloques de código markdown tipo ```json, sin texto introductorio ni despedidas fuera del JSON:
{
  "respuesta": "Texto redactado para el usuario con lenguaje claro y emojis moderados si aplica",
  "requiere_humano": true | false
}
```

---

### Nodo 5: Base de Datos - Auditoría y Supervisión (Supabase / Postgres)
- **Tipo de Nodo en n8n:** `n8n-nodes-base.supabase` (o `Postgres Node`).
- **Nombre sugerido:** `Registrar Auditoria en Supabase`
- **Operación:** `Database > Row > Create (INSERT)`
- **Tabla Destino:** `mensajes_chatbot`
- **Propósito:** Cumplir con la HU26 / HU38, garantizando que el administrador pueda supervisar en el Dashboard Web las conversaciones y detectar alertas de insatisfacción.
- **Campos a Insertar:**
  ```json
  {
    "usuario_id": "={{ $('Webhook - Entrada App Chat').item.json.body.usuario_id }}",
    "session_id": "={{ $('Webhook - Entrada App Chat').item.json.body.session_id }}",
    "mensaje_usuario": "={{ $('Webhook - Entrada App Chat').item.json.body.mensaje_usuario }}",
    "respuesta_ia": "={{ $json.respuesta }}",
    "requiere_humano": "={{ $json.requiere_humano }}",
    "created_at": "={{ $now.toISO() }}"
  }
  ```

---

### Nodo 6: Respond to Webhook (Respuesta al Frontend)
- **Tipo de Nodo en n8n:** `n8n-nodes-base.respondToWebhook`
- **Nombre sugerido:** `Responder a App Movil`
- **Response Code:** `200`
- **Response Headers:** `Content-Type: application/json`
- **Response Body:**
  ```json
  {
    "ok": true,
    "session_id": "={{ $('Webhook - Entrada App Chat').item.json.body.session_id }}",
    "respuesta": "={{ $('Agente IA Soporte FlashWash').item.json.respuesta }}",
    "requiere_humano": "={{ $('Agente IA Soporte FlashWash').item.json.requiere_humano }}"
  }
  ```

---

## 3. Esquema SQL para la Tabla de Auditoría en Supabase

Para soportar la persistencia de los registros del Nodo 5, se define la siguiente migración en Supabase:

```sql
-- Tabla para registrar historial y supervisión del Chatbot (HU38 / HU26)
CREATE TABLE IF NOT EXISTS public.mensajes_chatbot (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    usuario_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
    session_id VARCHAR(100) NOT NULL,
    mensaje_usuario TEXT NOT NULL,
    respuesta_ia TEXT NOT NULL,
    requiere_humano BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Índices para optimizar consultas en el panel de administración
CREATE INDEX IF NOT EXISTS idx_mensajes_chatbot_usuario ON public.mensajes_chatbot(usuario_id);
CREATE INDEX IF NOT EXISTS idx_mensajes_chatbot_session ON public.mensajes_chatbot(session_id);
CREATE INDEX IF NOT EXISTS idx_mensajes_chatbot_requiere_humano ON public.mensajes_chatbot(requiere_humano);
```

---

## 4. Comportamiento en la App Móvil (Frontend Handling)

Al recibir la respuesta de n8n:
1. La app renderiza la burbuja con el contenido de `respuesta`.
2. Si `requiere_humano === true`:
   - Se muestra debajo de la burbuja un botón destacado:  
     **`[ 📝 Radicar PQRS Oficial ]`**
   - Al pulsar el botón, la app redirige inmediatamente a la pantalla `app/pqrs/nueva.tsx` (HU30), pre-cargando opcionalmente el asunto como *"Solicitud escalada desde Asistente Virtual"*.
