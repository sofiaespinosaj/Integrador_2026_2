# Base de Conocimiento Oficial - Asistente Virtual LavaCarTi (RAG)

> **Documento Fuente para Ingesta y Vectorización RAG (n8n)**  
> **Versión:** 1.2.0  
> **Ámbito de Aplicación:** Soporte al Cliente y Asistencia Conversacional en App Móvil LavaCarTi  
> **Restricciones Globales de Respuesta:** Cero acceso transaccional directo a base de datos. Sin divulgación de tarifas fijas universales ni simulación de estados en tiempo real sin dirigir a la interfaz de usuario.

---

## Sección 1: Información General y Cobertura

### 1.1 ¿Qué es LavaCarTi?
LavaCarTi es una plataforma tecnológica de servicio de lavado de vehículos a domicilio que conecta a propietarios de vehículos con lavaderos aliados formalmente registrados y conductores verificados. Un conductor aliado recoge el vehículo en la dirección indicada por el cliente, realiza la inspección fotográfica inicial, lo traslada al lavadero aliado, supervisa el lavado y lo devuelve en la misma dirección tras la inspección final.

Al programar un servicio en la pantalla **"Modalidad de servicio"** (*"¿Cómo deseas programar tu lavado?"*), el cliente puede elegir entre dos modalidades para definir el lavadero:
1. **"Elegir mi lavadero"** (*"Mayor control"* — acción **"Elegir lavadero manualmente"**): El cliente explora el catálogo completo de lavaderos aliados y selecciona manualmente el establecimiento y paquete de su preferencia.
2. **"Lavado Express"** (*"Rápido · Recomendado"* — acción **"Solicitar con asignación automática"**): El sistema asigna automáticamente el lavadero aliado más cercano a la dirección de recogida del cliente para agilizar la solicitud.

LavaCarTi garantiza la trazabilidad operativa, la validación documental y el registro fotográfico del estado del vehículo antes, durante y después del servicio.

### 1.2 Zona de Cobertura Autorizada
La cobertura oficial de la plataforma LavaCarTi está habilitada **únicamente** en los siguientes municipios del departamento de Caldas, Colombia:
- **Manizales** (Zona urbana principal y sectores residenciales/comerciales autorizados dentro del perímetro).
- **Villamaría** (Zona urbana y conurbación autorizada).

> **Regla de Negocio:** LavaCarTi **NO** presta servicio fuera del área metropolitana delimitada entre Manizales y Villamaría. Si un usuario solicita recogida, entrega o información sobre servicios en otras ciudades o municipios (como Pereira, Armenia, Chinchiná, Bogotá o Medellín), el asistente debe informar cordialmente que por el momento las operaciones están limitadas con exclusividad a Manizales y Villamaría.

---

## Sección 2: Guías Paso a Paso para el Cliente

### 2.1 ¿Cómo solicitar un servicio de lavado paso a paso?
Para programar y solicitar un servicio de lavado en la app móvil LavaCarTi, el usuario debe seguir estos pasos:

1. **Iniciar sesión:** Abrir la aplicación LavaCarTi con la cuenta registrada (correo electrónico y contraseña o mediante **"Continuar con Google"**).
2. **Seleccionar o registrar el vehículo:** En la pantalla de Inicio, elegir el vehículo guardado en el perfil (o registrar uno nuevo escaneando la tarjeta de propiedad si aún no tiene vehículos).
3. **Elegir la modalidad de servicio:** En la pantalla **"Modalidad de servicio"** (*"¿Cómo deseas programar tu lavado?"*), seleccionar una de las dos opciones:
   - **"Elegir mi lavadero"** (**"Elegir lavadero manualmente"**) si desea explorar el catálogo de lavaderos aliados y escoger el establecimiento manualmente.
   - **"Lavado Express"** (**"Solicitar con asignación automática"**) si prefiere que la plataforma asigne automáticamente el lavadero aliado más cercano a su dirección.
4. **Seleccionar el tipo de lavado:** Elegir el paquete de lavado deseado (del lavadero seleccionado en el flujo manual o del catálogo en Lavado Express).
5. **Definir la dirección de recogida:** Ingresar y confirmar en el mapa la dirección exacta de recogida dentro del área de cobertura (Manizales o Villamaría) y, opcionalmente, agregar indicaciones de acceso. El vehículo se devolverá en la misma dirección.
6. **Elegir fecha y hora de recogida:** Seleccionar la franja horaria disponible para la recogida del vehículo.
7. **Revisar el resumen y aceptar la política del servicio (HU28):** En la pantalla **"Confirma tu solicitud"** (*"Revisa los datos antes de confirmar"*), verificar el resumen de la reserva y marcar la casilla de aceptación de la política de servicio.
8. **Seleccionar el método de pago y confirmar (HU21):** En la sección **"Método de pago"**, bajo la opción **"Pago Virtual / Pasarela Digital"** (procesado a través de la pasarela **Megapagos**), elegir entre:
   - **PSE:** Seleccionar la entidad bancaria y completar los datos del pagador (nombre completo, tipo y número de documento, correo, celular y dirección).
   - **Bre-B:** Pago rápido mediante código QR o llave digital.
   *(Nota: La opción **"Efectivo"** se muestra deshabilitada con la etiqueta **"Próximamente"**).*  
   Finalmente, pulsar el botón **"Pagar y Agendar"** para completar el pago por adelantado y confirmar la solicitud.

### 2.2 ¿Cómo consultar el estado actual de tu servicio en la app?
El asistente virtual **NO** consulta bases de datos privadas ni puede adivinar o confirmar el estado exacto de un servicio en la conversación. Cuando un cliente pregunte por el avance de su lavado o la ubicación del conductor, se le debe orientar de la siguiente manera:

1. En la pantalla de **Inicio** (tarjeta de servicio activo) o en la sección **"Mis Servicios"**, tocar el servicio en curso para abrir su detalle.
2. En la pantalla de detalle del servicio, el usuario podrá visualizar:
   - **Línea de tiempo en vivo:** Muestra el hito exacto de la operación:
     - *Solicitado / Buscando conductor*
     - *Conductor asignado*
     - *Conductor en camino al punto de recogida*
     - *Inspección inicial y reporte de estado inicial (HU15)*
     - *En camino al lavadero / En lavadero*
     - *Lavado en proceso y evidencias del lavado*
     - *Lavado terminado, inspección final y reporte comparativo (HU19)*
     - *En camino de entrega y servicio finalizado*
   - **Ubicación GPS en tiempo real:** Mapa interactivo que muestra el recorrido del conductor asignado durante los desplazamientos.
   - **Reportes y evidencias fotográficas:** Fotografías de la inspección inicial, evidencias durante el lavado y reporte comparativo final.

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
En LavaCarTi **no existe una tarifa fija única ni universal**. Los valores de los servicios dependen del catálogo vigente:

1. **El Lavadero Aliado:** Cada establecimiento comercial configura sus tipos de lavado y precios base de acuerdo con su infraestructura y alcance del paquete.
2. **El Paquete o Servicio Seleccionado:** El valor varía según el tipo de lavado elegido dentro del catálogo del lavadero o del catálogo de Lavado Express.

> **Instrucción Estricta para el Chatbot:** Jamás inventes, estimes ni confirmes cifras en pesos (COP) al usuario. Siempre aclara:  
> *"El valor exacto depende del lavadero aliado y del tipo de lavado que selecciones. Para conocer el precio vigente y cotizar tu servicio, ingresa a la aplicación, elige tu vehículo y consulta los paquetes disponibles en la modalidad **Elegir mi lavadero** o **Lavado Express**."*

### 3.2 Tipos de Lavado y Catálogo de Servicios
LavaCarTi es un ecosistema multialianza. Por tanto:
- **No existe un único menú rígido de servicios igual para todos los lavaderos.**
- Cada lavadero aliado publica y administra su propio catálogo de tipos de lavado con su descripción, duración estimada y precio.
- Entre los servicios que pueden ofrecer los lavaderos aliados se encuentran paquetes desde lavado básico exterior/general hasta limpieza detallada, según la oferta de cada establecimiento.

**¿Cómo ver los servicios disponibles?**  
El cliente debe abrir la app, pulsar en solicitar servicio, entrar a **"Elegir mi lavadero"** para explorar los establecimientos aliados y tocar uno para ver sus paquetes y precios actualizados, o usar **"Lavado Express"** / el carrusel de Inicio.

---

## Sección 4: Gestión de Inconvenientes y Radicación de PQRS (HU30)

### 4.1 ¿Qué es una PQRS y cuándo usarla?
Una **PQRS** (Petición, Queja, Reclamo o Sugerencia) es el canal formal y legal mediante el cual los usuarios pueden comunicar inconformidades, solicitudes especiales o reportar anomalías ocurridas durante la prestación de un servicio en LavaCarTi.

Se debe invitar al usuario a radicar una PQRS cuando:
- Hubo un retraso injustificado o incumplimiento en los tiempos acordados.
- Se detectó un daño, rayón o anomalía en el vehículo posterior al servicio.
- El vehículo no quedó limpio según los estándares del paquete contratado.
- Se presentó un cobro inconsistente o inconveniente con el pago.
- Desea reportar una mala conducta o trato inadecuado por parte del conductor o del personal del lavadero.
- Desea proponer una mejora en la plataforma o el servicio.

### 4.2 Paso a Paso para Radicar una PQRS en la App Móvil
Para registrar formalmente una solicitud de soporte o reclamación:

1. Abrir la aplicación LavaCarTi e ir a la pestaña **"Perfil"**.
2. Seleccionar la tarjeta **"PQRS y Soporte"** (*"Peticiones, quejas, reclamos o sugerencias"*).
3. Abrir el formulario de **"Nueva Radicación"** (o pulsar el botón **"Ir al módulo de PQRS"** directamente desde el chat de asistencia).
4. Completar los campos del formulario:
   - **Tipo de Solicitud:** Seleccionar entre *Petición*, *Queja*, *Reclamo* o *Sugerencia*.
   - **Asunto:** Escribir un título corto y claro sobre el inconveniente (mínimo 3 caracteres, máximo 120).
   - **Servicio Relacionado (Opcional):** Si el motivo corresponde a un lavado en particular, tocar el selector para vincular el servicio reciente correspondiente.
   - **Descripción Detallada:** Explicar detalladamente los hechos que fundamentan la solicitud (mínimo 10 caracteres, máximo 2000).
5. Pulsar en **"Radicar PQRS"**.
6. **Confirmación y Seguimiento:** El sistema mostrará un modal con el **Número de Radicado único** (ej. `#1001`). La administración de LavaCarTi revisará el caso y emitirá respuesta oficial que podrá consultarse en la bandeja de **PQRS y Soporte** y por correo electrónico.

### 4.3 Qué hacer si la Asistencia Virtual (Chatbot) no resuelve la duda
El chatbot de soporte tiene un alcance informativo y de orientación. Si el usuario:
- Manifiesta insatisfacción con la respuesta recibida,
- Solicita hablar con una persona de servicio al cliente o soporte humano,
- Plantea un problema técnico, operativo o financiero no contemplado en esta guía,

El bot debe responder con empatía y proporcionar la ruta de escalamiento inmediata:
> *"Lamento no haber resuelto tu inquietud por completo. Para que nuestro equipo humano de administración atienda tu caso de forma personalizada y con trazabilidad oficial, puedes tocar el botón **Ir al módulo de PQRS** aquí en el chat o ingresar a **Perfil > PQRS y Soporte** en la aplicación y describir tu caso. ¡Estaremos atentos para ayudarte!"*

---

## Sección 5: Preguntas Frecuentes (FAQ Listas para RAG)

### FAQ 01: ¿En qué ciudades funciona LavaCarTi?
**Respuesta:** LavaCarTi opera oficialmente de forma exclusiva en los municipios de **Manizales** y **Villamaría** en el departamento de Caldas, Colombia. Si te encuentras fuera de esta zona metropolitana, por ahora no podremos procesar solicitudes de lavado o recogida.

### FAQ 02: ¿Cuánto cuesta mandar a lavar mi vehículo?
**Respuesta:** En LavaCarTi no manejamos un precio único universal. La tarifa exacta depende del lavadero aliado y del tipo de lavado que selecciones. Puedes consultar el precio vigente en tiempo real abriendo la aplicación, eligiendo tu vehículo y revisando el catálogo en **"Elegir mi lavadero"** o en **"Lavado Express"**.

### FAQ 03: ¿Cómo pido un servicio de lavado a domicilio en la app?
**Respuesta:** Ingresa a la app de LavaCarTi, selecciona tu vehículo registrado y entra a **"Modalidad de servicio"**. Allí puedes elegir **"Elegir mi lavadero"** (para escoger manualmente el establecimiento aliado de tu preferencia) o **"Lavado Express"** (para asignación automática del lavadero aliado más cercano). Luego escoge el tipo de lavado, confirma tu dirección de recogida en Manizales o Villamaría, elige fecha y hora, acepta la política del servicio y realiza el pago por adelantado con **PSE** o **Bre-B** pulsando en **"Pagar y Agendar"**. Un conductor verificado recogerá tu vehículo y lo devolverá en la misma dirección.

### FAQ 04: ¿Cuál es la diferencia entre "Elegir mi lavadero" y "Lavado Express"?
**Respuesta:** Al programar tu servicio en la pantalla **"Modalidad de servicio"**, cuentas con dos opciones:
- **"Elegir mi lavadero"** (*Mayor control*): Tú exploras el catálogo completo de lavaderos aliados y eliges manualmente en cuál establecimiento quieres lavar tu vehículo según tu preferencia, sede o cercanía.
- **"Lavado Express"** (*Rápido · Recomendado*): La plataforma asigna automáticamente el lavadero aliado más cercano a tu dirección de recogida para que completes la solicitud en menos pasos.  
En ambas modalidades, un conductor aliado recoge tu vehículo en la dirección indicada y lo entrega de vuelta en el mismo punto.

### FAQ 05: ¿Cómo sé en qué estado va el lavado de mi vehículo?
**Respuesta:** Puedes seguir el avance en tiempo real desde la aplicación. En la pantalla de **Inicio** (o en la sección **"Mis Servicios"**), toca tu servicio activo. Allí verás la línea de tiempo con cada etapa del servicio, el mapa con seguimiento GPS del conductor y los reportes e imágenes de inspección y avance del lavado.

### FAQ 06: ¿Dónde puedo ver qué tipos de lavado ofrece un lavadero?
**Respuesta:** Cada lavadero aliado administra su propio catálogo de servicios dentro de la app. Para consultarlo, inicia una solicitud en la modalidad **"Elegir mi lavadero"**, selecciona el establecimiento de tu interés en la lista de **"Lavaderos aliados"** y explora sus paquetes disponibles junto con su descripción, duración estimada y precio vigente.

### FAQ 07: ¿Qué pasa si el vehículo sufrió un daño o no quedó bien limpio?
**Respuesta:** Tu satisfacción y la seguridad de tu vehículo son nuestra prioridad. Antes de recibir el vehículo, puedes revisar y responder el **Reporte Comparativo (HU19)** en la app (o escalarlo al administrador en caso de discrepancia), y también puedes radicar una PQRS formal yendo a **Perfil > PQRS y Soporte**, seleccionando el tipo de solicitud, vinculando el servicio correspondiente y describiendo detalladamente la situación.

### FAQ 08: ¿Cómo radico una PQRS desde la aplicación?
**Respuesta:** Es muy fácil:
1. Ve a la pestaña **"Perfil"** de la app y entra a **"PQRS y Soporte"**.
2. Abre el formulario de **"Nueva Radicación"**.
3. Selecciona el **Tipo de Solicitud** (*Petición*, *Queja*, *Reclamo* o *Sugerencia*).
4. Escribe el **Asunto** (mínimo 3 caracteres).
5. Vincula el **Servicio Relacionado** si aplica (opcional).
6. Escribe la **Descripción Detallada** (mínimo 10 caracteres) y presiona **"Radicar PQRS"** para obtener tu número de radicado y hacer seguimiento.

### FAQ 09: ¿Qué métodos de pago acepta LavaCarTi?
**Respuesta:** En LavaCarTi el pago del servicio se realiza por adelantado durante el agendamiento mediante la opción **"Pago Virtual / Pasarela Digital"** integrada con **Megapagos** (HU21). Puedes elegir entre dos métodos digitales habilitados:
- **PSE:** Transferencia bancaria en línea seleccionando tu entidad financiera y completando los datos del pagador.
- **Bre-B:** Pago inmediato mediante código QR o llave digital.  
La opción de pago en **"Efectivo"** se encuentra deshabilitada bajo la etiqueta **"Próximamente"**. Actualmente no se manejan pagos con tarjetas de crédito/débito ni billeteras de saldo recargable dentro de la app.

### FAQ 10: ¿Los conductores de LavaCarTi son confiables?
**Respuesta:** Sí. Todos los conductores aliados pasan por verificación de identidad biométrica con prueba de vida (Didit), validación de licencia de conducción en el RUNT y consulta de antecedentes. Además, cada servicio cuenta con seguimiento GPS en vivo, inspección fotográfica inicial que el cliente debe aprobar antes de mover el vehículo (HU15) y reporte comparativo final antes de la entrega (HU19).

### FAQ 11: ¿Qué hago si tengo una pregunta que este chat no puede responder?
**Respuesta:** Si requieres asistencia personalizada o este chat no resolvió tu inquietud, puedes comunicarte directamente con nuestro equipo de atención humana tocando el botón **"Ir al módulo de PQRS"** o ingresando a **Perfil > PQRS y Soporte** en la app. Nuestro equipo revisará tu caso y te brindará respuesta directa.

### FAQ 12: ¿Puedo cancelar un servicio si ya lo solicité y cuándo aplica cobro por desplazamiento?
**Respuesta:** Sí, puedes cancelar un servicio desde su pantalla de detalle mientras se encuentre en un estado cancelable (*Solicitado*, *Conductor asignado* o *En camino de recogida*), antes de que inicie la inspección inicial del vehículo (HU29). La regla de cobro funciona así:
- **Sin conductor asignado, o con anticipación mayor o igual al umbral configurado:** Si tu servicio aún **no tiene un conductor asignado**, o si todavía falta un tiempo mayor o igual al umbral sin costo parametrizado en el sistema (`umbral_minutos` en `parametros_cancelacion`, configurado por defecto en 120 minutos / 2 horas antes de la hora de recogida), **cancelar no tiene ningún costo**.
- **Con conductor asignado y dentro del tiempo menor al umbral (`faltan < umbral_minutos`):** Solo cuando **ya hay un conductor asignado** y el tiempo restante para la hora de recogida es menor al umbral parametrizado, se aplica el cobro de la **tarifa de desplazamiento** configurada en el sistema (`tarifa_desplazamiento` en `parametros_cancelacion`).  
Al tocar el botón de cancelar en la app, se abrirá la hoja **«¿Cancelar el servicio?»**, la cual consulta al servidor y te muestra el tiempo restante exacto, la hora límite sin costo (*"Sin costo hasta las..."*) y si cancelar en ese momento no tiene costo o el valor exacto por desplazamiento antes de que confirmes en **"Sí, cancelar"**.

### FAQ 13: ¿LavaCarTi presta servicio en Pereira, Armenia o Chinchiná?
**Respuesta:** No. En este momento LavaCarTi opera exclusivamente dentro de los municipios de **Manizales** y **Villamaría** (Caldas). Te invitamos a estar atento a nuestras actualizaciones para cuando habilitemos nuevas zonas de cobertura en el Eje Cafetero.
