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

  capacidadCarga:          string | null;
  numeroEjes:              number | null;

  propietarioNombres:      string | null;
  fechaExpedicion:         string | null;
  fechaMatricula:          string | null;
  autoridadTransito:       string | null;
  declaracionImportacion:  string | null;
  puertas:                 number | null;

  soatInfo?:               any | null;
  rtmInfo?:                any | null;

  confianzaGeneral:        number | null;
}

export interface ResultadoOCRTarjeta {
  success:  boolean;
  message:  string;
  datos:    DatosTarjetaPropiedad | null;
  rawText?: string[];
  alertas?: string[];
  runtJobId?: string | null;
  runtEstado?: string | null;
}

export interface DatosRuntExtraidos {
  exito?: boolean;
  inconsistencia?: boolean;
  placa?: string;
  cedula?: string;
  vehiculo?: {
    placa?: string;
    nro_licencia_transito?: string;
    estado_vehiculo?: string;
    tipo_servicio?: string;
    clase_vehiculo?: string;
  };
  informacion_general?: {
    marca?: string;
    linea?: string;
    modelo?: string;
    color?: string;
    numero_serie?: string;
    numero_motor?: string;
    numero_chasis?: string;
    numero_vin?: string;
    cilindraje?: string;
    tipo_carroceria?: string;
    tipo_combustible?: string;
    fecha_matricula_inicial?: string;
    autoridad_transito?: string;
    puertas?: string;
  };
  datos_tecnicos?: {
    capacidad_carga?: string;
    peso_bruto_vehicular?: string;
    pasajeros_sentados?: string;
    numero_ejes?: string;
  };
  soat?: {
    numero_poliza?: string;
    fecha_expedicion?: string;
    fecha_inicio_vigencia?: string;
    fecha_fin_vigencia?: string;
    entidad_expide?: string;
    codigo_tarifa?: string;
    estado?: string;
  };
  rtm?: {
    tipo_revision?: string;
    fecha_expedicion?: string;
    fecha_vigencia?: string;
    cda_expide?: string;
    vigente?: string;
    nro_certificado?: string;
    informacion_consistente?: string;
  };
  mensaje?: string;
}

export interface RuntStatusResponse {
  jobId: string;
  estado: 'Pendiente' | 'Procesando' | 'Procesado' | 'Error';
  placa: string;
  cedula: string;
  resultado?: DatosRuntExtraidos | null;
  error?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface VehiculoRegistrado {
  id:                     string;
  clienteId:              string;
  placa:                  string;
  marca:                  string | null;
  linea:                  string | null;
  modelo:                 number | null;
  color:                  string | null;
  claseVehiculo:          string | null;
  tipoCarroceria:         string | null;
  combustible:            string | null;
  servicio:               string | null;
  cilindraje:             string | null;
  numeroMotor:            string | null;
  vin:                    string | null;
  chasis:                 string | null;
  licenciaTransito:       string | null;
  propietarioNombres:     string | null;
  cedulaPropietario:      string | null;
  autoridadTransito:      string | null;
  fechaMatricula:         string | null;
  fechaExpedicion:        string | null;
  declaracionImportacion: string | null;
  puertas:                number | null;
  soatInfo?:              any | null;
  rtmInfo?:               any | null;
  confianzaOcr:           number | null;
  tarjetaPropiedadUrl:    string | null;
  tieneSeguro:            boolean;
  createdAt:              string;
  updatedAt:              string;
}

