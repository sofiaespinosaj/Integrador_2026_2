/**
 * Representa los datos extraídos de una Tarjeta de Propiedad
 * vehicular colombiana (HU03).
 */
export interface DatosTarjetaPropiedad {
  placa: string | null;
  numeroMotor: string | null;
  chasis: string | null;
  vin: string | null;
  licenciaTransito: string | null;
  cedulaPropietario: string | null;

  marca: string | null;
  linea: string | null;
  modelo: number | null;
  cilindraje: string | null;
  color: string | null;
  claseVehiculo: string | null;
  tipoCarroceria: string | null;
  combustible: string | null;
  servicio: string | null;

  capacidadCarga: string | null;
  numeroEjes: number | null;

  propietarioNombres: string | null;
  fechaExpedicion: string | null;
  fechaMatricula: string | null;
  autoridadTransito: string | null;
  declaracionImportacion: string | null;
  puertas: number | null;

  soatInfo?: any | null;
  rtmInfo?: any | null;

  confianzaGeneral: number | null;
}

export interface ResultadoOCRTarjeta {
  success: boolean;
  message: string;
  datos: DatosTarjetaPropiedad | null;
  rawText?: string[];
  alertas?: string[];
  runtJobId?: string | null;
  runtEstado?: string | null;
}

export interface VehiculoRegistrado {
  id: string;
  clienteId: string;
  placa: string;
  marca: string | null;
  linea: string | null;
  modelo: number | null;
  color: string | null;
  claseVehiculo: string | null;
  tipoCarroceria: string | null;
  combustible: string | null;
  servicio: string | null;
  cilindraje: string | null;
  numeroMotor: string | null;
  vin: string | null;
  chasis: string | null;
  licenciaTransito: string | null;
  propietarioNombres: string | null;
  cedulaPropietario: string | null;
  autoridadTransito: string | null;
  fechaMatricula: string | null;
  fechaExpedicion: string | null;
  declaracionImportacion: string | null;
  puertas: number | null;
  soatInfo?: any | null;
  rtmInfo?: any | null;
  confianzaOcr: number | null;
  tarjetaPropiedadUrl: string | null;
  tieneSeguro: boolean;
  createdAt: string;
  updatedAt: string;
}

