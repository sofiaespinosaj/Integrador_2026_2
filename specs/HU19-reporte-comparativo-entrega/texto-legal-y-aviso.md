# HU19 · Textos propuestos para revisión legal y avisos en pantalla

> **Borrador. [REVISIÓN LEGAL]** Este archivo **no modifica** nada de `legal/`. Son propuestas para que Sofía las lleve a la revisión de Credilondon o de un abogado. Hasta que se revisen y se publiquen, y mientras no llegue la respuesta escrita de Kavantic, la IA de esta historia se usa **solo con fotos de prueba y cuentas propias** (regla de proceso, RH19-34).
>
> Marcadores: `[PROVEEDOR DE ANÁLISIS DE IMÁGENES]`, `[PAÍS]`, `[PLAZO]` y `[REVISIÓN LEGAL]` quedan sin completar a propósito: dependen de la respuesta del proveedor y de la revisión.

## 1. Párrafo propuesto para el aviso de privacidad

*(Iría junto a «Con quién los compartimos», `legal/aviso-privacidad.md`.)*

> **Análisis de imágenes del vehículo.** Para comparar el estado de tu vehículo antes y después del servicio, enviamos a **[PROVEEDOR DE ANÁLISIS DE IMÁGENES]**, que trata los datos por cuenta nuestra y puede hacerlo fuera de Colombia (**[PAÍS]**), **dos fotografías del mismo ángulo del vehículo**: una tomada al recibirlo y otra al entregarlo. Antes de enviarlas **eliminamos de las fotos los datos de ubicación y de la cámara (EXIF/GPS)** y **no enviamos tu nombre, tu cuenta, tu placa escrita ni ningún otro dato tuyo**. Las fotos pueden mostrar, sin que lo busquemos, la placa del vehículo u objetos en su interior. El resultado es una **sugerencia automática** de posibles diferencias: **nunca es una decisión**. **Una persona (el conductor) la revisa, la corrige o la descarta antes de que tú la veas**, y tú decides si la validas o registras tu desacuerdo, que revisa un administrador. Conservamos el resultado como constancia de la entrega durante **[PLAZO]**. **[REVISIÓN LEGAL]** Confirmar la base legal, el uso de las imágenes por parte del proveedor (no entrenamiento, retención) y la transmisión internacional.

## 2. Párrafo propuesto para la política de tratamiento de datos

*(Iría en la tabla de finalidades y en «Con quién compartimos tus datos (encargados) y transmisiones internacionales», `legal/politica-tratamiento-datos.md` §4 y §9.)*

**Finalidad (fila nueva):**

> **Reporte comparativo de la entrega.** Dejar constancia de cómo se recibió y cómo se entregó el vehículo, ángulo por ángulo, prevenir disputas y resolver reclamaciones por daños. Datos: fotos del vehículo (inicial y final), el resultado del análisis (tipo de diferencia, nivel de confianza y descripción corta), las correcciones del conductor, tu validación o desacuerdo y tu comentario, con la fecha y la hora. **[REVISIÓN LEGAL]**

**Encargado (fila nueva):**

> **[PROVEEDOR DE ANÁLISIS DE IMÁGENES]** · Análisis automático de dos fotografías por ángulo (sin EXIF/GPS y sin datos del titular) · País: **[PAÍS]** · Contrato de transmisión: **[VERIFICAR]**

**Texto libre:** los comentarios del conductor, los tuyos y el motivo con que un administrador resuelve un desacuerdo son **texto libre**. Los comentarios del conductor y del cliente se **anonimizan** al eliminar la cuenta; el reporte se conserva sin vínculo con la identidad. El **motivo de la resolución del administrador no se anonimiza** porque es la constancia de la resolución. **[REVISIÓN LEGAL]** Confirmar este criterio (el motivo es texto libre escrito por un administrador).

## 3. Aviso en pantalla (RH19-35)

Se muestra **solo cuando el reporte lo generó la IA**. Debe poder leerse completo en ~320 dp y con texto grande.

### Conductor (arriba del reporte comparativo)

> **Análisis automático de apoyo.** Una herramienta de inteligencia artificial comparó las fotos iniciales y finales y propone posibles diferencias. **No es una decisión:** tú revisas cada una, la confirmas, la corriges o la descartas. Lo que confirmes lo verá el cliente. **[REVISIÓN LEGAL]**

### Cliente (arriba del reporte comparativo)

> **Revisado por tu conductor.** Una herramienta automática ayudó a comparar las fotos del vehículo antes y después del servicio. Tu conductor revisó y confirmó el resultado. **Puedes validarlo o decir que no estás de acuerdo.** **[REVISIÓN LEGAL]**

### Modo manual (sin IA) — para el cliente

> **Revisado por tu conductor, sin análisis automático.** Tu conductor comparó las fotos del vehículo antes y después del servicio. Puedes validarlo o decir que no estás de acuerdo.

### Modo manual (sin IA) — para el conductor

> **Reporte manual.** El análisis automático no está disponible para este servicio. Marca cada ángulo como «igual» o registra la diferencia que veas.

## 4. Textos de la validación y del desacuerdo (propuestos)

- **Validar:** «Valido el reporte». Pie: «Al validar, confirmas que revisaste las fotos y las diferencias. Puedes agregar observaciones.»
- **Validar con observaciones:** «Valido con observaciones». Campo opcional (hasta 500 caracteres).
- **No estoy de acuerdo:** «No estoy de acuerdo». Campo **obligatorio** (hasta 500 caracteres). Pie: «Un administrador revisará tu caso. Mientras tanto, la entrega del vehículo queda en espera.» **[REVISIÓN LEGAL]** Confirmar el procedimiento y los plazos de revisión (el texto actual de `legal/politica-servicio-cancelacion.md` §26 habla del reporte inicial).
- **Sin respuesta (a las 24 h):** «Aún no respondes este reporte. Mientras no lo valides o registres tu desacuerdo, el conductor no puede entregarte el vehículo.» *(El silencio nunca valida.)*

## 5. Qué NO deben decir los textos

- No prometen un veredicto automático ni «detección de daños» como hecho.
- No nombran personas, placas ni datos del cliente.
- No usan «fotos finales» fuera de la inspección final (CA-25): aquí se dice «reporte comparativo» o «fotos del vehículo después del servicio».
