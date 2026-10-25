# HU19 · Guía de calibración del prompt `comparativo-v1` (T15–T22)

Para qué sirve: medir si el prompt nuevo detecta diferencias reales sin dar falsos positivos con **luz, suciedad o reflejos distintos**, para poder fijar `COMPARATIVO_PROMPT_CALIBRADO` y encender la IA en desarrollo y demostración. **Lo corres tú** (cuesta dinero y manda fotos a un proveedor externo); Claude no ejecuta nada de esto.

> **Regla de proceso (RH19-34):** mientras no llegue la respuesta escrita de Kavantic y los textos legales, **solo fotos de prueba y cuentas propias**. Nada de fotos de clientes reales.

## 1. Preparación (una vez)

1. Backend compilado: `npm run build` en `backend/` (el guion usa el comparador de `dist/`).
2. `backend/.env` con `VISION_BASE_URL`, `VISION_MODEL` y `VISION_API_KEY` (las mismas de HU15). No hace falta `DANOS_IA_ACTIVA` ni `COMPARATIVO_*`: la calibración llama al comparador directamente.
3. Una carpeta **fuera del repositorio** (por ejemplo `C:\Pares IA`). El guion se niega a leer carpetas dentro del repo.

## 2. Conseguir los pares con cuentas propias (T18)

Con tu vehículo, una cuenta de cliente y una de conductor propias, y un servicio en `en_camino_regreso` con la inspección inicial cerrada (camino A o B de `specs/HU18-inspeccion-final/pruebas-manuales.md` §2), toma la **inspección inicial** y luego la **final** desde la app. Entre las dos haz cambios **controlados y que no dañen el vehículo**:

| Tipo de par | Cómo conseguirlo | Cantidad mínima sugerida |
|---|---|---|
| **Con diferencia real** | Una cinta o calcomanía removible, una marca lavable, un adhesivo que simule una saltadura de pintura, una huella de grasa lavable | ≥ 8 |
| **Sin cambios** (con otra luz) | Tomar la inicial y la final a distinta hora o con distinta luz; etiqueta `luz_distinta` | ≥ 8 |
| **Solo suciedad que se va** | Inicial con polvo o salpicaduras, final lavada; etiqueta `suciedad_que_se_va` | ≥ 4 |
| **Reflejos y sombras distintos** | Mover el vehículo o cambiar la hora; etiqueta `reflejos_sombras` | ≥ 4 |
| **Encuadre distinto** (opcional) | Tomar la final un poco más cerca o más lejos; etiqueta `encuadre_distinto` | — |

Total sugerido: **≥ 24 pares** (el guion admite hasta 120 pares y 30 casos). Más pares dan un veredicto más estable: la IA no es determinista.

Luego baja los pares de cada servicio de prueba:

```
node scripts/preparar-pares-hu19.mjs <id-del-servicio-de-prueba> "C:\Pares IA"
```

Crea `C:\Pares IA\servicio-<8 primeros del id>\` con `<angulo>_A.jpg` (inicial), `<angulo>_B.jpg` (final) y un `verdad.json` **borrador**. Solo lee la base y Storage; se niega a sobrescribir.

## 3. La verdad, a mano (T19)

Abre cada `verdad.json` y corrígelo. Cada par lleva:

```json
{ "angulo": "capo", "inicial": "capo_A.jpg", "final": "capo_B.jpg",
  "diferencias": [ { "tipo": "alteracion_pintura" } ],
  "etiquetas": ["luz_distinta"] }
```

- `diferencias`: lo que **realmente** cambió entre A y B (`rayon`, `golpe`, `abolladura`, `pieza_faltante`, `alteracion_pintura`). **Vacía = el par no tiene cambios reales** (la IA no debería reportar nada).
- `etiquetas` (opcional): por qué es difícil el par (`luz_distinta`, `suciedad_que_se_va`, `reflejos_sombras`, `encuadre_distinto`). El informe cuenta los falsos positivos por etiqueta.
- Un cambio real muy pequeño que tú no ves a simple vista no cuenta como «real»: marca solo lo que se distingue.

## 4. En seco (T20)

```
node scripts/comparar-pares-hu19.mjs "C:\Pares IA" --precio-usd-por-millon=0.5
```

Valida fotos y manifiestos y muestra el plan: casos, pares, llamadas, tokens de peor caso y costo máximo. **No llama a nadie** ni lee `VISION_*`. Cámbiale el precio por el real de tu proveedor (un solo valor conservador).

## 5. Con llamadas reales (T21)

```
node scripts/comparar-pares-hu19.mjs "C:\Pares IA" --llamadas-reales --confirmo --precio-usd-por-millon=0.5 --min-deteccion=70 --max-falsos-positivos=10 --min-validas=95
```

- `--confirmo` es obligatorio con `--llamadas-reales` (cuesta dinero y manda las fotos de prueba al proveedor).
- Los **tres umbrales los fijas tú** tras ver los primeros casos reales; los de arriba son los de partida y son provisionales.
- `--maximo-llamadas=80` por defecto (una llamada por par).
- La llave, la URL, las fotos y las respuestas del modelo **no se imprimen**; solo métricas.

## 6. Cómo leer el veredicto

| Línea | Qué significa |
|---|---|
| `detección: X de Y` | De los pares con cambio real, cuántos tuvieron al menos una diferencia reportada. «El tipo coincide» es un dato aparte. |
| `falsos positivos … X de Y` | De los pares **sin cambios**, cuántos recibieron diferencias. «Con confianza alta» = ≥ 0,75. |
| `pares sin cambios «luz_distinta»…` | Lo mismo por etiqueta: dónde falla el prompt. |
| `respuestas válidas` | Respuestas que se pudieron leer con el esquema (no JSON roto ni vacío). |
| `VEREDICTO DE CALIDAD` | `APTO` (cumple los tres umbrales), `NO_APTO` (con el porqué), `INCOMPLETO` (faltan pares con cambios o pares sin cambios) o `SIN_DATOS`. |
| `Privacidad del proveedor` | **Solo se informa.** `COMPARAR_PRIVACIDAD_VERIFICADA=si` en el entorno la marca como verificada. No bloquea el uso con fotos de prueba (RH19-34). |

## 7. Qué hacer después (T22)

- **APTO:** pon `COMPARATIVO_PROMPT_CALIBRADO=comparativo-v1` en `backend/.env`. Para usar la IA con **tus cuentas de prueba**, además: `DANOS_IA_ACTIVA=true`, `COMPARATIVO_IA_ACTIVA=true` y `COMPARATIVO_IA_CLIENTES_PERMITIDOS=<id de tu cliente de prueba>` (el id de `clientes.id`, el mismo de `servicios.cliente_id`). Reinicia el backend. **No uses `*`** hasta tener la respuesta de Kavantic y los textos legales.
- **NO APTO / INCOMPLETO:** no pongas la marca. Dime el informe y se itera el prompt: se sube `VERSION_PROMPT_COMPARATIVO` (`comparativo-v2`…), se actualiza el hash de su prueba y se repite desde el paso 5. La marca de calibración siempre debe coincidir con la versión vigente del prompt: si cambia el prompt, la IA se apaga sola hasta que se vuelva a calibrar.
- Registra el resultado en `resultado-calibracion.md` (solo métricas; sin fotos, llaves ni URL).

## 8. Seguridad del guion

Solo lectura; no escribe archivos ni toca la base; las llaves solo viven en el entorno; las fotos se limpian (sin EXIF) como en producción antes de enviarse; no acepta llaves ni URL por argumento.
