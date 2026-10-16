# HU15 — Proveedores de IA para el reporte de estado inicial (T27)

Consultado el 2026-10-16 en las páginas oficiales de cada proveedor. Cada dato lleva su fuente y una marca: **confirmado** (leído en la página oficial) o **no verificado** (no se pudo leer en una fuente oficial; no se debe dar por cierto). Los precios cambian: se reconfirman el día de elegir. **No se llamó a ningún proveedor.**

Lo que se manda en cada llamada (RH15-54): el prompt fijo, un alias por foto («Photo F1:») y las fotos ya sin EXIF, de lado largo ≤ 1600 px. Esas fotos muestran el vehículo y **pueden mostrar la placa**.

## 1. Resumen

| | Anthropic (Claude Haiku 5.5) | OpenAI (gpt-5-nano) | DeepSeek directo (deepseek-flash) | Kavanti → DeepSeek |
|---|---|---|---|---|
| Entrada / salida por millón de tokens | US$0,10 / US$0,50 (prompts ≤ 100 000 tokens) | US$0,05 / US$0,40 | US$0,15 / US$0,60 fuera de hora pico; el doble en hora pico (cache miss) | **no verificado** |
| Acepta imágenes | **no verificado** para Haiku 5.5 (la guía de visión no lista modelos) | **confirmado** (texto e imagen → texto) | **confirmado** (`deepseek-flash`; `deepseek-v4-pro` no) | **no verificado** |
| ¿Entrena con tus datos de API? | **No por defecto** (confirmado) | **No por defecto** (confirmado) | **No claro**: la política de privacidad dice que sí por defecto con opt-out por correo; las condiciones de la plataforma abierta no lo dicen | **no verificado** |
| Retención | Borra entradas y salidas en 30 días (confirmado); las imágenes no se guardan más allá de la petición (confirmado) | Hasta 30 días en registros de abuso (confirmado); retención cero solo con aprobación previa | Sin plazo publicado: «mientras exista la cuenta» (confirmado); la plataforma abierta no lo trata | **no verificado** |
| Dónde se guardan los datos | **no verificado** | **no verificado** | **China** (confirmado en su política de privacidad) | **no verificado** |

## 2. Anthropic (Claude)

- **Precio** (confirmado): Claude Haiku 5.5 cuesta US$0,10 por millón de tokens de entrada y US$0,50 de salida para prompts de hasta 100 000 tokens (US$0,50 / US$2,50 por encima). Haiku 4.5 cuesta US$1 / US$5. Fuente: [precios de la API](https://platform.claude.com/docs/en/about-claude/pricing).
- **Costo de las imágenes** (confirmado): una imagen cuesta `⌈ancho/28⌉ × ⌈alto/28⌉` tokens; en el nivel estándar el tope es **1 568 tokens por imagen** (long edge 1 568 px), y en el de alta resolución hasta 4 784. Una foto de 1 600 px de lado largo gasta del orden de 1 500 tokens, **más que los 1 024 que supone nuestro estimado** (se recalibra con los tokens reales de T30). Fuente: [guía de visión](https://platform.claude.com/docs/en/build-with-claude/vision).
- **Acepta imágenes**: la guía de visión dice que Claude acepta JPEG, PNG, GIF y WebP, pero **no lista modelos**: Haiku 5.5 con imágenes es **no verificado**.
- **Entrenamiento** (confirmado): por defecto no usa las entradas ni salidas de productos comerciales, API incluida, para entrenar; y no usa las imágenes subidas. Fuentes: [¿Se usan mis datos para entrenar?](https://privacy.claude.com/en/articles/7996868-is-my-data-used-for-model-training) (leído en el resumen del buscador; conviene reconfirmar el texto completo) y la [guía de visión](https://platform.claude.com/docs/en/build-with-claude/vision) (preguntas frecuentes, leída completa).
- **Retención** (confirmado): «borramos automáticamente las entradas y salidas en nuestro sistema dentro de los 30 días»; lo marcado por la política de uso puede conservarse hasta 2 años; con un acuerdo de retención cero cambia. Las imágenes son efímeras. Fuente: [¿Cuánto tiempo guardan los datos de mi organización?](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data) (fechado el 1 de julio de 2026).
- **Ubicación del procesamiento**: no verificado.

## 3. OpenAI

- **Precio** (confirmado): `gpt-5-nano` US$0,05 de entrada y US$0,40 de salida por millón de tokens. En la misma página: `gpt-4.1-nano` US$0,10 / US$0,40, `gpt-4o-mini` US$0,15 / US$0,60, `gpt-5-mini` US$0,25 / US$2,00. Fuente: [precios](https://developers.openai.com/api/docs/pricing) (sin fecha en la página).
- **Acepta imágenes** (confirmado para `gpt-5-nano`: entrada de texto e imagen, salida de texto): [ficha del modelo](https://developers.openai.com/api/docs/models/gpt-5-nano). Para los otros modelos de la tabla no se verificó.
- **Entrenamiento** (confirmado): «los datos enviados a la API de OpenAI no se usan para entrenar ni mejorar los modelos» salvo que se acepte compartirlos. Fuente: [Your data](https://developers.openai.com/api/docs/guides/your-data).
- **Retención** (confirmado): los registros de monitoreo de abuso se conservan hasta 30 días por defecto; la retención cero existe pero «sujeta a aprobación previa de OpenAI». Misma fuente.
- **Ubicación del procesamiento**: no verificado.

## 4. DeepSeek (directo)

- **Modelos y precio** (confirmado): `deepseek-flash` (DeepSeek-V4.1-Flash): entrada con cache miss US$0,15 fuera de hora pico (US$0,30 en hora pico), salida US$0,60 (US$1,20 en pico). `deepseek-v4-pro` cuesta más y **no admite visión**. Hora pico: 01:00–04:00 y 06:00–10:00 UTC, de lunes a viernes. La página no trae fecha. Fuente: [precios de la API](https://api-docs.deepseek.com/quick_start/pricing).
- **Imágenes** (confirmado): `deepseek-flash` admite visión; los nombres antiguos `deepseek-v4-flash` y `deepseek-v4-flash-vision-exp` aún se aceptan y se facturan como Flash. Misma fuente.
- **Política de privacidad** (confirmado, «Last Update: Feb 10, 2026»): los datos se recopilan, procesan y **almacenan en la República Popular China**; se conservan «mientras tengas una cuenta», sin plazo fijo; se usan «para entrenar y mejorar» los modelos, con un derecho a **optar por no** que se ejerce escribiendo a privacy@deepseek.com; y dice que las aplicaciones hechas con la plataforma abierta **no** quedan cubiertas por esa política. Fuente: [política de privacidad](https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html).
- **Condiciones de la plataforma abierta** (confirmado, vigentes desde el 29 de abril de 2026): **no dicen** si DeepSeek usa las entradas y salidas de la API para entrenar, ni tratan la retención ni la ubicación. Fuente: [condiciones de servicio de la plataforma abierta](https://cdn.deepseek.com/policies/en-US/deepseek-open-platform-terms-of-service.html).
- **Conclusión**: sobre el uso de las fotos para entrenar y su retención, los documentos oficiales de DeepSeek **no son claros** para el tráfico de la API. Hay que preguntárselo por escrito.

## 5. Kavanti

**No verificado: no se encontró información oficial.**

- Dos búsquedas web no devolvieron ninguna página de «Kavanti» como distribuidor de modelos de IA.
- `kavanti.com` redirige a una página de venta de dominios (GoDaddy): ese dominio no es un proveedor. Si Kavanti usa otro dominio, no lo conozco. No leí el valor de `VISION_BASE_URL` del `.env` (no se imprimen valores), así que tampoco pude deducirlo de ahí.

Por lo tanto **no puedo afirmar** quién opera Kavanti, en qué país, qué conserva, si entrena con las fotos, ni qué ocurre entre las fotos y DeepSeek (si reenvía a la API oficial de DeepSeek, que guarda en China, o aloja el modelo en infraestructura propia). Hasta tenerlo, hay que tratar a Kavanti como **un tercero más sumado a DeepSeek**: las fotos pasan por los dos.

Qué hace falta pedirle a Kavanti, por escrito:
1. Razón social, país y sitio oficial con sus términos y su política de privacidad.
2. Si reenvía las peticiones a la API de DeepSeek o ejecuta el modelo por su cuenta, y **dónde** (país).
3. Cuánto tiempo guarda las entradas (las fotos) y las salidas, y si hay una opción de retención cero.
4. Si usa las entradas para entrenar o mejorar modelos, propios o de terceros, y cómo se opta por no.
5. Si firma un acuerdo de tratamiento de datos (con Credilondon, por tratarse de la placa y las fotos del vehículo de un cliente).

## 6. Costo por servicio (cota superior, no estimación)

El tope por servicio es de 40 000 tokens (`DANOS_MAX_TOKENS`). Si **todos** se cobraran al precio de salida (lo más caro), el máximo por servicio sería: Haiku 5.5 US$0,02 · gpt-5-nano US$0,016 · DeepSeek Flash US$0,024 fuera de hora pico (US$0,048 en pico). El gasto real es bastante menor; lo mide T30 con los tokens que informa cada proveedor.

## 7. Qué sigue

- **T29 (tuya):** fotos fuera del repositorio, modelos a comparar, autorización de las llamadas reales y llaves solo por entorno.
- **T31 (tuya):** decisión del modelo, o dejar la IA apagada y operar en modo manual. Con Credilondon, la privacidad que acompaña la decisión. Como el reporte funciona completo en modo manual, **elegir un proveedor no es un requisito para entregar la HU15**.
