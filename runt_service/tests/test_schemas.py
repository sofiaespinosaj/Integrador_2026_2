import pytest
from pydantic import ValidationError
from app.schemas import ConsultaRuntRequest, EstadoRuntJob


def test_placa_valida_automovil():
    req = ConsultaRuntRequest(placa="abc123", cedula="1098765432")
    assert req.placa == "ABC123"
    assert req.cedula == "1098765432"


def test_placa_valida_moto():
    req = ConsultaRuntRequest(placa="xyz99d", cedula="12345678")
    assert req.placa == "XYZ99D"


def test_placa_con_espacios_o_guiones_se_normaliza():
    req = ConsultaRuntRequest(placa="  abc-123  ", cedula="1098765432")
    assert req.placa == "ABC123"


def test_placa_invalida_demasiado_corta():
    with pytest.raises(ValidationError) as exc:
        ConsultaRuntRequest(placa="AB1", cedula="1098765432")
    assert "entre 5 y 6 caracteres" in str(exc.value)


def test_placa_invalida_demasiado_larga():
    with pytest.raises(ValidationError) as exc:
        ConsultaRuntRequest(placa="ABC12345", cedula="1098765432")
    assert "entre 5 y 6 caracteres" in str(exc.value)


def test_placa_invalida_solo_letras():
    with pytest.raises(ValidationError) as exc:
        ConsultaRuntRequest(placa="ABCDEF", cedula="1098765432")
    assert "combinación válida de letras y números" in str(exc.value)


def test_placa_invalida_solo_numeros():
    with pytest.raises(ValidationError) as exc:
        ConsultaRuntRequest(placa="123456", cedula="1098765432")
    assert "combinación válida de letras y números" in str(exc.value)


def test_cedula_valida():
    req = ConsultaRuntRequest(placa="ABC123", cedula="  1053860546  ")
    assert req.cedula == "1053860546"


def test_cedula_invalida_con_letras():
    with pytest.raises(ValidationError) as exc:
        ConsultaRuntRequest(placa="ABC123", cedula="1053860A46")
    assert "exclusivamente dígitos numéricos" in str(exc.value)


def test_cedula_invalida_muy_corta():
    with pytest.raises(ValidationError) as exc:
        ConsultaRuntRequest(placa="ABC123", cedula="123")
    assert "exclusivamente dígitos numéricos" in str(exc.value)


def test_cedula_valida_con_puntos_y_guiones():
    req = ConsultaRuntRequest(placa="OUI42G", cedula="1.053.860.546")
    assert req.placa == "OUI42G"
    assert req.cedula == "1053860546"


def test_estados_runt():
    assert EstadoRuntJob.Pendiente.value == "Pendiente"
    assert EstadoRuntJob.Procesando.value == "Procesando"
    assert EstadoRuntJob.Procesado.value == "Procesado"
    assert EstadoRuntJob.Error.value == "Error"
