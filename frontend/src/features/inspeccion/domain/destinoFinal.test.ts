import { describe, expect, it } from 'vitest';
import { destinoDeInspeccionFinal } from './inspeccionFinal';

// HU18 · T33 · D3. La inspección final solo se abre con el servicio en camino de regreso.
describe('destinoDeInspeccionFinal', () => {
  it('en_camino_regreso → la pantalla de la final con el id del servicio', () => {
    expect(destinoDeInspeccionFinal({ id: 's1', estado: 'en_camino_regreso' })).toEqual({
      pathname: '/inspeccion-final/[servicioId]',
      params: { servicioId: 's1' },
    });
  });

  it('cualquier otro estado, sin servicio o sin id → null', () => {
    for (const estado of ['en_camino_recogida', 'inspeccion_inicial', 'en_lavadero', 'vehiculo_entregado', '']) {
      expect(destinoDeInspeccionFinal({ id: 's1', estado })).toBeNull();
    }
    expect(destinoDeInspeccionFinal(null)).toBeNull();
    expect(destinoDeInspeccionFinal(undefined)).toBeNull();
    expect(destinoDeInspeccionFinal({ id: '', estado: 'en_camino_regreso' })).toBeNull();
  });
});
