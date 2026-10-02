import pytest
import os
from fastapi.testclient import TestClient
from main import app
from app.services.id_parser import IDParser
from app.schemas.id_card import DocumentType

DATASET_DIR = os.path.join(os.path.dirname(__file__), "dataset_images")

client = TestClient(app)

class TestIDParserRulesAndEdgeCases:
    """
    Pruebas unitarias de expresiones regulares y mitigación de errores de OCR
    según lo especificado en el Paso 6 del plan de implementación.
    """

    def test_01_cedula_amarilla_clasica_optima(self):
        """Caso 1: Cédula Amarilla clásica con formato punteado estándar."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.98),
            ("IDENTIFICACION PERSONAL", 0.96),
            ("CEDULA DE CIUDADANIA", 0.99),
            ("NUMERO", 0.95),
            ("1.032.456.789", 0.97),
            ("APELLIDOS", 0.94),
            ("GOMEZ PEREZ", 0.96),
            ("NOMBRES", 0.95),
            ("JUAN CARLOS", 0.98),
            ("FECHA DE NACIMIENTO: 15-MAR-1992", 0.92),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "1032456789"
        assert result.last_names == "GOMEZ PEREZ"
        assert result.names == "JUAN CARLOS"
        assert result.document_type == DocumentType.YELLOW_CLASSIC

    def test_02_cedula_digital_policarbonato_con_nuip(self):
        """Caso 2: Cédula Digital moderna con etiqueta NUIP."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.99),
            ("REGISTRADURIA NACIONAL DEL ESTADO CIVIL", 0.97),
            ("CEDULA DE CIUDADANIA DIGITAL", 0.98),
            ("NUIP 1032456789", 0.96),
            ("APELLIDOS", 0.95),
            ("MORENO RIOS", 0.97),
            ("NOMBRES", 0.95),
            ("SOFIA VALENTINA", 0.98),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "1032456789"
        assert result.last_names == "MORENO RIOS"
        assert result.names == "SOFIA VALENTINA"
        assert result.document_type == DocumentType.DIGITAL_POLYCARBONATE

    def test_03_confusion_ocr_8_con_b(self):
        """Caso 3: Mitigación de OCR que confunde el dígito 8 con la letra 'B'."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.95),
            ("NUMERO: 1.032.456.78B", 0.88),  # El último dígito '8' fue leído como 'B'
            ("APELLIDOS: RAMIREZ CASTRO", 0.92),
            ("NOMBRES: DIEGO FERNANDO", 0.93),
        ]
        result = IDParser.parse(ocr_lines)
        # El parser debe reparar 'B' por '8'
        assert result.document_number == "1032456788"
        assert result.last_names == "RAMIREZ CASTRO"
        assert result.names == "DIEGO FERNANDO"

    def test_04_confusion_ocr_0_con_o_y_d(self):
        """Caso 4: Mitigación de OCR que confunde '0' con 'O' o 'D'."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.94),
            ("CEDULA DE CIUDADANIA", 0.92),
            ("NUMERO", 0.90),
            ("1.O14.234.567", 0.86),  # 'O' en vez de '0'
            ("APELLIDOS", 0.90),
            ("RODRIGUEZ MARTINEZ", 0.95),
            ("NOMBRES", 0.91),
            ("ANDRES FELIPE", 0.96),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "1014234567"
        assert result.last_names == "RODRIGUEZ MARTINEZ"
        assert result.names == "ANDRES FELIPE"

    def test_05_confusion_ocr_1_con_i_y_l(self):
        """Caso 5: Mitigación de OCR que confunde '1' con 'I' o 'l'."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.95),
            ("NUMERO: I.020.345.678", 0.85),  # 'I' inicial en vez de '1'
            ("APELLIDOS: VARGAS DIAZ", 0.93),
            ("NOMBRES: LILIANA PATRICIA", 0.95),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "1020345678"
        assert result.last_names == "VARGAS DIAZ"
        assert result.names == "LILIANA PATRICIA"

    def test_06_confusion_ocr_5_con_s(self):
        """Caso 6: Mitigación de OCR que confunde '5' con 'S'."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.95),
            ("NUMERO: 52.34S.678", 0.87),  # 'S' en vez de '5'
            ("APELLIDOS", 0.91),
            ("SANCHEZ TORRES", 0.94),
            ("NOMBRES", 0.92),
            ("MARIA CAMILA", 0.96),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "52345678"
        assert result.last_names == "SANCHEZ TORRES"
        assert result.names == "MARIA CAMILA"

    def test_07_apellidos_compuestos_colombianos(self):
        """Caso 7: Extracción de apellidos compuestos con preposiciones ('DE LA', 'SAN')."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.97),
            ("NUMERO: 1.045.678.901", 0.96),
            ("APELLIDOS", 0.95),
            ("DE LA ROSA", 0.96),
            ("SAN MARTIN", 0.95),
            ("NOMBRES", 0.94),
            ("GABRIEL ENRIQUE", 0.98),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "1045678901"
        assert result.last_names == "DE LA ROSA SAN MARTIN"
        assert result.names == "GABRIEL ENRIQUE"

    def test_08_cedula_antigua_8_digitos(self):
        """Caso 8: Cédula tradicional colombiana de 8 dígitos."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.96),
            ("CEDULA DE CIUDADANIA", 0.95),
            ("NUMERO 80.123.456", 0.97),
            ("APELLIDOS: ORTEGA CASTILLO", 0.95),
            ("NOMBRES: RICARDO ALBERTO", 0.97),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "80123456"
        assert result.last_names == "ORTEGA CASTILLO"
        assert result.names == "RICARDO ALBERTO"

    def test_09_cedula_femenina_antigua_7_digitos(self):
        """Caso 9: Cédula tradicional femenina de 7 dígitos."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.96),
            ("CEDULA DE CIUDADANIA", 0.94),
            ("NUMERO", 0.92),
            ("51.654.321", 0.96),
            ("APELLIDOS: MENDOZA NAVARRO", 0.94),
            ("NOMBRES: ESPERANZA", 0.98),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "51654321"
        assert result.last_names == "MENDOZA NAVARRO"
        assert result.names == "ESPERANZA"

    def test_10_cedula_con_espacios_en_lugar_de_puntos(self):
        """Caso 10: Segmentación de OCR que produce espacios en vez de puntos."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.95),
            ("NUMERO: 1 032 456 789", 0.92),
            ("APELLIDOS: ACOSTA BENITEZ", 0.95),
            ("NOMBRES: VALERIA", 0.96),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "1032456789"
        assert result.last_names == "ACOSTA BENITEZ"
        assert result.names == "VALERIA"

    def test_11_etiquetas_bilingues_cedula_digital(self):
        """Caso 11: Cédula Digital con etiquetas bilingües ('APELLIDOS / SURNAMES')."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.98),
            ("CEDULA DE CIUDADANIA DIGITAL", 0.98),
            ("NUIP: 1198765432", 0.97),
            ("APELLIDOS / SURNAMES", 0.95),
            ("DEL CASTILLO PARRA", 0.96),
            ("NOMBRES / GIVEN NAMES", 0.95),
            ("JUAN SEBASTIAN", 0.97),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number == "1198765432"
        assert result.last_names == "DEL CASTILLO PARRA"
        assert result.names == "JUAN SEBASTIAN"
        assert result.document_type == DocumentType.DIGITAL_POLYCARBONATE

    def test_12_exclusion_estricta_de_fechas(self):
        """Caso 12: Asegurar que fechas no sean tomadas como número de cédula."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.95),
            ("CEDULA DE CIUDADANIA", 0.94),
            ("FECHA DE NACIMIENTO: 1990-12-05", 0.93),
            ("FECHA DE EXPEDICION: 2008/04/18", 0.93),
            ("NUMERO: 79.876.543", 0.96),
            ("APELLIDOS: HERNANDEZ LOPEZ", 0.95),
            ("NOMBRES: CARLOS EDUARDO", 0.97),
        ]
        result = IDParser.parse(ocr_lines)
        # El número debe ser la cédula (79876543) y NO la fecha 19901205 ni 20080418
        assert result.document_number == "79876543"

    def test_13_limpieza_de_ruido_numerico_en_nombres(self):
        """Caso 13: Limpieza de caracteres de ruido o números colados en nombres."""
        ocr_lines = [
            ("REPUBLICA DE COLOMBIA", 0.95),
            ("NUMERO: 1032456789", 0.95),
            ("APELLIDOS: JIMENEZ SUAREZ 1", 0.88),  # Dígito 1 accidental por reflejo
            ("NOMBRES: CAMILO ANDRES #", 0.89),    # Símbolo # accidental
        ]
        result = IDParser.parse(ocr_lines)
        assert result.last_names == "JIMENEZ SUAREZ"
        assert result.names == "CAMILO ANDRES"

    def test_14_imagen_vacia_o_sin_texto(self):
        """Caso 14: Manejo adecuado de listas vacías sin lanzar excepciones."""
        result = IDParser.parse([])
        assert result.document_number is None
        assert result.names is None
        assert result.last_names is None
        assert result.document_type == DocumentType.UNKNOWN

    def test_15_imagen_negativa_no_cedula(self):
        """Caso 15: Imagen negativa (objeto cualquiera sin datos de cédula)."""
        ocr_lines = [
            ("OBJETO NO CEDULA", 0.91),
            ("IMAGEN DE PRUEBA", 0.89),
        ]
        result = IDParser.parse(ocr_lines)
        assert result.document_number is None
        assert result.names is None
        assert result.last_names is None
        assert result.document_type == DocumentType.UNKNOWN

class TestFastAPIEndpointIntegration:
    """Pruebas de integración HTTP con el endpoint /api/v1/extract-id."""

    def test_health_check(self):
        response = client.get("/health")
        assert response.status_code == 200
        assert response.json()["status"] == "healthy"

    def test_extract_id_with_valid_image(self):
        sample_path = os.path.join(DATASET_DIR, "01_cedula_amarilla_optima.jpg")
        if not os.path.exists(sample_path):
            pytest.skip("Dataset image not available for integration test")

        with open(sample_path, "rb") as f:
            response = client.post(
                "/api/v1/extract-id",
                files={"file": ("01_cedula_amarilla_optima.jpg", f, "image/jpeg")}
            )

        assert response.status_code == 200
        data = response.json()
        assert "success" in data
        assert "message" in data

    def test_extract_id_unsupported_content_type(self):
        response = client.post(
            "/api/v1/extract-id",
            files={"file": ("test.pdf", b"%PDF-1.4...", "application/pdf")}
        )
        assert response.status_code == 400
        assert "Formato no soportado" in response.json()["detail"]
