# Microservicio de OCR (Extracción de Cédula Colombiana)

Servicio basado en **Python**, **FastAPI** y **PaddleOCR** diseñado para procesar imágenes de cédulas de ciudadanía colombianas (formato clásico amarillo y formato digital en policarbonato) y extraer de forma estructurada:
- Nombres
- Apellidos
- Número de Cédula / NUIP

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

## 📡 Endpoints

### `GET /health`
Verifica que el servicio esté operativo.

**Respuesta:**
```json
{
  "status": "healthy",
  "service": "ocr_service",
  "version": "1.0.0"
}
```

### `POST /api/v1/extract-id`
Recibe un archivo de imagen (`multipart/form-data`) con campo `file`.

**Respuesta Exitosa:**
```json
{
  "success": true,
  "message": "Datos de la cédula extraídos exitosamente.",
  "data": {
    "document_number": "1032456789",
    "names": "JUAN CARLOS",
    "last_names": "PEREZ GOMEZ",
    "document_type": "YELLOW_CLASSIC",
    "confidence": 0.965
  },
  "raw_text": ["REPUBLICA DE COLOMBIA", "IDENTIFICACION PERSONAL", "CEDULA DE CIUDADANIA", "..."]
}
```

---

## 🧪 Pruebas Automatizadas y Dataset de Cédulas (Paso 6)

El microservicio incluye un set sintético realista de **15 variantes de cédulas colombianas** (óptimas, baja luz, sobreexpuestas, rotadas, con hologramas y desenfoque) y un test suite que valida la mitigación de errores comunes de OCR (confusión de '8' con 'B', '0' con 'O', '1' con 'I' o 'l', '5' con 'S', y exclusión de fechas):

### 1. Generar o regenerar el dataset de 15 imágenes:
```bash
python tests/generate_test_dataset.py
```

### 2. Ejecutar la suite de pruebas:
```bash
python -m pytest tests/test_id_parser.py -v
```

---

## 🐳 Despliegue con Docker

### Construir la imagen Docker:
```bash
docker build -t ocr-colombian-id-service:latest .
```

### Correr el contenedor:
```bash
docker run -d --name ocr-service -p 8000:8000 ocr-colombian-id-service:latest
```

El servicio estará disponible en `http://localhost:8000/health`.

