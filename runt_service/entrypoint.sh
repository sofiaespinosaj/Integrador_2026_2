#!/bin/bash
set -e

echo "=== [Lavacarti RUNT] Iniciando simulación de entorno de escritorio ==="
echo "Iniciando servidor de pantalla virtual Xvfb en DISPLAY=:99 (1920x1080x24)..."

# Limpiar sockets o bloqueos previos si existieran
rm -f /tmp/.X99-lock /tmp/.X11-unix/X99 2>/dev/null || true

# Iniciar Xvfb en segundo plano
Xvfb :99 -screen 0 1920x1080x24 -ac +extension GLX +render -noreset &
export DISPLAY=:99

# Crear directorio para grabaciones de simulación visual con FFmpeg
mkdir -p /app/recordings

# Esperar a que el socket de X11 esté disponible (máximo 5 segundos)
for i in {1..50}; do
    if [ -S /tmp/.X11-unix/X99 ]; then
        echo "✅ Pantalla virtual Xvfb activa en DISPLAY=:99."
        break
    fi
    sleep 0.1
done

echo "=== Entorno visual preparado para Playwright (headless=False) y FFmpeg ==="

# Ejecutar el comando del contenedor (Uvicorn)
exec "$@"
