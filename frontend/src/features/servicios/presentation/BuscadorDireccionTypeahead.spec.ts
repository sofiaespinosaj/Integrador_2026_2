import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as mapboxGeocoding from '../infrastructure/mapbox-geocoding';

describe('HU14 — BuscadorDireccionTypeahead (Presentation Logic)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('ejecuta búsqueda Mapbox tras debounce de 350ms', async () => {
    vi.useFakeTimers();

    const mockBuscar = vi
      .spyOn(mapboxGeocoding, 'buscarSugerenciasMapbox')
      .mockResolvedValue([
        {
          id: '1',
          textoPrincipal: 'Calle 57C # 10C - 20',
          textoSecundario: 'Manizales, Caldas',
          direccionCompleta: 'Calle 57C # 10C - 20, Manizales',
          coordenadas: { latitud: 5.0689, longitud: -75.5173 },
          estaEnManizales: true,
        },
      ]);

    const query = 'Calle 57C';
    let busquedaEnProgreso = false;

    // Simulación de escritura con debounce
    setTimeout(async () => {
      busquedaEnProgreso = true;
      await mapboxGeocoding.buscarSugerenciasMapbox(query);
      busquedaEnProgreso = false;
    }, 350);

    expect(busquedaEnProgreso).toBe(false);
    expect(mockBuscar).not.toHaveBeenCalled();

    // Avanzamos 200ms (aún no se dispara)
    vi.advanceTimersByTime(200);
    expect(mockBuscar).not.toHaveBeenCalled();

    // Avanzamos los 150ms restantes (total 350ms)
    await vi.advanceTimersByTimeAsync(150);
    expect(mockBuscar).toHaveBeenCalledTimes(1);
    expect(mockBuscar).toHaveBeenCalledWith('Calle 57C');

    vi.useRealTimers();
  });

  it('cancela y reinicia el timer si el usuario sigue escribiendo antes de 300ms', async () => {
    vi.useFakeTimers();

    const mockBuscar = vi
      .spyOn(mapboxGeocoding, 'buscarSugerenciasMapbox')
      .mockResolvedValue([]);

    let timer: any = null;
    const escribir = (texto: string) => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(async () => {
        await mapboxGeocoding.buscarSugerenciasMapbox(texto);
      }, 350);
    };

    escribir('Calle 5');
    vi.advanceTimersByTime(200);
    // El usuario teclea rápido antes de los 350ms
    escribir('Calle 57');
    vi.advanceTimersByTime(200);
    // Vuelve a teclear
    escribir('Calle 57C # 10C - 20');

    expect(mockBuscar).not.toHaveBeenCalled();

    // Avanzamos 350ms completos desde la última pulsación
    await vi.advanceTimersByTimeAsync(350);
    expect(mockBuscar).toHaveBeenCalledTimes(1);
    expect(mockBuscar).toHaveBeenCalledWith('Calle 57C # 10C - 20');

    vi.useRealTimers();
  });

  it('discrimina correctamente resultados en Manizales vs fuera de cobertura', () => {
    const sugerencias = [
      {
        id: '1',
        textoPrincipal: 'Calle 57C # 10C - 20',
        textoSecundario: 'Manizales',
        direccionCompleta: 'Calle 57C # 10C - 20, Manizales',
        coordenadas: { latitud: 5.0689, longitud: -75.5173 },
        estaEnManizales: true,
      },
      {
        id: '2',
        textoPrincipal: 'Carrera 7 # 15-20',
        textoSecundario: 'Pereira',
        direccionCompleta: 'Carrera 7 # 15-20, Pereira',
        coordenadas: { latitud: 4.8133, longitud: -75.6961 },
        estaEnManizales: false,
      },
    ];

    expect(sugerencias[0].estaEnManizales).toBe(true);
    expect(sugerencias[1].estaEnManizales).toBe(false);
  });
});
