# HU13 · T52 — Resultado de la prueba manual con un carro real (iPhone, Expo Go)

**Fecha:** 2026-10-15 (noche). **Servicio de prueba** `12bf2e46…`, un solo carro (hatchback beige). Datos leídos de la base en solo lectura; las fotos descargadas para revisarlas a ojo se borraron después.

## Qué quedó guardado
- Inspección **cerrada** con los **10 obligatorios confirmados** y 2 opcionales (asientos y baúl); 25 tomas en total, el resto «reemplazada» (repeticiones del conductor). Máximo de intentos usado en un ángulo: 6 (el tope es 8).
- Se probó de punta a punta: captura, revisión, repetir, confirmar, cerrar, reapertura y la lista con los ángulos marcados.

## Lo que funcionó
- **Orientación (iPhone):** las tomas en vertical de ángulos apaisados dieron `ORIENTACION` (correcto); después de girar el celular las fotos salieron 1600×1118, derechas y sin aviso. No hubo fotos giradas.
- **Luz:** el tablero con 66 % de píxeles oscuros dio `OSCURA` y se repitió; luego quedó aceptable.
- **Contenido (IA):** la foto de un portátil subida como «capó» dio `NO_ES_VEHICULO` (correcto). Ninguna de las demás tomas de carro, incluidas las del interior y el baúl, dio falso aviso.
- **Marco = foto:** en horizontal la foto sale con la proporción de la zona visible de la cámara (≈ 1,43), es decir, lo que se ve es lo que se guarda.

## Lo que NO se detecta (límites del método clásico)
- **Nitidez:** las tomas aceptadas van de ~1500 a ~9600; las repetidas, de 368 a 564 (un lateral con movimiento visible a ojo y un capó liso que a ojo estaba enfocado). Con valores tan cercanos **ningún umbral separa** el lateral movido (368) del capó liso nítido (400); `nitidezMin = 150` deja pasar ambos. Es el caso débil conocido de las superficies lisas; solo se resolvería con más fotos de este tipo o con otra métrica.
- **Obstrucciones parciales:** un lateral aceptado tiene un borrón en la esquina inferior izquierda (dedo o reflejo sobre el lente) y el carro nítido: las métricas globales no lo ven.
- **Placa visible** en frente y capó: se envía al servicio de visión con la foto (consentimiento pendiente, ver README).

## Pendiente de T52
- Android (rotación y bloqueo de orientación), sin conexión a mitad de subida, app en segundo plano y texto grande.
