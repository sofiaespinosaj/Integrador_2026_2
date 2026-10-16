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
