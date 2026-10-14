import re
import logging
from typing import List, Tuple, Optional
from app.schemas.id_card import ExtractedData, DocumentType

logger = logging.getLogger("ocr-service.parser")

# Mapeo de corrección para dígitos confundidos por OCR en contexto numérico
DIGIT_CONFUSION_MAP = {
    'O': '0', 'o': '0', 'D': '0', 'Q': '0',
    'I': '1', 'l': '1', 'i': '1', '|': '1', '!': '1', 'L': '1',
    'Z': '2', 'z': '2',
    'S': '5', 's': '5',
    'G': '6', 'b': '6',
    'B': '8',
    'q': '9', 'g': '9',
}

# Mapeo de corrección inversa cuando el OCR lee dígitos o símbolos en nombres de personas
LETTER_CONFUSION_MAP = {
    '0': 'O',
    '1': 'I',
    '2': 'Z',
    '3': 'E',
    '4': 'A',
    '5': 'S',
    '6': 'G',
    '7': 'T',
    '8': 'B',
    '|': 'I',
    '!': 'I',
    '[': 'I',
    ']': 'I',
    '@': 'A',
    '$': 'S',
}

# Palabras clave del documento que no deben formar parte de nombres o apellidos
KEYWORDS_RESERVED = {
    "REPUBLICA", "COLOMBIA", "COLOMIBIA", "COLOMB1A", "IDENTIFICACION", "IDENTIEICACION",
    "PERSONAL", "CEDULA", "GEDULA", "CIUDADANIA", "DIGITAL", "POLICARBONATO",
    "REGISTRADURIA", "NACIONAL", "ESTADO", "CIVIL", "NUMERO", "NUMER0", "JUMERO", "MUMERO", "IUMERIO",
    "NUIP", "NO.", "APELLIDOS", "APELLIDO", "NOMBRES", "NOMBRE", "SURNAMES", "SURNAME",
    "GIVEN", "NAMES", "NAME", "NACIMIENTO", "FECHA", "LUGAR", "ESTATURA", "SEXO",
    "RH", "INDICE", "DERECHO", "FIRMA", "REGISTRADOR", "EXPEDICION", "VIGENCIA",
    "DOCUMENTO", "CIONA", "CCIONA", "CION", "CCION", "ACION", "DELESTADO"
}

# Subcadenas típicas de cabecera que no pueden formar parte de un nombre
HEADER_SUBSTRINGS = [
    "REPUBLIC", "COLOMB", "IDENTIF", "IDENTIE", "PERSON", "CEDUL", "GEDUL",
    "CIUDADAN", "REGISTR", "NACION", "ESTADO", "CIVIL", "NUMER", "JUMER", "MUMER", "IUMER", "AUMER",
    "NUIP", "FIRMA", "INDICE", "DERECH", "EXPEDIC", "VIGENC", "DOCUMENT", "CCION", "CIONA"
]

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

class IDParser:
    """
    Parser especializado y robusto para extraer información de cédulas colombianas
    (Amarilla tradicional y Digital de policarbonato).
    """

    @staticmethod
    def clean_text(text: str) -> str:
        """Limpia caracteres de control manteniendo tildes, letras, números y signos esenciales."""
        return re.sub(r'[^A-ZÁÉÍÓÚÑa-záéíóúñ0-9\.\-\s:/+(),]', '', text).strip()

    @staticmethod
    def split_joined_words(text: str) -> str:
        """Separa apellidos o nombres que el OCR haya juntado por kerning estrecho."""
        words = text.split()
        result = []
        for w in words:
            found_split = False
            for s in COMMON_SURNAMES:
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

    @staticmethod
    def repair_number_string(raw: str) -> str:
        """Corrige letras típicas confundidas por OCR cuando se leen números de cédula."""
        repaired = []
        for char in raw:
            if char.isdigit():
                repaired.append(char)
            elif char in DIGIT_CONFUSION_MAP:
                repaired.append(DIGIT_CONFUSION_MAP[char])
            elif char in ['.', ',', '-', ' ', ':']:
                continue
        return "".join(repaired)

    @classmethod
    def is_date_pattern(cls, text: str) -> bool:
        """Determina si un fragmento corresponde a una fecha."""
        cleaned = text.strip().upper()
        if re.search(r'\b\d{1,2}[\-\/](?:ENE|FEB|MAR|ABR|MAY|JUN|JUL|AGO|SEP|OCT|NOV|DIC|\d{1,2})[\-\/]\d{2,4}\b', cleaned):
            return True
        if re.search(r'\b(?:19|20)\d{2}[\-\/]\d{1,2}[\-\/]\d{1,2}\b', cleaned):
            return True
        if re.search(r'\b\d{1,2}[\-\/]\d{1,2}[\-\/](?:19|20)\d{2}\b', cleaned):
            return True
        return False

    @classmethod
    def determine_document_type(cls, full_text_upper: str) -> DocumentType:
        """Identifica si se trata de Cédula Digital (policarbonato) o Cédula Amarilla clásica."""
        if any(term in full_text_upper for term in ["DIGITAL", "POLICARBONATO", "NUIP", "SURNAMES", "GIVEN NAMES"]):
            return DocumentType.DIGITAL_POLYCARBONATE
        elif any(term in full_text_upper for term in [
            "REPUBLICA DE COLOMBIA", "CEDULA DE CIUDADANIA", "IDENTIFICACION PERSONAL",
            "NUMERO", "JUMERO", "ESTATURA", "G.S.RH", "G.S. RH", "REGISTRADOR NACIONAL", "INDICE DERECHO"
        ]):
            return DocumentType.YELLOW_CLASSIC
        return DocumentType.UNKNOWN

    @classmethod
    def extract_document_number(cls, lines: List[str]) -> Optional[str]:
        """
        Busca números de cédula colombiana (entre 6 y 10 dígitos).
        Soporta código de barras en reverso (P-...), formato punteado y palabras clave.
        """
        # 1. Barcode en el reverso: P-0913000-01224294-F-1002635430-20210324
        for l in lines:
            m = re.search(r'P-\d+-\d+-[MF]-(\d{6,10})-\d{8}', l.upper())
            if m:
                return m.group(1)

        # 2. Formato con puntos estándar (ej. 1.002.635.430 o 52.456.789) - Máxima prioridad en el frente
        full_blob = " ".join(lines)
        dotted_matches = re.findall(r'\b\d{1,2}(?:\.\d{3}){2,3}(?!\.[A-Za-z0-9])\b', full_blob)
        for dm in dotted_matches:
            num = dm.replace('.', '')
            if 6 <= len(num) <= 10:
                return num

        # 3. Búsqueda contextual cerca de palabras clave (ej: NUMERO, NUIP, CC)
        num_keywords = ["NUMERO", "NUMER0", "NÚMERO", "NÚMER0", "JUMERO", "NUIP", "NO.", "N°", "C.C.", "CC"]
        for i, line in enumerate(lines):
            line_upper = line.upper()
            for kw in num_keywords:
                if kw in line_upper:
                    idx = line_upper.find(kw) + len(kw)
                    candidate_after = line[idx:].strip()

                    # Solo intentar reparar si contiene al menos un dígito real
                    if candidate_after and any(c.isdigit() for c in candidate_after):
                        primer_token = candidate_after.split()[0] if candidate_after.split() else candidate_after
                        repaired = cls.repair_number_string(primer_token)
                        if 6 <= len(repaired) <= 10 and not cls.is_date_pattern(candidate_after):
                            return repaired

                        repaired_full = cls.repair_number_string(candidate_after)
                        if 6 <= len(repaired_full) <= 10 and not cls.is_date_pattern(candidate_after):
                            return repaired_full

                    # Buscar en la línea siguiente si contiene dígitos reales
                    if i + 1 < len(lines):
                        next_line = lines[i + 1].strip()
                        if any(c.isdigit() for c in next_line) and not cls.is_date_pattern(next_line):
                            repaired_next = cls.repair_number_string(next_line)
                            if 6 <= len(repaired_next) <= 10:
                                return repaired_next

        # 4. Formato con puntos difusos (errores OCR)
        fuzzy_dotted = re.findall(r'\b[0-9OIlSZbB]{1,2}(?:\.[0-9OIlSZbB]{2,3}){2,3}\b', full_blob)
        for fd in fuzzy_dotted:
            if any(c.isdigit() for c in fd):
                repaired = cls.repair_number_string(fd)
                if 6 <= len(repaired) <= 10:
                    return repaired

        # 5. Secuencias de 7 a 10 dígitos (excluyendo líneas de barcode P- o fechas)
        for line in lines:
            if line.startswith("P-") or cls.is_date_pattern(line):
                continue
            line_clean = line.replace('.', '').replace(' ', '')
            digits_found = re.findall(r'\b\d{7,10}\b', line_clean)
            for d in digits_found:
                if not (d.startswith("202") or (d.startswith("199") and len(d) == 8)):
                    return d

        return None

    @classmethod
    def repair_name_letters(cls, raw: str) -> str:
        """Repara letras comunes confundidas con dígitos o símbolos en nombres por desenfoque OCR."""
        if len(re.findall(r'\d', raw)) >= 3:
            return ""

        repaired = []
        for c in raw:
            if c in LETTER_CONFUSION_MAP:
                repaired.append(LETTER_CONFUSION_MAP[c])
            else:
                repaired.append(c)
        return "".join(repaired)

    @classmethod
    def clean_name_token(cls, token: str) -> str:
        """Limpia una cadena de nombres eliminando caracteres no alfabéticos, cabeceras y etiquetas."""
        token_upper = token.upper()

        # Si la línea completa contiene una cabecera institucional, descartar la línea completa
        if any(h in token_upper for h in HEADER_SUBSTRINGS):
            return ""

        # Si la línea contiene 3 o más dígitos (número de documento, fecha o código), descartar
        if len(re.findall(r'\d', token)) >= 3:
            return ""

        repaired = cls.repair_name_letters(token)
        sin_numeros = re.sub(r'\d+', '', repaired)
        solo_letras = re.sub(r'[^A-ZÁÉÍÓÚÑa-záéíóúñ\s]', ' ', sin_numeros)
        palabras = [p.strip().upper() for p in solo_letras.split() if p.strip()]
        filtradas = []
        for p in palabras:
            if p in KEYWORDS_RESERVED or len(p) <= 1:
                continue
            if any(h in p for h in HEADER_SUBSTRINGS):
                continue
            filtradas.append(p)

        # Si solo quedan preposiciones sueltas (ej. 'DE' o 'DEL' huérfanos), descartar
        if all(p in ['DE', 'DEL', 'LA', 'LAS', 'LOS', 'EL', 'SAN'] for p in filtradas):
            return ""

        cleaned = " ".join(filtradas)
        return cls.split_joined_words(cleaned)

    @classmethod
    def extract_blood_type(cls, lines: List[str]) -> Optional[str]:
        """Extrae tipo de sangre y factor RH (ej: O+, A-, B+)."""
        for line in lines:
            m = re.search(r'\b([0OAB]{1,2})[\s]*([+-])', line.upper())
            if m:
                letter = 'O' if m.group(1) == '0' else m.group(1)
                return f"{letter}{m.group(2)}"
        return None

    @classmethod
    def extract_gender(cls, lines: List[str]) -> Optional[str]:
        """Extrae el sexo o género (F o M)."""
        # 1. Barcode en el reverso: P-...-[MF]-...
        for l in lines:
            m = re.search(r'P-\d+-\d+-([MF])-(\d{6,10})', l.upper())
            if m:
                return m.group(1)

        # 2. Búsqueda contextual cerca de SEXO
        for i, l in enumerate(lines):
            l_upper = l.upper()
            if "SEXO" in l_upper:
                candidates = []
                if i > 0: candidates.append(lines[i - 1].upper())
                candidates.append(l_upper)
                if i + 1 < len(lines): candidates.append(lines[i + 1].upper())
                for c in candidates:
                    m = re.search(r'\b(MASCULINO|FEMENINO|[MF])\b', c)
                    if m:
                        val = m.group(1)
                        if val in ['F', 'FEMENINO']: return 'F'
                        if val in ['M', 'MASCULINO']: return 'M'

        # 3. Línea que sea exactamente 'F' o 'M' si hay campos del reverso
        if any(term in " ".join(lines).upper() for term in ["SEXO", "ESTATURA", "RH", "NACIMIENTO"]):
            for l in lines:
                token = l.strip().upper()
                if token in ['F', 'M']:
                    return token

        return None

    @classmethod
    def extract_dates_and_places(cls, lines: List[str]) -> Tuple[Optional[str], Optional[str], Optional[str]]:
        """
        Extrae fecha de nacimiento, fecha de expedición y lugar de expedición con alta precisión.
        - Normaliza artefactos comunes de OCR en los días (O->0, I/l->1, etc.)
        - Soporta nombres de ciudad pegados al año (ej: 02-DIC-2015MANIZALES)
        - Discrimina cronológica y contextualmente entre nacimiento y expedición
        - Evita usar la fecha de fabricación del plástico del código de barras si la fecha visual está presente
        """
        birth_date = None
        exp_date = None
        exp_place = None

        MONTHS_MAP = {
            'ENE': 'ENE', 'FEB': 'FEB', 'MAR': 'MAR', 'ABR': 'ABR', 'MAY': 'MAY', 'JUN': 'JUN',
            'JUL': 'JUL', 'AGO': 'AGO', 'SEP': 'SEP', 'SET': 'SEP', 'OCT': 'OCT', 'NOV': 'NOV', 'DIC': 'DIC',
            'JAN': 'ENE', 'APR': 'ABR', 'AUG': 'AGO', 'DEC': 'DIC'
        }
        DIGIT_FIX = {
            'O': '0', 'D': '0', 'Q': '0',
            'I': '1', 'L': '1', 'l': '1', '|': '1', '!': '1',
            'Z': '2',
            'S': '5',
            'B': '8'
        }

        def clean_digit_token(val: str) -> str:
            return ''.join(DIGIT_FIX.get(c, c) for c in val)

        month_pattern = '|'.join(MONTHS_MAP.keys())
        # Regex 1: Formato con mes en texto (ej. 02-DIC-2015 o 19 MAR 2021)
        regex_textual = re.compile(
            r'(?:^|[^\w])([0-9OIlDQSBZ]{1,2})[\s\-\/\.]*(' + month_pattern + r')[\s\-\/\.]*((?:19|20)[0-9OIlSBZ]{2})([A-Z\s\(\)]*)',
            re.IGNORECASE
        )
        # Regex 2: Formato puramente numérico (ej. 02/12/2015 o 19-03-2021)
        regex_numeric = re.compile(
            r'(?:^|[^\w])([0-9OIlDQSBZ]{1,2})[\s\-\/\.]+([0-9OIlDQSBZ]{1,2})[\s\-\/\.]+((?:19|20)[0-9OIlSBZ]{2})([A-Z\s\(\)]*)',
            re.IGNORECASE
        )
        NUM_TO_MO = {
            1: 'ENE', 2: 'FEB', 3: 'MAR', 4: 'ABR', 5: 'MAY', 6: 'JUN',
            7: 'JUL', 8: 'AGO', 9: 'SEP', 10: 'OCT', 11: 'NOV', 12: 'DIC'
        }

        def parse_date_candidate(text: str) -> Optional[Tuple[str, str, int]]:
            # Primero intentar con mes textual
            m = regex_textual.search(text)
            if m:
                raw_d, raw_m, raw_y, raw_p = m.group(1).upper(), m.group(2).upper(), m.group(3).upper(), m.group(4).strip()
                d_str = clean_digit_token(raw_d)
                y_str = clean_digit_token(raw_y)
                if d_str.isdigit() and y_str.isdigit():
                    d = int(d_str)
                    y = int(y_str)
                    if 1 <= d <= 31 and 1900 <= y <= 2035:
                        mo = MONTHS_MAP.get(raw_m, raw_m)
                        return f"{d:02d}-{mo}-{y}", raw_p, y

            # Luego intentar con mes numérico
            m_num = regex_numeric.search(text)
            if m_num:
                raw_d, raw_m, raw_y, raw_p = m_num.group(1).upper(), m_num.group(2).upper(), m_num.group(3).upper(), m_num.group(4).strip()
                d_str = clean_digit_token(raw_d)
                m_str = clean_digit_token(raw_m)
                y_str = clean_digit_token(raw_y)
                if d_str.isdigit() and m_str.isdigit() and y_str.isdigit():
                    d, m_int, y = int(d_str), int(m_str), int(y_str)
                    if 1 <= d <= 31 and 1 <= m_int <= 12 and 1900 <= y <= 2035:
                        return f"{d:02d}-{NUM_TO_MO.get(m_int, 'ENE')}-{y}", raw_p, y
            return None

        # 1. Encontrar todas las fechas visuales impresas en el documento
        found_visual_dates = []
        for i, line in enumerate(lines):
            line_upper = line.upper()
            # Descartar línea de barcode para la búsqueda visual
            if line_upper.startswith("P-"):
                continue

            parsed = parse_date_candidate(line_upper)
            if parsed:
                d_str, trailing_p, year = parsed
                # Limpiar trailing_p de palabras reservadas
                clean_p = trailing_p.replace("FECHA", "").replace("LUGAR", "").replace("EXPEDICION", "").replace("DE", "").replace("Y", "").strip()
                clean_p = re.sub(r'[^A-Z\s]', '', clean_p).strip()

                # Revisar contexto cercano (+-2 líneas)
                window = [lines[j].upper() for j in range(max(0, i - 2), min(len(lines), i + 3))]
                near_nac = any("NACIMIENTO" in w for w in window)
                near_exp = any("EXPEDICION" in w for w in window)

                found_visual_dates.append({
                    "date": d_str,
                    "place": clean_p if len(clean_p) >= 3 else None,
                    "year": year,
                    "near_nac": near_nac,
                    "near_exp": near_exp,
                    "line_index": i
                })

        # 2. Asignar fechas según contexto o relación cronológica
        # Buscar fecha de expedición contextual
        for item in found_visual_dates:
            if item["near_exp"] and not exp_date:
                exp_date = item["date"]
                if item["place"]:
                    exp_place = item["place"]

        # Buscar fecha de nacimiento contextual
        for item in found_visual_dates:
            if item["near_nac"] and not birth_date and item["date"] != exp_date:
                birth_date = item["date"]

        # Si alguna fecha no se asignó por contexto, discriminar por año
        remaining = [item for item in found_visual_dates if item["date"] not in [birth_date, exp_date]]
        if not birth_date and not exp_date and len(found_visual_dates) >= 2:
            sorted_dates = sorted(found_visual_dates, key=lambda x: x["year"])
            birth_date = sorted_dates[0]["date"]
            exp_date = sorted_dates[-1]["date"]
            if sorted_dates[-1]["place"]:
                exp_place = sorted_dates[-1]["place"]
        elif not birth_date and remaining:
            sorted_rem = sorted(remaining, key=lambda x: x["year"])
            birth_date = sorted_rem[0]["date"]
        elif not exp_date and remaining:
            sorted_rem = sorted(remaining, key=lambda x: x["year"])
            exp_date = sorted_rem[-1]["date"]
            if sorted_rem[-1]["place"]:
                exp_place = sorted_rem[-1]["place"]

        # 3. Fallback solo si NO se encontró fecha visual de expedición en el texto
        if not exp_date:
            for l in lines:
                m_bar = re.search(r'P-\d+-\d+-[MF]-\d{6,10}-(\d{4})(\d{2})(\d{2})', l.upper())
                if m_bar:
                    yyyy, mm, dd = m_bar.group(1), int(m_bar.group(2)), int(m_bar.group(3))
                    mo_name = NUM_TO_MO.get(mm, 'ENE')
                    exp_date = f"{dd:02d}-{mo_name}-{yyyy}"
                    break

        # 4. Fallback para lugar de expedición si no venía en la misma línea
        if not exp_place:
            for i, line in enumerate(lines):
                line_upper = line.upper()
                if "EXPEDICION" in line_upper:
                    cands = []
                    if i > 0: cands.append(lines[i - 1].upper())
                    if i + 1 < len(lines): cands.append(lines[i + 1].upper())
                    for c in cands:
                        cleaned = re.sub(r'[^A-Z\s]', '', c).strip()
                        words = [w for w in cleaned.split() if w not in KEYWORDS_RESERVED and not any(h in w for h in HEADER_SUBSTRINGS) and w not in ['REGISTRADOR', 'NACIONAL', 'ESTADO', 'CIVIL', 'INDICE', 'DERECHO']]
                        if words and len(" ".join(words)) >= 3:
                            exp_place = " ".join(words)
                            break
                    if exp_place:
                        break

        return birth_date, exp_date, exp_place

    @classmethod
    def extract_names_and_surnames(cls, lines: List[str]) -> Tuple[Optional[str], Optional[str]]:
        """
        Extrae nombres y apellidos de la cédula colombiana con arquitectura de zonas:
        - Cédula Amarilla: Los apellidos están entre NUMERO y APELLIDOS; los nombres entre APELLIDOS y NOMBRES.
        - Cédula Digital: Los apellidos están después de APELLIDOS / SURNAMES; los nombres después de NOMBRES / GIVEN NAMES.
        - Soporta nombres compuestos en múltiples líneas (ej. 'MARIA' + 'FERNANDA') y apellidos compuestos ('CEBALLOS' + 'AGUIRRE').
        """
        names = None
        last_names = None

        apellidos_inline_regex = re.compile(r'\b(?:APELLIDOS?|APELLID0S?|SURNAMES?)\b(?:\s*[:\-]\s*|\s+)(.+)', re.IGNORECASE)
        nombres_inline_regex = re.compile(r'\b(?:NOMBRES?|N0MBRES?|NOM\s*BRES?|GIVEN\s*NAMES?)\b(?:\s*[:\-]\s*|\s+)(.+)', re.IGNORECASE)

        # 1. Extracción inline directa si el valor está en la misma línea
        for line in lines:
            if last_names is None:
                m = apellidos_inline_regex.search(line)
                if m:
                    cand = cls.clean_name_token(m.group(1))
                    if cand:
                        last_names = cand
            if names is None:
                m = nombres_inline_regex.search(line)
                if m:
                    cand = cls.clean_name_token(m.group(1))
                    if cand:
                        names = cand

        if names and last_names:
            return names, last_names

        # 2. Localizar índices de anclas clave
        idx_apellidos = -1
        idx_nombres = -1
        idx_numero = -1
        idx_firma = -1

        for idx, line in enumerate(lines):
            lu = line.upper()
            if re.search(r'\b(?:APELLIDOS?|APELLID0S?|SURNAMES?)\b', lu) and idx_apellidos == -1:
                idx_apellidos = idx
            if re.search(r'\b(?:NOMBRES?|N0MBRES?|NOM\s*BRES?|GIVEN\s*NAMES?)\b', lu) and idx_nombres == -1:
                idx_nombres = idx
            if (re.search(r'(?:NUMERO|NUMER0|JUMERO|NUIP|NO\.?)\s*\d*|\d{1,2}(?:\.\d{3}){1,3}|\b\d{6,10}\b', lu)
                and idx_numero == -1 and not any(term in lu for term in ['FECHA', 'NACIMIENTO', 'EXPEDICION'])):
                idx_numero = idx
            if re.search(r'\bFIRMA\b', lu) and idx_firma == -1:
                idx_firma = idx

        is_digital = any('SURNAMES' in l.upper() or 'GIVEN' in l.upper() or 'POLICARBONATO' in l.upper() for l in lines)

        # 3. Extracción por zonas para Cédula Amarilla clásica
        # En la amarilla tradicional los datos preceden a las etiquetas:
        # Zona Apellidos: [idx_numero .. idx_apellidos)
        # Zona Nombres: [idx_apellidos .. idx_nombres)
        if not is_digital and idx_apellidos != -1:
            if not last_names:
                start_ap = (idx_numero + 1) if (idx_numero != -1 and idx_numero < idx_apellidos) else max(0, idx_apellidos - 3)
                ap_tokens = []
                for j in range(start_ap, idx_apellidos):
                    tok = cls.clean_name_token(lines[j])
                    if tok and tok not in ap_tokens:
                        ap_tokens.append(tok)
                if ap_tokens:
                    last_names = " ".join(ap_tokens)

            if not names and idx_nombres != -1 and idx_apellidos < idx_nombres:
                nom_tokens = []
                for j in range(idx_apellidos + 1, idx_nombres):
                    tok = cls.clean_name_token(lines[j])
                    if tok and tok not in nom_tokens:
                        nom_tokens.append(tok)
                if nom_tokens:
                    names = " ".join(nom_tokens)

        # 4. Extracción por zonas para Cédula Digital (las etiquetas preceden al valor)
        elif is_digital and idx_apellidos != -1:
            if not last_names:
                end_ap = idx_nombres if (idx_nombres != -1 and idx_nombres > idx_apellidos) else min(len(lines), idx_apellidos + 3)
                ap_tokens = []
                for j in range(idx_apellidos + 1, end_ap):
                    tok = cls.clean_name_token(lines[j])
                    if tok and tok not in ap_tokens:
                        ap_tokens.append(tok)
                if ap_tokens:
                    last_names = " ".join(ap_tokens)

            if not names and idx_nombres != -1:
                end_nom = idx_firma if (idx_firma != -1 and idx_firma > idx_nombres) else min(len(lines), idx_nombres + 3)
                nom_tokens = []
                for j in range(idx_nombres + 1, end_nom):
                    tok = cls.clean_name_token(lines[j])
                    if tok and tok not in nom_tokens:
                        nom_tokens.append(tok)
                if nom_tokens:
                    names = " ".join(nom_tokens)

        # 5. Fallback por ventana de proximidad si alguna de las etiquetas no tuvo zona completa
        offsets = [-1, -2, -3, 1, 2] if not is_digital else [1, 2, 3, -1]
        if not last_names and idx_apellidos != -1:
            for off in offsets:
                pos = idx_apellidos + off
                if 0 <= pos < len(lines) and pos != idx_nombres and pos != idx_firma:
                    tok = cls.clean_name_token(lines[pos])
                    if tok:
                        last_names = tok
                        break

        if not names and idx_nombres != -1:
            for off in offsets:
                pos = idx_nombres + off
                if 0 <= pos < len(lines) and pos != idx_apellidos and pos != idx_firma:
                    tok = cls.clean_name_token(lines[pos])
                    if tok and tok != last_names:
                        names = tok
                        break

        # 6. Fallback posicional global para el frente si fallaron los anclajes
        is_reverso = any(term in " ".join(lines).upper() for term in [
            "ESTATURA", "G.S.RH", "G.S. RH", "INDICE DERECHO", "REGISTRADOR NACIONAL", "NACIMIENTO"
        ])
        if not is_reverso and (not names or not last_names):
            candidatos = []
            for line_idx, line in enumerate(lines):
                if any(h in line.upper() for h in HEADER_SUBSTRINGS):
                    continue
                if re.search(r'\b(?:NOMBRES?|N0MBRES?|APELLIDOS?|APELLID0S?)\b', line.upper()):
                    continue
                if idx_firma != -1 and line_idx >= idx_firma:
                    continue
                tok = cls.clean_name_token(line)
                if tok and len(tok) >= 2 and tok not in [last_names, names] and tok not in candidatos:
                    candidatos.append(tok)

            if not last_names and candidatos:
                last_names = candidatos.pop(0)
            if not names and candidatos:
                names = candidatos.pop(0)

        return names, last_names

    @classmethod
    def parse(cls, ocr_results: List[Tuple[str, float]]) -> ExtractedData:
        if not ocr_results:
            return ExtractedData(document_type=DocumentType.UNKNOWN)

        lines = [cls.clean_text(text) for text, _ in ocr_results if text.strip()]
        full_text_upper = " ".join(lines).upper()

        avg_confidence = (
            sum(score for _, score in ocr_results) / len(ocr_results)
            if ocr_results else 0.0
        )

        doc_type = cls.determine_document_type(full_text_upper)
        doc_number = cls.extract_document_number(lines)
        names, last_names = cls.extract_names_and_surnames(lines)
        blood_type = cls.extract_blood_type(lines)
        birth_date, exp_date, exp_place = cls.extract_dates_and_places(lines)
        gender = cls.extract_gender(lines)

        return ExtractedData(
            document_number=doc_number,
            names=names.strip() if names else None,
            last_names=last_names.strip() if last_names else None,
            birth_date=birth_date.strip() if birth_date else None,
            blood_type=blood_type.strip() if blood_type else None,
            expedition_date=exp_date.strip() if exp_date else None,
            expedition_place=exp_place.strip() if exp_place else None,
            gender=gender.strip() if gender else None,
            document_type=doc_type,
            confidence=round(avg_confidence, 4)
        )
