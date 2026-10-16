# HU15 — Proveedores de IA para el reporte de estado inicial (T27)

Consultado el 2026-10-16 en las páginas oficiales de cada proveedor. Cada dato lleva su fuente y una marca: **confirmado** (leído en la página oficial) o **no verificado** (no se pudo leer en una fuente oficial; no se debe dar por cierto). Los precios cambian: se reconfirman el día de elegir. **No se llamó a ningún proveedor.**

Lo que se manda en cada llamada (RH15-54): el prompt fijo, un alias por foto («Photo F1:») y las fotos ya sin EXIF, de lado largo ≤ 1600 px. Esas fotos muestran el vehículo y **pueden mostrar la placa**.

## 1. Resumen

| | Anthropic (Claude Haiku 5.5) | OpenAI (gpt-5-nano) | DeepSeek directo (deepseek-flash) | Kavantic → DeepSeek |
|---|---|---|---|---|
| Entrada / salida por millón de tokens | US$0,10 / US$0,50 (prompts ≤ 100 000 tokens) | US$0,05 / US$0,40 | US$0,15 / US$0,60 fuera de hora pico; el doble en hora pico (cache miss) | **a confirmar por escrito con Kavantic** |
| Acepta imágenes | **no verificado** para Haiku 5.5 (la guía de visión no lista modelos) | **confirmado** (texto e imagen → texto) | **confirmado** (`deepseek-flash`; `deepseek-v4-pro` no) | **a confirmar por escrito con Kavantic** |
| ¿Entrena con tus datos de API? | **No por defecto** (confirmado) | **No por defecto** (confirmado) | **No claro**: la política de privacidad dice que sí por defecto con opt-out por correo; las condiciones de la plataforma abierta no lo dicen | **a confirmar por escrito con Kavantic** |
| Retención | Borra entradas y salidas en 30 días (confirmado); las imágenes no se guardan más allá de la petición (confirmado) | Hasta 30 días en registros de abuso (confirmado); retención cero solo con aprobación previa | Sin plazo publicado: «mientras exista la cuenta» (confirmado); la plataforma abierta no lo trata | **a confirmar por escrito con Kavantic** |
| Dónde se guardan los datos | **no verificado** | **no verificado** | **China** (confirmado en su política de privacidad) | **a confirmar por escrito con Kavantic** (Sofía indica Huawei Cloud: no verificado) |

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
- **Conclusión**: sobre el uso de las fotos para entrenar y su retención, los documentos oficiales de DeepSeek **no son claros** para el tráfico de la API. Hay que preguntárselo por escrito. **Ojo:** todo lo de esta sección describe a DeepSeek como servicio; si Kavantic aloja el modelo en su propia infraestructura, puede no aplicar (ver §5).

## 5. Kavantic (el distribuidor que usas para DeepSeek)

**Corrección:** el nombre es **Kavantic** (dominio `kavantic.com`), no «Kavanti». En la primera versión de este documento se buscó el nombre mal escrito y se concluyó que no había información; eso quedó superado. `kavanti.com` (sin la «c») es un dominio en venta sin relación.

**Lo que se verificó el 2026-10-16 leyendo el sitio `kavantic.com`:**
- Se presenta como una firma de **ciberseguridad** («Especialistas en Ciberseguridad»): gestión de vulnerabilidades, pruebas de penetración, prevención de fuga de datos y consultoría ISO 27001. Dirección: Carrera 24 #22-02, Of. 603, Ed. Plaza Centro, **Manizales, Colombia**. El perfil de LinkedIn que enlaza indica una S.A.S. (**Kavantic SAS**; la razón social completa no aparece en el cuerpo del sitio).
- El pie de página enlaza una «Política de Privacidad» y unos «Términos y Condiciones»: **no se leyeron todavía** (están por leer; ver la lista de abajo).

**Lo que el sitio NO documenta** (cada uno queda **a confirmar por escrito con ellos**; no se debe dar por cierto ni en un sentido ni en el otro):

| Punto | Estado |
|---|---|
| Que ofrezcan una API de IA o de modelos de visión | **A confirmar por escrito con Kavantic.** El sitio no la menciona. |
| Que el modelo sea DeepSeek | **A confirmar por escrito con Kavantic.** El sitio no lo menciona. |
| Dónde corre el modelo y en qué región | **A confirmar por escrito con Kavantic.** Sofía indica que usan **Huawei Cloud**: **no verificado** (no figura en el sitio ni se vio en un documento de ellos). |
| Cuánto tiempo guardan las entradas (las fotos) y las salidas | **A confirmar por escrito con Kavantic.** |
| Si entrenan o mejoran modelos con las entradas | **A confirmar por escrito con Kavantic.** |
| Si firman un acuerdo de tratamiento de datos con Credilondon | **A confirmar por escrito con Kavantic.** |

**Qué cambia respecto de DeepSeek directo (§4):** la advertencia de §4 (datos guardados en China, entrenamiento por defecto, retención sin plazo) describe a **DeepSeek como servicio**. Si Kavantic **aloja el modelo** en su propia infraestructura (por ejemplo, en Huawei Cloud), esa advertencia **puede no aplicar**, y los que mandarían serían los términos de Kavantic y los de su nube. Si, en cambio, Kavantic **reenvía** las peticiones a la API de DeepSeek, la advertencia aplica completa **y además** las fotos pasan por un tercero más. Hasta saber cuál de las dos es, no se puede decir ninguna de las dos cosas.

**Las 5 preguntas, listas para enviar a Kavantic por escrito** (copiar y pegar):

> Hola. Estamos evaluando su servicio de acceso a modelos de IA para analizar fotos del estado de un vehículo antes de un lavado (las fotos pueden mostrar la placa). Les pedimos responder por escrito:
> 1. **Servicio y operador:** ¿cuál es la razón social y el NIT de quien presta el servicio, y dónde están sus términos y su política de privacidad aplicables a este servicio de IA?
> 2. **Modelo y ubicación:** ¿el modelo que atiende nuestras peticiones es DeepSeek (¿qué versión?) y lo ejecutan ustedes en su propia infraestructura, o reenvían la petición a la API de DeepSeek u otro tercero? ¿En qué proveedor de nube y **en qué país y región** se procesan y almacenan las fotos y las respuestas?
> 3. **Retención:** ¿cuánto tiempo conservan las fotos (entradas) y las respuestas (salidas), incluidos registros y copias de respaldo? ¿Hay una opción de **retención cero**?
> 4. **Entrenamiento:** ¿usan nuestras entradas o salidas para entrenar, mejorar o evaluar modelos, propios o de terceros? ¿Cómo se excluye esa posibilidad?
> 5. **Contrato:** ¿firman un acuerdo de tratamiento de datos (Ley 1581 de 2012) y de confidencialidad con Credilondon, y quiénes más (subencargados) tienen acceso a las fotos?

Hasta tener esas respuestas por escrito, Kavantic cuenta como **un tercero cuyo tratamiento de datos no está verificado**. Pendiente además: leer sus «Política de Privacidad» y «Términos y Condiciones».

## 6. Costo por servicio (cota superior, no estimación)

El tope por servicio es de 40 000 tokens (`DANOS_MAX_TOKENS`). Si **todos** se cobraran al precio de salida (lo más caro), el máximo por servicio sería: Haiku 5.5 US$0,02 · gpt-5-nano US$0,016 · DeepSeek Flash US$0,024 fuera de hora pico (US$0,048 en pico). El gasto real es bastante menor; lo mide T30 con los tokens que informa cada proveedor.

## 7. Qué sigue

- **T29 (tuya):** fotos fuera del repositorio, modelos a comparar, autorización de las llamadas reales y llaves solo por entorno.
- **T31 (tuya):** decisión del modelo, o dejar la IA apagada y operar en modo manual. Con Credilondon, la privacidad que acompaña la decisión. Como el reporte funciona completo en modo manual, **elegir un proveedor no es un requisito para entregar la HU15**.
