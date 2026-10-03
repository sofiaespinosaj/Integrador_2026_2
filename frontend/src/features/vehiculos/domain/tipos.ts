/**
 * Datos extraídos de la Tarjeta de Propiedad Vehicular
 * colombiana mediante OCR (HU03).
 * Todos los campos son opcionales — el OCR puede no leer alguno.
 */
export interface DatosTarjetaPropiedad {
  placa:                   string | null;
  numeroMotor:             string | null;
  chasis:                  string | null;
  vin:                     string | null;
  licenciaTransito:        string | null;
  cedulaPropietario:       string | null;

  marca:                   string | null;
  linea:                   string | null;
  modelo:                  number | null;
  cilindraje:              string | null;
  color:                   string | null;
  claseVehiculo:           string | null;
  tipoCarroceria:          string | null;
  combustible:             string | null;
  servicio:                string | null;

  capacidadPasajeros:      number | null;
  capacidadCarga:          string | null;
  numeroEjes:              number | null;

  propietarioNombres:      string | null;
  fechaExpedicion:         string | null;
  fechaMatricula:          string | null;
  autoridadTransito:       string | null;
  declaracionImportacion:  string | null;
  limitacionPropiedad:     string | null;
  puertas:                 number | null;
  potenciaHp:              string | null;
  restricciones:           string | null;

  confianzaGeneral:        number | null;
}

export interface ResultadoOCRTarjeta {
  success:  boolean;
  message:  string;
  datos:    DatosTarjetaPropiedad | null;
  rawText?: string[];
  alertas?: string[];
}
