import re
from enum import Enum
from typing import Any, Dict, Optional
from pydantic import BaseModel, Field, field_validator


class EstadoRuntJob(str, Enum):
    Pendiente = "Pendiente"
    Procesando = "Procesando"
    Procesado = "Procesado"
    Cancelado = "Cancelado"
    Error = "Error"


def validar_placa(v: str) -> str:
    """
    Valida y normaliza una placa vehicular colombiana (carro o moto).
    Ejemplos: 'OUI42G', 'ABC123', 'abc-123'.
    """
    if not v:
        raise ValueError("La placa no puede estar vacía.")
    # Eliminar guiones, espacios y pasar a mayúsculas
    limpia = re.sub(r"[^A-Za-z0-9]", "", str(v)).strip().upper()
    if len(limpia) < 5 or len(limpia) > 6:
        raise ValueError(
            f"La placa '{v}' es inválida. Debe contener entre 5 y 6 caracteres alfanuméricos."
        )
    # Debe contener al menos una letra y al menos un número
    if not re.search(r"[A-Z]", limpia) or not re.search(r"[0-9]", limpia):
        raise ValueError(
            f"La placa '{v}' debe contener una combinación válida de letras y números (ej: ABC123 u OUI42G)."
        )
    return limpia


def validar_cedula(v: str) -> str:
    """
    Valida y normaliza un número de documento / cédula colombiano.
    Permite limpiar puntos, comas, espacios y guiones. Rechaza letras.
    Ejemplos: '1053860546', '1.053.860.546', '10-538-60546'.
    """
    if not v:
        raise ValueError("La cédula no puede estar vacía.")

    texto = str(v).strip()
    # Rechazar letras explícitamente
    if re.search(r"[a-zA-Z]", texto):
        raise ValueError(
            f"La cédula '{v}' es inválida. Debe contener exclusivamente dígitos numéricos (no se permiten letras)."
        )

    # Limpiar separadores comunes (puntos, guiones, comas y espacios)
    limpia = re.sub(r"[\.\s\-_,]", "", texto)

    if not re.fullmatch(r"\d{5,12}", limpia):
        raise ValueError(
            f"La cédula '{v}' es inválida. Debe contener exclusivamente dígitos numéricos (entre 5 y 12 dígitos)."
        )
    return limpia


def validar_uuid(v: str) -> str:
    """
    Valida y normaliza un UUID versión 4 estándar.
    Previene inyecciones de parámetros en URLs de Supabase PostgREST.
    """
    import uuid
    if not v:
        raise ValueError("El conductor_id no puede estar vacío.")
    try:
        val = uuid.UUID(str(v).strip())
        return str(val)
    except Exception:
        raise ValueError(f"El identificador '{v}' no tiene un formato UUID válido.")


class ConsultaRuntRequest(BaseModel):
    placa: str = Field(
        ...,
        description="Placa del vehículo (solo letras y números, ej: ABC123 o OUI42G)",
        examples=["OUI42G", "ABC123"],
    )
    cedula: str = Field(
        ...,
        description="Cédula del propietario (solo dígitos numéricos, ej: 1053860546)",
        examples=["1053860546"],
    )

    @field_validator("placa")
    @classmethod
    def validar_y_normalizar_placa(cls, v: str) -> str:
        return validar_placa(v)

    @field_validator("cedula")
    @classmethod
    def validar_y_normalizar_cedula(cls, v: str) -> str:
        return validar_cedula(v)


class ConsultaRuntResponse(BaseModel):
    job_id: str
    estado: EstadoRuntJob
    mensaje: str
    placa: str
    cedula: str
    created_at: str


class RuntJobStatusResponse(BaseModel):
    job_id: str
    estado: EstadoRuntJob
    placa: str
    cedula: str
    resultado: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    created_at: str
    updated_at: str


# ==========================================
# Modelos para el Microservicio / Bot SIMIT
# ==========================================

class EstadoSimitJob(str, Enum):
    Pendiente = "Pendiente"
    Procesando = "Procesando"
    Procesado = "Procesado"
    Cancelado = "Cancelado"
    Error = "Error"


class ConsultaSimitRequest(BaseModel):
    conductor_id: str = Field(
        ...,
        description="ID del conductor en la base de datos (UUID)",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    )
    cedula: str = Field(
        ...,
        description="Cédula del conductor (solo dígitos numéricos)",
        examples=["1053860546"],
    )

    @field_validator("conductor_id")
    @classmethod
    def validar_y_normalizar_conductor_id(cls, v: str) -> str:
        return validar_uuid(v)

    @field_validator("cedula")
    @classmethod
    def validar_y_normalizar_cedula(cls, v: str) -> str:
        return validar_cedula(v)


class ConsultaSimitResponse(BaseModel):
    job_id: str
    estado: EstadoSimitJob
    mensaje: str
    conductor_id: str
    cedula: str
    created_at: str


class SimitJobStatusResponse(BaseModel):
    job_id: str
    estado: EstadoSimitJob
    conductor_id: str
    cedula: str
    resultado: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    created_at: str
    updated_at: str


# ==========================================
# Modelos para RUNT Licencias de Conducción (HU27)
# ==========================================

CATEGORIAS_AUTOMOVIL_VALIDAS = {"B1", "B2", "B3", "C1", "C2", "C3"}
CATEGORIAS_MOTO_SOLO = {"A1", "A2"}


def validar_primer_apellido(v: str) -> str:
    """
    Valida y normaliza el primer apellido del conductor.
    Toma la primera palabra, convierte a mayúsculas y remueve tildes.
    Rechaza números o símbolos no alfabéticos.
    """
    if not v or not str(v).strip():
        raise ValueError("El primer apellido no puede estar vacío.")

    import unicodedata
    palabra = str(v).strip().split()[0]
    sin_tildes = (
        unicodedata.normalize("NFKD", palabra)
        .encode("ASCII", "ignore")
        .decode("utf-8")
        .upper()
    )
    limpio = re.sub(r"[^A-ZÑ]", "", sin_tildes)
    if not limpio or len(limpio) < 2:
        raise ValueError(
            f"El primer apellido '{v}' es inválido. Debe contener al menos 2 letras."
        )
    return limpio


class EstadoRuntLicenciaJob(str, Enum):
    Pendiente = "Pendiente"
    Procesando = "Procesando"
    Procesado = "Procesado"
    Cancelado = "Cancelado"
    Error = "Error"


class ConsultaRuntLicenciaRequest(BaseModel):
    conductor_id: str = Field(
        ...,
        description="ID del conductor en la base de datos (UUID)",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    )
    cedula: str = Field(
        ...,
        description="Número de documento / cédula del conductor",
        examples=["1053860546"],
    )
    primer_apellido: str = Field(
        ...,
        description="Primer apellido del conductor (solo primera palabra)",
        examples=["GARCIA"],
    )
    tipo_documento: Optional[str] = Field(
        "C",
        description="Tipo de documento (C: Cédula de Ciudadanía, E: Cédula de Extranjería, P: Pasaporte)",
        examples=["C"],
    )

    @field_validator("conductor_id")
    @classmethod
    def validar_y_normalizar_conductor_id(cls, v: str) -> str:
        return validar_uuid(v)

    @field_validator("cedula")
    @classmethod
    def validar_y_normalizar_cedula(cls, v: str) -> str:
        return validar_cedula(v)

    @field_validator("primer_apellido")
    @classmethod
    def validar_y_normalizar_primer_apellido(cls, v: str) -> str:
        return validar_primer_apellido(v)


class ConsultaRuntLicenciaResponse(BaseModel):
    job_id: str
    estado: EstadoRuntLicenciaJob
    mensaje: str
    conductor_id: str
    cedula: str
    primer_apellido: str
    created_at: str


class RuntLicenciaJobStatusResponse(BaseModel):
    job_id: str
    estado: EstadoRuntLicenciaJob
    conductor_id: str
    cedula: str
    primer_apellido: str
    resultado: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    created_at: str
    updated_at: str


# ==========================================
# Modelos para Policía Nacional (HU34)
# ==========================================

class EstadoPoliciaJob(str, Enum):
    Pendiente = "Pendiente"
    Procesando = "Procesando"
    Procesado = "Procesado"
    Cancelado = "Cancelado"
    Error = "Error"


class ConsultaPoliciaRequest(BaseModel):
    conductor_id: str = Field(
        ...,
        description="ID del conductor en la base de datos (UUID)",
        examples=["550e8400-e29b-41d4-a716-446655440000"],
    )
    cedula: str = Field(
        ...,
        description="Número de cédula de ciudadanía del conductor",
        examples=["1053860546"],
    )
    primer_apellido: Optional[str] = Field(
        None,
        description="Primer apellido del conductor (opcional)",
        examples=["GARCIA"],
    )
    tipo_documento: Optional[str] = Field(
        "CC",
        description="Tipo de documento (CC: Cédula de Ciudadanía)",
        examples=["CC"],
    )

    @field_validator("conductor_id")
    @classmethod
    def validar_y_normalizar_conductor_id(cls, v: str) -> str:
        return validar_uuid(v)

    @field_validator("cedula")
    @classmethod
    def validar_y_normalizar_cedula(cls, v: str) -> str:
        return validar_cedula(v)


class ConsultaPoliciaResponse(BaseModel):
    job_id: str
    estado: EstadoPoliciaJob
    mensaje: str
    conductor_id: str
    cedula: str
    created_at: str


class PoliciaJobStatusResponse(BaseModel):
    job_id: str
    estado: EstadoPoliciaJob
    conductor_id: str
    cedula: str
    resultado: Optional[Dict[str, Any]] = None
    error: Optional[str] = None
    created_at: str
    updated_at: str



