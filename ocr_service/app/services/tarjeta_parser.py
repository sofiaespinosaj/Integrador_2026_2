# -*- coding: utf-8 -*-
import re
import logging
import unicodedata
from typing import List, Tuple, Optional

from app.schemas.tarjeta_propiedad import TarjetaPropiedadData

logger = logging.getLogger("ocr-service.tarjeta-parser")

# ---------------------------------------------------------------------------
# Corrección OCR: caracteres que se confunden con dígitos en placas
# ---------------------------------------------------------------------------
DIGIT_CONFUSION_MAP = {
    'O': '0', 'o': '0', 'D': '0', 'Q': '0',
    'I': '1', 'l': '1', 'i': '1', '|': '1', '!': '1',
    'Z': '2', 'z': '2',
    'S': '5', 's': '5',
    'G': '6', 'b': '6',
    'B': '8',
    'q': '9', 'g': '9',
}

# ---------------------------------------------------------------------------
# Etiquetas exactas de la Licencia de Tránsito (Tarjeta de Propiedad) colombiana
# ---------------------------------------------------------------------------
FIELD_LABELS = {
    # ── FRENTE ──────────────────────────────────────────────────────────────
    "licencia_transito": [
        "LICENCIA DE TRÁNSITO No.", "LICENCIA DE TRANSITO No.",
        "LICENCIA DE TRÁNSITO", "LICENCIA DE TRANSITO",
        "LIC. TRANSITO", "No. LICENCIA", "LIC TRANSITO",
    ],
    "placa": [
        "PLACA", "PLATE", "No. DE PLACA", "NUMERO DE PLACA", "NO PLACA",
    ],
    "marca": [
        "MARCA VEHICULO", "MARCA VEHÍCULO", "MARCA",
    ],
    "linea": [
        "LÍNEA", "LINEA", "INEA", "UINEA", "LINE", "MODELO LINEA", "REFERENCIA",
        "LINEA / MODELO", "LÍNEA / MODELO",
    ],
    "modelo": [
        "MODELO", "AÑO", "YEAR",
    ],
    "cilindraje": [
        "CILINDRADA CC", "CILINDRADA", "CILINDRAJE CC", "CILINDRAJE", "CC",
    ],
    "color": [
        "COLOR",
    ],
    "servicio": [
        "SERVICIO", "SERVICIC", "SERVICI", "SERVIC", "SERVICO", "SERVICID",
    ],
    "clase_vehiculo": [
        "CLASE DE VEHÍCULO", "CLASE DE VEHICULO", "CLASE VEHICULO", "CLASE",
    ],
    "tipo_carroceria": [
        "TIPO CARROCERÍA", "TIPO CARROCERIA", "CARROCERÍA", "CARROCERIA",
    ],
    "combustible": [
        "COMBUSTIBLE", "TIPO COMBUSTIBLE",
    ],
    "capacidad_pasajeros": [
        "CAPACIDAD KG/PSJ", "CAPACIDAD KG", "CAPACIDAD PSJ",
        "CAPACIDAD PASAJEROS", "CAPACIDAD", "PASAJEROS", "PSJ", "CAP/PSJ",
        "CAPACIDADKA/PSU", "CAPACIDAD KA/PSU", "CAPACIDADKA", "CAPACIDADKG",
    ],
    "numero_motor": [
        "NÚMERO DE MOTOR", "NUMERO DE MOTOR", "NÚMERO DEMOTOR", "NUMERO DEMOTOR",
        "NÚMERODEMOTOR", "NUMERODEMOTOR", "NUM. MOTOR", "NUM MOTOR",
        "No MOTOR", "No. MOTOR", "NRO MOTOR", "N° MOTOR", "MOTOR NO", "MOTOR",
    ],
    "vin": [
        "NUMERO VIN", "NÚMERO VIN", "No. VIN", "No VIN", "NRO VIN", "NRO. VIN", "N° VIN", "VIN",
    ],
    "chasis": [
        "NÚMERO DE CHASIS", "NUMERO DE CHASIS", "No CHASIS", "No. CHASIS",
        "NUMERO CHASIS", "NRO CHASIS", "N° CHASIS", "CHASIS",
        "NÚMERO DE SERIE", "NUMERO DE SERIE", "No. DE SERIE", "No DE SERIE",
        "NRO. SERIE", "NRO SERIE", "N° SERIE", "SERIE",
        "CHASIS / SERIE", "SERIE / CHASIS",
    ],
    "serie": [
        "NÚMERO DE SERIE", "NUMERO DE SERIE", "No. DE SERIE", "SERIE",
    ],
    "propietario_nombres": [
        "PROPIETARIO: APELLIDO(S) Y NOMBRE(S)", "PROPIETARIO: APELLIDOS Y NOMBRES",
        "APELLIDO(S) Y NOMBRE(S)", "APELLIDOS Y NOMBRES",
        "APELLIDO(S) Y NOMBRES", "APELLIDOS Y NOMBRE(S)",
        "APELLIDOS Y NOMBRE", "APELLIDO Y NOMBRE",
        "NOMBRES Y APELLIDOS", "NOMBRE(S) Y APELLIDO(S)",
        "DATOS DEL PROPIETARIO", "NOMBRE PROPIETARIO",
        "NOMBRE DEL PROPIETARIO", "PROPIETARIO", "TITULAR",
    ],
    "cedula_propietario": [
        "IDENTIFICACIÓN", "IDENTIFICACION", "C.C.", "CC", "No. CEDULA",
        "N° CEDULA", "DOCUMENTO", "No IDENTIFICACION",
    ],

    # ── REVERSO ─────────────────────────────────────────────────────────────
    "autoridad_transito": [
        "ORGANISMO DE TRÁNSITO", "ORGANISMO DE TRANSITO",
        "ORGANISMODETRANSITO", "ORGANISMO TRANSITO", "AUTORIDAD DE TRANSITO",
        "AUTORIDAD TRANSITO",
    ],
    "fecha_matricula": [
        "FECHA DE MATRÍCULA", "FECHA DE MATRICULA", "FECHA MATRÍCULA", "FECHA MATRICULA",
        "F. MATRICULA", "F. MATRÍCULA", "FECHA MATR.", "FECHA MATR", "MATRICULA",
    ],
    "fecha_expedicion": [
        "FECHA EXP. LIC TTO.", "FECHA EXP LIC TTO", "FECHA EXPEDICION",
        "FECHA DE EXPEDICION", "F. EXPEDICION", "EXPEDICION",
    ],
    "declaracion_importacion": [
        "DECLARACIÓN DE IMPORTACIÓN", "DECLARACION DE IMPORTACION",
        "DECLARACION IMPORTACION", "IMPORTACION", "DI",
    ],
    "fecha_importacion": [
        "FECHA IMPORT.", "FECHA IMPORT", "FECHA DE IMPORTACION",
    ],
    "limitacion_propiedad": [
        "LIMITACIÓN A LA PROPIEDAD", "LIMITACION A LA PROPIEDAD",
        "LIMITACIÓN A LA PROP.", "LIMITACION A LA PROP",
        "LIMITACIÓN PROPIEDAD", "LIMITACION PROPIEDAD",
        "LIMITACIONES A LA PROPIEDAD", "LIMITACIONES DE LA PROPIEDAD",
    ],
    "blindaje": ["BLINDAJE"],
    "potencia_hp": [
        "POTENCIA HP", "POTENCIA (HP)", "POTENCIA/HP", "POTENCIA", "HP",
    ],
    "puertas": [
        "PUERTAS", "NO. PUERTAS", "NRO PUERTAS", "N° PUERTAS", "No PUERTAS",
    ],
}

# ---------------------------------------------------------------------------
# Regex para patrones estructurados
# ---------------------------------------------------------------------------
REGEX_PLACA_CARRO  = re.compile(r'\b([A-Z]{3}[\s\-]?[0-9]{3})\b')
REGEX_PLACA_MOTO   = re.compile(r'\b([A-Z]{3}[\s\-]?[0-9]{2}[A-Z])\b')
REGEX_VIN          = re.compile(r'\b([A-HJ-NPR-Z0-9]{17})\b')
REGEX_CEDULA       = re.compile(r'\b(\d{6,11})\b')
ASTERISKS_PATTERN  = re.compile(r'^\*{2,}$')
REGEX_MOTOR        = re.compile(r'\b([A-Z0-9\-]{5,20})\b')

# ---------------------------------------------------------------------------
# Vocabulario de dominio — tarjeta de propiedad colombiana
# ---------------------------------------------------------------------------
MARCAS_POPULARES = [
    # Motos (más largas primero)
    "HARLEY-DAVIDSON", "HARLEY DAVIDSON", "ROYAL ENFIELD",
    "HUSQVARNA", "TRIUMPH", "VICTORY", "DUCATI", "BENELLI",
    "KAWASAKI", "SUZUKI", "YAMAHA", "HONDA", "BAJAJ", "HERO", "AUTECO", "KTM", "LONCIN",
    "LIFAN", "SHINERAY", "QINGQI", "JIALING", "KYMCO", "BERA", "AKT", "TVS",
    # Carros
    "VOLKSWAGEN", "CHEVROLET", "RENAULT", "HYUNDAI", "NISSAN", "TOYOTA",
    "MAZDA", "FORD", "MITSUBISHI", "KIA", "SUBARU", "PEUGEOT", "CITROEN",
    "FIAT", "ALFA ROMEO", "BMW", "MERCEDES-BENZ", "MERCEDES BENZ", "AUDI",
    "VOLVO", "LAND ROVER", "JEEP", "DODGE", "CHRYSLER", "GMC", "ISUZU",
    "DACIA", "SEAT", "SKODA", "OPEL", "DAEWOO", "SSANGYONG", "CHERY",
    "GREAT WALL", "HAVAL", "JAC", "JINBEI", "DFSK", "DONGFENG", "FOTON",
    "BYD", "GEELY", "MG", "INFINITI", "ACURA", "LEXUS", "PORSCHE",
    "FERRARI", "LAMBORGHINI", "MASERATI", "BENTLEY", "ROLLS-ROYCE",
    # Camiones / comerciales
    "KENWORTH", "FREIGHTLINER", "INTERNATIONAL", "PETERBILT", "MACK",
    "SCANIA", "MERCEDES", "HINO", "FUSO", "ZHONG TONG", "YUTONG",
]

SERVICIOS_COLOMBIA = [
    "PARTICULAR", "PUBLICO", "PÚBLICO", "DIPLOMATICO", "DIPLOMÁTICO",
    "OFICIAL", "ESPECIAL", "PRIVADO",
]

CLASES_COLOMBIA = [
    "MOTOCICLETA", "MOTOCARGUERO", "MOTOTAXI", "CUATRIMOTO",
    "AUTOMOVIL", "AUTOMÓVIL", "CAMPERO", "CAMIONETA", "MICROBUS", "MICROBÚS",
    "BUS", "BUSETA", "MINIBUS", "MINIBÚS", "CAMION", "CAMIÓN", "TRACTOCAMION",
    "TRACTOCAMIÓN", "VOLQUETA", "REMOLQUE", "SEMIREMOLQUE", "SEMIRREMOLQUE",
    "MAQUINARIA", "VEHICULO ESPECIAL", "VEHÍCULO ESPECIAL", "BICICLETA",
]

COMBUSTIBLES_COLOMBIA = [
    "GASOLINA", "DIESEL", "DIÉSEL", "GAS NATURAL", "GNV", "GLP", "ELECTRICO",
    "ELÉCTRICO", "HIBRIDO", "HÍBRIDO", "ALCOHOL", "BIODIESEL", "BIODIÉSEL",
]

CARROCERIAS_COLOMBIA = [
    "SIN CARROCERIA", "SEDAN", "HATCHBACK", "PICK UP", "PICKUP",
    "STATION WAGON", "COUPE", "CABRIO", "CONVERTIBLE", "VAN", "FURGON",
    "FURGÓN", "PANEL", "DOBLE CABINA", "SENCILLA", "LONA", "ESTACAS",
    "CISTERNA", "PLATAFORMA", "GONDOLA", "VOLQUETA",
    "CHIVA", "BUS ESCALERA", "AMBULANCIA",
]

# Colores base
COLORES_BASE = [
    "AZUL METALICO", "AZUL METALIZADO", "AZUL OSCURO", "AZUL CLARO",
    "AZUL MATE", "GRIS OSCURO", "GRIS CLARO", "GRIS METALICO",
    "NEGRO MATE", "BLANCO PERLA", "ROJO VINO", "VERDE OSCURO",
    "BLANCO", "NEGRO", "GRIS", "PLATEADO", "PLATA", "ROJO", "AZUL",
    "VERDE", "AMARILLO", "NARANJA", "MARRON", "CAFE", "BEIGE",
    "CREMA", "DORADO", "VINO", "VINOTINTO", "MORADO", "VIOLETA", "ROSADO",
    "ROSA", "CELESTE", "TURQUESA", "SALMON", "TERRACOTA", "OCRE",
]

COLOR_STOP_WORDS = {
    "CC", "CILINDRAJE", "CILINDRADA", "SERVICIO", "COMBUSTIBLE",
    "CLASE", "CAPACIDAD", "PASAJEROS", "MODELO", "MARCA", "PLACA",
}

# Conjunto de cadenas normalizadas que representan ETIQUETAS y NUNCA valores
KNOWN_LABEL_CLEAN_SET = {
    "PLACA", "PLCA", "MARCA", "MARCAVEHICULO", "MARCAVEHÍCULO", "LINEA", "LINE", "LÍNEA", "INEA", "INE", "UINEA",
    "MODELO", "MOOELO", "MODLO", "MODELOLINEA", "REFERENCIA", "CILINDRADA", "CILINDRADACC",
    "CILINDRAJE", "CILINDRAJECC", "CC", "COLOR", "SERVICIO", "SERVICIC", "SERVICI", "SERVIC", "SERVICO", "CLASE",
    "CLASEDEVEHICULO", "CLASEDEVEHÍCULO", "CLASEVEHICULO", "TIPOCARROCERIA",
    "TIPOCARROCERÍA", "CARROCERIA", "CARROCERÍA", "COMBUSTIBLE",
    "TIPOCOMBUSTIBLE", "CAPACIDAD", "CAPACIDADKGPSJ", "CAPACIDADKG",
    "CAPACIDADPSJ", "CAPACIDADPASAJEROS", "PASAJEROS", "PSJ", "KGPSJ", "CAPACIDADKAPSU",
    "NUMERODEMOTOR", "NÚMERODEMOTOR", "NROMOTOR", "NOMOTOR", "MOTOR",
    "VIN", "NOVIN", "NUMEROVIN", "NUMERODECHASIS", "NÚMERODECHASIS",
    "NROCHASIS", "NOCHASIS", "CHASIS", "NUMERODESERIE", "SERIE",
    "PROPIETARIO", "TITULAR", "APELLIDOSYNOMBRES", "APELLIDOYSNOMBRE",
    "IDENTIFICACION", "IDENTIFICACIÓN", "CEDULA", "LICENCIADETRANSITO",
    "LICENCIADETRÁNSITO", "LICENCIATRANSITO", "LICTRANSITO",
    "ORGANISMODETRANSITO", "ORGANISMODETRÁNSITO", "ORGANISMOTRANSITO",
    "AUTORIDADDETRANSITO", "AUTORIDADTRANSITO", "FECHAMATRICULA",
    "FECHAMATRÍCULA", "FECHAEXPEDICION", "FECHAEXPEDICIÓN", "FECHAEXPLICTTO",
    "DECLARACIONDEIMPORTACION", "DECLARACIONIMPORTACION", "IMPORTACION",
    "LIMITACIONALAPROPIEDAD", "LIMITACIÓNALAPROPIEDAD", "LIMITACIONPROPIEDAD",
    "LIMITACIONES", "LIMITACION", "LIMITACIÓN",
    "BLINDAJE", "POTENCIAHP", "POTENCIA", "PUERTAS", "NOPUERTAS", "NROPUERTAS",
    "ALALICENCIA", "ALICENCIA", "RESTRICCIONESALALICENCIA", "RESTRICCIONALALICENCIA",
    "LIMITACIONALALICENCIA", "RESTRICCIONLICENCIA", "LIMITACIONLICENCIA",
    "ALAPROPIEDAD", "DELAPROPIEDAD", "ALAMOVILIDAD", "DELAMOVILIDAD",
}

# ---------------------------------------------------------------------------
# Helpers de normalización y limpieza
# ---------------------------------------------------------------------------

def clean_text(text: str) -> str:
    """Limpia caracteres de control preservando tildes y caracteres alfanuméricos."""
    return re.sub(r'[^A-ZÁÉÍÓÚÑa-záéíóúñ0-9\.\-\s:/+(),°#*]', '', text).strip()


def is_asterisks(value: str) -> bool:
    """Retorna True si el valor son asteriscos (campo no aplica en la tarjeta)."""
    val_clean = value.strip().replace(' ', '')
    return bool(ASTERISKS_PATTERN.match(val_clean)) or val_clean == '******'


def normalize_value(value: str) -> Optional[str]:
    """
    Normaliza el valor extraído. Si es asteriscos o vacío, retorna None.
    """
    v = value.strip().upper()
    if not v or is_asterisks(v):
        return None
    return v


def fix_placa_ocr(raw: str) -> str:
    """
    Intenta corregir errores OCR típicos en la placa usando el mapa de confusión.
    """
    raw = re.sub(r'[\s\-]', '', raw.upper())
    if len(raw) == 6:
        letras = raw[:3]
        digitos = ''.join(DIGIT_CONFUSION_MAP.get(c, c) for c in raw[3:])
        return letras + digitos
    return raw


# ---------------------------------------------------------------------------
# Parser de Tarjeta de Propiedad (Licencia de Tránsito)
# ---------------------------------------------------------------------------

class TarjetaPropiedadParser:
    """
    Parser especializado para extraer los campos de la Tarjeta de Propiedad
    colombiana dividida en FRENTE y REVERSO.
    """

    @classmethod
    def _is_label(cls, text: str) -> bool:
        """
        Verifica rigurosamente si una cadena coincide con una etiqueta conocida
        (incluso si el OCR la leyó sin espacios, con mayúsculas/minúsculas o símbolos).
        """
        t_upper = text.upper().strip()
        if not t_upper:
            return True
        t_clean = re.sub(r'[^A-ZÁÉÍÓÚÑ]', '', t_upper)
        if not t_clean:
            # Si contiene dígitos (ej: "120", "2", "2021", "4"), es un valor numérico, NO una etiqueta
            if re.search(r'\d', t_upper):
                return False
            return True

        if t_clean in KNOWN_LABEL_CLEAN_SET:
            return True

        for labels_list in FIELD_LABELS.values():
            for lbl in labels_list:
                lbl_clean = re.sub(r'[^A-ZÁÉÍÓÚÑ]', '', lbl.upper())
                if t_clean == lbl_clean:
                    return True
                if t_upper == lbl or t_upper.startswith(lbl + ":") or t_upper.startswith(lbl + " "):
                    return True
        return False

    @classmethod
    def _find_value_by_labels(
        cls,
        lines: List[str],
        labels: List[str],
        search_next: int = 3,
    ) -> Optional[str]:
        """
        Busca un campo por sus etiquetas candidatas.
        Soporta valor en la misma línea o en las líneas adyacentes.
        """
        # Evaluar primero las etiquetas más largas y específicas
        sorted_labels = sorted(labels, key=len, reverse=True)

        for i, line in enumerate(lines):
            line_upper = line.upper()
            for label in sorted_labels:
                if label in line_upper:
                    idx = line_upper.find(label)
                    after_label = line[idx + len(label):].strip()

                    # Caso 1: valor a la derecha en la misma línea
                    after_clean = re.sub(r'^[:=\.\-\s]+', '', after_label).strip()
                    after_clean = re.sub(r'^(?:NO|N°|NRO)\.?\s*', '', after_clean, flags=re.IGNORECASE).strip()
                    if after_clean and len(after_clean) > 0:
                        if is_asterisks(after_clean) or "*" in after_clean:
                            return None
                        if not cls._is_label(after_clean):
                            return normalize_value(after_clean)

                    # Caso 2: valor en las líneas siguientes
                    for offset in range(1, search_next + 1):
                        next_idx = i + offset
                        if next_idx < len(lines):
                            candidate = lines[next_idx].strip()
                            if candidate:
                                if is_asterisks(candidate) or "*" in candidate:
                                    continue
                                if not cls._is_label(candidate):
                                    return normalize_value(candidate)

                    # Ya encontró la etiqueta más específica en esta línea
                    break
        return None

    # ── PLACA ────────────────────────────────────────────────────────────────

    @classmethod
    def extract_placa(cls, lines: List[str], full_text: str) -> Optional[str]:
        """
        Extrae y valida la placa (colombiana: ABC123 o ABC12D).
        """
        raw = cls._find_value_by_labels(lines, FIELD_LABELS["placa"], search_next=2)
        if raw:
            cleaned = re.sub(r'[\s\-]', '', raw.upper())
            corrected = fix_placa_ocr(cleaned)
            if REGEX_PLACA_CARRO.match(corrected) or REGEX_PLACA_MOTO.match(corrected):
                return re.sub(r'[\s\-]', '', corrected)
            if REGEX_PLACA_CARRO.match(cleaned) or REGEX_PLACA_MOTO.match(cleaned):
                return cleaned

        for line in lines:
            line_clean = re.sub(r'[\s\-]', '', line.upper())
            m = REGEX_PLACA_CARRO.search(line_clean) or REGEX_PLACA_MOTO.search(line_clean)
            if m:
                return m.group(1)

        full_clean = re.sub(r'[\s\-]', '', full_text.upper())
        m = REGEX_PLACA_CARRO.search(full_clean) or REGEX_PLACA_MOTO.search(full_clean)
        if m:
            return m.group(1)

        return None

    # ── VIN Y CHASIS (SON EL MISMO NÚMERO EN COLOMBIA) ─────────────────────────

    @classmethod
    def extract_vin_o_chasis(cls, lines: List[str], full_text: str) -> Optional[str]:
        """
        Extrae el VIN / Número de Chasis / Serie.
        En Colombia son el mismo número (generalmente 17 caracteres alfanuméricos, o 14 a 18).
        Corrige confusiones OCR típicas como O/0 o I/1.
        """
        def fix_vin(cand: str) -> str:
            cand = re.sub(r'[\s\-]', '', cand.upper())
            return ''.join('0' if c in ('O', 'Q') else ('1' if c == 'I' else c) for c in cand)

        def is_valid_vin(cand: str) -> bool:
            cand_fixed = fix_vin(cand)
            if not (14 <= len(cand_fixed) <= 18):
                return False
            has_letters = bool(re.search(r'[A-Z]', cand_fixed))
            has_digits = bool(re.search(r'[0-9]', cand_fixed))
            if not (has_letters and has_digits):
                return False
            if cls._is_label(cand):
                return False
            return True

        # 1. Búsqueda por etiquetas específicas de VIN, CHASIS y SERIE
        all_chasis_labels = FIELD_LABELS["chasis"] + FIELD_LABELS["vin"] + FIELD_LABELS["serie"]
        raw = cls._find_value_by_labels(lines, all_chasis_labels, search_next=4)
        if raw:
            for tok in re.split(r'[:=\.\-\s/]+', raw):
                if is_valid_vin(tok):
                    return fix_vin(tok)

        # 2. Búsqueda contextual en líneas con palabras clave CHASIS, VIN, SERIE
        for i, line in enumerate(lines):
            lu = line.upper()
            if any(kw in lu for kw in ["CHASIS", "VIN", "SERIE"]):
                # Inline en el mismo renglón
                for tok in re.split(r'[:=\.\-\s/]+', line):
                    if is_valid_vin(tok):
                        return fix_vin(tok)
                # En los siguientes 4 renglones
                for offset in range(1, 5):
                    if i + offset < len(lines):
                        next_line = lines[i + offset].strip()
                        if cls._is_label(next_line):
                            continue
                        for tok in re.split(r'[:=\.\-\s/]+', next_line):
                            if is_valid_vin(tok):
                                return fix_vin(tok)

        # 3. Buscar cualquier token de 17 caracteres alfanumérico en cada línea
        for line in lines:
            for tok in line.split():
                cleaned_tok = fix_vin(tok)
                if len(cleaned_tok) == 17 and is_valid_vin(cleaned_tok):
                    return cleaned_tok

        # 4. Regex en full_text normalizado
        ft_clean = fix_vin(full_text)
        m17 = re.search(r'\b([A-Z0-9]{17})\b', ft_clean)
        if m17 and is_valid_vin(m17.group(1)):
            return m17.group(1)

        m_any = re.search(r'\b([A-Z0-9]{14,18})\b', ft_clean)
        if m_any and is_valid_vin(m_any.group(1)):
            return m_any.group(1)

        return None

    @classmethod
    def extract_vin(cls, lines: List[str], full_text: str) -> Optional[str]:
        """Extrae el VIN estándar delegando a extract_vin_o_chasis."""
        return cls.extract_vin_o_chasis(lines, full_text)

    @classmethod
    def extract_chasis(cls, lines: List[str], full_text: str) -> Optional[str]:
        """Extrae el Chasis delegando a extract_vin_o_chasis."""
        return cls.extract_vin_o_chasis(lines, full_text)

    # ── NÚMERO DE MOTOR ──────────────────────────────────────────────────────

    @classmethod
    def _is_similar_to_vin(cls, cand: str, vin_norm: Optional[str]) -> bool:
        """
        Determina si un candidato corresponde al VIN o Chasis (incluso con errores de OCR).
        En Colombia y bajo el estándar ISO 3779, el VIN/Chasis tiene exactamente 17 caracteres.
        Un número de motor NUNCA tiene 17 caracteres.
        """
        if not cand:
            return False
        c_norm = re.sub(r'[^A-Z0-9]', '', cand.upper())
        if not c_norm:
            return False
        # Si tiene 17 caracteres alfanuméricos, es definitivamente un VIN/Chasis/Serie
        if len(c_norm) == 17:
            return True
        if not vin_norm:
            return False
        v_norm = re.sub(r'[^A-Z0-9]', '', vin_norm.upper())
        if not v_norm:
            return False
        if c_norm == v_norm:
            return True
        # Comparación normalizando confusiones típicas de OCR: O<->0, I<->1, L<->1, Z<->2, S<->5, B<->8
        ocr_map = str.maketrans('OILZSB', '011258')
        if c_norm.translate(ocr_map) == v_norm.translate(ocr_map):
            return True
        # Si tienen longitud similar y difieren por 1 o 2 caracteres
        if abs(len(c_norm) - len(v_norm)) <= 1:
            min_l = min(len(c_norm), len(v_norm))
            diffs = sum(1 for a, b in zip(c_norm[:min_l], v_norm[:min_l]) if a != b)
            if diffs <= 2:
                return True
        return False

    @classmethod
    def _is_valid_motor_candidate(cls, cand: str, vin_norm: Optional[str] = None) -> bool:
        """
        Valida rigurosamente si un token puede ser un número de motor.
        - Longitud entre 5 y 16 caracteres (un VIN estándar tiene 17).
        - Alfanumérico con guión opcional (ej: 'EJA1-177381', 'G3V8E0020512', 'KC01AERHM50637').
        - Debe tener letras Y dígitos (nunca solo números o solo letras).
        - No puede ser igual o similar al VIN o Chasis.
        - No puede ser una placa (6 chars colombiana).
        - No puede ser una etiqueta ni prefijo de registro.
        """
        if not cand:
            return False
        c_clean = cand.strip().upper()
        c_clean = re.sub(r'^(?:REG|N[°º]|NRO|NO|MOTOR)[:\s\.\-]*', '', c_clean, flags=re.IGNORECASE).strip()
        c_norm = c_clean.replace('-', '').replace(' ', '')
        if len(c_norm) < 5 or len(c_norm) > 16:
            return False
        if cls._is_similar_to_vin(c_norm, vin_norm):
            return False
        has_letters = bool(re.search(r'[A-Z]', c_norm))
        has_digits = bool(re.search(r'[0-9]', c_norm))
        if not (has_letters and has_digits):
            return False
        if not re.match(r'^[A-Z0-9\-]+$', c_clean):
            return False
        if len(c_norm) == 6:
            if REGEX_PLACA_CARRO.match(c_norm) or REGEX_PLACA_MOTO.match(c_norm):
                return False
        if cls._is_label(c_clean):
            return False
        return True

    @classmethod
    def _find_motor_in_tokens(cls, toks: List[str], vin_norm: Optional[str]) -> Optional[str]:
        """
        Busca un número de motor válido en una lista de tokens.
        Prueba tokens individuales y combinaciones (ej: 'EJA1' + '177381' -> 'EJA1-177381').
        """
        if not toks:
            return None
        # 1. Tokens individuales
        for tok in toks:
            tc = re.sub(r'[^A-Z0-9\-]', '', tok.upper())
            if cls._is_valid_motor_candidate(tc, vin_norm):
                return tc
        # 2. Si el OCR partió el número en dos tokens contiguos (código + dígitos)
        if len(toks) >= 2:
            t0 = re.sub(r'[^A-Z0-9\-]', '', toks[0].upper())
            t1 = re.sub(r'[^A-Z0-9\-]', '', toks[1].upper())
            if '-' not in t0 and '-' not in t1 and t1.isdigit() and any(c.isalpha() for c in t0):
                joined_h = f"{t0}-{t1}"
                if cls._is_valid_motor_candidate(joined_h, vin_norm):
                    return joined_h
            joined = t0 + t1
            if cls._is_valid_motor_candidate(joined, vin_norm):
                return joined
        return None

    @classmethod
    def extract_numero_motor(
        cls, lines: List[str], full_text: str, vin_or_chasis: Optional[str]
    ) -> Optional[str]:
        """
        Extrae el número de motor (5 a 16 caracteres alfanuméricos).
        Debe ser diferente al VIN/Chasis.
        Soporta casos con etiqueta explícita o por proximidad al VIN/Chasis.
        """
        vin_norm = re.sub(r'[\s\-]', '', vin_or_chasis.upper()) if vin_or_chasis else None

        # 1. Búsqueda contextual: líneas con etiquetas de MOTOR (cualquier espaciado)
        for i, line in enumerate(lines):
            line_u = line.upper()
            if not re.search(r'(?:N[ÚU]MERO\s*D?E?\s*MOTOR|N[°º]\.?\s*MOTOR|No\.?\s*MOTOR|NRO\.?\s*MOTOR|MOTOR\s*NO|MOTOR\b)', line_u):
                continue
            if "SUZUKI MOTOR" in line_u or "MOTOR DE COLOMBIA" in line_u:
                continue

            # A. Valor en la misma línea después de la etiqueta
            after = re.sub(
                r'.*?(?:N[ÚU]MERO\s*D?E?\s*MOTOR|N[°º]\.?\s*MOTOR|No\.?\s*MOTOR|NRO\.?\s*MOTOR|MOTOR\s*NO|MOTOR)[\:\s\.\-]*',
                '', line, flags=re.IGNORECASE
            ).strip()
            after = re.sub(r'^(?:REG|N[°º]|NRO|NO)\.?\s*', '', after, flags=re.IGNORECASE).strip()
            if after:
                cand = cls._find_motor_in_tokens(after.split(), vin_norm)
                if cand:
                    return cand

            # B. Explorar las siguientes líneas (hasta 6) buscando candidatos válidos
            for offset in range(1, 7):
                if i + offset < len(lines):
                    next_l = lines[i + offset].strip()
                    if cls._is_label(next_l):
                        continue
                    cand = cls._find_motor_in_tokens(next_l.split(), vin_norm)
                    if cand:
                        return cand

        # 2. Búsqueda por etiquetas usando _find_value_by_labels como respaldo
        raw_motor = cls._find_value_by_labels(lines, FIELD_LABELS["numero_motor"], search_next=4)
        if raw_motor:
            clean_m = re.sub(r'^(?:REG|No\.?|N[°º]|NRO)[\s\-:]*', '', raw_motor, flags=re.IGNORECASE).strip()
            cand = cls._find_motor_in_tokens(clean_m.split(), vin_norm)
            if cand:
                return cand

        # 3. Búsqueda por proximidad al VIN / Chasis
        # En la tarjeta de propiedad colombiana, el número de motor está en la misma sección técnica,
        # adyacente o en la misma cuadrícula que el número de chasis o VIN.
        if vin_norm:
            vin_indices = []
            for i, line in enumerate(lines):
                line_norm = re.sub(r'[^A-Z0-9]', '', line.upper())
                if vin_norm in line_norm or (len(line_norm) == 17 and cls._is_similar_to_vin(line_norm, vin_norm)):
                    vin_indices.append(i)

            for v_idx in vin_indices:
                for offset in [-1, 1, -2, 2, -3, 3, -4, 4, -5, 5]:
                    cand_idx = v_idx + offset
                    if 0 <= cand_idx < len(lines):
                        cand = cls._find_motor_in_tokens(lines[cand_idx].strip().split(), vin_norm)
                        if cand:
                            return cand

        # 4. Regex en full_text
        m_motor = re.search(
            r'(?:N[ÚU]MERO\s*D?E?\s*MOTOR|MOTOR)[\s:\.\-]*([A-Z0-9\-]{5,16})',
            full_text,
            flags=re.IGNORECASE
        )
        if m_motor:
            cand = m_motor.group(1).strip().upper()
            if cls._is_valid_motor_candidate(cand, vin_norm):
                return cand

        # 5. Escaneo en bloque de identificación vehicular (entre especificaciones y propietario)
        idx_specs = 0
        idx_prop = len(lines)
        for i, line in enumerate(lines):
            line_u = line.upper()
            if any(k in line_u for k in ["CLASE", "COMBUSTIBLE", "CARROCERIA", "CAPACIDAD"]):
                idx_specs = max(idx_specs, i)
            if any(k in line_u for k in ["PROPIETARIO", "IDENTIFICACION", "C.C"]):
                idx_prop = min(idx_prop, i)

        if idx_specs < idx_prop:
            for line in lines[idx_specs:idx_prop]:
                cand = cls._find_motor_in_tokens(line.split(), vin_norm)
                if cand:
                    return cand

        return None

    # ── CÉDULA ───────────────────────────────────────────────────────────────

    @classmethod
    def extract_cedula_propietario(cls, lines: List[str]) -> Optional[str]:
        """Extrae la cédula de ciudadanía del propietario."""
        raw = cls._find_value_by_labels(lines, FIELD_LABELS["cedula_propietario"], search_next=3)
        if raw:
            digits = re.sub(r'\D', '', raw)
            if 6 <= len(digits) <= 11:
                return digits

        for line in lines:
            m = re.search(r'C\.?C\.?\s*(\d{6,11})', line.upper())
            if m:
                return m.group(1)
        return None

    # ── PROPIETARIO ──────────────────────────────────────────────────────────

    COMMON_SURNAMES = [
        'CEBALLOS', 'AGUIRRE', 'RODRIGUEZ', 'GOMEZ', 'GONZALEZ', 'MARTINEZ', 'GARCIA', 'PEREZ',
        'LOPEZ', 'SANCHEZ', 'RAMIREZ', 'TORRES', 'DIAZ', 'CASTRO', 'VARGAS', 'ROJAS', 'HERRERA',
        'MORALES', 'MORENO', 'GUTIERREZ', 'JIMENEZ', 'MENDOZA', 'SILVA', 'ORTIZ', 'DUQUE', 'MEJIA',
        'OSPINA', 'VALENCIA', 'BOTERO', 'ZAPATA', 'CARDONA', 'MONTOYA', 'BEDOYA', 'RESTREPO',
        'POSADA', 'JARAMILLO', 'OCHOA', 'ARANGO', 'HENAO', 'CASTAÑO', 'TANGARIFE', 'QUINTERO',
        'RIVERA', 'ALVAREZ', 'LONDOÑO', 'GAVIRIA', 'ESCOBAR', 'ZULUAGA', 'MARIN', 'OCAMPO',
        'OSORIO', 'VELASQUEZ', 'RENDON', 'ARIAS', 'TABARES', 'TAPIAS', 'SOTO', 'CARDENAS',
        'PARRA', 'SALAZAR', 'RAMOS', 'CARVAJAL', 'SUAREZ', 'PINZON', 'TRIANA', 'FORERO', 'VEGA',
        'GUZMAN', 'MUNOZ', 'MUÑOZ', 'SALGADO', 'BERNAL', 'CORREA', 'CABRERA', 'PACHECO', 'CONTRERAS',
        'CACERES', 'SALINAS', 'MORA', 'RUIZ', 'ACOSTA', 'PARDO', 'FLOREZ', 'HERNANDEZ', 'CAMACHO',
        'BELTRAN', 'VILLANUEVA', 'ARBOLEDA', 'BUITRAGO', 'MONTES', 'CALDERON', 'CHAVEZ', 'CRUZ',
        'GUERRERO', 'MERCADO', 'MEDINA', 'RIOS'
    ]

    @classmethod
    def _split_joined_words(cls, text: str) -> str:
        """Separa apellidos o nombres que el OCR haya juntado por kerning estrecho (ej. DIAZTORO -> DIAZ TORO)."""
        words = text.split()
        result = []
        for w in words:
            found_split = False
            for s in cls.COMMON_SURNAMES:
                if w.upper().startswith(s) and len(w) > len(s):
                    rest = w[len(s):]
                    if len(rest) >= 3:
                        result.append(s)
                        result.append(rest)
                        found_split = True
                        break
            if not found_split:
                result.append(w)
        return " ".join(result)

    @classmethod
    def _clean_and_validate_nombre_propietario(cls, raw: str) -> Optional[str]:
        """
        Limpia y valida un candidato a nombre del propietario.
        Separa palabras unidas por kerning estrecho (ej. DIAZTORO -> DIAZ TORO).
        Garantiza que no sea una etiqueta ni datos técnicos del vehículo.
        """
        if not raw or is_asterisks(raw):
            return None

        # Quitar referencias de C.C. o Identificación que vengan en la misma línea
        c = re.sub(r'C\.?C\.?.*$', '', raw, flags=re.IGNORECASE).strip()
        c = re.sub(r'IDENTIFICACI[OÓ]N.*$', '', c, flags=re.IGNORECASE).strip()
        c = re.sub(
            r'^(?:PROPIETARIO|TITULAR|APELLIDOS?\s*Y\s*NOMBRES?|NOMBRE\s*PROPIETARIO|DATOS\s*DEL\s*PROPIETARIO)[:\s\.\-]*',
            '', c, flags=re.IGNORECASE
        ).strip()
        c = re.sub(r'\d+', ' ', c).strip()
        c = re.sub(r'[^A-ZÁÉÍÓÚÑ\s]', ' ', c.upper()).strip()
        c = re.sub(r'\s+', ' ', c).strip()

        if not c or len(c) < 5 or len(c) > 60:
            return None

        # Separar palabras unidas por kerning (ej. DIAZTORO -> DIAZ TORO)
        c_split = cls._split_joined_words(c)
        words = c_split.split()

        # Debe tener entre 2 y 6 palabras (ej: 'DIAZ TORO SERGIO' o 'JUAN PEREZ')
        if len(words) < 2 or len(words) > 6:
            return None

        # Ninguna palabra debe ser de 1 sola letra
        if any(len(w) < 2 for w in words):
            return None

        NON_NAME_WORDS = {
            "COLOMBIA", "MINISTERIO", "TRANSPORTE", "REPUBLICA", "REPÚBLICA",
            "LICENCIA", "TRANSITO", "TRÁNSITO", "PARTICULAR", "PUBLICO", "PÚBLICO",
            "MOTOCICLETA", "AUTOMOVIL", "AUTOMÓVIL", "CAMIONETA", "GASOLINA",
            "DIESEL", "DIÉSEL", "GAS", "ELECTRICO", "ELÉCTRICO", "BLINDAJE",
            "POTENCIA", "PUERTAS", "CHASIS", "SERIE", "MOTOR", "VIN", "PLACA",
            "MARCA", "LINEA", "LÍNEA", "MODELO", "CILINDRADA", "CILINDRAJE",
            "COLOR", "SERVICIO", "CLASE", "CARROCERIA", "CARROCERÍA", "CAPACIDAD",
            "PASAJEROS", "ORGANISMO", "SECRETARIA", "SECRETARÍA", "MOVILIDAD",
            "ALCALDIA", "ALCALDÍA", "IMPORTACION", "IMPORTACIÓN", "MATRICULA", "MATRÍCULA",
            "REG", "NRO", "NUMERO", "NÚMERO", "IDENTIFICACION", "IDENTIFICACIÓN",
            "PROPIETARIO", "TITULAR", "APELLIDOS", "NOMBRES", "APELLIDO", "NOMBRE",
            "FIRMA", "SIN", "CARROCERIA"
        }

        if any(w in NON_NAME_WORDS for w in words):
            return None

        if cls._is_label(c_split):
            return None

        return c_split

    @classmethod
    def extract_propietario_y_cedula(
        cls, lines: List[str], full_text: str
    ) -> Tuple[Optional[str], Optional[str]]:
        """
        Extrae nombre completo del titular y su cédula.
        Ejemplo: DIAZ TORO SERGIO, MOLINA ESCOBAR JUAN SEBASTIAN
        """
        cedula = cls.extract_cedula_propietario(lines)
        propietario = None

        # 1. Búsqueda por etiquetas explícitas de propietario/apellidos y nombres
        raw_prop = cls._find_value_by_labels(lines, FIELD_LABELS["propietario_nombres"], search_next=4)
        if raw_prop:
            cand = cls._clean_and_validate_nombre_propietario(raw_prop)
            if cand:
                propietario = cand

        # 2. Búsqueda en líneas que contengan palabras clave de propietario/apellidos
        if not propietario:
            for i, line in enumerate(lines):
                line_u = line.upper()
                if any(lbl in line_u for lbl in ["APELLIDO", "PROPIETARIO", "TITULAR", "NOMBRES"]):
                    after = re.sub(
                        r'.*?(?:APELLIDOS?\s*Y\s*NOMBRES?|PROPIETARIO|TITULAR)[:\s\.\-]*',
                        '', line, flags=re.IGNORECASE
                    ).strip()
                    cand = cls._clean_and_validate_nombre_propietario(after)
                    if cand:
                        propietario = cand
                        break
                    for offset in range(1, 5):
                        if i + offset < len(lines):
                            cand = cls._clean_and_validate_nombre_propietario(lines[i + offset])
                            if cand:
                                propietario = cand
                                break
                    if propietario:
                        break

        # 3. Búsqueda por proximidad a la CÉDULA o IDENTIFICACIÓN
        # En la tarjeta colombiana, el nombre del titular siempre está adyacente a la cédula
        if not propietario:
            ref_indices = []
            for i, line in enumerate(lines):
                line_u = line.upper()
                if "IDENTIFICAC" in line_u or "C.C" in line_u or (cedula and cedula in line):
                    ref_indices.append(i)

            for idx in ref_indices:
                # Revisar líneas adyacentes: primero la anterior (-1), luego la posterior (+1), luego (-2, +2)
                for offset in [-1, 1, -2, 2]:
                    target_idx = idx + offset
                    if 0 <= target_idx < len(lines):
                        cand = cls._clean_and_validate_nombre_propietario(lines[target_idx])
                        if cand:
                            propietario = cand
                            break
                if propietario:
                    break

        # 4. Fallback en las últimas líneas del frente (donde se ubica el titular)
        if not propietario:
            for line in reversed(lines[-10:]):
                cand = cls._clean_and_validate_nombre_propietario(line)
                if cand:
                    propietario = cand
                    break

        return propietario, cedula

    # ── MARCA / LÍNEA / MODELO ───────────────────────────────────────────────

    @classmethod
    def _is_valid_linea_candidate(
        cls,
        cand: str,
        placa: Optional[str] = None,
        marca: Optional[str] = None,
        modelo: Optional[int] = None,
    ) -> bool:
        """
        Valida que un texto sea una línea comercial de vehículo válida (ej: 'GIXXER 250', 'FZN150-A(FZ15A)').
        Descarta placas, marcas, años de modelo, etiquetas del formulario y texto de captura.
        """
        if not cand:
            return False
        cand_clean = cand.strip()
        if len(cand_clean) < 2 or len(cand_clean) > 35:
            return False
        cand_u = cand_clean.upper()

        # Normalización sin acentos/diéresis para filtros rigurosos
        nfkd = unicodedata.normalize('NFKD', cand_u)
        cand_letters = re.sub(r'[^A-Z]', '', nfkd)
        cand_alnum = re.sub(r'[^A-Z0-9]', '', cand_u)

        # 1. Encabezados de documento y texto de UI / captura
        HEADER_KEYWORDS = [
            "REPUBLICA", "COLOMBIA", "MINISTERIO", "TRANSPORTE", "LICENCIA",
            "TRANSITO", "LIBERTAD", "ORDEN", "AMOR", "RESPONDER", "PEEOR", "PREBS",
            "MINUTO", "MINUTOS", "HACE"
        ]
        if any(h in cand_letters for h in HEADER_KEYWORDS):
            return False

        # 2. No puede ser la placa ni contener la placa conocida
        if placa and re.sub(r'[^A-Z0-9]', '', placa.upper()) in cand_alnum:
            return False
        # Solo verificar si es placa si contiene al menos un dígito real (evita falsos positivos con GETZ GL, TUCSON, AVEO GT)
        if len(cand_alnum) == 6 and re.search(r'\d', cand_alnum) and (
            REGEX_PLACA_CARRO.match(cand_alnum)
            or REGEX_PLACA_MOTO.match(cand_alnum)
            or REGEX_PLACA_CARRO.match(fix_placa_ocr(cand_alnum))
            or REGEX_PLACA_MOTO.match(fix_placa_ocr(cand_alnum))
        ):
            return False

        # 3. No puede ser la marca ni estar en el catálogo de marcas populares
        if marca and (cand_u == marca.upper() or cand_u in marca.upper().split()):
            return False
        if cand_u in MARCAS_POPULARES:
            return False

        # 4. No puede ser el año del modelo
        if modelo and (cand_u == str(modelo) or str(modelo) in cand_u):
            return False
        if re.match(r'^(?:19[6-9]\d|20[0-3]\d)$', cand_u):
            return False

        # 5. No puede ser número técnico corto (cilindraje ej '149', '249') ni número largo (licencia)
        if re.match(r'^\d{2,15}$', cand_u):
            return False

        # 6. No puede ser hora (screenshots: 8:07)
        if re.match(r'^\d{1,2}:\d{2}$', cand_u):
            return False

        # 7. No puede ser una etiqueta ni typo común de etiqueta
        LINEA_INVALID_WORDS = {
            "PLACA", "PLCA", "MARCA", "LINEA", "LINE", "LÍNEA", "INEA", "INE", "UINEA",
            "MODELO", "MOOELO", "MODLO", "CILINDRADA", "CILINDRAJE", "CC", "COLOR",
            "SERVICIO", "SERVICID", "PARTICULAR", "CLASE", "CLASEDEVEHICULO",
            "CLASEDEVEHÍCULO", "TIPOCARROCERIA", "CARROCERIA", "COMBUSTIBLE",
            "CAPACIDAD", "MOTOCICLETA", "GASOLINA", "FRENTE", "REVERSO",
            "VEHICULO", "VEHÍCULO", "SINCARROCERIA", "IDENTIFICACION", "IDENTIFICACIÓN",
            "BLOQ", "MAYUS", "BLOQMAYUS", "CTRL", "ALT", "FN", "LAPTOP", "HP",
        }
        if cand_letters in LINEA_INVALID_WORDS:
            return False
        if cls._is_label(cand_clean):
            return False

        return True

    @classmethod
    def extract_marca_linea_modelo(
        cls, lines: List[str], full_text: str, placa: Optional[str]
    ) -> Tuple[Optional[str], Optional[str], Optional[int]]:
        """
        Extrae Marca, Línea y Modelo con máxima precisión.
        Prioriza el catálogo de marcas para nunca confundir una etiqueta como 'LINEA' con la marca.
        """
        marca: Optional[str] = None
        linea: Optional[str] = None
        modelo: Optional[int] = None

        # 1. Modelo (Año)
        raw_modelo = cls._find_value_by_labels(lines, FIELD_LABELS["modelo"], search_next=3)
        if raw_modelo:
            m_lbl = re.search(r'\b(19[6-9]\d|20[0-3]\d)\b', raw_modelo)
            if m_lbl:
                modelo = int(m_lbl.group(1))

        if not modelo:
            for line in lines[:18]:
                line_no_dates = re.sub(r'\d{2}/\d{2}/\d{4}', ' ', line)
                m_y = re.search(r'\b(19[7-9]\d|20[0-3]\d)\b', line_no_dates)
                if m_y:
                    modelo = int(m_y.group(1))
                    break

        if not modelo:
            m_fy = re.search(r'\b(19[7-9]\d|20[0-3]\d)\b', full_text)
            if m_fy:
                modelo = int(m_fy.group(1))

        # 2. Marca — Búsqueda prioritaria por catálogo de marcas colombianas
        for m_cand in MARCAS_POPULARES:
            pattern = rf'\b{re.escape(m_cand)}\b'
            for line in lines[:18]:
                if re.search(pattern, line.upper()):
                    marca = m_cand
                    break
            if marca:
                break

        if not marca:
            for m_cand in MARCAS_POPULARES:
                pattern = rf'\b{re.escape(m_cand)}\b'
                if re.search(pattern, full_text, flags=re.IGNORECASE):
                    marca = m_cand
                    break

        # Si aún no se detectó por catálogo, buscar por etiqueta MARCA pero filtrando etiquetas
        if not marca:
            raw_marca = cls._find_value_by_labels(lines, FIELD_LABELS["marca"], search_next=3)
            if raw_marca and not cls._is_label(raw_marca):
                clean_m = re.sub(r'[^A-ZÁÉÍÓÚÑA-Za-záéíóúñ\s\-]', '', raw_marca).strip()
                clean_m = re.sub(r'\s+', ' ', clean_m).strip()
                if 2 <= len(clean_m) <= 30 and not cls._is_label(clean_m):
                    marca = clean_m.upper()

        # 3. Línea del vehículo con validación estricta y multi-estrategia
        # Paso 3a: Búsqueda inline en líneas con etiqueta de línea (ej: 'LINEA: GIXXER 250')
        for line in lines[:18]:
            line_u = line.upper()
            if any(lbl in line_u for lbl in ["LINEA", "LÍNEA", "INEA", "UINEA", "REFERENCIA"]):
                after = re.sub(
                    r'^.*?(?:LINEA|LÍNEA|INEA|UINEA|REFERENCIA)[:\s\.\-]*',
                    '', line, flags=re.IGNORECASE
                ).strip()
                if marca:
                    after = re.sub(rf'\b{re.escape(marca)}\b', '', after, flags=re.IGNORECASE).strip()
                if modelo:
                    after = after.replace(str(modelo), '').strip()
                after = re.sub(r'[:=\.]+', ' ', after).strip(" :.-=")
                after = re.sub(r'\s+', ' ', after).strip()
                if cls._is_valid_linea_candidate(after, placa, marca, modelo):
                    linea = after.upper()
                    break

        # Paso 3b: Búsqueda en líneas siguientes a la etiqueta de línea
        if not linea:
            for i, line in enumerate(lines[:15]):
                line_u = line.upper()
                if any(lbl in line_u for lbl in ["LINEA", "LÍNEA", "INEA", "UINEA", "REFERENCIA"]):
                    for offset in range(1, 6):
                        if i + offset < len(lines):
                            cand = lines[i + offset].strip()
                            clean_cand = cand
                            if marca:
                                clean_cand = re.sub(rf'\b{re.escape(marca)}\b', '', clean_cand, flags=re.IGNORECASE).strip()
                            if modelo:
                                clean_cand = clean_cand.replace(str(modelo), '').strip()
                            clean_cand = re.sub(r'[:=\.]+', ' ', clean_cand).strip(" :.-=")
                            clean_cand = re.sub(r'\s+', ' ', clean_cand).strip()
                            if cls._is_valid_linea_candidate(clean_cand, placa, marca, modelo):
                                linea = clean_cand.upper()
                                break
                    if linea:
                        break

        # Paso 3c: Búsqueda adyacente a la Marca o Placa en el bloque de encabezado (líneas 0 a 18)
        if not linea:
            for i, line in enumerate(lines[:18]):
                line_u = line.upper()
                is_ref_line = (marca and marca.upper() in line_u) or (placa and placa.upper() in line_u)
                if is_ref_line:
                    # Revisar en la misma línea residuo
                    rem = line_u
                    if marca:
                        rem = re.sub(rf'\b{re.escape(marca.upper())}\b', ' ', rem)
                    if placa:
                        rem = rem.replace(placa.upper(), ' ')
                    if modelo:
                        rem = rem.replace(str(modelo), ' ')
                    for lbl in ["MARCA", "LINEA", "LÍNEA", "INEA", "UINEA", "MODELO", "PLACA", "CILINDRADA", "CC"]:
                        rem = re.sub(rf'\b{re.escape(lbl)}\b', ' ', rem)
                    rem = re.sub(r'[:=\.]+', ' ', rem).strip(" :.-=")
                    rem = re.sub(r'\s+', ' ', rem).strip()
                    if cls._is_valid_linea_candidate(rem, placa, marca, modelo):
                        linea = rem
                        break

                    # Revisar líneas adyacentes (+1, -1, +2, -2)
                    for offset in [1, -1, 2, -2]:
                        target_idx = i + offset
                        if 0 <= target_idx < min(len(lines), 18):
                            cand = lines[target_idx].strip()
                            clean_cand = cand
                            if marca:
                                clean_cand = re.sub(rf'\b{re.escape(marca)}\b', '', clean_cand, flags=re.IGNORECASE).strip()
                            if modelo:
                                clean_cand = clean_cand.replace(str(modelo), '').strip()
                            clean_cand = re.sub(r'[:=\.]+', ' ', clean_cand).strip(" :.-=")
                            clean_cand = re.sub(r'\s+', ' ', clean_cand).strip()
                            if cls._is_valid_linea_candidate(clean_cand, placa, marca, modelo):
                                linea = clean_cand.upper()
                                break
                    if linea:
                        break

        # Paso 3d: Escaneo de candidatos en el bloque superior (entre encabezado y datos técnicos)
        if not linea:
            idx_start = 0
            for i, line in enumerate(lines[:20]):
                line_u = unicodedata.normalize('NFKD', line.upper())
                if any(h in line_u for h in ["REPUBLICA", "MINISTERIO", "LICENCIA", "PLACA", "MARCA", "LINEA"]):
                    idx_start = i
                    break
            idx_specs = len(lines)
            for i, line in enumerate(lines[:25]):
                if any(k in line.upper() for k in ["CILINDRADA", "CILINDRAJE", "COLOR", "SERVICIO", "SERVICID"]):
                    idx_specs = i
                    break
            for line in lines[idx_start:idx_specs]:
                cand = line.strip()
                if cls._is_valid_linea_candidate(cand, placa, marca, modelo):
                    linea = cand.upper()
                    break

        # Balancear paréntesis si quedaron abiertos o huérfanos por OCR (ej: FZN150-A(FZ15A -> FZN150-A(FZ15A))
        if linea:
            if linea.count('(') > linea.count(')'):
                linea += ')'
            elif linea.count(')') > linea.count('('):
                linea = linea.replace(')', '')
            # Normalizar separaciones comunes de OCR por kerning (ej: GET Z -> GETZ)
            linea = re.sub(r'\bGET\s+Z\b', 'GETZ', linea, flags=re.IGNORECASE)

        return marca, linea, modelo

    # ── COLOR ────────────────────────────────────────────────────────────────

    @classmethod
    def _clean_and_unmerge_color(cls, raw: str) -> Optional[str]:
        """
        Limpia un candidato a color y desune palabras pegadas por kerning (ej. GRISADAMANTIO -> GRIS ADAMANTIO).
        Descarta números o valores que no correspondan a un color.
        """
        if not raw or is_asterisks(raw):
            return None
        c = raw.strip().upper()
        # Descartar si son puros dígitos, puntuación o símbolos (ej: '1.', '1.389', '2018')
        if re.match(r'^[\d\.\,\-\s:#*]+$', c):
            return None
        letters = re.sub(r'[^A-ZÁÉÍÓÚÑ]', '', c)
        if len(letters) < 3:
            return None
        if cls._is_label(c):
            return None
        for sw in COLOR_STOP_WORDS:
            c = re.sub(rf'\b{re.escape(sw)}\b', '', c).strip()
        for serv in SERVICIOS_COLOMBIA:
            c = re.sub(rf'\b{re.escape(serv)}\b', '', c).strip()
        for comb in COMBUSTIBLES_COLOMBIA:
            c = re.sub(rf'\b{re.escape(comb)}\b', '', c).strip()
        for cla in CLASES_COLOMBIA:
            c = re.sub(rf'\b{re.escape(cla)}\b', '', c).strip()
        c = re.sub(r'[\d\.\,\-]+', ' ', c).strip()
        c = re.sub(r'\s+', ' ', c).strip()
        if not c or len(c) < 3:
            return None

        # Desunir colores compuestos unidos por kerning (ej: GRISADAMANTIO -> GRIS ADAMANTIO)
        base_colors = [
            "AZUL", "BLANCO", "NEGRO", "GRIS", "PLATEADO", "PLATA",
            "ROJO", "VERDE", "AMARILLO", "NARANJA", "MARRON", "CAFE",
            "BEIGE", "DORADO", "VINO", "VINOTINTO", "MORADO", "VIOLETA",
            "ROSADO", "ROSA", "CELESTE", "TURQUESA"
        ]
        for bc in sorted(base_colors, key=len, reverse=True):
            if c.startswith(bc):
                rem = c[len(bc):].strip()
                if len(rem) >= 3:
                    c = f"{bc} {rem}"
                elif len(rem) == 0:
                    c = bc
                break

        return c if len(c) >= 3 and not cls._is_label(c) else None

    @classmethod
    def extract_color(cls, lines: List[str], full_text: str, servicio: Optional[str], cilindraje: Optional[str]) -> Optional[str]:
        """
        Extrae el color (soporta colores compuestos como GRIS ADAMANTIO o AZUL MATE).
        """
        # 1. Búsqueda por proximidad a la etiqueta COLOR (misma línea y siguientes)
        for i, line in enumerate(lines[:25]):
            if "COLOR" in line.upper():
                m_color = re.search(r'COLOR\s*[:=\-]?\s*(.+)', line, flags=re.IGNORECASE)
                if m_color:
                    c = cls._clean_and_unmerge_color(m_color.group(1))
                    if c:
                        return c
                for off in range(1, 6):
                    if i + off < len(lines):
                        cand = lines[i + off]
                        c = cls._clean_and_unmerge_color(cand)
                        if c:
                            return c

        # 2. Respaldo por _find_value_by_labels
        raw_color = cls._find_value_by_labels(lines, FIELD_LABELS["color"], search_next=4)
        if raw_color:
            c = cls._clean_and_unmerge_color(raw_color)
            if c:
                return c

        # 3. Fallback COLORES_BASE en full_text
        found_colors = []
        checked_text = full_text.upper()
        for col_cand in COLORES_BASE:
            if re.search(rf'\b{re.escape(col_cand)}\b', checked_text, flags=re.IGNORECASE):
                found_colors.append(col_cand)
                checked_text = checked_text.replace(col_cand, '', 1)
        if found_colors:
            return ' '.join(found_colors[:2])

        return None

    # ── CILINDRAJE / SERVICIO ────────────────────────────────────────────────

    @classmethod
    def extract_cilindrada_y_servicio(
        cls, lines: List[str], full_text: str
    ) -> Tuple[Optional[str], Optional[str]]:
        """Extrae Cilindrada (soporta enteros y formato con punto miles, ej: 1.389) y Servicio."""
        cilindraje: Optional[str] = None
        servicio: Optional[str] = None

        for serv in SERVICIOS_COLOMBIA:
            if re.search(rf'\b{re.escape(serv)}\b', full_text, flags=re.IGNORECASE):
                servicio = serv
                break

        if not servicio:
            raw_s = cls._find_value_by_labels(lines, FIELD_LABELS["servicio"], search_next=4)
            if raw_s:
                for serv in SERVICIOS_COLOMBIA:
                    if serv.upper() in raw_s.upper():
                        servicio = serv
                        break
                if not servicio and 1 <= len(raw_s) <= 20 and not cls._is_label(raw_s):
                    servicio = raw_s.upper()

        # 1. Búsqueda por _find_value_by_labels
        raw_cc = cls._find_value_by_labels(lines, FIELD_LABELS["cilindraje"], search_next=4)
        if raw_cc:
            m = re.search(r'\b(\d{1,2}[\.,]\d{3}|\d{2,4})\b', raw_cc)
            if m:
                cilindraje = m.group(1)

        # 2. Búsqueda contextual cerca de CILINDRADA / CILINDRAJE (misma línea y siguientes 5)
        if not cilindraje:
            for i, line in enumerate(lines[:25]):
                if any(k in line.upper() for k in ["CILINDRADA", "CILINDRAJE"]):
                    after = re.sub(r'^.*?(?:CILINDRADA(?:\s*CC)?|CILINDRAJE(?:\s*CC)?)[:\s\.\-]*', '', line, flags=re.IGNORECASE).strip()
                    m_af = re.search(r'\b(\d{1,2}[\.,]\d{3}|\d{2,4})\b', after)
                    if m_af:
                        cilindraje = m_af.group(1)
                        break
                    for off in range(1, 6):
                        if i + off < len(lines):
                            cand = lines[i + off].strip()
                            if cls._is_label(cand) or is_asterisks(cand):
                                continue
                            m_nxt = re.search(r'^\s*(\d{1,2}[\.,]\d{3}|\d{2,4})\s*$', cand)
                            if m_nxt:
                                cilindraje = m_nxt.group(1)
                                break
                    if cilindraje:
                        break

        # 3. Fallback adyacente a SERVICIO
        if not cilindraje and servicio:
            for line in lines[:25]:
                if servicio.upper() in line.upper():
                    rem = line.upper().replace(servicio.upper(), ' ')
                    for lbl in ["CILINDRADA CC", "CILINDRADA", "CILINDRAJE", "COLOR", "SERVICIO", "SERVICIC"]:
                        rem = rem.replace(lbl, ' ')
                    m_cc = re.search(r'\b(\d{1,2}[\.,]\d{3}|\d{2,4})\b', rem)
                    if m_cc:
                        cilindraje = m_cc.group(1)
                        break

        return cilindraje, servicio

    # ── CLASE / CARROCERÍA / COMBUSTIBLE / CAPACIDAD ─────────────────────────

    @classmethod
    def extract_clase_carroceria_combustible_capacidad(
        cls, lines: List[str], full_text: str
    ) -> Tuple[Optional[str], Optional[str], Optional[str], Optional[int]]:
        """
        Extrae Clase de Vehículo, Tipo de Carrocería, Combustible y Capacidad.
        """
        clase_vehiculo: Optional[str] = None
        tipo_carroceria: Optional[str] = None
        combustible: Optional[str] = None
        capacidad: Optional[int] = None

        # Clase
        for c in CLASES_COLOMBIA:
            if re.search(rf'\b{re.escape(c)}\b', full_text, flags=re.IGNORECASE):
                clase_vehiculo = c.upper()
                break

        # Combustible
        for comb in COMBUSTIBLES_COLOMBIA:
            if re.search(rf'\b{re.escape(comb)}\b', full_text, flags=re.IGNORECASE):
                combustible = comb.upper()
                break

        # Carrocería
        for carr in CARROCERIAS_COLOMBIA:
            if re.search(rf'\b{re.escape(carr)}\b', full_text, flags=re.IGNORECASE):
                tipo_carroceria = carr.upper()
                break

        # Capacidad - 1. Por etiquetas
        raw_cap = cls._find_value_by_labels(lines, FIELD_LABELS["capacidad_pasajeros"], search_next=4)
        if raw_cap and not is_asterisks(raw_cap):
            m = re.search(r'\b(\d{1,3})\b', raw_cap)
            if m and 1 <= int(m.group(1)) <= 120:
                capacidad = int(m.group(1))

        # Capacidad - 2. Por líneas con CAPACIDAD / PASAJEROS / PSJ (inspeccionando hasta 6 líneas siguientes en cuadrículas)
        if not capacidad:
            for i, line in enumerate(lines):
                line_u = line.upper()
                if any(kw in line_u for kw in ["CAPACIDAD", "PASAJEROS", "PSJ", "KG/PSJ", "CAP."]):
                    m = re.search(r'(?:CAPACIDAD|PASAJEROS|PSJ|CAP\.?)[^\d\n]{0,15}(\d{1,3})', line_u)
                    if m and 1 <= int(m.group(1)) <= 120:
                        capacidad = int(m.group(1))
                        break
                    m_small = re.search(r'\b([1-9]|[1-9]\d)\b', line_u)
                    if m_small and 1 <= int(m_small.group(1)) <= 80:
                        capacidad = int(m_small.group(1))
                        break
                    for off in range(1, 7):
                        if i + off < len(lines):
                            cand = lines[i + off].strip()
                            if is_asterisks(cand) or cls._is_label(cand):
                                continue
                            if any(cand.upper() == cl for cl in CLASES_COLOMBIA):
                                continue
                            if any(cand.upper() == co for co in COMBUSTIBLES_COLOMBIA):
                                continue
                            if any(cand.upper().replace(' ', '') == ca.replace(' ', '') for ca in CARROCERIAS_COLOMBIA):
                                continue
                            m_next = re.search(r'^\s*([1-9]|[1-9]\d)\s*$', cand)
                            if m_next and 1 <= int(m_next.group(1)) <= 80:
                                capacidad = int(m_next.group(1))
                                break
                    if capacidad:
                        break

        # Capacidad - 3. Regex en full_text
        if not capacidad:
            m_ft = re.search(r'\b([1-9]|[1-5]\d)\s*(?:PSJ|PASAJEROS|PERSONAS)\b', full_text.upper())
            if m_ft:
                capacidad = int(m_ft.group(1))

        # Capacidad - 4. Fallback motocicleta
        if not capacidad and clase_vehiculo == "MOTOCICLETA":
            capacidad = 2

        return clase_vehiculo, tipo_carroceria, combustible, capacidad

    # ── LICENCIA DE TRÁNSITO ─────────────────────────────────────────────────

    @classmethod
    def extract_licencia_transito(cls, lines: List[str], full_text: str) -> Optional[str]:
        """Extrae el número de licencia de tránsito (10 a 12 dígitos)."""
        for line in lines[:6]:
            if "LICENCIA" in line.upper() or "TRANSITO" in line.upper():
                m = re.search(r'\b(\d{10,12})\b', line)
                if m:
                    return m.group(1)

        m_all = re.search(r'LICENCIA[^\d]*(\d{10,12})', full_text.upper())
        if m_all:
            return m_all.group(1)

        raw = cls._find_value_by_labels(lines, FIELD_LABELS["licencia_transito"], search_next=3)
        if raw:
            m = re.search(r'\b(\d{10,12})\b', raw)
            if m:
                return m.group(1)
        return None

    # ── REVERSO: ORGANISMO, FECHAS, IMPORTACIÓN, LIMITACIÓN, PUERTAS, POTENCIA ──

    @classmethod
    def extract_organismo_transito(cls, lines: List[str], full_text: str) -> Optional[str]:
        """
        Extrae el organismo de tránsito expedidor.
        GARANTIZA que nunca devolverá la etiqueta 'ORGANISMO DE TRANSITO' o 'ORGANISMODETRANSITO'.
        """
        for i, line in enumerate(lines):
            line_u = line.upper()
            if "ORGANISMO" in line_u or "AUTORIDAD" in line_u:
                cleaned_inline = re.sub(
                    r'^(?:ORGANISMO\s*DE\s*TR[AÁ]NSITO|ORGANISMODETR[AÁ]NSITO|ORGANISMO\s*TRANSITO|AUTORIDAD\s*DE\s*TR[AÁ]NSITO|AUTORIDAD\s*TRANSITO)[\s:\.\-]*',
                    '',
                    line,
                    flags=re.IGNORECASE
                ).strip()

                if cleaned_inline and len(cleaned_inline) >= 3 and not cls._is_label(cleaned_inline):
                    return normalize_value(cleaned_inline)

                for offset in range(1, 5):
                    if i + offset < len(lines):
                        cand = lines[i + offset].strip()
                        if not cand or is_asterisks(cand) or cls._is_label(cand):
                            continue
                        cand_u = cand.upper()
                        if re.search(r'\d{2}/\d{2}/\d{4}', cand_u) or "FECHA" in cand_u or "IMPORT" in cand_u:
                            continue
                        if re.search(r'[A-ZÁÉÍÓÚÑ]{3,}', cand_u):
                            return normalize_value(cand)

        entidad_keywords = [
            "SECRETARIA DE MOVILIDAD", "SECRETARÍA DE MOVILIDAD",
            "SECRETARIA DE TRANSITO", "SECRETARÍA DE TRÁNSITO",
            "STRIA DE MOVILIDAD", "STRIA DE TRANSITO",
            "TRANSITO Y TRANSPORTE", "TRÁNSITO Y TRANSPORTE",
            "INSTITUTO DE TRANSITO", "INSTITUTO DE TRÁNSITO",
            "DIR. TTO. Y TTE", "DIRECCION DE TRANSITO",
            "ALCALDIA DE", "ALCALDÍA DE", "ALCALDIA MUNICIPAL",
            "ALCALDIA", "ALCALDÍA", "INSPECCION DE TRANSITO",
        ]
        for line in lines:
            line_u = line.upper()
            if cls._is_label(line):
                continue
            if any(kw in line_u for kw in entidad_keywords):
                if "FECHA" in line_u or "EXP" in line_u or "MATRICULA" in line_u:
                    continue
                return normalize_value(line)

        municipios_principales = [
            "MEDELLIN", "BOGOTA", "CALI", "BARRANQUILLA", "BUCARAMANGA", "PEREIRA",
            "MANIZALES", "ARMENIA", "CARTAGENA", "SANTA MARTA", "CUCUTA", "IBAGUE",
            "VILLAVICENCIO", "PASTO", "POPAYAN", "NEIVA", "VALLEDUPAR", "MONTERIA",
            "SINCELEJO", "TUNJA", "BELLO", "ITAGUI", "ENVIGADO", "SABANETA", "COPACABANA",
            "RIONEGRO", "GIRARDOTA", "LA ESTRELLA", "CALDAS", "SOACHA", "CHIA", "FACATATIVA",
            "ZIPAQUIRA", "PALMIRA", "YUMBO", "TULUÁ", "CARTAGO", "BUGA", "DOSQUEBRADAS",
            "SOLEDAD", "FLORIDABLANCA", "GIRON", "PIEDECUESTA"
        ]
        for line in lines:
            line_u = line.upper()
            if cls._is_label(line):
                continue
            for mun in municipios_principales:
                if re.search(rf'\b{mun}\b', line_u):
                    if not re.search(r'\d{2}/\d{2}/\d{4}', line_u) and "FECHA" not in line_u:
                        return normalize_value(line)

        return None

    @classmethod
    def extract_fechas_reverso(cls, lines: List[str], full_text: str) -> Tuple[Optional[str], Optional[str]]:
        """
        Extrae fecha de matrícula y fecha de expedición con precisión de día, mes y año.
        Corrige confusiones OCR de dígitos y asegura coherencia cronológica (matrícula <= expedición).
        """
        def parse_date_str(text: str) -> Optional[Tuple[int, int, int, str]]:
            m = re.search(r'([0-9OIol]{1,2})[\/\-\.]([0-9OIol]{1,2})[\/\-\.]([0-9OIol]{2,4})', text)
            if not m:
                return None
            d_raw, m_raw, y_raw = m.groups()
            def clean_num(s: str) -> str:
                return s.replace('O', '0').replace('o', '0').replace('I', '1').replace('l', '1')
            try:
                d_val = int(clean_num(d_raw))
                m_val = int(clean_num(m_raw))
                y_str = clean_num(y_raw)
                if len(y_str) == 2:
                    y_str = '20' + y_str
                y_val = int(y_str)
                if 1 <= d_val <= 31 and 1 <= m_val <= 12 and 1960 <= y_val <= 2035:
                    formatted = f"{d_val:02d}/{m_val:02d}/{y_val:04d}"
                    return (d_val, m_val, y_val, formatted)
            except Exception:
                pass
            return None

        f_mat: Optional[str] = None
        f_exp: Optional[str] = None
        idx_mat: Optional[int] = None
        idx_exp: Optional[int] = None

        # 1. Buscar coincidencia exacta inline en líneas que contengan las etiquetas
        for i, line in enumerate(lines):
            lu = line.upper()
            if any(lbl in lu for lbl in ["MATRICULA", "MATRÍCULA", "MATR."]):
                idx_mat = i
                parsed = parse_date_str(line)
                if parsed:
                    f_mat = parsed[3]

            if any(lbl in lu for lbl in ["EXP. LIC", "EXP LIC", "EXPEDICION", "EXPEDICIÓN"]) and "MATRICULA" not in lu:
                idx_exp = i
                parsed = parse_date_str(line)
                if parsed:
                    f_exp = parsed[3]

        # 2. Recolectar todas las fechas del documento con su posición
        fechas_con_pos = []
        for i, line in enumerate(lines):
            parsed = parse_date_str(line)
            if parsed:
                fechas_con_pos.append((i, parsed))

        # 3. Proximidad direccional a los índices de las etiquetas si no estaban inline
        def dist_cost(item, target_idx):
            line_idx = item[0]
            return (line_idx - target_idx) if line_idx >= target_idx else (target_idx - line_idx + 100)

        if not f_mat and idx_mat is not None and fechas_con_pos:
            candidata = min(fechas_con_pos, key=lambda x: dist_cost(x, idx_mat))
            f_mat = candidata[1][3]

        if not f_exp and idx_exp is not None and fechas_con_pos:
            candidata = min(fechas_con_pos, key=lambda x: dist_cost(x, idx_exp))
            f_exp = candidata[1][3]

        # 4. Si hay dos fechas únicas, asegurar orden cronológico (matrícula <= expedición)
        if fechas_con_pos:
            fechas_unicas = []
            for _, p in fechas_con_pos:
                if p[3] not in [fu[3] for fu in fechas_unicas]:
                    fechas_unicas.append(p)

            if len(fechas_unicas) >= 2:
                fechas_ordenadas = sorted(fechas_unicas, key=lambda x: (x[2], x[1], x[0]))
                if not f_mat:
                    f_mat = fechas_ordenadas[0][3]
                if not f_exp:
                    f_exp = fechas_ordenadas[-1][3]
                # Validar coherencia cronológica
                p_mat = parse_date_str(f_mat) if f_mat else None
                p_exp = parse_date_str(f_exp) if f_exp else None
                if p_mat and p_exp:
                    if (p_mat[2], p_mat[1], p_mat[0]) > (p_exp[2], p_exp[1], p_exp[0]):
                        f_mat, f_exp = f_exp, f_mat
            elif len(fechas_unicas) == 1:
                unica = fechas_unicas[0][3]
                if not f_mat:
                    f_mat = unica
                if not f_exp:
                    f_exp = unica

        return f_mat, f_exp

    @classmethod
    def extract_declaracion_importacion(cls, lines: List[str], full_text: str) -> Optional[str]:
        """Extrae el número de declaración de importación."""
        raw = cls._find_value_by_labels(lines, FIELD_LABELS["declaracion_importacion"], search_next=4)
        if raw and not is_asterisks(raw):
            m = re.search(r'\b(\d{10,18})\b', raw)
            if m:
                return m.group(1)

        m2 = re.search(r'\b(\d{14,16})\b', full_text)
        if m2:
            return m2.group(1)
        return None

    @classmethod
    def extract_limitacion_propiedad(cls, lines: List[str], full_text: str) -> Optional[str]:
        """
        Extrae Limitación a la Propiedad (prendas, embargos o 'NINGUNA').
        NUNCA debe devolver 'A LA LICENCIA' ni etiquetas de restricciones a la licencia.
        Si viene asteriscos (******), retorna None.
        """
        def is_invalid_limitacion(val: str) -> bool:
            if not val or is_asterisks(val) or "*" in val:
                return True
            val_u = val.upper()
            bad_phrases = [
                "A LA LICENCIA", "ALALICENCIA", "LICENCIA", "MOVILIDAD",
                "A LA PROP", "A LA PROPIEDAD", "LIMITACION", "RESTRICCION",
                "CONDICIONES", "ESPECIALES",
            ]
            if any(b in val_u for b in bad_phrases):
                return True
            return cls._is_label(val)

        # 1. Búsqueda por etiquetas específicas de limitación a la propiedad
        raw = cls._find_value_by_labels(lines, FIELD_LABELS["limitacion_propiedad"], search_next=3)
        if raw and not is_invalid_limitacion(raw):
            return normalize_value(raw)

        # 2. Búsqueda contextual
        for i, line in enumerate(lines):
            line_u = line.upper()
            if "PROPIEDAD" in line_u and ("LIMITA" in line_u or "PRENDA" in line_u):
                if "*" in line or is_asterisks(line):
                    return None
                after = re.sub(r'^.*?(?:PROPIEDAD|PROP\.?)[:\s\.\-]*', '', line, flags=re.IGNORECASE).strip()
                if after and not is_invalid_limitacion(after):
                    return normalize_value(after)
                for offset in range(1, 4):
                    if i + offset < len(lines):
                        next_l = lines[i + offset].strip()
                        if "*" in next_l or is_asterisks(next_l):
                            return None
                        if next_l and not is_invalid_limitacion(next_l):
                            return normalize_value(next_l)

        # 3. Frases típicas de estado de limitación en tarjetas colombianas
        for phrase in ["CON PRENDA", "SIN LIMITACION", "NINGUNA", "EMBARGO", "LEASING"]:
            if phrase in full_text.upper():
                return phrase

        return None

    @classmethod
    def extract_puertas(cls, lines: List[str], full_text: str, clase_vehiculo: Optional[str]) -> Optional[int]:
        """
        Extrae el número de puertas del vehículo.
        En motos (MOTOCICLETA) suele ser 0 o asteriscos (None).
        En autos: 2, 3, 4, 5 (prioriza {2, 3, 4, 5} sobre '1' que proviene de I/E).
        """
        if clase_vehiculo == "MOTOCICLETA":
            return 0

        # 1. Búsqueda en líneas con PUERTA
        for i, line in enumerate(lines):
            line_u = line.upper()
            if "PUERTA" in line_u:
                m_inline = re.search(r'PUERTAS?[:\s\.\-]*([0-9])\b', line_u)
                if m_inline:
                    return int(m_inline.group(1))

                cand_doors = []
                for off in range(1, 6):
                    if i + off < len(lines):
                        nxt = lines[i + off].strip()
                        if is_asterisks(nxt) or cls._is_label(nxt):
                            continue
                        if re.search(r'\d{2}/\d{2}/\d{4}', nxt):
                            continue
                        m_dig = re.match(r'^([0-9])$', nxt)
                        if m_dig:
                            cand_doors.append(int(m_dig.group(1)))

                # En automóviles en Colombia, las puertas son típicamente 2, 3, 4 o 5.
                # El '1' corresponde al valor 'I' de Importación de la columna I/E adyacente.
                car_doors = [d for d in cand_doors if d in [2, 3, 4, 5]]
                if car_doors:
                    return car_doors[0]
                elif cand_doors:
                    return cand_doors[0]

        # 2. Respaldo por _find_value_by_labels
        raw = cls._find_value_by_labels(lines, FIELD_LABELS["puertas"], search_next=4)
        if raw and not is_asterisks(raw):
            m = re.search(r'\b([2-5])\b', raw)
            if m:
                return int(m.group(1))
            m_any = re.search(r'\b([0-9])\b', raw)
            if m_any:
                return int(m_any.group(1))

        return None

    @classmethod
    def extract_potencia_hp(cls, lines: List[str], full_text: str) -> Optional[str]:
        """
        Extrae Potencia en HP del vehículo (ej: '97', '26', '150').
        Si viene asteriscos (******), retorna None.
        """
        # 1. Búsqueda contextual en líneas con POTENCIA / HP
        for i, line in enumerate(lines):
            line_u = line.upper()
            if "POTENCIA" in line_u:
                # Caso A: en la misma línea
                after = re.sub(r'^.*?(?:POTENCIA\s*(?:HP|\(HP\)|/HP)?|HP)[:\s\.\-]*', '', line, flags=re.IGNORECASE).strip()
                if after and not is_asterisks(after) and not cls._is_label(after):
                    m_inline = re.search(r'^\s*(\d{1,4}(?:\.\d+)?)\s*(?:HP)?', after, flags=re.IGNORECASE)
                    if m_inline and 0 <= float(m_inline.group(1)) <= 1000:
                        return m_inline.group(1)

                # Caso B: en las líneas siguientes (hasta 5)
                for off in range(1, 6):
                    if i + off < len(lines):
                        nxt = lines[i + off].strip()
                        if is_asterisks(nxt) or cls._is_label(nxt):
                            continue
                        if re.search(r'\d{2}/\d{2}/\d{4}', nxt) or any(k in nxt.upper() for k in ["IMPORT", "FECHA", "MATRICULA", "EXPEDICION"]):
                            continue
                        digits_only = re.sub(r'\D', '', nxt)
                        if len(digits_only) > 4:
                            continue
                        m_next = re.search(r'^\s*(\d{1,4}(?:\.\d+)?)\s*(?:HP)?\s*$', nxt, flags=re.IGNORECASE)
                        if m_next and 0 <= float(m_next.group(1)) <= 1000:
                            return m_next.group(1)

        # 2. Respaldo por _find_value_by_labels
        raw = cls._find_value_by_labels(lines, FIELD_LABELS["potencia_hp"], search_next=4)
        if raw and not is_asterisks(raw):
            digits_only = re.sub(r'\D', '', raw)
            if len(digits_only) <= 4:
                m = re.search(r'(\d{1,4}(?:\.\d+)?)\s*(?:HP)?', raw.upper())
                if m and 0 <= float(m.group(1)) <= 1000:
                    return m.group(1)

        # 3. Respaldo por full_text (ej: '97 HP' o '26 HP')
        m_hp = re.search(r'\b(\d{1,4}(?:\.\d+)?)\s*HP\b', full_text.upper())
        if m_hp and 0 <= float(m_hp.group(1)) <= 1000:
            return m_hp.group(1)

        return None

    # ── PARSERS PRINCIPALES ───────────────────────────────────────────────────

    @classmethod
    def parse_frente(
        cls, lines: List[str], full_text: str, avg_conf: float
    ) -> Tuple[TarjetaPropiedadData, List[str]]:
        """Parser estructurado para la cara frontal."""
        alertas: List[str] = []

        placa = cls.extract_placa(lines, full_text)
        licencia_transito = cls.extract_licencia_transito(lines, full_text)
        marca, linea, modelo = cls.extract_marca_linea_modelo(lines, full_text, placa)
        cilindraje, servicio = cls.extract_cilindrada_y_servicio(lines, full_text)
        color = cls.extract_color(lines, full_text, servicio, cilindraje)
        clase_vehiculo, tipo_carroceria, combustible, capacidad_pasajeros = (
            cls.extract_clase_carroceria_combustible_capacidad(lines, full_text)
        )

        vin = cls.extract_vin(lines, full_text)
        chasis = cls.extract_chasis(lines, full_text)

        # Regla de negocio: VIN y Chasis son el mismo número en Colombia.
        # Si se detecta cualquiera de los dos, se coloca en ambos campos.
        if chasis and not vin:
            vin = chasis
        elif vin and not chasis:
            chasis = vin

        numero_motor = cls.extract_numero_motor(lines, full_text, vin or chasis)
        propietario_nombres, cedula_propietario = cls.extract_propietario_y_cedula(lines, full_text)

        puertas = cls.extract_puertas(lines, full_text, clase_vehiculo)
        potencia_hp = cls.extract_potencia_hp(lines, full_text)

        if not placa:
            alertas.append("Frente: Placa no detectada.")
        if not marca:
            alertas.append("Frente: Marca no detectada.")
        if not modelo:
            alertas.append("Frente: Modelo no detectado.")

        logger.info(
            f"[Frente] placa={placa}, marca={marca}, linea={linea}, modelo={modelo}, "
            f"color={color}, cilindraje={cilindraje}, servicio={servicio}, "
            f"clase={clase_vehiculo}, combustible={combustible}, cap={capacidad_pasajeros}, "
            f"motor={numero_motor}, vin={vin}, chasis={chasis}, "
            f"propietario={propietario_nombres}, cedula={cedula_propietario}"
        )

        datos = TarjetaPropiedadData(
            placa=placa,
            numero_motor=numero_motor,
            chasis=chasis,
            vin=vin,
            licencia_transito=licencia_transito,
            cedula_propietario=cedula_propietario,
            marca=marca,
            linea=linea,
            modelo=modelo,
            cilindraje=cilindraje,
            color=color,
            clase_vehiculo=clase_vehiculo,
            tipo_carroceria=tipo_carroceria,
            combustible=combustible,
            servicio=servicio,
            capacidad_pasajeros=capacidad_pasajeros,
            propietario_nombres=propietario_nombres,
            puertas=puertas,
            potencia_hp=potencia_hp,
            confianza_general=round(avg_conf, 4),
        )
        return datos, alertas

    @classmethod
    def parse_reverso(
        cls, lines: List[str], full_text: str, avg_conf: float
    ) -> Tuple[TarjetaPropiedadData, List[str]]:
        """Parser para la cara posterior."""
        alertas: List[str] = []

        autoridad_transito = cls.extract_organismo_transito(lines, full_text)
        fecha_matricula, fecha_expedicion = cls.extract_fechas_reverso(lines, full_text)
        declaracion_importacion = cls.extract_declaracion_importacion(lines, full_text)
        limitacion_propiedad = cls.extract_limitacion_propiedad(lines, full_text)
        if limitacion_propiedad is None:
            limitacion_propiedad = "NO APLICA"
        puertas = cls.extract_puertas(lines, full_text, None)
        potencia_hp = cls.extract_potencia_hp(lines, full_text)

        if not autoridad_transito and not fecha_matricula and not fecha_expedicion and not declaracion_importacion:
            alertas.append("Reverso: No se detectaron con claridad los datos del reverso.")

        datos = TarjetaPropiedadData(
            autoridad_transito=autoridad_transito,
            fecha_matricula=fecha_matricula,
            fecha_expedicion=fecha_expedicion,
            declaracion_importacion=declaracion_importacion,
            limitacion_propiedad=limitacion_propiedad,
            puertas=puertas,
            potencia_hp=potencia_hp,
            confianza_general=round(avg_conf, 4),
        )
        return datos, alertas

    @classmethod
    def parse(
        cls,
        ocr_results: List[Tuple[str, float]],
        lado: str = "auto",
    ) -> Tuple[TarjetaPropiedadData, List[str]]:
        """
        Punto de entrada principal. Permite modo específico ('frente' o 'reverso')
        o automático ('auto').
        """
        if not ocr_results:
            return TarjetaPropiedadData(), []

        lines = [clean_text(text) for text, _ in ocr_results if text.strip()]
        full_text = " ".join(lines)
        avg_conf = sum(score for _, score in ocr_results) / len(ocr_results)

        logger.info(f"[TarjetaParser] lado='{lado}' | {len(lines)} líneas | full_text snippet: {full_text[:200]}")

        if lado == "frente":
            return cls.parse_frente(lines, full_text, avg_conf)
        elif lado == "reverso":
            return cls.parse_reverso(lines, full_text, avg_conf)

        # Modo auto: detectar cara
        tiene_reverso_kw = any(
            kw in full_text.upper() for kw in [
                "ORGANISMO", "MOVILIDAD", "FECHA MATRICULA", "FECHA MATRÍCULA",
                "FECHA EXP", "DECLARACION", "DECLARACIÓN", "IMPORTACION", "IMPORTACIÓN",
                "LIMITACION", "LIMITACIÓN", "BLINDAJE", "PUERTAS", "POTENCIA",
            ]
        )
        tiene_frente_kw = any(
            kw in full_text.upper() for kw in [
                "PLACA", "MARCA", "CLASE DE VEHICULO", "CLASE DE VEHÍCULO",
                "TIPO CARROCERIA", "NUMERO DE MOTOR", "NÚMERO DE MOTOR",
            ]
        )

        if tiene_reverso_kw and not tiene_frente_kw:
            return cls.parse_reverso(lines, full_text, avg_conf)
        elif tiene_frente_kw and not tiene_reverso_kw:
            return cls.parse_frente(lines, full_text, avg_conf)

        # Ambas caras en una sola imagen — parsear y fusionar
        datos_f, alertas_f = cls.parse_frente(lines, full_text, avg_conf)
        datos_r, alertas_r = cls.parse_reverso(lines, full_text, avg_conf)

        datos_f.autoridad_transito = datos_r.autoridad_transito
        datos_f.fecha_matricula = datos_r.fecha_matricula
        datos_f.fecha_expedicion = datos_r.fecha_expedicion
        datos_f.declaracion_importacion = datos_r.declaracion_importacion
        datos_f.limitacion_propiedad = datos_r.limitacion_propiedad
        if datos_r.puertas is not None:
            datos_f.puertas = datos_r.puertas
        if datos_r.potencia_hp:
            datos_f.potencia_hp = datos_r.potencia_hp

        return datos_f, list(set(alertas_f + alertas_r))
