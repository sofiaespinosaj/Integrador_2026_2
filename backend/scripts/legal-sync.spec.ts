import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  compararVersiones,
  leerExcluidos,
  parsearDocumento,
  planificar,
  type DocumentoLegal,
  type VersionExistente,
} from './legal-sync.js';

const DIR = resolve(__dirname, '../../legal');
const doc = (tipo: string, version: string, contenido = `# ${tipo}\n`): DocumentoLegal => ({
  tipo,
  slug: tipo,
  titulo: tipo,
  version,
  contenido,
});
const existente = (tipo: string, version: string, activo: boolean, contenido_md = `# ${tipo}\n`): VersionExistente => ({
  tipo,
  version,
  activo,
  contenido_md,
});

describe('parsearDocumento', () => {
  it('lee los 8 documentos reales de legal/ con su tipo y versión', () => {
    const docs = readdirSync(DIR)
      .filter((f) => f.endsWith('.md') && f !== 'README.md')
      .map((f) => parsearDocumento(f, readFileSync(join(DIR, f), 'utf8')));
    const porTipo = Object.fromEntries(docs.map((d) => [d.tipo, d.version]));
    expect(porTipo).toEqual({
      terminos: '2.0',
      privacidad: '2.1',
      terminos_conductor: '1.0',
      aviso: '1.3',
      biometria: '1.0',
      antecedentes: '1.0',
      servicio: '1.0',
      chat: '1.0',
    });
    expect(docs.find((d) => d.tipo === 'privacidad')?.titulo).toBe('Política de tratamiento de datos personales');
  });

  it('el fin de línea de Windows no cambia el contenido', () => {
    const texto = '# Título\n\n- **Versión:** 1.0\n\nTexto\n';
    const a = parsearDocumento('aviso-privacidad.md', texto);
    const b = parsearDocumento('aviso-privacidad.md', texto.replace(/\n/g, '\r\n'));
    expect(b.contenido).toBe(a.contenido);
  });

  it('falla con un archivo desconocido o sin versión', () => {
    expect(() => parsearDocumento('otro.md', '# X\n- **Versión:** 1.0')).toThrow('No sé a qué tipo');
    expect(() => parsearDocumento('aviso-privacidad.md', '# Aviso\nsin versión')).toThrow('Versión');
    expect(() => parsearDocumento('aviso-privacidad.md', '- **Versión:** 1.0')).toThrow('título');
  });
});

describe('planificar', () => {
  const nada = new Set<string>();

  it('una versión nueva se inserta y reemplaza a la activa', () => {
    const plan = planificar([doc('privacidad', '2.0')], [existente('privacidad', '1.0', true, 'viejo')], nada);
    expect(plan[0]).toMatchObject({ accion: 'insertar_y_activar', anteriorActiva: '1.0' });
  });

  it('la misma versión ya activa no cambia', () => {
    expect(planificar([doc('servicio', '1.0')], [existente('servicio', '1.0', true)], nada)[0].accion).toBe(
      'sin_cambios',
    );
  });

  it('la misma versión inactiva se vuelve a activar', () => {
    expect(planificar([doc('servicio', '1.0')], [existente('servicio', '1.0', false)], nada)[0].accion).toBe(
      'activar',
    );
  });

  it('falla si el contenido cambió sin subir la versión', () => {
    expect(() =>
      planificar([doc('servicio', '1.0', '# nuevo\n')], [existente('servicio', '1.0', true, '# viejo\n')], nada),
    ).toThrow('sin subir la versión');
  });

  it('falla si la versión del archivo es menor que la activa', () => {
    expect(() => planificar([doc('privacidad', '1.5')], [existente('privacidad', '2.0', true, 'x')], nada)).toThrow(
      'menor que la activa',
    );
  });

  it('respeta --excluir: no toca esos tipos aunque tengan versión nueva', () => {
    const plan = planificar(
      [doc('privacidad', '2.0'), doc('servicio', '1.0')],
      [existente('privacidad', '1.0', true, 'viejo')],
      new Set(['privacidad']),
    );
    expect(plan.map((a) => a.accion)).toEqual(['excluido', 'insertar_y_activar']);
  });
});

describe('opciones', () => {
  it('leerExcluidos acepta tipos válidos y rechaza los demás', () => {
    expect([...leerExcluidos(['--excluir', 'terminos,privacidad'])]).toEqual(['terminos', 'privacidad']);
    expect(leerExcluidos([]).size).toBe(0);
    expect(() => leerExcluidos(['--excluir', 'terminos,otro'])).toThrow('tipos válidos');
    expect(() => leerExcluidos(['--excluir'])).toThrow('tipos válidos');
  });

  it('compararVersiones ordena por número, no por texto', () => {
    expect(compararVersiones('2.10', '2.9')).toBe(1);
    expect(compararVersiones('1.0', '1.0')).toBe(0);
    expect(compararVersiones('1.5', '2.0')).toBe(-1);
  });
});
