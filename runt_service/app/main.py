import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator
from fastapi import FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from app.config import NUM_WORKERS, PORT, REDIS_URL
from app.core.queue_manager import QueueManager
from app.core.redis_client import close_redis_client, get_redis_client
from app.schemas import (
    ConsultaRuntRequest,
    ConsultaRuntResponse,
    RuntJobStatusResponse,
)
from app.workers.supervisor import WorkerSupervisor

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [%(name)s] %(message)s",
)
logger = logging.getLogger("runt_service")

# Variables globales de ciclo de vida
queue_manager: QueueManager = None  # type: ignore
worker_supervisor: WorkerSupervisor = None  # type: ignore


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Ciclo de vida de la aplicación: inicialización y apagado controlado."""
    global queue_manager, worker_supervisor
    logger.info("Iniciando microservicio RUNT...")

    # 1. Conexión a Redis
    redis = await get_redis_client()
    try:
        await redis.ping()
        logger.info("Conexión con Redis establecida con éxito.")
    except Exception as e:
        logger.error(f"No se pudo conectar a Redis en {REDIS_URL}: {e}")

    # 2. Inicializar QueueManager y Supervisor de Workers
    queue_manager = QueueManager(redis)
    worker_supervisor = WorkerSupervisor(queue_manager, num_workers=NUM_WORKERS)
    await worker_supervisor.start()

    yield

    # Apagado ordenado
    logger.info("Apagando microservicio RUNT...")
    if worker_supervisor:
        await worker_supervisor.stop()
    await close_redis_client()
    logger.info("Microservicio RUNT detenido.")


app = FastAPI(
    title="Lavacarti - Microservicio de Verificación RUNT",
    version="1.0.0",
    description=(
        "Microservicio de automatización y extracción de datos vehiculares en el portal RUNT "
        "con Playwright, EasyOCR, Redis y pool de trabajadores concurrentes."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/", tags=["Info"])
async def root():
    return {
        "service": "lavacarti-runt-service",
        "status": "online",
        "num_workers": NUM_WORKERS,
        "simulacion_visual": "Xvfb (DISPLAY=:99, 1920x1080x24)",
        "endpoints": {
            "consultar": "POST /runt/consultar",
            "consultar_estado": "GET /runt/status/{job_id}",
            "health": "GET /health",
        },
    }


@app.get("/health", tags=["Health"])
async def health_check():
    """Endpoint de salud para Docker healthcheck y monitoreo."""
    redis_status = "ok"
    try:
        redis = await get_redis_client()
        await redis.ping()
    except Exception as e:
        redis_status = f"error: {e}"

    workers_active = (
        len([t for t in worker_supervisor.tasks if not t.done()])
        if worker_supervisor
        else 0
    )

    is_healthy = redis_status == "ok" and workers_active > 0

    return {
        "status": "healthy" if is_healthy else "unhealthy",
        "redis": redis_status,
        "workers_configured": NUM_WORKERS,
        "workers_active": workers_active,
    }


@app.post(
    "/runt/consultar",
    response_model=ConsultaRuntResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Encolar consulta en el RUNT",
    description=(
        "Valida la placa y cédula del vehículo/propietario, genera un UUID de seguimiento, "
        "almacena el estado 'Pendiente' y encola la solicitud para ser tomada por un trabajador."
    ),
    tags=["RUNT"],
)
async def consultar_runt(request: ConsultaRuntRequest):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job_info = await queue_manager.create_job(
        placa=request.placa,
        cedula=request.cedula,
    )

    return ConsultaRuntResponse(
        job_id=job_info["job_id"],
        estado=job_info["estado"],
        mensaje=(
            f"Solicitud para placa {request.placa} encolada exitosamente con estado 'Pendiente'. "
            "Usa el job_id para consultar el avance del proceso."
        ),
        placa=job_info["placa"],
        cedula=job_info["cedula"],
        created_at=job_info["created_at"],
    )


@app.get(
    "/runt/status/{job_id}",
    response_model=RuntJobStatusResponse,
    summary="Consultar estado y resultado de una verificación RUNT",
    description=(
        "Consulta el estado actual de la solicitud por su UUID. "
        "Estados posibles: 'Pendiente', 'Procesando', 'Procesado', 'Error'."
    ),
    tags=["RUNT"],
)
async def obtener_estado_runt(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job = await queue_manager.get_job_status(job_id)
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ninguna solicitud de verificación con el ID: '{job_id}'.",
        )

    return RuntJobStatusResponse(**job)


@app.post(
    "/runt/cancel/{job_id}",
    summary="Cancelar una consulta encolada o en proceso",
    tags=["RUNT"],
)
async def cancelar_runt(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    cancelado = await queue_manager.cancel_job(job_id)
    return {"job_id": job_id, "cancelado": cancelado}
