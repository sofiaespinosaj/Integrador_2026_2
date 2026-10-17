# HU15 — Resultado de la prueba comparativa (T30)

Ejecutada el 2026-10-16 con `backend/scripts/comparar-detectores-hu15.mjs`, con la autorización de Sofía. Sin fotos en este repositorio: las 7 fotos viven fuera, en `C:\Carros IA`.

## Qué se probó

- **Modelo:** el configurado en `VISION_*` de `backend/.env` (Kavantic → DeepSeek; el nombre del modelo no se guarda aquí).
- **Entrada:** 7 carros con **una sola foto cada uno** (3 con daños marcados por una persona, 4 sin daños). Fotos de internet, con las zonas estimadas a ojo. Una llamada por carro.
- **Privacidad verificada:** no (Kavantic aún no contesta por escrito; ver `proveedores.md` §5).

## Resultado

| Métrica | Valor |
|---|---|
| Daños detectados | 6 de 7 (86 %) |
| Daños localizados (la zona del modelo contiene al menos la mitad del daño marcado) | 1 (17 % de los detectados) |
| Solapamiento medio de la zona | 0,27 |
| Falsos positivos en carros sin daños | 0 de 4 |
| Hallazgos sin pareja en carros con daños | 2 |
| Lotes con respuesta válida | 7 de 7 (100 %) |
| Tokens reales | 13 474 en 7 llamadas (≈ 1 925 por llamada de una foto) |
| Tiempo por servicio | ≈ 6,9 s |
| Costo | n/d (no se declaró el precio por millón de tokens) |

## Lectura contra el criterio de design §14

- **Calidad:** cumple los tres umbrales (≥ 70 % de daños, 0 falsos positivos, ≥ 95 % de lotes válidos).
- **Privacidad:** **no pasa**: sin retención y no entrenamiento verificables por escrito, el modelo no pasa a producción aunque gane en calidad. Veredicto del guion: `no_apto_privacidad` → la IA queda **apagada** y se opera en modo manual.

## Lo que esta prueba NO dice

- **Es una muestra muy pequeña** (7 fotos, 3 con daño): sirve para saber que el adaptador funciona de punta a punta, no para fiarse de los porcentajes.
- **La localización es mala:** solo 1 de 6 detecciones ubicó bien el daño. Confirma lo que ya decía el diseño: la zona es **aproximada** y no se promete localización exacta (RH15-14, RH15-76).
- **No se probó con lotes de 5 fotos** (una foto por carro), que es lo que hace el producto: el consumo real por lote falta.
- Las zonas de la «verdad» fueron estimadas por la persona que preparó la carpeta; si están mal, las métricas de localización también.
- Quedaron fuera 3 fotos con daños que no encajan en los 5 tipos (vidrios rotos, llanta cortada, llanta desinflada): el sistema no los detecta por diseño.

## Qué cambia

- **Estimado de tokens:** con una foto por llamada se gastaron ≈ 1 925 tokens reales, frente a los 4 624 del peor caso estimado (1 024 por foto + 600 de prompt + 3 000 de salida). Con 5 fotos por lote el consumo real será mayor; **no se cambia el tope de 40 000** hasta medir un lote de 5.
- **Bandas de confianza 0,4 / 0,75:** esta muestra no basta para calibrarlas (sin hallazgos de confianza media o alta analizados); siguen **provisionales** (T43).
- **Decisión (T31):** es tuya y de Credilondon. Mientras Kavantic no responda por escrito, lo recomendable es dejar la IA apagada.

---

## Segunda ronda (2026-10-16): con las fotos de la app y el prompt `danos-v2`

Se añadió un carro real de la app (una inspección de 12 fotos, daños sutiles y fotos de noche) a los 7 carros anteriores: 8 carros, 19 fotos, 10 llamadas, con lotes de 5 fotos como en el producto. La «verdad» del carro de la app la estimó quien preparó la carpeta a partir de lo que se ve en las fotos; conviene que su dueña la confirme.

| Métrica | `danos-v1` | `danos-v2` |
|---|---|---|
| Daños detectados | 6 de 12 (50 %) | **9 de 12 (75 %)** |
| Daños bien ubicados | 2 (33 % de los detectados) | **5 (56 %)** |
| Solapamiento medio | 0,25 | **0,42** |
| Falsos positivos (4 carros sin daños) | 0 | 0 |
| Lotes válidos | 9 de 10 (un tiempo agotado) | **10 de 10** |
| Tokens reales | 26 329 en 10 llamadas | 28 459 en 10 llamadas |
| Tiempo por servicio | ≈ 23 s | ≈ 10 s |

- **Qué cambió en el prompt (v2):** pide revisar también el daño pequeño (rayones leves, abolladuras someras, saltaduras de pintura, esquinas de parachoques), reportar con confianza baja lo dudoso en vez de omitirlo, ignorar polvo, calcomanías, placas y juntas normales, y marcar una caja AJUSTADA al daño. El hash y la versión quedan fijados en `prompt-danos.spec.ts`.
- **Lo que no dice:** una sola corrida por versión, y el modelo no es determinista (la primera corrida de v1 localizó 1 de 6 y la segunda 3 de 6). La dirección de la mejora es clara, pero los porcentajes exactos no.
- **Hallazgos sin pareja en carros con daños:** 11 con v2 (3 con v1). Pueden ser daños reales que la «verdad» no marcó o rayones de más; por eso la IA propone y el conductor confirma o descarta cada hallazgo.
- **Tokens reales con lotes de 5 fotos:** ≈ 2 850 por llamada de media (28 459 / 10), muy por debajo del peor caso estimado (≈ 8 700 con 5 fotos). El tope de 40 000 por servicio de 13 fotos (3 lotes) queda holgado; se mantiene.
- **Tiempo:** con `DANOS_TIMEOUT_MS` en 60 s un lote de 5 fotos llegó a agotarse una vez; conviene subirlo a 90 000 (el máximo permitido).
- **Privacidad:** sin cambios; el veredicto del guion sigue siendo `no_apto_privacidad` hasta tener las respuestas de Kavantic por escrito.
