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

    def _format_ocr_results(self, ocr_results) -> List[Tuple[str, float]]:
        extracted_lines: List[Tuple[str, float]] = []
        if not ocr_results or ocr_results[0] is None:
            return extracted_lines
        for line in ocr_results[0]:
            _, (text, score) = line
            cleaned_text = text.strip()
            if cleaned_text:
                extracted_lines.append((cleaned_text, float(score)))
        return extracted_lines

    def process_image_bytes(
        self, image_bytes: bytes, crop_portrait_center: bool = True
    ) -> List[Tuple[str, float]]:
        """
        Recibe los bytes de una imagen, los decodifica usando OpenCV
        y ejecuta la inferencia de PaddleOCR.
        
        Si la imagen es vertical (formato celular con documento horizontal en el centro),
        recorta la franja central para maximizar la resolución de lectura de caracteres
        pequeños (como el número de motor) y eliminar ruidos de fondo.
        
        Retorna una lista de tuplas: [(texto, confianza), ...]
        """
        if self._ocr is None:
            self.initialize()

        # Decodificar imagen desde memoria
        nparr = np.frombuffer(image_bytes, np.uint8)
        img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)

        if img is None:
            raise ValueError("No se pudo decodificar la imagen provista.")

        h, w = img.shape[:2]
        logger.info(f"Procesando imagen con dimensiones: {w}x{h}")

        # Si la imagen es marcadamente vertical (celular con tarjeta apaisada en el centro)
        if crop_portrait_center and h > w * 1.25:
            logger.info("Imagen vertical detectada: extrayendo franja central de la tarjeta...")
            y1 = max(0, int(h * 0.18))
            y2 = min(h, int(h * 0.82))
            img_crop = img[y1:y2, :]
            
            ocr_results = self._ocr.ocr(img_crop, cls=True)
            extracted = self._format_ocr_results(ocr_results)
            if len(extracted) >= 5:
                logger.info(f"Franja central exitosa: {len(extracted)} líneas detectadas.")
                return extracted
            logger.info("Franja central arrojó pocas líneas, reintentando con imagen completa...")

        # Ejecutar OCR en la imagen completa
        ocr_results = self._ocr.ocr(img, cls=True)
        extracted_lines = self._format_ocr_results(ocr_results)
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
