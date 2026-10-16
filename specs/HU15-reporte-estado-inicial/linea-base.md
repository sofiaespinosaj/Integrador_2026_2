# HU15 — T01 · Línea base

Medida el 2026-10-16 sobre la punta de `feature/HU15-reporte-estado-inicial` (el código es el de `feature/HU13-fotos-guiadas`; HU15 solo había añadido specs y SQL). Con tu OK para usar los binarios locales (`npx`); no se modificó `package.json` ni `package-lock.json` ni se reinstaló nada. Ninguna de estas órdenes escribe en la base ni en Storage.

| Qué | Comando (desde `backend/` o `frontend/`) | Resultado |
|---|---|---|
| `tsc` backend | `npx tsc --noEmit -p tsconfig.json` | **0 errores** |
| `tsc` app | `npx tsc --noEmit` | **0 errores** |
| Pruebas backend | `npx vitest run` | **102 archivos, 2 766 pruebas, todas pasan** (≈ 47 s) |
| Pruebas app | `npx vitest run` | **77 archivos, 1 222 pruebas, todas pasan** (≈ 6 s) |
| Lint backend | `npx oxlint src/ test/` (= `npm run lint`) | **6 advertencias, 0 errores** (código de `servicios`, `didit`, `verificaciones`, `vehiculos`; ninguno de HU13/HU15) |
| Lint app | `npm run lint` (= `expo lint`) | **34 problemas: 12 errores y 22 advertencias**, en 25 archivos |

**Qué son los 12 errores de la app** (todos ajenos a HU15; **no se tocan**): reglas del compilador de React (`Cannot access refs during render` ×4, `Calling setState synchronously within an effect` ×2, `Existing memoization could not be preserved` ×2), `react/no-unescaped-entities` ×2 en `PantallaEscanearTarjeta.tsx`, `react/display-name` ×1 y uno más del mismo estilo.

**Criterio de HU15 (RNF-05):** al terminar cada entrega, **`tsc` sin errores, todas las pruebas verdes, lint del backend ≤ 6 advertencias y 0 errores, lint de la app ≤ 12 errores y 22 advertencias**. Lo que HU15 añada debe estar limpio.

*Nota:* el ruido `RedisService … fallback en memoria` de las pruebas del backend es esperado (no hay Redis en la máquina de desarrollo).

---

## Actualización tras fusionar HU13 (2026-10-16, commit `e819c7b`)

`feature/HU13-fotos-guiadas` (que ya incorpora `develop` con HU23, la linterna y el arreglo de las 6 advertencias del backend) se fusionó en esta rama, sin conflictos y sin push. **Esta pasa a ser la línea base de HU15** y sustituye a la de arriba. Mismos comandos, sin tocar `package.json` ni `package-lock.json`.

| Qué | Resultado |
|---|---|
| `tsc` backend | **0 errores** |
| `tsc` app | **0 errores** |
| Pruebas backend (`npx vitest run`) | **111 archivos, 3 039 pruebas, todas pasan** (los 7 archivos y 237 pruebas del dominio de HU15 incluidos) |
| Pruebas app (`npx vitest run`) | **78 archivos, 1 239 pruebas, todas pasan** |
| Lint backend (`npx oxlint src/ test/`) | **0 errores, 0 advertencias** |
| Lint app (`npm run lint`) | **0 problemas** |

**Criterio de HU15 (RNF-05), actualizado:** al terminar cada entrega, **`tsc` sin errores, todas las pruebas verdes y lint en 0 errores y 0 advertencias en el backend y en la app**. Lo que HU15 añada debe estar limpio.
