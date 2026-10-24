# HU19 · Pruebas manuales (19-A: el conductor)

Para Sofía (T44). Se hacen **en la app, en iPhone y en Android**, con cuentas y servicio **propios** y fotos **propias** (nunca de un cliente real). M-07 a M-15 (el cliente, la entrega y el GPS) se añaden al empezar 19-B (T60).

> **Regla de proceso:** mientras no estén la respuesta escrita de Kavantic y los textos legales, la IA solo se usa con **fotos de prueba y cuentas propias**. M-03 es la única prueba que enciende la IA.

## 1. Preparar el servicio de prueba

Hace falta un servicio **asignado al conductor de prueba**, en `en_camino_regreso`, con la **inspección inicial cerrada y fotos reales** y la **inspección final cerrada** (así el reporte comparativo tiene pares de fotos). Se parte del camino de HU18 ([pruebas-manuales de HU18](../HU18-inspeccion-final/pruebas-manuales.md), sección 2, «Preparar el servicio de prueba»):

1. Deja el servicio en `en_camino_regreso` con la inicial cerrada (camino **A** recomendado: `crear-servicio-prueba-final.sql` de HU18).
2. Con el conductor, en la app, haz la **inspección final** completa y ciérrala (fotos del mismo vehículo, ángulo por ángulo). Para M-05 deja **una excepción** (un ángulo sin foto y con motivo) y así hay un ángulo no comparable.
3. Abre la tarjeta del servicio: con la final cerrada aparece el sello «Inspección final completa» y el botón **«Ver reporte comparativo»**.

Para M-04 (preexistentes) necesitas **otro servicio** cuyo reporte de estado inicial (HU15) quedó **aceptado** y con al menos un hallazgo; el camino A de HU18 **no** lo tiene (sirve para la segunda mitad de M-04: «sin base de preexistentes»).

**Antes de empezar:** backend reconstruido (`npm run build` + `docker restart lavacarti-backend`), `COMPARATIVO_IA_ACTIVA` apagada y `COMPARATIVO_IA_CLIENTES_PERMITIDOS` sin `*` (salvo en M-03, con **tu** cliente de prueba).

## 2. Pruebas

| # | Qué haces | Qué debe pasar |
|---|---|---|
| **M-01** | IA **apagada**. Con la final cerrada, pulsa «Ver reporte comparativo» en la tarjeta (o «Reportes de IA» en el panel). | Abre el reporte en **modo manual**: aviso «Reporte manual. El análisis automático no está disponible…», un bloque por ángulo con el par **Antes / Después**, **sin** el aviso de IA y sin nada «generando». No hay llamadas externas (el backend no registra llamadas al proveedor). |
| **M-02** | Modo manual completo: marca un ángulo «Sin diferencias en este ángulo»; agrega una diferencia a mano (tipo y comentario); descártala y reábrela; pulsa «Confirmar los N sin diferencias»; pulsa «Confirmar reporte». | El porcentaje provisional baja al agregar y vuelve al descartar. «Confirmar reporte» está **deshabilitado con el motivo** («Antes de confirmar revisa: …») mientras falte algo. Al confirmar pide confirmación y el reporte pasa a solo lectura con «Reporte confirmado. Esperando la validación del cliente.» Repetir el toque no confirma dos veces. |
| **M-03** | **Con la IA encendida** (`.env` de desarrollo, fotos y cuentas **propias**, tu cliente de prueba en `COMPARATIVO_IA_CLIENTES_PERMITIDOS`, `COMPARATIVO_PROMPT_CALIBRADO` fijado): abre el reporte de un servicio nuevo. **Requiere T22 (veredicto apto).** | Pasa de «Comparando las fotos…» a borrador. Aviso «Análisis automático de apoyo… No es una decisión». Las diferencias propuestas traen la **banda** («Confianza baja/media/alta (provisional)») y nunca un número. Puedes confirmar, **corregir** (otro tipo), descartar y agregar. Con confianza baja la fila lleva ícono y texto, no solo color. |
| **M-04** | (a) En el servicio con reporte inicial aceptado: en «Corregir» o al agregar, elige «¿Ya estaba en el reporte inicial?» y el hallazgo. (b) En el servicio **sin** reporte inicial aceptado, abre el reporte. | (a) La diferencia queda como «Ya estaba en el reporte inicial» y **no** resta del porcentaje. Solo se ofrecen hallazgos del **mismo ángulo**. (b) Aparece la advertencia «Sin base de preexistentes…» y no se ofrece el enlace. |
| **M-05** | Confirma el reporte y mira el resumen. Revisa el ángulo con la excepción. | Se ve el porcentaje **definitivo** (sin «provisional»), con coma decimal (p. ej. «66,7 %»), y debajo la frase de cobertura y la del porcentaje. El ángulo no comparable muestra su **motivo** en español y **no** tiene fotos ni botones. Con 0 ángulos comparables dice «Sin porcentaje», nunca 0 %. |
| **M-06** | Repite M-02 con pantalla estrecha (~320 dp) y **texto grande** en iPhone y en Android. Abre una foto en grande. | Nada desbordado ni cortado; ningún «NaN», «undefined» ni «null»; los botones son cómodos de tocar (≥ 44 dp); el lector de pantalla anuncia «Diferencia N: tipo…»; «Ver en grande» permite pellizcar, arrastrar y doble toque, y «Cerrar» vuelve. Sin conexión: aviso «Sin conexión…» y lo ya visto no desaparece. |

## 3. Qué anotar

Por cada prueba: **iPhone / Android**, resultado (✔ / ✘ / pendiente), y si falla, el texto que viste o una captura **sin datos de clientes reales**. M-03 puede quedar **pendiente de T22** sin frenar el resto.

| # | iPhone | Android | Notas |
|---|---|---|---|
| M-01 | | | |
| M-02 | | | |
| M-03 | | | pendiente de T22 |
| M-04 | | | |
| M-05 | | | |
| M-06 | | | |

## 4. Si algo no cuadra

- **El botón «Ver reporte comparativo» no aparece:** la final no está cerrada, o el servicio no está en `en_camino_regreso`.
- **«Sin comparación»:** el servicio no tiene la final cerrada.
- **Se queda en «Comparando las fotos…»:** la IA está activa para tu cuenta y el proveedor no responde; si no era M-03, apaga `COMPARATIVO_IA_ACTIVA` y reinicia el backend.
- **Foto que no carga:** «Reintentar» pide una URL firmada nueva (duran 3 minutos).
