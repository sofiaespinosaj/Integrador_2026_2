import type { ListarVehiculosUseCase } from '../../vehiculos/application/listar-vehiculos.use-case.js';
import type { VehiculoRegistrado } from '../../vehiculos/domain/tarjeta-propiedad.entity.js';
import { ListarVehiculosSeleccionablesUseCase } from './listar-vehiculos-seleccionables.use-case.js';

// Vehículo completo como lo devuelve HU03, con datos sensibles incluidos.
const completo: VehiculoRegistrado = {
  id: 'veh-1',
  clienteId: 'cli-1',
  placa: 'ABC123',
  marca: 'RENAULT',
  linea: 'LOGAN',
  modelo: 2020,
  color: 'GRIS',
  claseVehiculo: 'AUTOMOVIL',
  tipoCarroceria: 'SEDAN',
  combustible: 'GASOLINA',
  servicio: 'PARTICULAR',
  cilindraje: '1598',
  numeroMotor: 'MOTOR-SECRETO',
  vin: '9FBLSRAC4LM123456',
  chasis: 'CHASIS-SECRETO',
  licenciaTransito: 'LT-1',
  propietarioNombres: 'PERSONA DE PRUEBA',
  cedulaPropietario: '1000000000',
  autoridadTransito: 'TRANSITO',
  fechaMatricula: '2020-01-01',
  fechaExpedicion: '2020-01-02',
  declaracionImportacion: null,
  puertas: 4,
  soatInfo: { poliza: 'x' },
  rtmInfo: { certificado: 'y' },
  confianzaOcr: 0.9,
  tarjetaPropiedadUrl: 'https://ejemplo.test/tarjeta.jpg',
  tieneSeguro: true,
  createdAt: '2026-10-01T00:00:00Z',
  updatedAt: '2026-10-01T00:00:00Z',
};

describe('ListarVehiculosSeleccionablesUseCase', () => {
  const crear = (vehiculos: VehiculoRegistrado[]) => {
    const listar = { execute: vi.fn().mockResolvedValue(vehiculos) };
    const useCase = new ListarVehiculosSeleccionablesUseCase(listar as unknown as ListarVehiculosUseCase);
    return { useCase, listar };
  };

  it('consulta los vehículos del usuario que recibe', async () => {
    const { useCase, listar } = crear([completo]);
    await useCase.execute('user-1');
    expect(listar.execute).toHaveBeenCalledWith('user-1');
  });

  it('devuelve solo id, placa, marca, línea, modelo y color', async () => {
    const { useCase } = crear([completo]);
    const [vehiculo] = await useCase.execute('user-1');
    expect(vehiculo).toEqual({
      id: 'veh-1',
      placa: 'ABC123',
      marca: 'RENAULT',
      linea: 'LOGAN',
      modelo: 2020,
      color: 'GRIS',
    });
    expect(Object.keys(vehiculo).sort()).toEqual(['color', 'id', 'linea', 'marca', 'modelo', 'placa']);
  });

  it('no deja pasar datos sensibles', async () => {
    const { useCase } = crear([completo]);
    const texto = JSON.stringify(await useCase.execute('user-1'));
    for (const secreto of ['MOTOR-SECRETO', 'CHASIS-SECRETO', '9FBLSRAC4LM123456', '1000000000', 'PERSONA DE PRUEBA', 'tarjeta.jpg']) {
      expect(texto).not.toContain(secreto);
    }
  });

  it('conserva los campos nulos y el orden recibido', async () => {
    const sinDatos = { ...completo, id: 'veh-2', placa: 'XYZ98K', marca: null, linea: null, modelo: null, color: null };
    const { useCase } = crear([completo, sinDatos]);
    const resultado = await useCase.execute('user-1');
    expect(resultado.map((v) => v.id)).toEqual(['veh-1', 'veh-2']);
    expect(resultado[1]).toEqual({ id: 'veh-2', placa: 'XYZ98K', marca: null, linea: null, modelo: null, color: null });
  });

  it('devuelve una lista vacía si el cliente no tiene vehículos', async () => {
    const { useCase } = crear([]);
    expect(await useCase.execute('user-1')).toEqual([]);
  });
});
