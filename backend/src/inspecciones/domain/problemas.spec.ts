import { ADVERTENCIAS, buscarProblema, FALLAS_DURAS, textoOrientacion, todosLosProblemas } from './problemas.js';

// HU13 · RF-18, RF-19. Textos claros en español para el conductor; ninguno puede mostrar NaN/undefined/null.
describe('catálogo de problemas de calidad (HU13)', () => {
  it('advertencias: las seis de calidad más la de contenido (NO_ES_VEHICULO), con el texto del diseño', () => {
    expect(Object.keys(ADVERTENCIAS).sort()).toEqual(['BORROSA', 'NO_ES_VEHICULO', 'ORIENTACION', 'OSCURA', 'QUEMADA', 'RESOLUCION_BAJA', 'SIN_DETALLE']);
    expect(ADVERTENCIAS.NO_ES_VEHICULO.texto).toBe('No parece un vehículo. Toma la foto del carro.');
    expect(ADVERTENCIAS.BORROSA.texto).toBe('Se ve borrosa. Sostén firme el celular y repite.');
    expect(ADVERTENCIAS.OSCURA.texto).toBe('Está muy oscura. Busca más luz o enciende el flash.');
    expect(ADVERTENCIAS.QUEMADA.texto).toBe('Tiene demasiada luz o contraluz. Cambia el ángulo.');
    expect(ADVERTENCIAS.RESOLUCION_BAJA.texto).toBe('Acércate un poco o toma la foto con más resolución.');
    expect(ADVERTENCIAS.SIN_DETALLE.texto).toBe('No se distingue detalle. Acércate o muestra otra parte.');
  });

  it('fallas duras: las seis acordadas', () => {
    expect(Object.keys(FALLAS_DURAS).sort()).toEqual([
      'FOTO_FUERA_DE_LIMITES',
      'FOTO_GIRADA',
      'FOTO_ILEGIBLE',
      'FOTO_MUY_GRANDE',
      'FOTO_MUY_PEQUENA',
      'FOTO_NO_ES_JPEG',
    ]);
    expect(FALLAS_DURAS.FOTO_NO_ES_JPEG.texto).toBe('El archivo no es una foto válida.');
    expect(FALLAS_DURAS.FOTO_MUY_GRANDE.texto).toBe('La foto pesa demasiado. Vuelve a tomarla.');
    expect(FALLAS_DURAS.FOTO_ILEGIBLE.texto).toBe('No pudimos leer la foto. Vuelve a tomarla.');
    expect(FALLAS_DURAS.FOTO_MUY_PEQUENA.texto).toBe('La foto es muy pequeña. Vuelve a tomarla.');
    expect(FALLAS_DURAS.FOTO_GIRADA.texto).toBe('La foto llegó girada. Vuelve a tomarla.');
  });

  it('cada problema lleva su código, y la bandera «dura» coincide con su grupo', () => {
    for (const [codigo, p] of Object.entries(ADVERTENCIAS)) {
      expect(p.codigo).toBe(codigo);
      expect(p.dura).toBe(false);
    }
    for (const [codigo, p] of Object.entries(FALLAS_DURAS)) {
      expect(p.codigo).toBe(codigo);
      expect(p.dura).toBe(true);
    }
  });

  it('los códigos no se repiten entre advertencias y fallas duras', () => {
    const codigos = todosLosProblemas().map((p) => p.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
  });

  it('ningún texto está vacío ni contiene undefined, null o NaN', () => {
    for (const p of todosLosProblemas()) {
      expect(p.texto.trim().length).toBeGreaterThan(0);
      expect(p.texto).not.toMatch(/undefined|null|NaN/);
    }
  });

  it('textoOrientacion indica horizontal o vertical según el ángulo', () => {
    expect(textoOrientacion('apaisada')).toBe('Gira el celular en horizontal.');
    expect(textoOrientacion('vertical')).toBe('Gira el celular en vertical.');
  });

  it('«cualquiera» nunca produce un aviso de orientación', () => {
    expect(textoOrientacion('cualquiera')).toBeNull();
  });

  it('buscarProblema encuentra por código y devuelve undefined si no existe', () => {
    expect(buscarProblema('BORROSA')?.dura).toBe(false);
    expect(buscarProblema('FOTO_GIRADA')?.dura).toBe(true);
    expect(buscarProblema('NO_EXISTE')).toBeUndefined();
    expect(buscarProblema('toString')).toBeUndefined();
  });
});
