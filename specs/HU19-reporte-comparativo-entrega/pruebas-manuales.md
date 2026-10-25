# HU19 · Pruebas manuales (19-A: el conductor · 19-B: el cliente, la entrega y el GPS)

Para Sofía (T44 para M-01 a M-06; T63 para M-07 a M-15). Se hacen **en la app, en iPhone y en Android**, con cuentas y servicio **propios** y fotos **propias** (nunca de un cliente real). **Nota de plataforma:** con Expo SDK 57 el iPhone no abre el proyecto en Expo Go (pide SDK 58); mientras no se pueda probar en iPhone, la columna «iPhone» queda «no probado (SDK)» y **Android es la plataforma verificada**. M-07 a M-15 necesitan **dos teléfonos** (conductor y cliente) o cerrar y abrir sesión en uno.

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

### 2.1 Cliente, entrega y GPS (19-B)

**Preparación adicional:** parte de un servicio con la final cerrada (como en la sección 1), con el cliente de prueba como dueño del servicio. El **administrador** no tiene pantalla para resolver: se usa la API (ver M-10) con la cuenta de administrador **propia**. El candado de la base (`ES426`) solo actúa tras ejecutar la migración E (T62); antes de eso, la capa del backend ya impide entregar sin validación.

| # | Qué haces | Qué debe pasar |
|---|---|---|
| **M-07** | Con el reporte en **borrador** (sin confirmar), entra como cliente al detalle del servicio. Luego el conductor confirma el reporte; el cliente abre la campana de avisos. | Mientras es borrador el cliente **no ve** ningún reporte ni banner. Al confirmar, el cliente recibe el aviso «reporte comparativo» y el detalle muestra el banner «Revisa el reporte final». El aviso abre la pantalla del reporte. |
| **M-08** | Como cliente abre el reporte final. Revisa el enlace al reporte inicial y las fotos de cada ángulo. | Se ve el porcentaje definitivo, la cobertura y, por ángulo, **dos fotos** (antes y después) que se amplían con «Ver en grande». Hay enlace al **reporte inicial** aceptado. **Nunca** aparece texto de IA, confianza, banda ni borradores, ni los ángulos que el conductor descartó. |
| **M-09** | (a) Pulsa «Validar el reporte» sin observaciones. (b) En **otro servicio**, valida con un comentario y señalando una diferencia con comentario propio. | (a) Pide confirmación, el reporte pasa a «Validado» y desaparecen los botones. (b) El botón dice «Validar con observaciones»; el comentario y la marca quedan visibles. En ambos casos el conductor recibe el aviso «el cliente validó» y su botón de entrega se habilita. Repetir el toque no responde dos veces. |
| **M-10** | En **otro servicio**: el cliente pulsa «No estoy de acuerdo» primero **sin** comentario y luego con comentario. Después, con la cuenta de administrador, resuelve por API: `POST /servicios/<id>/reporte-comparativo/resolver` con `{"motivo": "..."}` (primero un motivo de 5 letras, luego uno de 10 o más). | Sin comentario la app no deja enviar. Con comentario el reporte pasa a «En revisión»; el conductor recibe el aviso de desacuerdo y ve «Administración lo revisará». El motivo corto da 400 `MOTIVO_CORTO`; el largo resuelve y **ambos** (cliente y conductor) reciben el aviso «resuelto». El cliente ya no puede cambiar su respuesta. |
| **M-11** | Como conductor, en `en_camino_regreso` con la final cerrada, mira el botón «Confirmar Entrega del Vehículo» en estos momentos: (a) reporte sin confirmar, (b) confirmado y esperando al cliente, (c) con desacuerdo, (d) sin conexión, (e) validado o resuelto. | (a) a (d): **deshabilitado**, con el motivo escrito y el acceso «Ir al reporte comparativo» o «Reintentar»; no avanza al tocarlo. (e): habilitado, y al entregar el servicio pasa a `vehiculo_entregado`. Tras ejecutar la migración E, un intento directo a la base sin reporte validado da `ES426`. |
| **M-12** | **GPS de regreso (OBLIGATORIA).** Sigue la tabla de la sección 2.2. | El cliente sigue viendo moverse al conductor durante toda la inspección final y el reporte; tras la entrega deja de verlo. |
| **M-13** | Tras entregar, consulta (solo lectura) `select estado, created_at, actor, rol, motivo from public.historial_estados where servicio_id = '<id>' order by created_at desc limit 3;`. Mira el chat del servicio. | La fila de la entrega trae **fecha, hora, actor y rol** (conductor). El chat sigue activo hasta `servicio_finalizado`. |
| **M-14** | Con la cuenta de **administrador**, entrega un servicio **sin** reporte validado, con motivo de 10 o más caracteres (bypass). Luego consulta: `select reporte_estado, vehiculo_entregado, entregado_por_bypass, cobro_habilitado from public.hu19_senal_cobro('<id>');`. | La entrega se hace y queda el motivo en el historial. `entregado_por_bypass = true` y `cobro_habilitado = false` (el cobro exige reporte validado o resuelto). |
| **M-15** | Con un servicio con reporte **validado** y comentarios del cliente, elimina primero la cuenta del conductor y luego la del cliente (cuentas **desechables**; en la app: Perfil → Eliminar cuenta). Consulta `reportes_comparativos` y `comparativo_diferencias`. | El reporte y sus diferencias **permanecen validados**; `comentario_conductor` queda NULL al borrar al conductor y `comentario_cliente` (del reporte y de las diferencias) queda NULL al borrar al cliente. Nada se muestra como «null» ni «undefined». |

### 2.2 M-12 · Prueba manual de GPS (paso a paso)

**Qué demuestra:** que mientras el conductor toma y cierra la inspección final el cliente sigue viendo moverse al conductor, y que tras la entrega deja de verlo. **Preparación:** dos teléfonos con cuentas propias; servicio en `en_camino_regreso` con la inicial cerrada; conductor **en línea**, GPS activado y permiso de ubicación concedido; el cliente con el detalle del servicio abierto en el mapa; un espacio abierto donde caminar.

| Paso | Qué haces | Pasa si… | Falla si… |
|---|---|---|---|
| 1 | El conductor se mueve ~100 m con el panel abierto. | El marcador se mueve en el mapa del cliente (actualización al menos cada ~10 s). | No se mueve: es un problema anterior (HU11/HU12); anótalo y detente. |
| 2 | El conductor abre «Iniciar inspección final» y **permanece en esa pantalla** al menos 3 minutos tomando fotos, **mientras sigue caminando**. | El marcador **sigue moviéndose**, sin saltos largos ni paradas. | El marcador se queda quieto desde que se abrió la inspección final. |
| 3 | Cierra la inspección final y abre el reporte comparativo. | El marcador sigue moviéndose. | Se detiene al cambiar de pantalla. |
| 4 | Bloquea la pantalla del conductor 30 s y la desbloquea. | Solo **registra** lo que ocurre (el sistema operativo puede detenerlo; no es un fallo de HU19). | — |
| 5 | (Solo lectura, SQL) `select created_at, latitud, longitud from public.ubicaciones_conductor where servicio_id = '<id>' order by created_at desc limit 60;` | Entre la apertura de la final (`inspecciones.created_at` de la final) y su cierre (`cerrada_at`) hay filas con separación ≲ 10 s y **ningún hueco > 30 s** mientras te movías. | Hay un hueco > 30 s dentro de esa ventana. |
| 6 | El conductor entrega el vehículo (tras la validación). | El mapa del cliente **deja de mostrar** al conductor. | El cliente sigue viendo la posición tras `vehiculo_entregado`. |
| 7 | El conductor intenta apagar el GPS **antes** y **después** de entregar. | Antes: la app lo impide. Después: puede apagarlo. | Puede apagarlo antes, o no puede después. |

**Registro:** hora de cada paso, capturas del mapa del cliente en los pasos 1, 2 y 6, y el resultado de la consulta del paso 5. Si el paso 2 o el 5 fallan se abre una corrección mínima (RH19-61) con aviso a quien tenga HU11/HU12.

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
| M-07 | | | |
| M-08 | | | |
| M-09 | | | |
| M-10 | | | |
| M-11 | | | |
| M-12 | | | obligatoria; adjuntar la consulta del paso 5 |
| M-13 | | | |
| M-14 | | | |
| M-15 | | | |

## 4. Si algo no cuadra

- **El botón «Ver reporte comparativo» no aparece:** la final no está cerrada, o el servicio no está en `en_camino_regreso`.
- **«Sin comparación»:** el servicio no tiene la final cerrada.
- **Se queda en «Comparando las fotos…»:** la IA está activa para tu cuenta y el proveedor no responde; si no era M-03, apaga `COMPARATIVO_IA_ACTIVA` y reinicia el backend.
- **Foto que no carga:** «Reintentar» pide una URL firmada nueva (duran 3 minutos).
- **El cliente no ve el reporte confirmado:** el backend en el contenedor no tiene el código nuevo: `npm run build` + `docker restart lavacarti-backend`.
- **El botón de entrega sigue deshabilitado con el reporte validado:** vuelve a abrir el detalle (se comprueba al recuperar el foco) o pulsa «Reintentar».
- **M-10, el administrador no puede resolver:** la cuenta debe estar en `administradores`; la API devuelve 403 si no.
