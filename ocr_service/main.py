import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, File, UploadFile, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Any

from app.core.ocr_engine import ocr_engine
from app.services.id_parser import IDParser
from app.schemas.id_card import ExtractIdResponse, OCRTextLine

# Configuración de Logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s"
)
logger = logging.getLogger("ocr-service")

@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Carga el modelo PaddleOCR en memoria al arrancar la aplicación
    para que las peticiones posteriores sean rápidas.
    """
    logger.info("Iniciando servicio y precargando modelo PaddleOCR...")
    try:
        ocr_engine.initialize(lang="es", use_angle_cls=True)
        logger.info("Modelo PaddleOCR precargado y listo.")
    except Exception as e:
        logger.warning(f"No se pudo precargar PaddleOCR en el arranque (se cargará al primer request): {e}")
    yield
    logger.info("Apagando servicio OCR.")

# Inicialización de FastAPI con Lifespan
app = FastAPI(
    title="OCR Colombian ID Extraction Service",
    description="Microservicio en Python para extracción automatizada de datos de cédulas colombianas usando PaddleOCR",
    version="1.0.0",
    lifespan=lifespan
)

# Configuración de CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health", tags=["Health Check"])
async def health_check() -> Dict[str, Any]:
    """
    Verifica el estado del servicio OCR.
    """
    return {
        "status": "healthy",
        "service": "ocr_service",
        "version": "1.0.0"
    }

@app.post(
    "/api/v1/extract-id",
    response_model=ExtractIdResponse,
    status_code=status.HTTP_200_OK,
    tags=["OCR ID Extraction"]
)
async def extract_id_data(file: UploadFile = File(...)):
    """
    Endpoint principal para recibir una foto de documento de identidad (cédula)
    y extraer número, nombres y apellidos.
    """
    valid_content_types = ["image/jpeg", "image/png", "image/webp", "image/jpg"]
    if file.content_type not in valid_content_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Formato no soportado ({file.content_type}). Por favor suba una imagen JPG, PNG o WEBP."
        )

    try:
        contents = await file.read()
        logger.info(f"Imagen recibida: {file.filename}, tamaño: {len(contents)} bytes")

        # Guardar copia para inspección y depuración
        try:
            with open("/tmp/last_received.jpg", "wb") as f_save:
                f_save.write(contents)
        except Exception:
            pass

        # 1. Pipeline PaddleOCR: Extraer líneas y scores (Pass 1)
        ocr_results = ocr_engine.process_image_bytes(contents)

        if not ocr_results:
            return ExtractIdResponse(
                success=False,
                message="No se detectó ningún texto en la imagen. Asegúrate de encuadrar la cédula dentro del marco con buena iluminación.",
                data=None,
                raw_text=[],
                details=[]
            )

        # 2. Pipeline de Parseo: Extraer datos estructurados de cédula colombiana
        parsed_data = IDParser.parse(ocr_results)

        # 3. Detección de cara (Frente vs Reverso)
        all_raw_text = " ".join([t for t, _ in ocr_results]).upper()
        is_front = any(term in all_raw_text for term in ["REPUBLICA", "COLOMBIA", "CEDULA", "IDENTIFICACION", "APELLIDOS", "NOMBRES"])
        is_back = any(term in all_raw_text for term in ["NACIMIENTO", "EXPEDICION", "ESTATURA", "SEXO", "G.S.RH", "INDICE", "P-"])

        # 4. Pass 2 con CLAHE si es el frente y falta el nombre o número (típico reflejo del holograma)
        if is_front and (not parsed_data.names or not parsed_data.document_number or parsed_data.names == parsed_data.last_names):
            logger.info("Pass 1 con dificultades en el frente. Ejecutando Pass 2 con ecualización CLAHE...")
            clahe_bytes = ocr_engine.apply_clahe_enhancement(contents)
            if clahe_bytes:
                clahe_results = ocr_engine.process_image_bytes(clahe_bytes)
                if clahe_results:
                    clahe_parsed = IDParser.parse(clahe_results)
                    # Si Pass 2 recuperó el nombre o número, adoptamos o combinamos los datos
                    if clahe_parsed and (clahe_parsed.names or clahe_parsed.document_number):
                        logger.info(f"Pass 2 CLAHE recuperó datos: {clahe_parsed}")
                        if not parsed_data.names and clahe_parsed.names:
                            parsed_data.names = clahe_parsed.names
                        if not parsed_data.last_names and clahe_parsed.last_names:
                            parsed_data.last_names = clahe_parsed.last_names
                        if not parsed_data.document_number and clahe_parsed.document_number:
                            parsed_data.document_number = clahe_parsed.document_number
                        ocr_results = clahe_results

        raw_text_list = [text for text, _ in ocr_results]
        details_list = [OCRTextLine(text=text, confidence=round(score, 4)) for text, score in ocr_results]

        logger.info(f"RAW TEXT EXTRAIDO ({len(raw_text_list)} líneas): {raw_text_list}")
        logger.info(f"PARSED DATA: {parsed_data}")
        print(f"[OCR DEBUG] RAW TEXT ({len(raw_text_list)} líneas): {raw_text_list}", flush=True)
        print(f"[OCR DEBUG] PARSED DATA: {parsed_data}", flush=True)

        # 5. Validación de encuadre y calidad para el frente
        if is_front:
            if not parsed_data.document_number and not parsed_data.names and not parsed_data.last_names:
                return ExtractIdResponse(
                    success=False,
                    message="La cédula no está bien encuadrada o no es legible. Asegúrate de encuadrar el frente completo dentro del marco guía.",
                    data=None,
                    raw_text=raw_text_list,
                    details=details_list
                )
            if not parsed_data.names:
                return ExtractIdResponse(
                    success=False,
                    message="No se pudo leer el nombre (el reflejo del holograma o la sombra lo tapó). Por favor inclina un poco la cédula para evitar el brillo y vuelve a capturar.",
                    data=parsed_data,
                    raw_text=raw_text_list,
                    details=details_list
                )
            if not parsed_data.document_number:
                return ExtractIdResponse(
                    success=False,
                    message="No se pudo leer el número de documento. Asegúrate de que la parte superior de la cédula esté visible y enfocada.",
                    data=parsed_data,
                    raw_text=raw_text_list,
                    details=details_list
                )
            if not parsed_data.last_names:
                return ExtractIdResponse(
                    success=False,
                    message="No se pudieron leer los apellidos. Asegúrate de que la cédula esté bien enfocada y completa en el marco.",
                    data=parsed_data,
                    raw_text=raw_text_list,
                    details=details_list
                )

        # 6. Validación de encuadre para el reverso
        if is_back:
            if not parsed_data.birth_date and not parsed_data.expedition_date and not parsed_data.blood_type and not parsed_data.document_number:
                return ExtractIdResponse(
                    success=False,
                    message="No se pudieron leer los datos del reverso. Asegúrate de encuadrar el reverso (con la huella y código de barras) de forma nítida.",
                    data=None,
                    raw_text=raw_text_list,
                    details=details_list
                )

        return ExtractIdResponse(
            success=True,
            message="Datos de la cédula extraídos exitosamente.",
            data=parsed_data,
            raw_text=raw_text_list,
            details=details_list
        )

    except ValueError as ve:
        logger.error(f"Error de validación de imagen: {ve}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(f"Error procesando la imagen: {str(e)}", exc_info=True)
        return ExtractIdResponse(
            success=False,
            message=f"Error interno al procesar el documento: {str(e)}",
            data=None,
            raw_text=None,
            details=None
        )

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
