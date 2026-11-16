# Business Case y Hoja de Ruta de Escalamiento
## Proyecto Integrador — Universidad de Caldas

---

### Metadatos del Documento

| Campo | Valor |
|---|---|
| **Proyecto** | LavaCarTi — Plataforma de lavado de vehículos a domicilio |
| **Organización Aliada** | Credilondon |
| **Equipo de Desarrollo** | Equipo 5: Natalia Ceballos, Sofía Espinosa, Melody Ceballos, Santiago García |
| **Versión del Documento** | 1.0 (Entregable Semana 14) |
| **Fecha de Publicación** | 13 de Noviembre de 2026 |
| **Moneda Base de Análisis** | Pesos Colombianos (COP) y Dólares Estadounidenses (USD) |

---

## 1. Resumen Ejecutivo

El presente **Business Case** expone la justificación estratégica, la viabilidad económica y la hoja de ruta para la puesta en producción y expansión comercial de **LavaCarTi**, desarrollado en sinergia entre el **Equipo 5 de la Universidad de Caldas** y **Credilondon**.

LavaCarTi soluciona la ineficiencia, pérdida de tiempo y desconfianza en el lavado tradicional de vehículos mediante un modelo de economía colaborativa formalizado: conductores verificados recogen el vehículo en el domicilio del cliente, realizan una inspección fotográfica rigurosa de daños con asistencia de IA, lo trasladan a un lavadero aliado certificado y lo devuelven en perfecto estado, con pago 100% digitalizado.

Para **Credilondon**, el proyecto representa una oportunidad estratégica para posicionarse como un referente de innovación y transformación digital en la región, diversificando sus líneas de servicio mediante una plataforma tecnológica de alto impacto que fideliza a su comunidad de usuarios, fortalece su presencia de marca y genera nuevos ingresos recurrentes por intermediación digital en el Eje Cafetero.

---

## 2. Caso de Negocio y Valor Institucional para Credilondon

### 2.1 Alineación Estratégica con Credilondon
Credilondon cuenta con una base consolidada de usuarios, aliados comerciales y una destacada trayectoria en el departamento de Caldas. La adopción e impulso de LavaCarTi se alinea con la visión de la organización de evolucionar hacia un ecosistema moderno de servicios de valor agregado, apalancando la tecnología para resolver necesidades cotidianas con los más altos estándares de seguridad y confianza.

La integración de LavaCarTi genera valor institucional tangible a través de cuatro pilares estratégicos:

```mermaid
flowchart TD
    A["1. Ecosistema de Servicios y Fidelización<br/>Beneficio digital exclusivo y solución de conveniencia<br/>para la comunidad de clientes de Credilondon"] --> VALOR["Valor Institucional<br/>Credilondon"]
    B["2. Diversificación de Ingresos Digitales<br/>Modelo tecnológico 'asset-light' con comisiones<br/>por transacción sin costos de nómina fija"] --> VALOR
    C["3. Confianza, Seguridad y Formalización<br/>Inspección fotográfica con IA, conductores verificados<br/>y pagos electrónicos auditables"] --> VALOR
    D["4. Impacto Social y Tejido Empresarial Local<br/>Formalización de ingresos para conductores<br/>y reactivación económica de lavaderos aliados"] --> VALOR
```

#### Pilar 1: Ecosistema Digital de Servicios y Fidelización de Usuarios
* **Solución de conveniencia integral:** El cliente promedio invierte entre 2 y 3 horas desplazándose y esperando en un lavadero convencional. LavaCarTi reduce ese tiempo a solo 10 minutos (entrega y recepción de llaves), ofreciendo un servicio cómodo y moderno directamente en la puerta de su hogar o lugar de trabajo.
* **Fortalecimiento de marca y fidelización:** Proporcionar una plataforma digital ágil, intuitiva y respaldada por Credilondon incrementa el sentido de pertenencia, la satisfacción de los clientes y los índices de recomendación (Net Promoter Score - NPS), posicionando a la organización como una entidad cercana que simplifica su vida diaria.

#### Pilar 2: Diversificación de Ingresos y Modelo 'Asset-Light'
* **Monetización tecnológica:** Credilondon abre una nueva fuente de ingresos mediante comisiones por cada servicio intermediado (margen del 20% sobre el valor del lavado) y servicios especializados premium (como el paquete "10/10").
* **Escalabilidad sin activos pesados:** La empresa no asume la inversión de infraestructura física de lavaderos, compra de maquinaria ni costos fijos de nómina de conductores. El modelo de economía colaborativa permite escalar el volumen de operaciones con costos marginales prácticamente nulos.

#### Pilar 3: Seguridad, Trazabilidad y Eliminación de Conflictos
* **Resolución del problema de desconfianza:** El sector informal de lavado de vehículos suele generar disputas por pérdidas de objetos, cobros ambiguos o rayones no reconocidos.
* **Respaldo tecnológico con IA:** LavaCarTi implementa una "regla de oro" basada en inspección fotográfica guiada de diversos ángulos con validación de calidad antes de encender el vehículo (`HU13`-`HU15`), verificación de antecedentes (Policía, RUNT, SIMIT) e identidad biométrica (Didit), garantizando trazabilidad absoluta de principio a fin y blindando la reputación institucional.

#### Pilar 4: Impacto Comunitario y Responsabilidad Social Empresarial
* **Formalización del trabajo:** Conecta a conductores independientes y lavaderos locales de barrio en Manizales con un canal digital de demanda constante, asegurando pagos electrónicos transparentes y bancarizados (nómina mensual de conductores, HU41).
* **Apoyo a la reactivación económica local:** Consolida a Credilondon como un motor de desarrollo regional en Caldas, vinculando a pequeños emprendimientos del sector automotriz dentro de una red tecnológica formal.

---

## 3. Modelo de Ingresos y Estructura de Precios

### 3.1 Catálogo de Servicios al Consumidor (Estimación Mercado Manizales)

| Tipo de Servicio | Descripción | Tarifa al Cliente (COP, estimada) | Plataforma (35%) | Conductor (25%) | Lavadero Aliado (40%) |
|---|---|:---:|:---:|:---:|:---:|
| **Lavado Express / Básico** | Lavado exterior carrocería, llantas y aspirado superficial. | \$35.000 | \$12.250 | \$8.750 | \$14.000 |
| **Lavado General** | Exterior detallado, interior profundo, silicona y brillo. | \$50.000 | \$17.500 | \$12.500 | \$20.000 |
| **Lavado Especial "10/10"** | Desmanchado de cojinería, encerado, motor y desinfección ozono. | \$90.000 | \$31.500 | \$22.500 | \$36.000 |
| **Tarifa de Cancelación Tardía** | Cancelación con menos anticipación que el umbral configurado (120 min al crearse; HU29). | Valor de `parametros_cancelacion.tarifa_desplazamiento` (no fijado en el repo) | — | — | — |

> **Origen de las cifras.** El reparto 35 % / 25 % / 40 % es el valor por defecto de `liquidaciones_servicio` (migración HU22). Las **tarifas al cliente son estimaciones** para Manizales: el repositorio no fija precios y deben validarse con Credilondon.

---

## 4. Factibilidad Económica y Análisis de Rentabilidad

### 4.1 Costos Fijos Mensuales de Infraestructura (Cloud / Operación MVP)

> **Estimaciones.** Son supuestos del equipo con precios de lista aproximados; no hay facturación real. Revisar los precios vigentes de cada proveedor antes de decidir.

| Rubro | Proveedor / Servicio | Costo Mensual (USD) | Costo Mensual (COP aprox.) |
|---|---|:---:|:---:|
| **Base de Datos y Storage** | Supabase Pro Tier (Postgres, Auth, Storage) | \$25,00 USD | \$105.000 COP |
| **Servidor VPS (Backend, Redis, Python)** | VPS Hetzner Cloud (4 vCPU, 8 GB RAM, Ubuntu) | \$20,00 USD | \$84.000 COP |
| **Dominio y Certificados SSL** | Namecheap / Vercel Pro | \$5,00 USD | \$21.000 COP |
| **Herramientas de Monitoreo y Logs** | Grafana Cloud / Sentry (Free Tier ampliado) | \$0,00 USD | \$0 COP |
| **Total Costos Fijos Mensuales** | | **\$50,00 USD** | **\$210.000 COP** |

### 4.2 Costos Variables por Transacción
* **Pasarela de Pagos (Megapagos):** 2.5% + \$900 COP por transacción exitosa vía PSE/Bre-B.
* **Verificación de Identidad (Didit):** \$0.50 USD (~ \$2.100 COP) por cada nuevo conductor verificado (costo único de adquisición de conductor).
* **Mapbox GL:** Gratuito dentro del límite de 50.000 cargas mensuales de mapas.

### 4.3 Punto de Equilibrio (Break-Even Point)
Considerando una comisión neta promedio para la plataforma de **\$15.000 COP** por servicio de lavado general (\$17.500 de comisión de plataforma menos ~\$2.150 de costo de pasarela, redondeado):

$$\text{Punto de Equilibrio} = \frac{\text{Costos Fijos Mensuales}}{\text{Margen de Contribución Unitario}} = \frac{\$210.000\text{ COP}}{\$15.000\text{ COP}} \approx \mathbf{14\text{ servicios mensuales}}$$

> [!NOTE]
> Con unos **14 servicios al mes** la plataforma cubriría sus costos de infraestructura estimados. A 250 servicios mensuales, el margen neto estimado sería de unos \$3.750.000 COP frente a \$210.000 de costos fijos. Son proyecciones con tarifas supuestas, sin datos de operación real, y no incluyen soporte, marketing, impuestos ni seguro.

---

## 5. Factibilidad Operativa y Gestión de Riesgos Pendientes

| Riesgo de Negocio | Probabilidad | Impacto | Estrategia de Mitigación Implementada |
|---|:---:|:---:|---|
| **Daño o colisión durante el traslado** | Baja | Alto | Póliza de responsabilidad civil vehicular (**requisito propuesto, no implementado en la app**) + registro fotográfico obligatorio de diferentes ángulos antes de encender el motor (`HU15`). |
| **Desintermediación (cliente acuerda por fuera con conductor)** | Media | Medio | Ocultamiento de números de teléfono en el chat (implementado) y aviso de uso del chat (`HU45`). La acumulación de puntos y las garantías de seguro son **ideas a futuro, no implementadas**. |
| **Disponibilidad de conductores en horas pico** | Media | Alto | Modelo de incentivos y convenios con cooperativas de conductores; posibilidad de reserva programada con días de antelación. |
| **Bloqueo de scrapers estatales (RUNT/Policía)** | Alta | Bajo | Los microservicios no son bloqueantes; ante fallo de red se cuenta con fallback de verificación humana manual por el equipo de Credilondon. |

---

## 6. Hoja de Ruta de Escalamiento (Roadmap Post-Curso)

El plan de escalamiento del MVP a 12 meses está estructurado en cuatro fases trimestrales:

```mermaid
timeline
    title Hoja de Ruta de Escalamiento LavaCarTi (2027)
    Q1 : Piloto Controlado en Manizales : Vinculación de 15 conductores y 5 lavaderos : Despliegue en producción con clientes Credilondon
    Q2 : Consolidación y Suscripciones : Lanzamiento de planes mensuales para flotas : Integración de telemetría OBD-II
    Q3 : Expansión al Eje Cafetero : Entrada a Pereira y Armenia : Alianzas con concesionarios automotrices
    Q4 : Ecosistema Automotriz Integral : Módulo de talleres mecánicos y peritajes : Algoritmo predictivo de mantenimiento
```

### Fase 1: Despliegue y Piloto Controlado en Manizales (Meses 1–3)
- Lanzamiento en zonas seleccionadas de alta densidad residencial en Manizales (Palermo, La Estrella, Milán, Chipre).
- Vinculación de una flota inicial de 15 conductores certificados con antecedentes y 5 lavaderos con altos estándares de calidad.
- Campaña de lanzamiento exclusiva para la comunidad de clientes, aliados y colaboradores de Credilondon con tarifas preferenciales y primer servicio bonificado.

### Fase 2: Convenios Corporativos y Planes Recurrentes (Meses 4–6)
- Creación de planes de suscripción mensual corporativa (lavado quincenal para empresas con flotas ejecutivas o comerciales).
- Optimización de rutas de recogida mediante agrupamiento geoespacial en el backend.

### Fase 3: Expansión Regional en el Eje Cafetero (Meses 7–9)
- Replicación del modelo operativo en Pereira (Risaralda) y Armenia (Quindío).
- Convenios institucionales con aseguradoras de vehículos para utilizar el módulo de inspección fotográfica como peritaje básico de ingreso.

### Fase 4: Ecosistema Automotriz Integral (Meses 10–12)
- Habilitación de servicios complementarios: cambio de aceite a domicilio, revisión pre-ITV y peritaje para compraventa de usados.
- Incorporación de modelos predictivos de frecuencia de lavado según clima local (OpenWeather API).

---

## 7. Conclusiones y Recomendación de Inversión

El análisis técnico y económico indica que **LavaCarTi** podría ser operativamente viable con costos fijos bajos, **si** se validan con datos reales las tarifas, el reparto y la demanda. El MVP cubre el flujo completo; antes de operar faltan, entre otros, la revisión legal de los documentos, la cuenta de producción de Megapagos, un proveedor de visión para la detección de daños y los cambios de `docs/despliegue.md` §3. La sinergia con **Credilondon** provee la tracción inicial de usuarios y credibilidad comercial que típicamente le cuesta meses adquirir a una startup independiente. Se recomienda a Credilondon evaluar un **piloto controlado** en el primer trimestre de 2027 y decidir la inversión con los datos de ese piloto, no con las proyecciones de este documento.