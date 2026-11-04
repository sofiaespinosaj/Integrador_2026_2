import { api } from '@/core/api/client';
import type {
  BancoPSE,
  CrearServicioConPagoReq,
  DatosPagoReq,
  ResultadoConsultaPago,
  ResultadoCrearServicioConPago,
  ResultadoReintentoPago,
} from '../domain/pagos';

// Entidades financieras disponibles para PSE vía Megapagos.
export const getBancosPSE = async (): Promise<BancoPSE[]> => {
  const response = await api.get<BancoPSE[]>('/pagos/megapagos/bancos');
  return response.data;
};

// HU21 «Pagar y Agendar»: crea el servicio (mismo contrato e idempotencia que HU06) e inicia la transacción.
// Se arma el cuerpo campo por campo: nunca precio, estado ni cliente.
export const crearServicioConPago = async (req: CrearServicioConPagoReq): Promise<ResultadoCrearServicioConPago> => {
  const cuerpo: CrearServicioConPagoReq = {
    id: req.id,
    tipoLavadoId: req.tipoLavadoId,
    vehiculoId: req.vehiculoId,
    direccion: req.direccion,
    latitud: req.latitud,
    longitud: req.longitud,
    fechaHoraRecogida: req.fechaHoraRecogida,
    ...(req.indicacionesAcceso !== undefined ? { indicacionesAcceso: req.indicacionesAcceso } : {}),
    ...(req.notas !== undefined ? { notas: req.notas } : {}),
    ...(req.lavaderoId !== undefined ? { lavaderoId: req.lavaderoId } : {}),
    pago: req.pago,
  };
  const response = await api.post<ResultadoCrearServicioConPago>('/servicios/con-pago', cuerpo);
  return response.data;
};

// Consulta (y sincroniza en el backend con Megapagos) el estado del pago del servicio.
export const consultarEstadoPago = async (servicioId: string): Promise<ResultadoConsultaPago> => {
  const response = await api.get<ResultadoConsultaPago>(`/pagos/servicio/${encodeURIComponent(servicioId)}/estado`);
  return response.data;
};

// Reintenta el pago de un servicio pendiente o fallido sin duplicar la solicitud.
export const reintentarPago = async (servicioId: string, req: DatosPagoReq): Promise<ResultadoReintentoPago> => {
  const response = await api.post<ResultadoReintentoPago>(
    `/pagos/servicio/${encodeURIComponent(servicioId)}/reintentar`,
    req,
  );
  return response.data;
};
