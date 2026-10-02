import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DiditApiClient } from '../../didit/infrastructure/didit-api.client.js';
import { RetencionBiometricosService } from './retencion-biometricos.service.js';
import type { MarcaRetencion, RetencionRepository } from './retencion.repository.js';

const DIA_MS = 24 * 60 * 60 * 1000;
// «Hoy» simulado de las pruebas.
const AHORA = new Date('2026-11-15T08:00:00.000Z');
const haceDias = (dias: number, extraMs = 0) => new Date(AHORA.getTime() - dias * DIA_MS + extraMs);

interface Fila {
  id: string;
  userId: string;
  createdAt: Date;
  diditSessionId: string | null;
  resultado: string;
  fotoPath: string;
  fotosEliminadasAt?: Date;
  borradoDiditAt?: Date;
  borradoError?: string | null;
}

// Repositorio en memoria con la misma regla que la consulta real: created_at <= corte y sin fotos_eliminadas_at.
function repoEnMemoria(filas: Fila[]) {
  const perfilesBorrados: { userId: string; corte: Date }[] = [];
  const repo = {
    vencidas: vi.fn(async (corte: Date) =>
      filas
        .filter((f) => f.createdAt.getTime() <= corte.getTime() && !f.fotosEliminadasAt)
        .map((f) => ({ id: f.id, userId: f.userId, diditSessionId: f.diditSessionId })),
    ),
    borrarFotoVerificacion: vi.fn(async (id: string) => {
      filas.find((f) => f.id === id)!.fotoPath = '';
    }),
    borrarFotosPerfil: vi.fn(async (userId: string, corte: Date) => {
      perfilesBorrados.push({ userId, corte });
    }),
    borrarArchivosIdentidad: vi.fn(async () => 0),
    marcar: vi.fn(async (id: string, marca: MarcaRetencion) => {
      const fila = filas.find((f) => f.id === id)!;
      if (marca.fotosEliminadasAt) fila.fotosEliminadasAt = marca.fotosEliminadasAt;
      if (marca.borradoDiditAt) fila.borradoDiditAt = marca.borradoDiditAt;
      if (marca.borradoError !== undefined) fila.borradoError = marca.borradoError;
    }),
  };
  return { repo, perfilesBorrados };
}

const fila = (id: string, createdAt: Date, diditSessionId: string | null = `sess_${id}`): Fila => ({
  id,
  userId: `user_${id}`,
  createdAt,
  diditSessionId,
  resultado: 'aprobado',
  fotoPath: `https://didit.me/${id}.jpg`,
});

const config = (dias?: string) => ({ get: vi.fn(() => dias) }) as unknown as ConfigService;

function servicioCon(filas: Fila[], dias?: string) {
  const { repo, perfilesBorrados } = repoEnMemoria(filas);
  const didit = { deleteSession: vi.fn().mockResolvedValue(undefined) };
  const service = new RetencionBiometricosService(
    repo as unknown as RetencionRepository,
    didit as unknown as DiditApiClient,
    config(dias),
  );
  return { service, repo, didit, perfilesBorrados };
}

describe('RetencionBiometricosService (fecha simulada)', () => {
  let logs: string[];

  beforeEach(() => {
    logs = [];
    for (const nivel of ['log', 'warn', 'error'] as const) {
      vi.spyOn(Logger.prototype, nivel).mockImplementation((mensaje: unknown) => {
        logs.push(String(mensaje));
      });
    }
  });
  afterEach(() => vi.restoreAllMocks());

  it('a los 30 días borra las fotos, pide el borrado a Didit y lo registra, sin cambiar el resultado (CA-13)', async () => {
    const filas = [fila('v30', haceDias(30))];
    const { service, didit, repo, perfilesBorrados } = servicioCon(filas);

    await expect(service.ejecutar(AHORA)).resolves.toEqual({ procesadas: 1, completas: 1, conError: 0 });

    expect(didit.deleteSession).toHaveBeenCalledWith('sess_v30');
    expect(filas[0]).toMatchObject({
      fotoPath: '',
      fotosEliminadasAt: AHORA,
      borradoDiditAt: AHORA,
      borradoError: null,
      resultado: 'aprobado',
    });
    expect(perfilesBorrados).toEqual([{ userId: 'user_v30', corte: haceDias(30) }]);
    expect(repo.borrarArchivosIdentidad).toHaveBeenCalledWith('user_v30');
  });

  it('a los 29 días (y 23 h 59 min) no toca nada (CA-14)', async () => {
    const filas = [fila('v29', haceDias(29)), fila('casi30', haceDias(30, 60_000))];
    const { service, didit, repo } = servicioCon(filas);

    await expect(service.ejecutar(AHORA)).resolves.toEqual({ procesadas: 0, completas: 0, conError: 0 });
    expect(didit.deleteSession).not.toHaveBeenCalled();
    expect(repo.borrarFotoVerificacion).not.toHaveBeenCalled();
    expect(repo.borrarFotosPerfil).not.toHaveBeenCalled();
    expect(filas.every((f) => f.fotoPath !== '' && !f.fotosEliminadasAt)).toBe(true);
  });

  it('procesa todo lo vencido, no solo lo del día (se pone al día tras estar apagado)', async () => {
    const filas = [fila('v31', haceDias(31)), fila('v90', haceDias(90)), fila('v10', haceDias(10))];
    const { service, didit } = servicioCon(filas);

    await expect(service.ejecutar(AHORA)).resolves.toMatchObject({ procesadas: 2, completas: 2 });
    expect(didit.deleteSession.mock.calls).toEqual([['sess_v31'], ['sess_v90']]);
    expect(filas[2].fotosEliminadasAt).toBeUndefined();
  });

  it('si Didit falla: borra lo nuestro, deja borrado_error y reintenta la siguiente vez (RF-22)', async () => {
    const filas = [fila('v40', haceDias(40))];
    const { service, didit } = servicioCon(filas);
    didit.deleteSession.mockRejectedValueOnce(new Error('HTTP 500'));

    await expect(service.ejecutar(AHORA)).resolves.toEqual({ procesadas: 1, completas: 0, conError: 1 });
    expect(filas[0]).toMatchObject({ fotoPath: '', borradoError: 'HTTP 500' });
    expect(filas[0].fotosEliminadasAt).toBeUndefined();
    expect(filas[0].borradoDiditAt).toBeUndefined();

    // Siguiente ejecución, un día después: Didit responde y queda registrado.
    const manana = new Date(AHORA.getTime() + DIA_MS);
    await expect(service.ejecutar(manana)).resolves.toEqual({ procesadas: 1, completas: 1, conError: 0 });
    expect(didit.deleteSession).toHaveBeenCalledTimes(2);
    expect(filas[0]).toMatchObject({ fotosEliminadasAt: manana, borradoDiditAt: manana, borradoError: null });
  });

  it('una verificación anterior a HU32 (sin session_id) se borra sin llamar a Didit', async () => {
    const filas = [fila('vieja', haceDias(45), null)];
    const { service, didit } = servicioCon(filas);

    await expect(service.ejecutar(AHORA)).resolves.toMatchObject({ completas: 1 });
    expect(didit.deleteSession).not.toHaveBeenCalled();
    expect(filas[0].fotosEliminadasAt).toEqual(AHORA);
    expect(filas[0].borradoDiditAt).toBeUndefined();
  });

  it('un error en una verificación no detiene las demás', async () => {
    const filas = [fila('a', haceDias(35)), fila('b', haceDias(35))];
    const { service, repo } = servicioCon(filas);
    repo.borrarFotosPerfil.mockRejectedValueOnce(new Error('No se pudieron borrar las fotos de clientes (500)'));

    await expect(service.ejecutar(AHORA)).resolves.toEqual({ procesadas: 2, completas: 1, conError: 1 });
    expect(filas[0].fotosEliminadasAt).toBeUndefined();
    expect(filas[1].fotosEliminadasAt).toEqual(AHORA);
  });

  it('una segunda ejecución el mismo día no vuelve a procesar lo ya borrado', async () => {
    const filas = [fila('v30', haceDias(30))];
    const { service, didit } = servicioCon(filas);
    await service.ejecutar(AHORA);
    await expect(service.ejecutar(AHORA)).resolves.toEqual({ procesadas: 0, completas: 0, conError: 0 });
    expect(didit.deleteSession).toHaveBeenCalledTimes(1);
  });

  it('respeta RETENCION_BIOMETRICOS_DIAS', async () => {
    const filas = [fila('v7', haceDias(7)), fila('v6', haceDias(6))];
    const { service } = servicioCon(filas, '7');
    await expect(service.ejecutar(AHORA)).resolves.toMatchObject({ procesadas: 1 });
    expect(filas[0].fotosEliminadasAt).toEqual(AHORA);
    expect(filas[1].fotosEliminadasAt).toBeUndefined();
  });

  it.each(['0', '-3', '2.5', 'treinta'])('RETENCION_BIOMETRICOS_DIAS=%s no es válido: no arranca', (dias) => {
    expect(() => servicioCon([], dias)).toThrow('RETENCION_BIOMETRICOS_DIAS debe ser un número entero');
  });

  it('el log solo lleva conteos e IDs de verificación (RNF-05)', async () => {
    const filas = [fila('v30', haceDias(30)), fila('v31', haceDias(31))];
    const { service, didit } = servicioCon(filas);
    didit.deleteSession.mockRejectedValueOnce(new Error('HTTP 503'));
    await service.ejecutar(AHORA);

    const texto = logs.join(' ');
    expect(texto).toContain('Retención: 2 verificaciones procesadas (1 completas, 1 con error)');
    for (const dato of ['https://', 'didit.me', 'user_v30', 'user_v31', 'sess_v30', 'sess_v31']) {
      expect(texto).not.toContain(dato);
    }
  });
});
