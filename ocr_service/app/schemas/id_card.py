from pydantic import BaseModel, Field
from typing import Optional, List
from enum import Enum

class DocumentType(str, Enum):
    YELLOW_CLASSIC = "YELLOW_CLASSIC"
    DIGITAL_POLYCARBONATE = "DIGITAL_POLYCARBONATE"
    UNKNOWN = "UNKNOWN"

class ExtractedData(BaseModel):
    document_number: Optional[str] = Field(None, description="Número de documento de identidad (Cédula/NUIP)")
    names: Optional[str] = Field(None, description="Nombres del titular")
    last_names: Optional[str] = Field(None, description="Apellidos del titular")
    birth_date: Optional[str] = Field(None, description="Fecha de Nacimiento")
    blood_type: Optional[str] = Field(None, description="Tipo de sangre (RH)")
    expedition_date: Optional[str] = Field(None, description="Fecha de Expedición")
    expedition_place: Optional[str] = Field(None, description="Lugar de Expedición")
    gender: Optional[str] = Field(None, description="Sexo o género (F/M)")
    document_type: DocumentType = Field(DocumentType.UNKNOWN, description="Tipo de cédula detectada")
    confidence: Optional[float] = Field(None, description="Nivel promedio de confianza del OCR (0.0 a 1.0)")

class OCRTextLine(BaseModel):
    text: str
    confidence: float

class ExtractIdResponse(BaseModel):
    success: bool
    message: str
    data: Optional[ExtractedData] = None
    raw_text: Optional[List[str]] = None
    details: Optional[List[OCRTextLine]] = None
