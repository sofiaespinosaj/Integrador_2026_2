import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { AlmacenFotos } from '../src/inspecciones/application/almacen-fotos.js';
import { InspeccionesRepositorio } from '../src/inspecciones/application/inspecciones.repositorio.js';
import { ValidadorCalidadImagen } from '../src/inspecciones/application/validador-calidad-imagen.js';
import {
  AlmacenFotosMemoria,
  InspeccionesRepositorioMemoria,
  ValidadorCalidadFalso,
  resultadoAceptable,
} from '../src/inspecciones/testing/repositorio-en-memoria.js';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, estadoCuentaVacio, gatewayFalso, reposLegalFalsos } from './helpers.js';

// HU13 · T31 · e2e con mocks (credenciales y base falsas: nunca llega a Supabase). Guards reales, controlador real, casos de uso
// reales; repositorio, almacén y validador en memoria.
const SERVICIO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const OTRO_SERVICIO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const INEXISTENTE = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CLAVE = '11111111-1111-4111-8111-111111111111';
const CLAVE_2 = '22222222-2222-4222-8222-222222222222';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

type Rol = Parameters<typeof emitirToken>[1];

describe('HU13 inspección fotográfica (e2e)', () => {
  let app: INestApplication;
  let llave: CryptoKey;
  let repo: InspeccionesRepositorioMemoria;
  let validador: ValidadorCalidadFalso;
  let almacen: AlmacenFotosMemoria;

  beforeEach(async () => {
    const llaves = await crearLlaves();
    llave = llaves.privateKey;
    repo = new InspeccionesRepositorioMemoria();
    repo.agregarServicio({ id: SERVICIO, estado: 'inspeccion_inicial', conductorUserId: 'cond-1' });
    repo.agregarServicio({ id: OTRO_SERVICIO, estado: 'inspeccion_inicial', conductorUserId: 'cond-1' });
    validador = new ValidadorCalidadFalso(resultadoAceptable());
    almacen = new AlmacenFotosMemoria();
    app = await crearApp(
      gatewayFalso(),
      llaves.jwks,
      reposLegalFalsos({ 'cond-1': ACEPTO_TODO, 'cond-2': ACEPTO_TODO, 'cli-1': ACEPTO_TODO, 'adm-1': ACEPTO_TODO }),
      (b) =>
        b
          .overrideProvider(InspeccionesRepositorio)
          .useValue(repo)
          .overrideProvider(AlmacenFotos)
          .useValue(almacen)
          .overrideProvider(ValidadorCalidadImagen)
          .useValue(validador),
      estadoCuentaVacio(),
    );
  });
  afterEach(() => app.close());

  const con = async (rol: Rol, sub: string) => `Bearer ${await emitirToken(llave, rol, sub)}`;
  const get = async (ruta: string, rol: Rol, sub: string) => request(app.getHttpServer()).get(ruta).set('Authorization', await con(rol, sub));
  const post = async (ruta: string, rol: Rol, sub: string, cuerpo: object = {}) =>
    request(app.getHttpServer()).post(ruta).set('Authorization', await con(rol, sub)).send(cuerpo);
  const subir = async (rol: Rol, sub: string, servicio = SERVICIO, clave = CLAVE, angulo = 'frontal') =>
    request(app.getHttpServer())
      .post(`/servicios/${servicio}/inspeccion/fotos`)
      .set('Authorization', await con(rol, sub))
      .field('angulo', angulo)
      .field('claveToma', clave)
      .attach('file', JPEG, { filename: 'f.jpg', contentType: 'image/jpeg' });

  it('anónimo → 401', async () => {
    const res = await request(app.getHttpServer()).get(`/servicios/${SERVICIO}/inspeccion`);
    expect(res.status).toBe(401);
  });

  it('cliente → 403 en lectura y en escritura', async () => {
    expect((await get(`/servicios/${SERVICIO}/inspeccion`, 'cliente', 'cli-1')).status).toBe(403);
    expect((await post(`/servicios/${SERVICIO}/inspeccion`, 'cliente', 'cli-1')).status).toBe(403);
    expect((await subir('cliente', 'cli-1')).status).toBe(403);
  });

  it('administrador: lee (200) pero no escribe (403)', async () => {
    expect((await get(`/servicios/${SERVICIO}/inspeccion`, 'admin', 'adm-1')).status).toBe(200);
    expect((await post(`/servicios/${SERVICIO}/inspeccion`, 'admin', 'adm-1')).status).toBe(403);
    expect((await post(`/servicios/${SERVICIO}/inspeccion/cerrar`, 'admin', 'adm-1')).status).toBe(403);
  });

  it('otro conductor y servicio inexistente → 404 con el MISMO cuerpo', async () => {
    const ajeno = await get(`/servicios/${SERVICIO}/inspeccion`, 'conductor', 'cond-2');
    const inexistente = await get(`/servicios/${INEXISTENTE}/inspeccion`, 'conductor', 'cond-1');
    expect(ajeno.status).toBe(404);
    expect(inexistente.status).toBe(404);
    expect(ajeno.body).toEqual(inexistente.body);
  });

  it('el conductor asignado abre, sube (201), reintenta (200) y no se duplica', async () => {
    expect((await post(`/servicios/${SERVICIO}/inspeccion`, 'conductor', 'cond-1')).status).toBe(200);
    const a = await subir('conductor', 'cond-1');
    expect(a.status).toBe(201);
    expect(a.body.foto).toMatchObject({ angulo: 'frontal', intento: 1, estado: 'subida' });
    expect(JSON.stringify(a.body)).not.toMatch(/ruta|foto_url|\.jpg/);
    const b = await subir('conductor', 'cond-1');
    expect(b.status).toBe(200);
    expect(b.body.foto.id).toBe(a.body.foto.id);
    expect(almacen.objetos.size).toBe(1);
  });

  it('ángulo inválido → 400 con code; servicio en otro estado → 409', async () => {
    const mal = await subir('conductor', 'cond-1', SERVICIO, CLAVE, 'inventado');
    expect([mal.status, mal.body.code]).toEqual([400, 'ANGULO_NO_VALIDO']);
    repo.cambiarEstadoServicio(SERVICIO, 'en_camino_lavadero');
    const otro = await subir('conductor', 'cond-1');
    expect([otro.status, otro.body.code]).toEqual([409, 'ESTADO_SERVICIO_INVALIDO']);
  });

  it('un campo no permitido en el cuerpo (userId) → 400 por el pipe global', async () => {
    const res = await request(app.getHttpServer())
      .post(`/servicios/${SERVICIO}/inspeccion/fotos`)
      .set('Authorization', await con('conductor', 'cond-1'))
      .field('angulo', 'frontal')
      .field('claveToma', CLAVE)
      .field('userId', 'otro')
      .attach('file', JPEG, { filename: 'f.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(400);
  });

  it('foto de más de 5 MB → 413 FOTO_MUY_GRANDE en español', async () => {
    const res = await request(app.getHttpServer())
      .post(`/servicios/${SERVICIO}/inspeccion/fotos`)
      .set('Authorization', await con('conductor', 'cond-1'))
      .field('angulo', 'frontal')
      .field('claveToma', CLAVE)
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 10, 1), { filename: 'g.jpg', contentType: 'image/jpeg' });
    expect(res.status).toBe(413);
    expect(res.body.code).toBe('FOTO_MUY_GRANDE');
  });

  it('falla dura del validador (no es JPEG) → 415 y no se guarda nada', async () => {
    validador.resultado = {
      guardable: false,
      limpio: null,
      aceptable: false,
      metricas: null,
      problemas: [],
      fallaDura: { codigo: 'FOTO_NO_ES_JPEG', texto: 'El archivo no es una foto válida.', dura: true },
    };
    const res = await subir('conductor', 'cond-1');
    expect([res.status, res.body.code]).toEqual([415, 'FOTO_NO_ES_JPEG']);
    expect(almacen.objetos.size).toBe(0);
  });

  it('confirmar con foto de OTRO servicio → 404 igual que inexistente; la propia → 200 y de nuevo 200', async () => {
    const propia = (await subir('conductor', 'cond-1')).body.foto.id as string;
    const deOtro = (await subir('conductor', 'cond-1', OTRO_SERVICIO, CLAVE_2)).body.foto.id as string;
    const ajena = await post(`/servicios/${SERVICIO}/inspeccion/fotos/${deOtro}/confirmar`, 'conductor', 'cond-1');
    const nada = await post(`/servicios/${SERVICIO}/inspeccion/fotos/${INEXISTENTE}/confirmar`, 'conductor', 'cond-1');
    expect(ajena.status).toBe(404);
    expect(ajena.body).toEqual(nada.body);
    expect((await post(`/servicios/${SERVICIO}/inspeccion/fotos/${propia}/confirmar`, 'conductor', 'cond-1')).status).toBe(200);
    expect((await post(`/servicios/${SERVICIO}/inspeccion/fotos/${propia}/confirmar`, 'conductor', 'cond-1')).status).toBe(200);
  });

  it('cerrar sin obligatorios → 409 con la lista; la URL firmada vale 180 s y un cliente no la pide', async () => {
    const foto = (await subir('conductor', 'cond-1')).body.foto.id as string;
    const cierre = await post(`/servicios/${SERVICIO}/inspeccion/cerrar`, 'conductor', 'cond-1');
    expect([cierre.status, cierre.body.code]).toEqual([409, 'FALTAN_OBLIGATORIOS']);
    expect(cierre.body.faltan).toContain('trasera');
    const url = await get(`/servicios/${SERVICIO}/inspeccion/fotos/${foto}/url`, 'conductor', 'cond-1');
    expect([url.status, url.body.expiraEnSegundos]).toEqual([200, 180]);
    expect((await get(`/servicios/${SERVICIO}/inspeccion/fotos/${foto}/url`, 'cliente', 'cli-1')).status).toBe(403);
  });

  it('un identificador que no es UUID → 400', async () => {
    expect((await get('/servicios/abc/inspeccion', 'conductor', 'cond-1')).status).toBe(400);
  });

  it('pasado el cupo de 20 subidas por minuto → 429 con Retry-After', async () => {
    const angulos = ['frontal', 'trasera', 'lateral_izquierdo', 'lateral_derecho', 'capo'];
    for (let i = 0; i < 20; i += 1) {
      const clave = `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`;
      const res = await subir('conductor', 'cond-1', SERVICIO, clave, angulos[i % angulos.length]);
      expect(res.status).toBe(201);
    }
    const res = await subir('conductor', 'cond-1', SERVICIO, '99999999-0000-4000-8000-000000000000', 'tablero');
    expect(res.status).toBe(429);
    expect(res.headers['retry-after']).toBeDefined();
  });
});
