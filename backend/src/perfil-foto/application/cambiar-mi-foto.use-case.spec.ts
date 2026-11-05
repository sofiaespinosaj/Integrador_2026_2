import { describe, expect, it } from 'vitest';
import { exifApp1, insertarTrasSoi, conCola, jpegSoloEstructura } from '../../inspecciones/testing/jpeg-manual.js';
import { REGLAS_FOTO_PERFIL } from '../domain/reglas-foto-perfil.js';
import { AlmacenEnMemoria, LimitadorFijo, PerfilesEnMemoria, RepositorioEnMemoria, USUARIO_A, USUARIO_B } from '../testing/dobles.js';
import { CambiarMiFotoUseCase } from './cambiar-mi-foto.use-case.js';
import { CerrojoPorUsuario } from './cerrojo-por-usuario.js';

function armar(perfiles: Array<[string, 'cliente' | 'conductor']> = [[USUARIO_A, 'cliente']]) {
  const almacen = new AlmacenEnMemoria();
  const repo = new RepositorioEnMemoria();
  const limitador = new LimitadorFijo();
  const caso = new CambiarMiFotoUseCase(new PerfilesEnMemoria(perfiles), repo, almacen, limitador, new CerrojoPorUsuario());
  return { almacen, repo, limitador, caso };
}
const actor = { userId: USUARIO_A, rol: 'cliente' };
const foto = (ancho = 800, alto = 800) => jpegSoloEstructura(ancho, alto);
const codigoDe = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'sin error';
  } catch (e) {
    return (e as { getResponse?: () => { code?: string } }).getResponse?.().code ?? 'otro';
  }
};

describe('HU44 · CambiarMiFotoUseCase', () => {
  it('sube una foto válida: archivo en <user_id>/<uuid>.jpg, fila guardada y URL firmada de 300 s', async () => {
    const { almacen, repo, caso } = armar();
    const r = await caso.execute(actor, foto());
    expect(r.tieneFoto).toBe(true);
    expect(r.expiraEnSegundos).toBe(300);
    const [ruta] = almacen.rutasDe(USUARIO_A);
    expect(ruta).toMatch(new RegExp(`^${USUARIO_A}/[0-9a-f-]{36}\\.jpg$`));
    expect(repo.filas.get(USUARIO_A)).toEqual({ ruta, rol: 'cliente' });
    expect(r.url).toContain(ruta);
  });

  it('guarda el rol del token (conductor)', async () => {
    const { repo, caso } = armar([[USUARIO_A, 'conductor']]);
    await caso.execute({ userId: USUARIO_A, rol: 'conductor' }, foto());
    expect(repo.filas.get(USUARIO_A)?.rol).toBe('conductor');
  });

  it('quita el EXIF con GPS y lo que venga después del fin de imagen (guarda los bytes limpios)', async () => {
    const { almacen, caso } = armar();
    const sucia = conCola(insertarTrasSoi(foto(), exifApp1({ orientacion: 1, gps: true })), Buffer.from('placa ABC123 ubicación 4.6,-74.0'));
    await caso.execute(actor, sucia);
    const guardado = almacen.objetos.get(almacen.rutasDe(USUARIO_A)[0])!;
    expect(guardado.includes(Buffer.from('Exif'))).toBe(false);
    expect(guardado.includes(Buffer.from('ABC123'))).toBe(false);
    expect(guardado.length).toBeLessThan(sucia.length);
  });

  it('al reemplazar, el archivo anterior se borra y queda uno solo', async () => {
    const { almacen, repo, caso } = armar();
    await caso.execute(actor, foto());
    const primera = repo.filas.get(USUARIO_A)!.ruta;
    await caso.execute(actor, foto(640, 640));
    const segunda = repo.filas.get(USUARIO_A)!.ruta;
    expect(segunda).not.toBe(primera);
    expect(almacen.rutasDe(USUARIO_A)).toEqual([segunda]);
  });

  it('dos cambios a la vez del mismo usuario: gana el último y no quedan archivos huérfanos (B15)', async () => {
    const { almacen, repo, caso } = armar();
    await Promise.all([caso.execute(actor, foto()), caso.execute(actor, foto(500, 500))]);
    const vigente = repo.filas.get(USUARIO_A)!.ruta;
    expect(almacen.rutasDe(USUARIO_A)).toEqual([vigente]);
  });

  describe('rechazos (no se toca el almacén ni la base)', () => {
    it.each([
      ['no es JPEG (PNG)', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]), 'FOTO_NO_ES_JPEG'],
      ['texto con extensión .jpg', Buffer.from('esto no es una imagen'), 'FOTO_NO_ES_JPEG'],
      ['JPEG girado por EXIF', insertarTrasSoi(foto(), exifApp1({ orientacion: 6 })), 'FOTO_GIRADA'],
      ['lado menor al mínimo', foto(199, 800), 'FOTO_FUERA_DE_LIMITES'],
      ['lado mayor al máximo', foto(4097, 800), 'FOTO_FUERA_DE_LIMITES'],
      ['JPEG truncado', foto().subarray(0, 30), 'FOTO_ILEGIBLE'],
    ])('%s → %s', async (_n, archivo, codigo) => {
      const { almacen, repo, caso } = armar();
      expect(await codigoDe(caso.execute(actor, archivo))).toBe(codigo);
      expect(almacen.llamadas).toEqual([]);
      expect(repo.filas.size).toBe(0);
    });

    it('más de 2 MB → FOTO_MUY_GRANDE', async () => {
      const { almacen, caso } = armar();
      const grande = Buffer.concat([foto(), Buffer.alloc(REGLAS_FOTO_PERFIL.maxBytes)]);
      expect(await codigoDe(caso.execute(actor, grande))).toBe('FOTO_MUY_GRANDE');
      expect(almacen.llamadas).toEqual([]);
    });

    it('sin archivo → FALTA_ARCHIVO', async () => {
      const { caso } = armar();
      expect(await codigoDe(caso.execute(actor, undefined))).toBe('FALTA_ARCHIVO');
      expect(await codigoDe(caso.execute(actor, Buffer.alloc(0)))).toBe('FALTA_ARCHIVO');
    });
  });

  describe('actor', () => {
    it.each([
      ['administrador', { userId: USUARIO_A, rol: 'admin' }],
      ['lavadero', { userId: USUARIO_A, rol: 'lavadero' }],
      ['cuenta sin rol', { userId: USUARIO_A, rol: '' }],
      ['sin userId', { userId: '', rol: 'cliente' }],
      ['cliente sin fila de perfil', { userId: USUARIO_B, rol: 'cliente' }],
      ['rol que no coincide con su perfil', { userId: USUARIO_A, rol: 'conductor' }],
    ])('%s → 403', async (_n, quien) => {
      const { almacen, repo, caso } = armar();
      expect(await codigoDe(caso.execute(quien, foto()))).toBe('PROHIBIDO');
      expect(almacen.llamadas).toEqual([]);
      expect(repo.filas.size).toBe(0);
    });
  });

  describe('límite de ritmo', () => {
    it('sin cupo → 429 con la espera, sin tocar el almacenamiento ni la base', async () => {
      const { almacen, limitador, caso } = armar();
      limitador.respuesta = { permitido: false, esperaSegundos: 42 };
      try {
        await caso.execute(actor, foto());
        expect.unreachable();
      } catch (e) {
        expect((e as { getStatus: () => number }).getStatus()).toBe(429);
        expect((e as { getResponse: () => unknown }).getResponse()).toMatchObject({ code: 'DEMASIADAS_OPERACIONES', esperaSegundos: 42 });
      }
      expect(almacen.llamadas).toEqual([]);
    });

    it('un archivo rechazado por la validación NO consume cupo (RF-04.4), ni aunque ya no quede cupo', async () => {
      const { limitador, caso } = armar();
      for (const archivo of [Buffer.from('no es imagen'), foto(100, 100), undefined]) {
        try {
          await caso.execute(actor, archivo);
        } catch {
          /* se espera el rechazo */
        }
      }
      expect(limitador.consultas).toEqual([]);
      limitador.respuesta = { permitido: false, esperaSegundos: 30 };
      expect(await codigoDe(caso.execute(actor, Buffer.from('no es imagen')))).toBe('FOTO_NO_ES_JPEG');
    });

    it('cuenta contra el usuario del token', async () => {
      const { limitador, caso } = armar();
      await caso.execute(actor, foto());
      expect(limitador.consultas).toEqual([USUARIO_A]);
    });
  });

  describe('fallos de infraestructura', () => {
    it('Storage no disponible al subir → 503 y no se guarda la fila', async () => {
      const { almacen, repo, caso } = armar();
      almacen.fallos.subir = true;
      expect(await codigoDe(caso.execute(actor, foto()))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
      expect(repo.filas.size).toBe(0);
    });

    it('falla la base tras subir: se borra el archivo nuevo y la foto anterior queda intacta (B16)', async () => {
      const { almacen, repo, caso } = armar();
      await caso.execute(actor, foto());
      const anterior = repo.filas.get(USUARIO_A)!.ruta;
      repo.fallos.guardar = true;
      expect(await codigoDe(caso.execute(actor, foto(600, 600)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
      expect(repo.filas.get(USUARIO_A)!.ruta).toBe(anterior);
      expect(almacen.rutasDe(USUARIO_A)).toEqual([anterior]);
    });

    it('falla la base y además falla borrar el archivo nuevo: igual responde el error original', async () => {
      const { almacen, repo, caso } = armar();
      repo.fallos.guardar = true;
      almacen.fallos.borrarRuta = true;
      expect(await codigoDe(caso.execute(actor, foto()))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    });

    it('no poder borrar archivos anteriores NO rompe el cambio', async () => {
      const { almacen, repo, caso } = armar();
      await caso.execute(actor, foto());
      almacen.fallos.borrarTodasMenos = true;
      const r = await caso.execute(actor, foto(700, 700));
      expect(r.tieneFoto).toBe(true);
      expect(almacen.rutasDe(USUARIO_A).length).toBe(2);
      expect(almacen.rutasDe(USUARIO_A)).toContain(repo.filas.get(USUARIO_A)!.ruta);
    });

    it('falla firmar: 503 (el cambio ya quedó guardado)', async () => {
      const { almacen, repo, caso } = armar();
      almacen.fallos.firmar = true;
      expect(await codigoDe(caso.execute(actor, foto()))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
      expect(repo.filas.has(USUARIO_A)).toBe(true);
    });
  });

  it('una foto de otro usuario nunca acaba en la carpeta de este', async () => {
    const { almacen, caso } = armar([[USUARIO_A, 'cliente'], [USUARIO_B, 'cliente']]);
    await caso.execute({ userId: USUARIO_B, rol: 'cliente' }, foto());
    expect(almacen.rutasDe(USUARIO_A)).toEqual([]);
    expect(almacen.rutasDe(USUARIO_B).length).toBe(1);
  });
});

// HU44 · RF-15 — Cambiar la foto de un CONDUCTOR no lo deja sin foto en NINGÚN momento: antes de cada operación del almacén o de la base,
// la fila existe y apunta a un archivo que existe. (Se sube el nuevo, se cambia la fila y solo después se borra el anterior.)
describe('HU44 · cambiar la foto del conductor nunca lo deja sin foto', () => {
  class AlmacenVigilado extends AlmacenEnMemoria {
    constructor(private readonly vigilar: () => void) {
      super();
    }
    async subir(ruta: string, contenido: Buffer) {
      this.vigilar();
      await super.subir(ruta, contenido);
    }
    async borrarTodasMenos(userId: string, vigente: string | null) {
      this.vigilar();
      await super.borrarTodasMenos(userId, vigente);
    }
    async borrarRuta(ruta: string) {
      this.vigilar();
      await super.borrarRuta(ruta);
    }
  }
  class RepoVigilado extends RepositorioEnMemoria {
    constructor(private readonly vigilar: () => void) {
      super();
    }
    async guardar(userId: string, rol: 'cliente' | 'conductor', ruta: string) {
      this.vigilar();
      await super.guardar(userId, rol, ruta);
    }
  }
  const conductor = { userId: USUARIO_A, rol: 'conductor' };

  function armarVigilado() {
    const comprobaciones: boolean[] = [];
    const ref: { repo?: RepoVigilado; almacen?: AlmacenVigilado } = {};
    const vigilar = () => {
      const fila = ref.repo!.filas.get(USUARIO_A);
      comprobaciones.push(fila !== undefined && ref.almacen!.objetos.has(fila.ruta));
    };
    const repo = new RepoVigilado(vigilar);
    const almacen = new AlmacenVigilado(vigilar);
    ref.repo = repo;
    ref.almacen = almacen;
    const caso = new CambiarMiFotoUseCase(new PerfilesEnMemoria([[USUARIO_A, 'conductor']]), repo, almacen, new LimitadorFijo(), new CerrojoPorUsuario());
    return { repo, almacen, caso, comprobaciones };
  }

  it('en cada paso del cambio la foto vigente existe (fila y archivo)', async () => {
    const { repo, almacen, caso, comprobaciones } = armarVigilado();
    await caso.execute(conductor, foto()); // primera foto: aún no hay nada que proteger
    comprobaciones.length = 0;
    const anterior = repo.filas.get(USUARIO_A)!.ruta;
    await caso.execute(conductor, foto(640, 640));
    expect(comprobaciones.length).toBeGreaterThanOrEqual(3); // subir, guardar y borrar lo anterior
    expect(comprobaciones.every(Boolean)).toBe(true);
    expect(almacen.objetos.has(anterior)).toBe(false);
    expect(almacen.objetos.has(repo.filas.get(USUARIO_A)!.ruta)).toBe(true);
  });

  it('si el cambio falla (almacén o base), conserva la foto anterior completa', async () => {
    const { repo, almacen, caso } = armarVigilado();
    await caso.execute(conductor, foto());
    const anterior = repo.filas.get(USUARIO_A)!.ruta;
    almacen.fallos.subir = true;
    expect(await codigoDe(caso.execute(conductor, foto(640, 640)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    almacen.fallos.subir = false;
    repo.fallos.guardar = true;
    expect(await codigoDe(caso.execute(conductor, foto(640, 640)))).toBe('ALMACENAMIENTO_NO_DISPONIBLE');
    expect(repo.filas.get(USUARIO_A)!.ruta).toBe(anterior);
    expect(almacen.rutasDe(USUARIO_A)).toEqual([anterior]);
  });

  it('una foto inválida no toca la foto vigente', async () => {
    const { repo, almacen, caso } = armarVigilado();
    await caso.execute(conductor, foto());
    const anterior = repo.filas.get(USUARIO_A)!.ruta;
    expect(await codigoDe(caso.execute(conductor, Buffer.from('no es una foto')))).toBe('FOTO_NO_ES_JPEG');
    expect(repo.filas.get(USUARIO_A)!.ruta).toBe(anterior);
    expect(almacen.rutasDe(USUARIO_A)).toEqual([anterior]);
  });
});
