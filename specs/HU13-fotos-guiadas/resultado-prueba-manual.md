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

## Mejora posible: un solo toque para iniciar la inspección
«Iniciar inspección del vehículo» (tarjeta del conductor, estado `en_camino_recogida`) abre la pantalla de la inspección, donde hay que pulsar «Iniciar inspección» otra vez (la transición `en_camino_recogida → inspeccion_inicial` de HU09). Es un segundo toque de confirmación. Si se quiere un solo toque, la tarjeta tendría que llamar a la transición directamente; no se hizo para no mover estados desde un botón de la tarjeta sin confirmación.

## Contraste de color de los botones de la tarjeta (decisión de diseño pendiente)
Medido con la fórmula WCAG; **no se cambiaron colores** en T53, queda para decisión del equipo de diseño:
- `#059669` (verde del sello «Inspección completa») sobre `#D1FAE5`: **3,32:1**, por debajo de 4,5:1.
- `#0284C7` (texto del botón secundario) sobre blanco: **4,10:1**, por debajo de 4,5:1.
- Texto blanco del botón principal sobre `#0284C7`: **4,10:1** (el mismo par invertido), también por debajo de 4,5:1. Es el azul que ya usa la tarjeta.

## Pendiente de HU15 (RF-54): sin botón para seguir tras cerrar la inspección
Con la inspección **cerrada**, el servicio sigue en `inspeccion_inicial` y la app **no tiene ningún botón** para pasar a `en_camino_lavadero`: ese paso (y el candado de que el cliente acepte el reporte) es de la HU15. La tarjeta del conductor (T53) lo refleja sin inventar un siguiente paso: muestra «Inspección completa» y «Ver fotos» (solo lectura). Mientras HU15 no exista, ese avance solo se puede hacer por el endpoint de transición con un administrador.
