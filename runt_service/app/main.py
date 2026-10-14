import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator, Optional
from fastapi import FastAPI, HTTPException, status, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from app.config import NUM_WORKERS, PORT, REDIS_URL, RUNT_SERVICE_API_KEY
from app.core.queue_manager import QueueManager
from app.core.redis_client import close_redis_client, get_redis_client
from app.schemas import (
    ConsultaRuntRequest,
    ConsultaRuntResponse,
    RuntJobStatusResponse,
    ConsultaSimitRequest,
    ConsultaSimitResponse,
    SimitJobStatusResponse,
    ConsultaRuntLicenciaRequest,
    ConsultaRuntLicenciaResponse,
    RuntLicenciaJobStatusResponse,
    ConsultaPoliciaRequest,
    ConsultaPoliciaResponse,
    PoliciaJobStatusResponse,
)
from app.workers.supervisor import WorkerSupervisor
from app.workers.simit_supervisor import SimitWorkerSupervisor
from app.workers.runt_licencia_supervisor import RuntLicenciaWorkerSupervisor
from app.workers.policia_supervisor import PoliciaWorkerSupervisor

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] [%(name)s] %(message)s",
)
logger = logging.getLogger("runt_service")

# Variables globales de ciclo de vida
queue_manager: QueueManager = None  # type: ignore
worker_supervisor: WorkerSupervisor = None  # type: ignore
simit_supervisor: SimitWorkerSupervisor = None  # type: ignore
runt_licencia_supervisor: RuntLicenciaWorkerSupervisor = None  # type: ignore
policia_supervisor: PoliciaWorkerSupervisor = None  # type: ignore


def verificar_api_key_interna(
    x_api_key: Optional[str] = Header(None, alias="X-API-Key"),
) -> None:
    """Valida la clave de acceso de servicio para endpoints protegidos."""
    if not x_api_key or x_api_key != RUNT_SERVICE_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Acceso no autorizado: X-API-Key de servicio inválida o ausente.",
        )


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    """Ciclo de vida de la aplicación: inicialización y apagado controlado."""
    global queue_manager, worker_supervisor, simit_supervisor, runt_licencia_supervisor
    logger.info("Iniciando microservicio RUNT (Vehículos y Licencias) & SIMIT...")

    # 1. Conexión a Redis
    redis = await get_redis_client()
    try:
        await redis.ping()
        logger.info("Conexión con Redis establecida con éxito.")
    except Exception as e:
        logger.error(f"No se pudo conectar a Redis en {REDIS_URL}: {e}")

    # 2. Inicializar QueueManager y Supervisores de Workers (RUNT Vehículos, SIMIT, RUNT Licencias y Policía)
    queue_manager = QueueManager(redis)
    worker_supervisor = WorkerSupervisor(queue_manager, num_workers=NUM_WORKERS)
    simit_supervisor = SimitWorkerSupervisor(queue_manager, num_workers=max(1, NUM_WORKERS // 2))
    runt_licencia_supervisor = RuntLicenciaWorkerSupervisor(queue_manager, num_workers=max(1, NUM_WORKERS // 2))
    policia_supervisor = PoliciaWorkerSupervisor(queue_manager, num_workers=max(1, NUM_WORKERS // 2))

    await worker_supervisor.start()
    await simit_supervisor.start()
    await runt_licencia_supervisor.start()
    await policia_supervisor.start()

    yield

    # Apagado ordenado
    logger.info("Apagando microservicio RUNT, SIMIT & Policía...")
    if worker_supervisor:
        await worker_supervisor.stop()
    if simit_supervisor:
        await simit_supervisor.stop()
    if runt_licencia_supervisor:
        await runt_licencia_supervisor.stop()
    if policia_supervisor:
        await policia_supervisor.stop()
    await close_redis_client()
    logger.info("Microservicio RUNT, SIMIT & Policía detenido.")


app = FastAPI(
    title="Lavacarti - Microservicio de Verificación RUNT y SIMIT",
    version="1.2.0",
    description=(
        "Microservicio de automatización y extracción de datos vehiculares en RUNT, "
        "licencias de conducción ciudadanas en RUNT (HU27) "
        "y verificación de multas/comparendos en SIMIT con Playwright, Redis y workers concurrentes."
    ),
    lifespan=lifespan,
)

allowed_origins = [
    "http://localhost:3000",
    "http://localhost:8081",
    "http://127.0.0.1:3000",
    "http://127.0.0.1:8081",
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization", "X-API-Key"],
)


@app.get("/", tags=["Info"])
async def root():
    return {
        "service": "lavacarti-runt-simit-service",
        "status": "online",
        "num_workers": NUM_WORKERS,
        "simulacion_visual": "Xvfb (DISPLAY=:99, 1920x1080x24)",
        "endpoints": {
            "runt_consultar": "POST /runt/consultar",
            "runt_status": "GET /runt/status/{job_id}",
            "simit_consultar": "POST /simit/consultar",
            "simit_status": "GET /simit/status/{job_id}",
            "runt_licencia_consultar": "POST /runt-licencia/consultar",
            "runt_licencia_status": "GET /runt-licencia/status/{job_id}",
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

    runt_workers_active = (
        len([t for t in worker_supervisor.tasks if not t.done()])
        if worker_supervisor
        else 0
    )
    simit_workers_active = (
        len([t for t in simit_supervisor.tasks if not t.done()])
        if simit_supervisor
        else 0
    )
    runt_licencia_workers_active = (
        len([t for t in runt_licencia_supervisor.tasks if not t.done()])
        if runt_licencia_supervisor
        else 0
    )

    is_healthy = redis_status == "ok" and (
        runt_workers_active > 0 or simit_workers_active > 0 or runt_licencia_workers_active > 0
    )

    return {
        "status": "healthy" if is_healthy else "unhealthy",
        "redis": redis_status,
        "runt_workers_active": runt_workers_active,
        "simit_workers_active": simit_workers_active,
        "runt_licencia_workers_active": runt_licencia_workers_active,
    }


# ==========================================
# Endpoints RUNT
# ==========================================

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
    dependencies=[Depends(verificar_api_key_interna)],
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
    dependencies=[Depends(verificar_api_key_interna)],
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
    summary="Cancelar una consulta encolada o en proceso del RUNT",
    tags=["RUNT"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def cancelar_runt(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    cancelado = await queue_manager.cancel_job(job_id)
    return {"job_id": job_id, "cancelado": cancelado}


# ==========================================
# Endpoints SIMIT (HU35)
# ==========================================

@app.post(
    "/simit/consultar",
    response_model=ConsultaSimitResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Encolar consulta de antecedentes/multas en el SIMIT",
    description=(
        "Valida el conductor_id y la cédula, genera un UUID de seguimiento, "
        "almacena el estado 'Pendiente' y encola la solicitud para el bot del SIMIT. "
        "Una vez procesado, registra automáticamente el resultado en la tabla 'verificaciones_conductor'."
    ),
    tags=["SIMIT"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def consultar_simit(request: ConsultaSimitRequest):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job_info = await queue_manager.create_simit_job(
        conductor_id=request.conductor_id,
        cedula=request.cedula,
    )

    return ConsultaSimitResponse(
        job_id=job_info["job_id"],
        estado=job_info["estado"],
        mensaje=(
            f"Solicitud SIMIT para conductor {request.conductor_id} (Cédula: {request.cedula}) "
            "encolada exitosamente con estado 'Pendiente'. Usa el job_id para consultar el avance."
        ),
        conductor_id=job_info["conductor_id"],
        cedula=job_info["cedula"],
        created_at=job_info["created_at"],
    )


@app.get(
    "/simit/status/{job_id}",
    response_model=SimitJobStatusResponse,
    summary="Consultar estado y resultado de una verificación SIMIT",
    description=(
        "Consulta el estado actual de la verificación SIMIT por su UUID. "
        "Estados posibles: 'Pendiente', 'Procesando', 'Procesado', 'Error'."
    ),
    tags=["SIMIT"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def obtener_estado_simit(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job = await queue_manager.get_simit_job_status(job_id)
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ninguna solicitud de verificación SIMIT con el ID: '{job_id}'.",
        )

    return SimitJobStatusResponse(**job)


@app.post(
    "/simit/cancel/{job_id}",
    summary="Cancelar una consulta encolada o en proceso del SIMIT",
    tags=["SIMIT"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def cancelar_simit(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    cancelado = await queue_manager.cancel_simit_job(job_id)
    return {"job_id": job_id, "cancelado": cancelado}


# ==========================================
# Endpoints RUNT Licencias (HU27)
# ==========================================

@app.post(
    "/runt-licencia/consultar",
    response_model=ConsultaRuntLicenciaResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Encolar consulta de Licencia de Conducción en el RUNT",
    description=(
        "Valida el conductor_id, la cédula y el primer apellido, genera un UUID de seguimiento, "
        "almacena el estado 'Pendiente' y encola la solicitud para el bot del RUNT de ciudadanos. "
        "Verifica que la licencia esté activa, no vencida y posea una categoría válida para automóvil (mínimo B1). "
        "Una vez procesado, registra automáticamente el resultado en la tabla 'verificaciones_conductor'."
    ),
    tags=["RUNT Licencia"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def consultar_runt_licencia(request: ConsultaRuntLicenciaRequest):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job_info = await queue_manager.create_runt_licencia_job(
        conductor_id=request.conductor_id,
        cedula=request.cedula,
        primer_apellido=request.primer_apellido,
        tipo_documento=request.tipo_documento or "C",
    )

    return ConsultaRuntLicenciaResponse(
        job_id=job_info["job_id"],
        estado=job_info["estado"],
        mensaje=(
            f"Solicitud RUNT Licencia para conductor {request.conductor_id} (Cédula: {request.cedula}, "
            f"Apellido: {request.primer_apellido}) encolada exitosamente con estado 'Pendiente'. "
            "Usa el job_id para consultar el avance del proceso."
        ),
        conductor_id=job_info["conductor_id"],
        cedula=job_info["cedula"],
        primer_apellido=job_info["primer_apellido"],
        created_at=job_info["created_at"],
    )


@app.get(
    "/runt-licencia/status/{job_id}",
    response_model=RuntLicenciaJobStatusResponse,
    summary="Consultar estado y resultado de una verificación RUNT de Licencia",
    description=(
        "Consulta el estado actual de la verificación RUNT Licencia por su UUID. "
        "Estados posibles: 'Pendiente', 'Procesando', 'Procesado', 'Error'."
    ),
    tags=["RUNT Licencia"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def obtener_estado_runt_licencia(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job = await queue_manager.get_runt_licencia_job_status(job_id)
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ninguna solicitud de verificación RUNT Licencia con el ID: '{job_id}'.",
        )

    return RuntLicenciaJobStatusResponse(**job)


@app.post(
    "/runt-licencia/cancel/{job_id}",
    summary="Cancelar una consulta encolada o en proceso de RUNT Licencia",
    tags=["RUNT Licencia"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def cancelar_runt_licencia(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    cancelado = await queue_manager.cancel_runt_licencia_job(job_id)
    return {"job_id": job_id, "cancelado": cancelado}


# ==========================================
# Endpoints Policía Nacional (HU34)
# ==========================================

@app.post(
    "/policia/consultar",
    response_model=ConsultaPoliciaResponse,
    status_code=status.HTTP_202_ACCEPTED,
    summary="Encolar consulta de Antecedentes Judiciales en la Policía Nacional (HU34)",
    description=(
        "Valida el conductor_id y la cédula, genera un UUID de seguimiento, "
        "almacena el estado 'Pendiente' y encola la solicitud para el worker de la Policía Nacional. "
        "El worker resuelve reCAPTCHA, extrae el certificado y almacena el resultado en 'verificaciones_conductor'."
    ),
    tags=["Policía Nacional"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def consultar_policia(request: ConsultaPoliciaRequest):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job_info = await queue_manager.create_policia_job(
        conductor_id=request.conductor_id,
        cedula=request.cedula,
        primer_apellido=request.primer_apellido,
        tipo_documento=request.tipo_documento or "CC",
    )

    return ConsultaPoliciaResponse(
        job_id=job_info["job_id"],
        estado=job_info["estado"],
        mensaje=(
            f"Solicitud Policía Nacional para conductor {request.conductor_id} (Cédula: {request.cedula}) "
            "encolada exitosamente con estado 'Pendiente'. Usa el job_id para consultar el avance del proceso."
        ),
        conductor_id=job_info["conductor_id"],
        cedula=job_info["cedula"],
        created_at=job_info["created_at"],
    )


@app.get(
    "/policia/status/{job_id}",
    response_model=PoliciaJobStatusResponse,
    summary="Consultar estado y resultado de una verificación en la Policía Nacional",
    description=(
        "Consulta el estado actual de la verificación de Policía Nacional por su UUID. "
        "Estados posibles: 'Pendiente', 'Procesando', 'Procesado', 'Error'."
    ),
    tags=["Policía Nacional"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def obtener_estado_policia(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    job = await queue_manager.get_policia_job_status(job_id)
    if not job:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No se encontró ninguna solicitud de verificación de Policía con el ID: '{job_id}'.",
        )

    return PoliciaJobStatusResponse(**job)


@app.post(
    "/policia/cancel/{job_id}",
    summary="Cancelar una consulta encolada o en proceso de Policía Nacional",
    tags=["Policía Nacional"],
    dependencies=[Depends(verificar_api_key_interna)],
)
async def cancelar_policia(job_id: str):
    if not queue_manager:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="El gestor de colas no está inicializado.",
        )

    cancelado = await queue_manager.cancel_policia_job(job_id)
    return {"job_id": job_id, "cancelado": cancelado}



