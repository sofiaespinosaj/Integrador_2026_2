# Base de Conocimiento Oficial - Asistente Virtual FlashWash (RAG)

> **Documento Fuente para Ingesta y Vectorización RAG (n8n)**  
> **Versión:** 1.1.0  
> **Ámbito de Aplicación:** Soporte al Cliente y Asistencia Conversacional en App Móvil FlashWash  
> **Restricciones Globales de Respuesta:** Cero acceso transaccional directo a base de datos. Sin divulgación de tarifas fijas universales ni simulación de estados en tiempo real sin dirigir a la interfaz de usuario.

---

## Sección 1: Información General y Cobertura

### 1.1 ¿Qué es FlashWash?
FlashWash es una plataforma tecnológica que conecta a propietarios de vehículos con lavaderos aliados formalmente registrados y conductores designados (valets). El servicio permite solicitar el lavado de vehículos mediante dos modalidades operativas según la preferencia del usuario:
1. **Servicio con Recogida y Entrega (Valet / Conductor designado):** Un conductor debidamente validado recoge el vehículo en la dirección indicada por el cliente, lo traslada al lavadero aliado seleccionado, supervisa el servicio y lo devuelve al punto acordado.
2. **Servicio Directo en Lavadero (En sitio):** El cliente se desplaza con su vehículo directamente a las instalaciones del lavadero aliado previa reserva o confirmación a través de la app.

FlashWash garantiza la trazabilidad operativa, la validación documental y el registro fotográfico del estado del vehículo antes, durante y después del servicio.

### 1.2 Zona de Cobertura Autorizada
La cobertura oficial de la plataforma FlashWash está habilitada **únicamente** en los siguientes municipios del departamento de Caldas, Colombia:
- **Manizales** (Zona urbana principal y sectores residenciales/comerciales autorizados dentro del perímetro).
- **Villamaría** (Zona urbana y conurbación autorizada).

> **Regla de Negocio:** FlashWash **NO** presta servicio fuera del área metropolitana delimitada entre Manizales y Villamaría. Si un usuario solicita recogida, entrega o información sobre servicios en otras ciudades o municipios (como Pereira, Armenia, Chinchiná, Bogotá o Medellín), el asistente debe informar cordialmente que por el momento las operaciones están limitadas con exclusividad a Manizales y Villamaría.

---

## Sección 2: Guías Paso a Paso para el Cliente

### 2.1 ¿Cómo solicitar un servicio de lavado paso a paso?
Para programar o solicitar un servicio de lavado en la app móvil FlashWash, el usuario debe seguir estos pasos:

1. **Iniciar sesión:** Abrir la aplicación FlashWash con la cuenta registrada (correo electrónico o autenticación configurada).
2. **Seleccionar o registrar el vehículo:** Elegir el vehículo guardado en el perfil (placa, marca, modelo y categoría: automóvil, camioneta, moto) o registrar uno nuevo si es la primera vez.
3. **Elegir la modalidad de atención:**
   - Seleccionar **"A domicilio / Conductor Valet"** si desea que un conductor recoja el vehículo en su ubicación.
   - Seleccionar **"En lavadero"** si prefiere llevar el vehículo personalmente al establecimiento aliado.
4. **Definir la ubicación de recogida/entrega:** Si eligió servicio con conductor, confirmar la dirección exacta en el mapa dentro de la zona autorizada (Manizales o Villamaría).
5. **Explorar y seleccionar el lavadero aliado:** Navegar por la lista de establecimientos disponibles, calificaciones de otros usuarios y cercanía geográfica.
6. **Elegir el paquete de lavado:** Dentro del perfil del lavadero seleccionado, revisar los tipos de lavado que ofrece (ej. básico, general, tapicería, encerado) y agregarlo al pedido.
7. **Revisar el resumen y cotización:** La app mostrará el desglose detallado del valor del servicio, el costo del traslado (si aplica modalidad valet) y los métodos de pago disponibles.
8. **Confirmar la solicitud:** Seleccionar el método de pago (pasarela electrónica o saldo disponible) y pulsar en **"Confirmar Servicio"**. La app notificará la asignación del lavadero y del conductor en tiempo real.

### 2.2 ¿Cómo consultar el estado actual de tu servicio en la app?
El asistente virtual **NO** consulta bases de datos privadas ni puede adivinar o confirmar el estado exacto de un servicio en la conversación. Cuando un cliente pregunte por el avance de su lavado o la ubicación del conductor, se le debe orientar de la siguiente manera:

1. En la barra de navegación inferior de la aplicación, ingresar al módulo **"Mis Servicios"** (o pestaña **"Actividad"**).
2. Seleccionar el servicio activo que se encuentra en curso.
3. En la pantalla de detalle, el usuario podrá visualizar:
   - **Línea de tiempo en vivo:** Muestra el hito exacto de la operación:
     - *Buscando conductor / Lavadero asignado*
     - *Conductor en camino al punto de recogida*
     - *Vehículo recibido e inspección inicial realizada*
     - *Vehículo en proceso de lavado en el establecimiento*
     - *Lavado finalizado e inspección de salida*
     - *Vehículo en retorno al punto de entrega*
     - *Servicio finalizado y entregado*
   - **Ubicación GPS en tiempo real:** Mapa interactivo que muestra el trayecto del conductor asignado mientras traslada el vehículo.
   - **Evidencia fotográfica:** Fotos de inspección subidas por el conductor y el lavadero antes de iniciar y al terminar el lavado.

---

## Cómo iniciar sesión en la aplicación

Cuando un usuario consulte cómo ingresar a su cuenta o tenga dudas sobre los pasos en la pantalla de acceso de la app móvil, el asistente virtual debe guiarlo con el siguiente flujo exacto basado en los elementos reales de la interfaz:

### Opción 1: Paso a paso para iniciar sesión con correo electrónico y contraseña
1. **Abrir la aplicación:** Al iniciar la app sin una sesión activa, se mostrará automáticamente la pantalla **"Bienvenido de nuevo"** con el subtítulo *"Inicia sesión para agendar tu próximo lavado"*.
2. **Ingresar el correo:** Toca el campo de texto **"Correo electrónico"** (identificado con el texto de ayuda `tucorreo@ejemplo.com`) y escribe la dirección de correo con la que te registraste.
3. **Ingresar la contraseña:** Toca el campo de texto **"Contraseña"** (identificado con el texto `Tu contraseña`) y escribe tu clave de acceso. Si deseas verificar lo que escribiste antes de continuar, puedes tocar el ícono del ojo (**"Mostrar contraseña"** / **"Ocultar contraseña"**) ubicado a la derecha del campo.
4. **Confirmar el acceso:** Toca el botón **"Iniciar sesión"**. Ten en cuenta que este botón permanece deshabilitado hasta que hayas escrito tanto tu correo como tu contraseña.

### Opción 2: Iniciar sesión con cuenta de Google (Redes Sociales / OAuth)
Si el usuario prefiere ingresar mediante su cuenta de Google sin escribir una contraseña en la app:
1. En la pantalla **"Bienvenido de nuevo"**, ubica el separador **"o"** debajo del botón principal y toca el botón **"Continuar con Google"**.
2. Selecciona tu cuenta de Google y autoriza el acceso en la ventana segura del navegador que se abrirá.
3. **Si es la primera vez que ingresas con Google:** La aplicación te llevará automáticamente a la pantalla **"Completa tu registro"** (*"Solo falta un paso para empezar"*), donde deberás:
   - Elegir tu perfil bajo la pregunta **"¿Cómo vas a usar LavaCarTi?"** tocando una de las tres tarjetas disponibles: **"Cliente"** (*"Quiero lavar mi carro"*), **"Conductor"** (*"Prestar el servicio"*) o **"Lavadero"** (*"Establecimiento"*).
   - Marcar las casillas de aceptación de los documentos legales correspondientes a tu rol.
   - Tocar el botón **"Continuar"** para finalizar el registro e ingresar a la plataforma (si seleccionaste **"Lavadero"**, serás dirigido al formulario de registro de tu establecimiento).

### Pantallas de validación adicionales al iniciar sesión
Según el estado de la cuenta del usuario, tras autenticarse pueden aparecer las siguientes pantallas antes de llegar al menú principal (**"Inicio"**):
- **Actualización de políticas legales:** Si hay nuevas versiones de términos o políticas vigentes, aparecerá la pantalla **"Actualizamos nuestras políticas"** (*"Revísalas para seguir usando la app"*). El usuario debe marcar cada casilla de **"He leído y acepto la nueva versión de..."** y tocar el botón **"Aceptar y continuar"**.
- **Verificación de identidad biométrica (Clientes y Conductores):** Si la cuenta aún no tiene la identidad validada, se mostrará la pantalla **"Verifica tu identidad"** (*"Es el último paso para usar la app"*). Allí debe autorizar el uso de datos biométricos y tocar el botón **"Verificar identidad con Didit"** para tomar la foto de su cédula, foto de su rostro y prueba de vida.
- **Error de red al abrir la app:** Si el dispositivo no tiene internet al validar la sesión, aparecerá la pantalla **"No se pudo conectar con el servidor"**. El usuario debe revisar su conexión y tocar el botón **"Reintentar"**.

### Flujos alternativos: Registro de cuenta nueva y Recuperación de contraseña
- **¿El usuario aún no tiene una cuenta?** En la parte inferior de la pantalla **"Bienvenido de nuevo"**, junto a la pregunta *"¿No tienes cuenta?"*, debe tocar el enlace **"Crea una"**. Esto abrirá la pantalla **"Crea tu cuenta"** (*"Regístrate en menos de un minuto"*), donde deberá completar los campos **"Correo electrónico"** y **"Contraseña"** (*"Mínimo 8 caracteres, con letras y números"*), elegir su rol (**"Cliente"**, **"Conductor"** o **"Lavadero"**), marcar las casillas legales y tocar el botón **"Crear cuenta"**.
- **¿El usuario olvidó su contraseña?**
  > **Regla de Orientación para el Chatbot:** Actualmente la aplicación móvil **no cuenta con un botón ni pantalla de recuperación automática de contraseña** (*"¿Olvidaste tu contraseña?"*) en la vista de inicio de sesión. Si un usuario reporta que olvidó su clave, el asistente nunca debe inventar enlaces o botones inexistentes; en su lugar, debe sugerirle intentar el ingreso tocando el botón **"Continuar con Google"** (si su cuenta está asociada a Gmail) o comunicarse con el equipo administrativo de soporte para recibir asistencia con su cuenta.

---

## Sección 3: Cotización, Tarifas y Tipos de Lavado

### 3.1 Política de Precios y Tarifas
En FlashWash **no existe una tarifa fija única ni universal**. Los valores de los servicios son dinámicos y dependen de tres variables principales:

1. **El Lavadero Aliado:** Cada establecimiento comercial fija de forma autónoma sus listas de precios de acuerdo con su infraestructura, tecnología y productos utilizados.
2. **El Tipo y Tamaño del Vehículo:** Las tarifas varían según la categoría del automotor registrada en la app (motocicleta, automóvil sedán/hatchback, camioneta SUV, campero o vehículo de gran volumen).
3. **El Paquete o Servicio Seleccionado:** El costo depende de la complejidad del trabajo (desde un lavado exterior básico hasta limpieza profunda de motor, desmanchado de cojinería o porcelanizado).
4. **Costo de Traslado (Valet):** En la modalidad con conductor, la plataforma calcula un recargo por transporte y custodia basado en la distancia del trayecto dentro del área de cobertura (Manizales y Villamaría).

> **Instrucción Estricta para el Chatbot:** Jamás inventes, estimes ni confirmes cifras en pesos (COP) al usuario. Siempre aclara:  
> *"El valor exacto varía según el lavadero aliado seleccionado, la categoría de tu vehículo y el tipo de lavado que elijas. Para conocer la tarifa exacta y cotizar sin compromiso, ingresa a la app, selecciona tu vehículo y explora el catálogo del lavadero de tu preferencia."*

### 3.2 Tipos de Lavado y Catálogo de Servicios
FlashWash es un ecosistema multialianza. Por tanto:
- **No existe un menú único de servicios predeterminados a nivel global.**
- Cada lavadero aliado publica y administra su propio catálogo de paquetes especializados en la plataforma.
- Entre los servicios comúnmente ofrecidos por los aliados se encuentran:
  - Lavado exterior rápido o ecológico.
  - Lavado general (exterior e interior con aspirado).
  - Lavado con cera o polichado.
  - Lavado de chasis y motor.
  - Limpieza y desinfección profunda de tapicería.
  - Tratamientos hidrofóbicos y porcelanizado.

**¿Cómo ver los servicios disponibles?**  
El cliente debe abrir la app, seleccionar un lavadero aliado en la lista y presionar sobre su perfil para consultar la carta de servicios vigentes con su respectiva descripción y precio actualizado.

---

## Sección 4: Gestión de Inconvenientes y Radicación de PQRS (HU30)

### 4.1 ¿Qué es una PQRS y cuándo usarla?
Una **PQRS** (Petición, Queja, Reclamo o Sugerencia) es el canal formal y legal mediante el cual los usuarios pueden comunicar inconformidades, solicitudes especiales o reportar anomalías ocurridas durante la prestación de un servicio en FlashWash.

Se debe invitar al usuario a radicar una PQRS cuando:
- Hubo un retraso injustificado o incumplimiento en los tiempos acordados.
- Se detectó un daño, rayón o anomalía en el vehículo posterior al servicio.
- El vehículo no quedó limpio según los estándares del paquete contratado.
- Se presentó un cobro inconsistente o error en la pasarela de pagos.
- Desea reportar una mala conducta o trato inadecuado por parte del conductor o del personal del lavadero.
- Desea proponer una mejora en la plataforma o el servicio.

### 4.2 Paso a Paso para Radicar una PQRS en la App Móvil
Para registrar formalmente una solicitud de soporte o reclamación:

1. Abrir la aplicación FlashWash e ir a la pestaña **"Perfil"**.
2. Seleccionar la tarjeta **"PQRS y Soporte"** (*"Peticiones, quejas, reclamos o sugerencias"*).
3. Abrir el formulario de **"Nueva Radicación"** (o pulsar el botón **"Ir al módulo de PQRS"** directamente desde el chat de asistencia).
4. Completar los campos del formulario:
   - **Tipo de Solicitud:** Seleccionar entre *Petición*, *Queja*, *Reclamo* o *Sugerencia*.
   - **Asunto:** Escribir un título corto y claro sobre el inconveniente (mínimo 3 caracteres, máximo 120).
   - **Servicio Relacionado (Opcional):** Si el motivo corresponde a un lavado en particular, tocar el selector para vincular el servicio reciente correspondiente.
   - **Descripción Detallada:** Explicar detalladamente los hechos que fundamentan la solicitud (mínimo 10 caracteres, máximo 2000).
5. Pulsar en **"Radicar PQRS"**.
6. **Confirmación y Seguimiento:** El sistema mostrará un modal con el **Número de Radicado único** (ej. `#1001`). La administración de FlashWash revisará el caso y emitirá respuesta oficial que podrá consultarse en la bandeja de **PQRS y Soporte** y por correo electrónico.

### 4.3 Qué hacer si la Asistencia Virtual (Chatbot) no resuelve la duda
El chatbot de soporte tiene un alcance informativo y de orientación. Si el usuario:
- Manifiesta insatisfacción con la respuesta recibida,
- Solicita hablar con una persona de servicio al cliente o soporte humano,
- Plantea un problema técnico, operativo o financiero no contemplado en esta guía,

El bot debe responder con empatía y proporcionar la ruta de escalamiento inmediata:
> *"Lamento no haber resuelto tu inquietud por completo. Para que nuestro equipo humano de administración atienda tu caso de forma personalizada y con trazabilidad oficial, puedes tocar el botón **Ir al módulo de PQRS** aquí en el chat o ingresar a **Perfil > PQRS y Soporte** en la aplicación y describir tu caso. ¡Estaremos atentos para ayudarte!"*

---

## Sección 5: Preguntas Frecuentes (FAQ Listas para RAG)

### FAQ 01: ¿En qué ciudades funciona FlashWash?
**Respuesta:** FlashWash opera oficialmente de forma exclusiva en los municipios de **Manizales** y **Villamaría** en el departamento de Caldas, Colombia. Si te encuentras fuera de esta zona metropolitana, por ahora no podremos procesar solicitudes de lavado o recogida.

### FAQ 02: ¿Cuánto cuesta mandar a lavar mi carro o mi moto?
**Respuesta:** En FlashWash no manejamos un precio único. La tarifa exacta depende del tipo y tamaño de tu vehículo, del lavadero aliado que escojas y del paquete de limpieza solicitado (además del costo de traslado si eliges conductor valet). Puedes cotizar en tiempo real abriendo la app, seleccionando tu vehículo y revisando el menú de precios de tu lavadero favorito.

### FAQ 03: ¿Cómo pido que vengan a recoger mi vehículo para lavarlo?
**Respuesta:** Ingresa a la app de FlashWash, selecciona tu vehículo guardado, escoge la modalidad **"A domicilio / Conductor Valet"**, confirma tu dirección de recogida en Manizales o Villamaría, elige el lavadero y paquete deseado, y confirma tu solicitud. Un conductor aliado irá por tu vehículo y lo llevará al lavadero de forma segura.

### FAQ 04: ¿Puedo llevar yo mismo el carro al lavadero en vez de usar un conductor?
**Respuesta:** ¡Sí, totalmente! Al momento de solicitar el servicio en la app, puedes seleccionar la modalidad **"En lavadero"**. De esta forma reservas el turno y el paquete de lavado en el establecimiento aliado y conduces tu vehículo directamente hasta sus instalaciones.

### FAQ 05: ¿Cómo sé en qué estado va el lavado de mi vehículo?
**Respuesta:** Puedes seguir el avance segundo a segundo desde la aplicación. Dirígete a la sección **"Mis Servicios"** en la barra inferior y selecciona tu servicio activo. Allí encontrarás una línea de tiempo detallada con las etapas del lavado, fotos de inspección y el mapa con GPS en vivo del conductor si solicitaste recogida.

### FAQ 06: ¿Dónde puedo ver qué tipos de lavado ofrece un lavadero?
**Respuesta:** Cada lavadero aliado cuenta con su propio catálogo de servicios dentro de la app. Para consultarlo, entra a la lista de lavaderos, presiona sobre el establecimiento de tu interés y explora sus paquetes disponibles (básico, general, tapicería, polichado, etc.) junto con sus especificaciones y precios.

### FAQ 07: ¿Qué pasa si el vehículo sufrió un daño o no quedó bien limpio?
**Respuesta:** Tu satisfacción y la seguridad de tu vehículo son nuestra prioridad. Si identificas cualquier novedad en la limpieza o un daño físico, debes validar o reportar la discrepancia en el reporte comparativo del servicio y radicar una PQRS formal en la app yendo a **Perfil > PQRS y Soporte**. Selecciona el tipo de solicitud, vincula el servicio correspondiente y describe detalladamente la situación para que el equipo administrativo gestione la solución.

### FAQ 08: ¿Cómo radico una PQRS desde la aplicación?
**Respuesta:** Es muy fácil: 
1. Ve a la pestaña **"Perfil"** de la app y entra a **"PQRS y Soporte"**.
2. Abre el formulario de **"Nueva Radicación"**.
3. Selecciona el **Tipo de Solicitud** (*Petición*, *Queja*, *Reclamo* o *Sugerencia*).
4. Escribe el **Asunto** (mínimo 3 caracteres).
5. Vincula el **Servicio Relacionado** si aplica (opcional).
6. Escribe la **Descripción Detallada** (mínimo 10 caracteres) y presiona **"Radicar PQRS"** para obtener tu número de radicado y hacer seguimiento.

### FAQ 09: ¿Qué métodos de pago acepta FlashWash?
**Respuesta:** La app cuenta con pasarela de pagos digital integrada para que puedas pagar tus servicios de forma cómoda y segura utilizando tarjetas de crédito, débito y transferencias electrónicas a través de PSE / billeteras digitales habilitadas al confirmar tu pedido.

### FAQ 10: ¿Los conductores valet de FlashWash son confiables?
**Respuesta:** Sí. Todos los conductores aliados pasan por un estricto proceso de validación de identidad, antecedentes judiciales y verificación de licencia de conducción ante el RUNT. Adicionalmente, cada trayecto cuenta con monitoreo GPS en vivo y un protocolo obligatorio de inspección fotográfica del vehículo antes de iniciar la marcha y al momento de entregártelo.

### FAQ 11: ¿Qué hago si tengo una pregunta que este chat no puede responder?
**Respuesta:** Si requieres asistencia personalizada o este chat no resolvió tu inquietud, puedes comunicarte directamente con nuestro equipo de atención humana tocando el botón **"Ir al módulo de PQRS"** o ingresando a **Perfil > PQRS y Soporte** en la app. Nuestro equipo revisará tu caso y te brindará respuesta directa.

### FAQ 12: ¿Puedo cancelar un servicio si ya lo solicité y cuál es la política de cancelación?
**Respuesta:** Sí, puedes cancelar un servicio solicitado desde la pantalla de detalle en el módulo **"Mis Servicios"** antes de que el conductor inicie el traslado del vehículo, sujeto a la siguiente política de tiempos (HU29):
- **Cancelación con 2 horas o más ($\ge 2$ horas) de anticipación** a la hora programada de recogida: **sin penalización** (sin cobro de desplazamiento y devolución del $100\%$).
- **Cancelación con menos de 2 horas ($< 2$ horas) de anticipación:** se aplica el **cobro de la tarifa de desplazamiento** como compensación operativa. Antes de confirmar la cancelación, la app te mostrará el tiempo restante exacto y si aplica o no dicho cobro.

### FAQ 13: ¿FlashWash presta servicio en Pereira, Armenia o Chinchiná?
**Respuesta:** No. En este momento FlashWash opera exclusivamente dentro de los municipios de **Manizales** y **Villamaría** (Caldas). Te invitamos a estar atento a nuestras actualizaciones para cuando habilitemos nuevas zonas de cobertura en el Eje Cafetero.

### FAQ 14: ¿Cómo puedo calificar al lavadero y al conductor una vez termine el servicio?
**Respuesta:** Al completarse la entrega de tu vehículo y finalizar el servicio en la app, se desplegará automáticamente una pantalla para calificar con estrellas (1 a 5) y dejar tus comentarios tanto sobre la calidad del lavado como sobre el desempeño del conductor valet. Tus opiniones ayudan a mantener la excelencia en la comunidad FlashWash.
