# HU19 · Reporte comparativo y entrega del vehículo

Rama `feature/HU19-reporte-comparativo-entrega` (bloque 19-A). El bloque 19-B irá en una rama derivada una vez mergeado 19-A. Proyecto Integrador II, Equipo 5 (empresa aliada Credilondon).

**Estado: Fase 4 en curso (implementación desde T01).**

Esta historia absorbe lo que antes era la HU20 de retorno y validación (la HU20 vigente es «Registro de Lavadero Aliado y Catálogo de Servicios»). Todo se nombra «HU19». El alcance termina en `vehiculo_entregado`; el cierre a `servicio_finalizado` es de HU22, tras el pago de HU21.

## Regla de proceso: IA y datos de usuarios reales

La IA de esta historia **se usa en desarrollo y demostración** con el proveedor `VISION_*` actual, sin esperar la respuesta de Kavantic. Se enciende **solo con el `.env`** (`DANOS_IA_ACTIVA`, `COMPARATIVO_IA_ACTIVA`, `VISION_*` y `COMPARATIVO_PROMPT_CALIBRADO`); no hay bloqueo de código por esto.

- Mientras la **respuesta escrita de Kavantic** (retención, entrenamiento, país, contrato) y la **actualización de los textos legales** estén pendientes, la IA se usa **solo con fotos de prueba y cuentas propias**.
- Ambas cosas son condición previa de **uso con datos de usuarios reales**.
- **Alcance por cuenta:** `COMPARATIVO_IA_CLIENTES_PERMITIDOS` (ids de cliente separados por coma) limita la IA a esas cuentas; **vacía o ausente = la IA no se aplica a ningún servicio**. El valor `*` (todos) es el paso explícito que levanta esta regla y **se usa solo tras la respuesta de Kavantic y los textos legales**. La decisión es por servicio, al crear el reporte; si no está permitido, el reporte nace en modo manual. `test:hu19` se corre sin `*`.
- El modo manual y los topes de costo siguen vigentes: la IA puede fallar o estar apagada y el servicio nunca se bloquea.

## Documentos

[`diagnostico.md`](diagnostico.md) · [`requirements.md`](requirements.md) · [`design.md`](design.md) · [`avisos-equipo.md`](avisos-equipo.md). [`tasks.md`](tasks.md).

## Mejoras futuras (fuera de alcance)

- **PDF descargable del reporte comparativo** (decisión D14). Hoy el reporte, como el inicial de HU15, se consulta en pantalla. Un PDF exigiría un generador nuevo, decidir qué datos incluye (sin confianza ni borradores) y la política de retención del archivo.
- Segunda ronda de ajuste tras un desacuerdo, y panel de HU26 con las métricas de `consultas/01-telemetria.sql`.
- Máscara de placas antes de enviar las fotos a un proveedor externo.
