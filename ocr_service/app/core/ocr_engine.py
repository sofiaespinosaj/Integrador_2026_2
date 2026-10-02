import logging
import cv2
import numpy as np
from typing import List, Tuple, Optional
from paddleocr import PaddleOCR

logger = logging.getLogger("ocr-service.engine")

class OCREngine:
    _instance: Optional["OCREngine"] = None
    _ocr: Optional[PaddleOCR] = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(OCREngine, cls).__new__(cls)
        return cls._instance

    def initialize(self, lang: str = "es", use_angle_cls: bool = True, use_gpu: bool = False):
        """
        Inicializa el modelo PaddleOCR en memoria RAM una sola vez.
        """
        if self._ocr is None:
            logger.info(f"Cargando modelo PaddleOCR (lang={lang}, angle_cls={use_angle_cls}, gpu={use_gpu})...")
            self._ocr = PaddleOCR(
                use_angle_cls=use_angle_cls,
                lang=lang,
                use_gpu=use_gpu,
                show_log=False
            )
            logger.info("Modelo PaddleOCR cargado exitosamente en memoria.")

    def process_image_bytes(self, image_bytes: bytes) -> List[Tuple[str, float]]:
        """
        Recibe los bytes de una imagen, los decodifica usando OpenCV
        y ejecuta la inferencia de PaddleOCR.
        
        Retorna una lista de tuplas: [(texto, confianza), ...]
        """
        if self._ocr is None:
            self.initialize()

        # Decodificar imagen desde memoria
        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if img is None:
            raise ValueError("No se pudo decodificar la imagen provista.")

        logger.info(f"Procesando imagen con dimensiones: {img.shape[1]}x{img.shape[0]}")

        # Ejecutar OCR con clasificación de orientación
        ocr_results = self._ocr.ocr(img, cls=True)

        extracted_lines: List[Tuple[str, float]] = []

        if not ocr_results or ocr_results[0] is None:
            logger.warning("No se detectó ningún texto en la imagen.")
            return extracted_lines

        for line in ocr_results[0]:
            # Cada línea viene en formato: [box_points, (text, confidence)]
            _, (text, score) = line
            cleaned_text = text.strip()
            if cleaned_text:
                extracted_lines.append((cleaned_text, float(score)))

        logger.info(f"Se extrajeron {len(extracted_lines)} líneas de texto.")
        return extracted_lines

    def apply_clahe_enhancement(self, image_bytes: bytes) -> Optional[bytes]:
        """
        Aplica ecualización de contraste adaptativo CLAHE a la imagen para eliminar
        el brillo iridiscente del holograma y resaltar letras tenues.
        """
        try:
            nparr = np.frombuffer(image_bytes, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            if img is None:
                return None
            gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
            clahe = cv2.createCLAHE(clipLimit=2.5, tileGridSize=(8, 8))
            cl = clahe.apply(gray)
            cl_bgr = cv2.cvtColor(cl, cv2.COLOR_GRAY2BGR)
            _, encoded = cv2.imencode('.jpg', cl_bgr, [cv2.IMWRITE_JPEG_QUALITY, 95])
            return encoded.tobytes()
        except Exception as e:
            logger.warning(f"Error al aplicar CLAHE: {e}")
            return None

# Instancia global única
ocr_engine = OCREngine()
