import pytest
from pydantic import ValidationError
from app.schemas import (
    ConsultaPoliciaRequest,
    EstadoPoliciaJob,
    ConsultaPoliciaResponse,
    PoliciaJobStatusResponse,
)
from app.workers.policia_extractor import clasificar_texto_policia


def test_policia_request_valid():
    req = ConsultaPoliciaRequest(
        conductor_id="550e8400-e29b-41d4-a716-446655440000",
        cedula="1.053.860.546",
    )
    assert req.conductor_id == "550e8400-e29b-41d4-a716-446655440000"
    assert req.cedula == "1053860546"
    assert req.tipo_documento == "CC"


def test_policia_request_invalid_conductor_id():
    with pytest.raises(ValidationError):
        ConsultaPoliciaRequest(
            conductor_id="invalido-no-uuid",
            cedula="1053860546",
        )


def test_policia_request_invalid_cedula():
    with pytest.raises(ValidationError):
        ConsultaPoliciaRequest(
            conductor_id="550e8400-e29b-41d4-a716-446655440000",
            cedula="12",
        )


def test_clasificar_texto_policia_limpio():
    texto = (
        "REPÚBLICA DE COLOMBIA - POLICÍA NACIONAL\n"
        "El suscrito Jefe del Área de Policía Judicial de la Dirección de Investigación Criminal e INTERPOL\n"
        "CERTIFICA QUE: A la fecha, el ciudadano Juan Pérez con cédula 1053860546\n"
        "NO TIENE ASUNTOS PENDIENTES CON LAS AUTORIDADES JUDICIALES."
    )
    resultado = clasificar_texto_policia(texto)
    assert resultado["resultado"] == "aprobado"
    assert "NO TIENE ASUNTOS PENDIENTES" in resultado["detalle"]


def test_clasificar_texto_policia_con_orden_de_captura():
    texto = (
        "EL CIUDADANO REGISTRA ORDEN DE CAPTURA VIGENTE SOLICITADA POR EL JUZGADO 15 PENAL"
    )
    resultado = clasificar_texto_policia(texto)
    assert resultado["resultado"] == "con_hallazgos"


def test_clasificar_texto_policia_con_antecedentes():
    texto = "REGISTRA ANTECEDENTES Y ANOTACIONES JUDICIALES ACTIVAS"
    resultado = clasificar_texto_policia(texto)
    assert resultado["resultado"] == "con_hallazgos"


def test_clasificar_texto_policia_falla_tecnica():
    texto = "ERROR EN EL SISTEMA. EL SERVICIO NO SE ENCUENTRA DISPONIBLE. INTENTE MAS TARDE."
    resultado = clasificar_texto_policia(texto)
    assert resultado["resultado"] == "error_consulta"


def test_estados_policia_enum():
    assert EstadoPoliciaJob.Pendiente.value == "Pendiente"
    assert EstadoPoliciaJob.Procesando.value == "Procesando"
    assert EstadoPoliciaJob.Procesado.value == "Procesado"
    assert EstadoPoliciaJob.Cancelado.value == "Cancelado"
    assert EstadoPoliciaJob.Error.value == "Error"
