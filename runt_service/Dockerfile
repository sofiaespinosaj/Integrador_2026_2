# ==========================================
# Dockerfile para Microservicio de Extracción RUNT (Playwright + EasyOCR + Redis Workers)
# ==========================================

FROM python:3.11-slim

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    DEBIAN_FRONTEND=noninteractive \
    PORT=8001 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app

# Instalar utilidades, servidor de pantalla virtual Xvfb, FFmpeg y librerías gráficas
RUN apt-get update && apt-get install -y --no-install-recommends \
    curl \
    libgl1 \
    libglib2.0-0 \
    xvfb \
    ffmpeg \
    && rm -rf /var/lib/apt/lists/*

ENV DISPLAY=:99

# Instalar PyTorch CPU primero para evitar la descarga de CUDA pesado (~2.5GB)
RUN pip install --no-cache-dir --upgrade pip && \
    pip install --no-cache-dir torch torchvision --index-url https://download.pytorch.org/whl/cpu

# Instalar dependencias de Python
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Instalar Chromium y todas las librerías del sistema necesarias para Playwright
RUN playwright install --with-deps chromium

# Copiar el código fuente de la aplicación
COPY . .

# Dar permisos de ejecución al script de entrada que inicia Xvfb
RUN chmod +x /app/entrypoint.sh

EXPOSE 8001

HEALTHCHECK --interval=20s --timeout=5s --start-period=35s --retries=3 \
    CMD curl -f http://localhost:8001/health || exit 1

ENTRYPOINT ["/app/entrypoint.sh"]
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001"]
