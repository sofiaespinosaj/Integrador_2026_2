import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI, File, UploadFile, Form, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from typing import Dict, Any, Optional

from app.core.ocr_engine import ocr_engine
from app.services.id_parser import IDParser
from app.schemas.id_card import ExtractIdResponse, OCRTextLine
from app.services.tarjeta_parser import TarjetaPropiedadParser
from app.schemas.tarjeta_propiedad import ExtractTarjetaResponse, OCRTextLine as TarjetaOCRLine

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
    title="OCR Document Extraction Service",
    description=(
        "Microservicio en Python para extracción automatizada de documentos colombianos "
        "usando PaddleOCR. Soporta Tarjeta de Propiedad Vehicular (HU03)."
    ),
    version="2.0.0",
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

# ===========================================================================
# ENDPOINT: Tarjeta de Propiedad Vehicular (HU03)
# ===========================================================================

@app.post(
    "/api/v1/extract-tarjeta",
    response_model=ExtractTarjetaResponse,
    status_code=status.HTTP_200_OK,
    tags=["OCR Tarjeta de Propiedad"]
)
async def extract_tarjeta_propiedad(
    file: UploadFile = File(...),
    lado: Optional[str] = Form(None)
):
    """
    Endpoint para recibir una foto de la Tarjeta de Propiedad Vehicular
    colombiana y extraer sus datos estructurados mediante PaddleOCR.

    - Soporta parámetro `lado`: 'frente', 'reverso' o 'auto'.
    - Extrae los campos correspondientes a la cara analizada.
    - Los campos con asteriscos (******) se normalizan a null.
    """
    valid_content_types = ["image/jpeg", "image/png", "image/webp", "image/jpg"]
    if file.content_type not in valid_content_types:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Formato no soportado ({file.content_type}). "
                "Por favor suba una imagen JPG, PNG o WEBP."
            )
        )

    try:
        contents = await file.read()
        logger.info(
            f"[Tarjeta] Imagen recibida: {file.filename}, lado: {lado}, "
            f"tamaño: {len(contents)} bytes"
        )

        # Guardar copia para inspección y depuración
        try:
            with open("/tmp/last_tarjeta.jpg", "wb") as f_save:
                f_save.write(contents)
        except Exception:
            pass

        # 1. Ejecutar PaddleOCR sobre la imagen
        ocr_results = ocr_engine.process_image_bytes(contents)

        if not ocr_results:
            return ExtractTarjetaResponse(
                success=False,
                message=(
                    "No se detectó ningún texto en la imagen. "
                    "Asegúrate de encuadrar la tarjeta de propiedad "
                    "dentro del marco con buena iluminación."
                ),
                datos=None,
                raw_text=[],
                detalles=[],
                alertas=[]
            )

        # 2. Aplicar mejora CLAHE si la confianza promedio es baja (<0.75)
        avg_conf = sum(score for _, score in ocr_results) / len(ocr_results)
        if avg_conf < 0.75:
            logger.info(
                f"[Tarjeta] Confianza baja ({avg_conf:.3f}). "
                "Aplicando mejora CLAHE..."
            )
            clahe_bytes = ocr_engine.apply_clahe_enhancement(contents)
            if clahe_bytes:
                clahe_results = ocr_engine.process_image_bytes(clahe_bytes)
                if clahe_results:
                    clahe_conf = (
                        sum(score for _, score in clahe_results) / len(clahe_results)
                    )
                    if clahe_conf > avg_conf:
                        logger.info(
                            f"[Tarjeta] CLAHE mejoró confianza: "
                            f"{avg_conf:.3f} → {clahe_conf:.3f}"
                        )
                        ocr_results = clahe_results

        raw_text_list = [text for text, _ in ocr_results]
        detalles_list = [
            TarjetaOCRLine(text=text, confidence=round(score, 4))
            for text, score in ocr_results
        ]

        logger.info(
            f"[Tarjeta] RAW TEXT ({len(raw_text_list)} líneas): {raw_text_list}"
        )
        print(
            f"[TARJETA DEBUG] RAW TEXT ({len(raw_text_list)} líneas): {raw_text_list}",
            flush=True
        )

        # 3. Parsear con el parser especializado según el lado
        lado_efectivo = (lado.lower().strip() if lado else "auto")
        datos, alertas = TarjetaPropiedadParser.parse(ocr_results, lado=lado_efectivo)

        # Pass 2 con mejora de contraste CLAHE si faltan campos críticos (por sombras o reflejos del holograma)
        falta_frente = (lado_efectivo in ("frente", "auto")) and (not datos.numero_motor or not datos.placa or not datos.marca)
        falta_reverso = (lado_efectivo in ("reverso", "auto")) and (not datos.autoridad_transito or not datos.fecha_matricula)

        if falta_frente or falta_reverso:
            logger.info("[Tarjeta] Faltan campos esenciales en Pass 1. Ejecutando Pass 2 con CLAHE...")
            clahe_bytes = ocr_engine.apply_clahe_enhancement(contents)
            if clahe_bytes:
                clahe_results = ocr_engine.process_image_bytes(clahe_bytes)
                if clahe_results:
                    clahe_datos, _ = TarjetaPropiedadParser.parse(clahe_results, lado=lado_efectivo)
                    for f in [
                        "placa", "numero_motor", "chasis", "vin", "licencia_transito", "marca", "linea",
                        "modelo", "cilindraje", "color", "clase_vehiculo", "tipo_carroceria", "combustible",
                        "servicio", "capacidad_pasajeros", "propietario_nombres", "cedula_propietario",
                        "autoridad_transito", "fecha_matricula", "fecha_expedicion", "declaracion_importacion",
                        "limitacion_propiedad", "puertas", "potencia_hp"
                    ]:
                        if getattr(datos, f, None) is None and getattr(clahe_datos, f, None) is not None:
                            setattr(datos, f, getattr(clahe_datos, f))
                            logger.info(f"[Tarjeta] Pass 2 CLAHE recuperó '{f}': {getattr(clahe_datos, f)}")

        print(f"[TARJETA DEBUG] DATOS EXTRAÍDOS ({lado_efectivo}): {datos}", flush=True)
        print(f"[TARJETA DEBUG] ALERTAS: {alertas}", flush=True)

        # 4. Validación según el lado
        if lado_efectivo == "frente":
            campos_frente = [datos.placa, datos.numero_motor, datos.vin, datos.chasis, datos.marca, datos.linea]
            if not any(campos_frente):
                return ExtractTarjetaResponse(
                    success=False,
                    message="No se detectaron los datos del frente (placa, marca o números técnicos). Encuadra el frente con buena luz.",
                    datos=datos,
                    raw_text=raw_text_list,
                    detalles=detalles_list,
                    alertas=alertas
                )
        elif lado_efectivo == "reverso":
            campos_reverso = [
                datos.autoridad_transito,
                datos.fecha_matricula,
                datos.fecha_expedicion,
                datos.declaracion_importacion,
                datos.limitacion_propiedad,
                datos.puertas,
                datos.potencia_hp,
            ]
            tiene_texto_reverso = any(
                kw in " ".join(raw_text_list).upper() for kw in [
                    "ORGANISMO", "MOVILIDAD", "TRANSITO", "TRÁNSITO", "MATRICULA", "MATRÍCULA",
                    "IMPORTACION", "IMPORTACIÓN", "PUERTAS", "COSMOCOLOR", "LT0", "LIMITACION", "POTENCIA"
                ]
            )
            if not any(campos_reverso) and not tiene_texto_reverso:
                return ExtractTarjetaResponse(
                    success=False,
                    message="No se detectaron los datos del reverso. Asegúrate de encuadrar el reverso completo con buena luz y sin reflejos.",
                    datos=datos,
                    raw_text=raw_text_list,
                    detalles=detalles_list,
                    alertas=alertas
                )
        else:
            campos_identificadores = [
                datos.placa, datos.numero_motor, datos.vin, datos.chasis,
                datos.cedula_propietario, datos.licencia_transito, datos.marca,
                datos.autoridad_transito, datos.fecha_matricula
            ]
            if not any(campos_identificadores):
                return ExtractTarjetaResponse(
                    success=False,
                    message="No se pudo identificar ningún campo de la tarjeta de propiedad. Asegúrate de encuadrar el documento con buena luz.",
                    datos=datos,
                    raw_text=raw_text_list,
                    detalles=detalles_list,
                    alertas=alertas
                )

        return ExtractTarjetaResponse(
            success=True,
            message=(
                "Datos de la tarjeta de propiedad extraídos exitosamente."
                if not alertas
                else f"Extracción completada con observaciones ({len(alertas)} alerta{'s' if len(alertas) > 1 else ''})."
            ),
            datos=datos,
            raw_text=raw_text_list,
            detalles=detalles_list,
            alertas=alertas
        )

    except ValueError as ve:
        logger.error(f"[Tarjeta] Error de validación de imagen: {ve}")
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(ve)
        )
    except Exception as e:
        logger.error(
            f"[Tarjeta] Error procesando la imagen: {str(e)}", exc_info=True
        )
        return ExtractTarjetaResponse(
            success=False,
            message=f"Error interno al procesar el documento: {str(e)}",
            datos=None,
            raw_text=None,
            detalles=None,
            alertas=[]
        )


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
