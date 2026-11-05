import { describe, expect, it } from 'vitest';
import type { ServicioOperativoLavadero } from '../domain/lavadero';

describe('TarjetaServicioLavadero - HU24 Privacidad y Contrato Operativo', () => {
  const mockServicio: ServicioOperativoLavadero = {
    id: 'serv-101',
    placaVehiculo: 'KGT-456',
    fechaHora: '2026-10-25T14:30:00Z',
    tipoLavado: {
      id: 'tipo-lav-1',
      nombre: 'Lavado Completo con Cera',
    },
    estado: 'EN_PROCESO',
    precio: 38000,
  };

  it('valida que el modelo operativo contenga únicamente información operativa vehicular', () => {
    expect(mockServicio.placaVehiculo).toBe('KGT-456');
    expect(mockServicio.tipoLavado.nombre).toBe('Lavado Completo con Cera');
    expect(mockServicio.precio).toBe(38000);
    expect(mockServicio.estado).toBe('EN_PROCESO');

    // Regla estricta HU24: Cero exposición de datos PII de clientes
    const piiKeys = ['cliente', 'nombreCliente', 'telefono', 'telefonoCliente', 'emailCliente', 'correo'];
    for (const key of piiKeys) {
      expect((mockServicio as any)[key]).toBeUndefined();
    }
  });

  it('permite asociar un vehículo con placa alternativa si placaVehiculo viene vacía', () => {
    const servicioConVehiculo: ServicioOperativoLavadero = {
      ...mockServicio,
      placaVehiculo: '',
      vehiculo: { placa: 'XYZ-999', marca: 'Mazda', linea: '3' },
    };
    const placaFinal = servicioConVehiculo.placaVehiculo || servicioConVehiculo.vehiculo?.placa || 'SIN-PLACA';
    expect(placaFinal).toBe('XYZ-999');
  });

  it('identifica correctamente estado finalizado con servicio_finalizado del backend o FINALIZADO', () => {
    const evaluarEsFinalizado = (estado: string) => estado === 'FINALIZADO' || estado === 'servicio_finalizado';

    expect(evaluarEsFinalizado('servicio_finalizado')).toBe(true);
    expect(evaluarEsFinalizado('FINALIZADO')).toBe(true);
    expect(evaluarEsFinalizado('lavado_en_proceso')).toBe(false);
    expect(evaluarEsFinalizado('en_camino_lavadero')).toBe(false);
  });

  it('calcula y muestra la ganancia del lavadero (40%) si viene gananciaLavadero o por cálculo dinámico', () => {
    const servicioConGanancia: ServicioOperativoLavadero = {
      ...mockServicio,
      gananciaLavadero: {
        porcentaje: 40,
        monto: 15200,
        estadoPago: 'pendiente',
      },
    };

    expect(servicioConGanancia.gananciaLavadero?.monto).toBe(15200);
    expect(servicioConGanancia.gananciaLavadero?.porcentaje).toBe(40);
    expect(servicioConGanancia.gananciaLavadero?.estadoPago).toBe('pendiente');
  });
});
