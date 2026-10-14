# Microservicio de OCR (Extracción de Tarjeta de Propiedad Vehicular)

Servicio basado en **Python**, **FastAPI** y **PaddleOCR** diseñado para procesar imágenes de Tarjetas de Propiedad Vehicular (Licencia de Tránsito) colombianas y extraer de forma estructurada los 24 campos técnicos del vehículo:
- Placa, Marca, Línea, Modelo, Color, Cilindraje.
- Clase de Vehículo, Tipo de Carrocería, Combustible, Servicio.
- Número de Motor, VIN, Chasis, Licencia de Tránsito.
- Capacidad de Pasajeros, Capacidad de Carga, Número de Ejes, Puertas, Potencia (HP).
- Propietario, Cédula del Propietario, Autoridad de Tránsito, Fechas y Limitación a la Propiedad.

---

## 🛠️ Requisitos Previos

- Python 3.10 o superior (recomendado 3.11).
- `pip` y `venv`.

---

## 🚀 Instalación y Puesta en Marcha

### 1. Crear y activar el entorno virtual

En Windows (PowerShell):
```powershell
cd ocr_service
python -m venv venv
.\venv\Scripts\Activate.ps1
```

En Linux / macOS:
```bash
cd ocr_service
python3 -m venv venv
source venv/bin/activate
```

### 2. Instalar dependencias

```bash
pip install -r requirements.txt
```

### 3. Ejecutar el servidor en desarrollo

```bash
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```
O directamente:
```bash
python main.py
```

El servidor estará disponible en `http://localhost:8000`.

---

## 📖 Documentación Interactiva (Swagger / OpenAPI)

Una vez levantado el servicio, accede en tu navegador a:
- **Swagger UI:** [http://localhost:8000/docs](http://localhost:8000/docs)
- **Redoc:** [http://localhost:8000/redoc](http://localhost:8000/redoc)

---

## 📡 Endpoints Principales

### `GET /health`
Verifica que el servicio esté operativo.

### `POST /api/v1/extract-tarjeta`
Recibe una imagen (frente o reverso) y el parámetro opcional `lado` (`frente`, `reverso` o `auto`).

### `POST /api/v1/extract-tarjeta/completa`
Recibe simultáneamente ambas imágenes (`frente` y `reverso`) y devuelve la unificación consolidada de los 24 campos técnicos del vehículo.

---

## 🐳 Despliegue con Docker

```bash
docker compose up -d ocr-service
```
