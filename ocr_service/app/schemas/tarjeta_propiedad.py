from pydantic import BaseModel, Field
from typing import Optional, List


class TarjetaPropiedadData(BaseModel):
    """
    Campos extraídos de una Tarjeta de Propiedad Vehicular colombiana.
    Los campos con NULL indican que la tarjeta trae asteriscos (******)
    o que el OCR no pudo detectar el valor con suficiente confianza.
    """
    # Campos críticos
    placa:                   Optional[str] = Field(None, description="Placa del vehículo (ABC123 o ABC12D)")
    numero_motor:            Optional[str] = Field(None, description="Número de motor")
    chasis:                  Optional[str] = Field(None, description="Número de chasis")
    vin:                     Optional[str] = Field(None, description="VIN — 17 caracteres (ISO 3779)")
    licencia_transito:       Optional[str] = Field(None, description="Número de licencia de tránsito")
    cedula_propietario:      Optional[str] = Field(None, description="Cédula del propietario de la tarjeta")

    # Identificación del vehículo
    marca:                   Optional[str] = Field(None, description="Marca del fabricante (CHEVROLET, YAMAHA…)")
    linea:                   Optional[str] = Field(None, description="Línea o referencia del modelo")
    modelo:                  Optional[int] = Field(None, description="Año del modelo")
    cilindraje:              Optional[str] = Field(None, description="Cilindraje en CC")
    color:                   Optional[str] = Field(None, description="Color del vehículo")
    clase_vehiculo:          Optional[str] = Field(None, description="Clase (AUTOMOVIL, MOTOCICLETA…)")
    tipo_carroceria:         Optional[str] = Field(None, description="Tipo de carrocería (SEDAN, PICK UP…)")
    combustible:             Optional[str] = Field(None, description="Tipo de combustible (GASOLINA, DIESEL…)")
    servicio:                Optional[str] = Field(None, description="Servicio (PARTICULAR, PUBLICO…)")

    # Capacidades
    capacidad_pasajeros:     Optional[int] = Field(None, description="Número de pasajeros permitidos")
    capacidad_carga:         Optional[str] = Field(None, description="Capacidad de carga (en kg o toneladas)")
    numero_ejes:             Optional[int] = Field(None, description="Número de ejes del vehículo")

    # Propietario (tal como figura en la tarjeta)
    propietario_nombres:     Optional[str] = Field(None, description="Nombre completo del propietario en la tarjeta")

    # Datos de expedición del documento
    fecha_expedicion:        Optional[str] = Field(None, description="Fecha de expedición del documento")
    fecha_matricula:         Optional[str] = Field(None, description="Fecha de primera matrícula")
    autoridad_transito:      Optional[str] = Field(None, description="Organismo de tránsito expedidor")
    declaracion_importacion: Optional[str] = Field(None, description="Número de declaración de importación (si aplica)")
    limitacion_propiedad:    Optional[str] = Field(None, description="Limitación a la propiedad (prendas, embargos)")
    puertas:                 Optional[int] = Field(None, description="Número de puertas del vehículo")
    potencia_hp:             Optional[str] = Field(None, description="Potencia en HP del vehículo")

    # Métricas del OCR
    confianza_general:       Optional[float] = Field(None, description="Confianza promedio del OCR (0.0 a 1.0)")


class OCRTextLine(BaseModel):
    text: str
    confidence: float


class ExtractTarjetaResponse(BaseModel):
    """Respuesta estándar del endpoint de OCR para tarjetas de propiedad."""
    success:          bool
    message:          str
    datos:            Optional[TarjetaPropiedadData] = None
    raw_text:         Optional[List[str]] = None
    detalles:         Optional[List[OCRTextLine]] = None
    alertas:          Optional[List[str]] = None
