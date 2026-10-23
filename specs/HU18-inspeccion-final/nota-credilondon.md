# Nota sobre el alcance de la HU18 — Inspección final del vehículo

**Para:** Credilondon y la profesora. **De:** Equipo 5, Proyecto Integrador II. **Estado:** borrador para que Sofía lo revise antes de enviarlo (fecha: 2026-10-21).

## Qué cambia respecto a lo escrito en el backlog

La historia de usuario HU18 («fotografías de la inspección final») se ajustó con el equipo. Dos cosas del texto original **ya no forman parte de la HU18**:

1. **Sin lectura del kilometraje final.** En la inspección inicial no se registra el kilometraje, así que no existe un dato contra el cual compararlo. Por eso no habrá lectura de odómetro ni validación de kilometraje en esta historia.
2. **Sin inteligencia artificial en la HU18.** La HU18 no usa IA. La comparación entre las fotos iniciales y finales, el porcentaje de coincidencia y la detección de nuevos daños pertenecen a la **HU19**; la validación del cliente y la entrega pertenecen a la **HU20**.

## Qué sí hace la HU18

- **Captura guiada de las fotos finales** desde los mismos ángulos de la inspección inicial, cuando el conductor llega al sitio de entrega con el vehículo ya lavado. Mientras toma cada foto, ve al lado la foto inicial de ese mismo ángulo como referencia.
- **Verificación humana obligatoria.** El conductor revisa cada foto y puede repetirla, reemplazarla o confirmarla antes de cerrar el conjunto. El sistema comprueba la calidad básica de cada imagen (nitidez, luz, tamaño y orientación), igual que en la inspección inicial.
- **Excepciones con motivo de una lista cerrada.** Si un ángulo realmente no se puede fotografiar, el conductor registra una excepción eligiendo un motivo de una lista fija, **sin texto libre**. La HU19 tratará esos ángulos como «no comparables». Hay un **tope provisional de 3 excepciones** por inspección; si el conductor necesita más, la administración puede autorizar la entrega dejando un motivo escrito.
- **Candado antes de la entrega.** El conductor no puede marcar el vehículo como entregado mientras la inspección final no esté cerrada. La administración conserva una salida con motivo escrito, que queda en el historial del servicio.
- **Sin nuevos datos personales.** Las fotos finales siguen la misma política de privacidad que las iniciales: almacenamiento privado, solo el conductor asignado y la administración pueden verlas, y el cliente **no** las ve todavía (las verá a través de la HU19). El plazo de conservación de las fotos de inspección sigue **pendiente de definición legal**.

## Qué les pedimos validar

1. **La lista de 5 motivos de excepción:**
   - No hay espacio para ubicarme frente a este ángulo.
   - No puedo acceder a esta parte del vehículo.
   - Hay condiciones inseguras para fotografiar.
   - No hay luz suficiente para una foto clara.
   - Falla técnica del teléfono o de la cámara.
2. **El tope provisional de 3 excepciones por inspección final.** Es una primera estimación y se puede ajustar sin cambiar el diseño.
3. **El plazo de conservación** de las fotos de inspección (iniciales y finales), que hoy no está definido.

## Qué pasará con el backlog

La fila de la HU18 en el backlog del producto se actualizará **después** de que ustedes respondan, para quitar la «lectura del kilometraje final» y que «la IA elabore el reporte». Hasta entonces el texto del backlog sigue como estaba.

## Riesgo que el equipo aceptó

El sistema no verifica con GPS que el conductor esté en el sitio de entrega cuando toma las fotos finales: basta con que el servicio esté «en camino de regreso». Para poder auditarlo, la administración podrá consultar cuánto tiempo pasó entre que el servicio entró a ese estado y que se cerró la inspección final.
