import pytest
from pydantic import ValidationError
from app.schemas import (
    ConsultaSimitRequest,
    EstadoSimitJob,
    ConsultaSimitResponse,
    SimitJobStatusResponse,
)
from app.workers.simit_extractor import clasificar_texto_simit


def test_simit_request_valid():
    req = ConsultaSimitRequest(
        conductor_id="a95faef8-43b9-4b6c-a318-b8188e1c2b7d",
        cedula="1053860037",
    )
    assert req.conductor_id == "a95faef8-43b9-4b6c-a318-b8188e1c2b7d"
    assert req.cedula == "1053860037"


def test_simit_request_invalid_conductor_id():
    with pytest.raises(ValidationError):
        ConsultaSimitRequest(
            conductor_id="id-invalido-no-uuid",
            cedula="1053860037",
        )


def test_simit_request_invalid_cedula():
    with pytest.raises(ValidationError):
        ConsultaSimitRequest(
            conductor_id="a95faef8-43b9-4b6c-a318-b8188e1c2b7d",
            cedula="abc1234",
        )


def test_clasificar_texto_simit_paz_y_salvo():
    texto = (
        "FEDERACIÓN COLOMBIANA DE MUNICIPIOS - SIMIT\n"
        "Estado de Cuenta para la Cédula 1053860037\n"
        "El ciudadano no tiene comparendos ni multas registradas a la fecha.\n"
        "Se encuentra a paz y salvo en el sistema SIMIT."
    )
    res = clasificar_texto_simit(texto)
    assert res["resultado"] == "aprobado"
    assert res["resultado_enum"] == "Sin hallazgos"
    assert res["comparendos"] == 0
    assert res["multas"] == 0
    assert res["acuerdos_pago"] == 0
    assert "paz y salvo" in res["detalle"].lower()


def test_clasificar_texto_simit_con_multas():
    texto = (
        "ESTADO DE CUENTA CIUDADANO\n"
        "Comparendos: 2\n"
        "Multas: 1\n"
        "Acuerdos de pago: 0\n"
        "Detalle: Infracción C02 por estacionar en sitio prohibido."
    )
    res = clasificar_texto_simit(texto)
    assert res["resultado"] == "con_hallazgos"
    assert res["resultado_enum"] == "Con hallazgos"
    assert res["comparendos"] == 2
    assert res["multas"] == 1
    assert res["acuerdos_pago"] == 0
    assert "Comparendos: 2" in res["detalle"]


def test_clasificar_texto_simit_con_acuerdos_de_pago():
    texto = (
        "SIMIT - CONSULTA PÚBLICA\n"
        "Comparendos: 0\n"
        "Multas: 0\n"
        "Acuerdos de pago: 1\n"
        "El conductor posee un acuerdo de pago activo."
    )
    res = clasificar_texto_simit(texto)
    assert res["resultado"] == "con_hallazgos"
    assert res["resultado_enum"] == "Con hallazgos"
    assert res["acuerdos_pago"] == 1
    assert "Acuerdos de pago: 1" in res["detalle"]


def test_estados_simit_job_enum():
    assert EstadoSimitJob.Pendiente.value == "Pendiente"
    assert EstadoSimitJob.Procesando.value == "Procesando"
    assert EstadoSimitJob.Procesado.value == "Procesado"
    assert EstadoSimitJob.Cancelado.value == "Cancelado"
    assert EstadoSimitJob.Error.value == "Error"
