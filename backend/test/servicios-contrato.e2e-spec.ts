import type { INestApplication } from '@nestjs/common';
import type { CryptoKey } from 'jose';
import request from 'supertest';
import { ACEPTO_TODO, crearApp, crearLlaves, emitirToken, gatewayFalso, reposLegalFalsos } from './helpers.js';

// Contrato real del catálogo, de punta a punta: AppModule con el SupabaseServiciosGateway REAL
// (solo se simula el cliente de Supabase). Las filas son las que devuelve la base de datos
// (capturadas el 2026-10-04): precio_base llega como número JSON.
const { FILAS_REALES, FILAS_NUMERIC_COMO_TEXTO } = vi.hoisted(() => ({
  FILAS_REALES: [
    { id: '29ecfd52-242c-4488-8ce8-a64c84b47b57', nombre: 'Lavado Básico', descripcion: 'Limpieza exterior con champú y aspirado interior rápido.', precio_base: 30000, created_at: '2026-09-28T00:12:51.399576+00:00', activo: true },
    { id: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca', nombre: 'Estándar', descripcion: 'Lavado exterior e interior básico. [Descripción provisional de prueba]', precio_base: 45000, created_at: '2026-10-04T19:37:16.526356+00:00', activo: true },
    { id: 'f9a3ef53-1e0c-46a1-b654-6a4a7086b503', nombre: 'Lavado Premium', descripcion: 'Lavado completo, encerado, limpieza de tapicería y desinfección.', precio_base: 60000, created_at: '2026-09-28T00:12:51.399576+00:00', activo: true },
    { id: 'a659c489-669c-4730-bd7b-12670a7eb4d0', nombre: '10/10', descripcion: null, precio_base: 90000, created_at: '2026-10-04T19:37:16.526356+00:00', activo: true },
  ],
  // Un `numeric` de Postgres puede llegar como texto según el driver o la configuración.
  FILAS_NUMERIC_COMO_TEXTO: [
    { id: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca', nombre: 'Estándar', descripcion: null, precio_base: '45000.00' },
  ],
}));

const filasDelMock = vi.hoisted(() => ({ actuales: [] as unknown[] }));
vi.mock('@supabase/supabase-js', () => ({
  createClient: vi.fn(() => ({
    from: () => ({
      select: () => ({ eq: () => ({ order: async () => ({ data: filasDelMock.actuales, error: null }) }) }),
    }),
  })),
}));

describe('HU05 contrato de GET /servicios/catalogo con el gateway real (e2e)', () => {
  let llave: CryptoKey;
  let jwks: Awaited<ReturnType<typeof crearLlaves>>['jwks'];
  let app: INestApplication;

  beforeAll(async () => {
    ({ privateKey: llave, jwks } = await crearLlaves());
  });
  beforeEach(async () => {
    app = await crearApp(gatewayFalso(), jwks, reposLegalFalsos({ 'user-1': ACEPTO_TODO }));
  });
  afterEach(() => app.close());

  const pedirCatalogo = async () =>
    request(app.getHttpServer()).get('/servicios/catalogo').set('Authorization', `Bearer ${await emitirToken(llave, 'cliente')}`);

  it('devuelve precioBase como número y solo id, nombre, descripcion y precioBase', async () => {
    filasDelMock.actuales = FILAS_REALES;
    const res = await pedirCatalogo();
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(4);
    for (const tipo of res.body) {
      expect(Object.keys(tipo).sort()).toEqual(['descripcion', 'id', 'nombre', 'precioBase']);
      expect(typeof tipo.precioBase).toBe('number');
      expect(Number.isFinite(tipo.precioBase)).toBe(true);
    }
    expect(res.body.map((t: { nombre: string; precioBase: number }) => [t.nombre, t.precioBase])).toEqual([
      ['Lavado Básico', 30000],
      ['Estándar', 45000],
      ['Lavado Premium', 60000],
      ['10/10', 90000],
    ]);
  });

  it('no deja pasar las claves viejas ni columnas internas (precio_base, created_at, activo)', async () => {
    filasDelMock.actuales = FILAS_REALES;
    const texto = JSON.stringify((await pedirCatalogo()).body);
    for (const clave of ['precio_base', 'created_at', 'activo']) expect(texto).not.toContain(clave);
  });

  it('convierte un numeric que llega como texto en número', async () => {
    filasDelMock.actuales = FILAS_NUMERIC_COMO_TEXTO;
    const res = await pedirCatalogo();
    expect(res.body).toEqual([{ id: '622b0ea0-ee12-421c-8f54-bb1ee48dc6ca', nombre: 'Estándar', descripcion: null, precioBase: 45000 }]);
    expect(typeof res.body[0].precioBase).toBe('number');
  });
});
