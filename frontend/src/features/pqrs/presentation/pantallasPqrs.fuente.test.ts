import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

const sinComentarios = (codigo: string) =>
  codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/.*$/gm, '');

describe('HU30: Pantallas de PQRS (Frontend Móvil)', () => {
  describe('app/pqrs/index.tsx (Bandeja / Listado de PQRS del usuario)', () => {
    const codigo = sinComentarios(leer('../../../app/pqrs/index.tsx'));

    it('emplea FondoLavado con encabezado fijo y acción de volver', () => {
      expect(codigo).toContain('<FondoLavado');
      expect(codigo).toContain('encabezadoFijo');
      expect(codigo).toMatch(/onVolver=\{\(\)\s*=>\s*router\.replace\('\/\(app\)\/perfil'/);
    });

    it('obtiene las solicitudes del usuario delegando a pqrsApi.misPqrs', () => {
      expect(codigo).toMatch(/pqrsApi\s*\.misPqrs\(\)/);
      expect(codigo).toContain('useFocusEffect');
    });

    it('permite navegación a radicación (/pqrs/nueva) y al detalle (/pqrs/[id])', () => {
      expect(codigo).toMatch(/router\.push\('\/pqrs\/nueva'/);
      expect(codigo).toMatch(/router\.push\(`\/pqrs\/\$\{item\.id\}`/);
    });

    it('implementa filtros por estado (todas, pendientes, resueltas) y pull-to-refresh', () => {
      expect(codigo).toContain("filtro === 'pendientes'");
      expect(codigo).toContain("filtro === 'resueltas'");
      expect(codigo).toContain('RefreshControl');
    });

    it('gestiona estados visuales de carga, lista vacía y error con reintento', () => {
      expect(codigo).toContain('ActivityIndicator');
      expect(codigo).toContain('No tienes PQRS');
      expect(codigo).toContain('Reintentar');
    });
  });

  describe('app/pqrs/nueva.tsx (Formulario de radicación)', () => {
    const codigo = sinComentarios(leer('../../../app/pqrs/nueva.tsx'));

    it('integra los tipos válidos de PQRS (Petición, Queja, Reclamo, Sugerencia)', () => {
      expect(codigo).toContain("'peticion'");
      expect(codigo).toContain("'queja'");
      expect(codigo).toContain("'reclamo'");
      expect(codigo).toContain("'sugerencia'");
    });

    it('consulta servicios asociables del usuario con pqrsApi.serviciosAsociables', () => {
      expect(codigo).toMatch(/pqrsApi\s*\.serviciosAsociables\(\)/);
    });

    it('valida longitud de asunto y descripción y conecta esValido al botón', () => {
      expect(codigo).toContain('asunto.trim().length >= 3');
      expect(codigo).toContain('descripcion.trim().length >= 10');
      expect(codigo).toContain('deshabilitado={!esValido || radicando}');
    });

    it('envía los datos mediante pqrsApi.crear y presenta modal con número de radicado', () => {
      expect(codigo).toMatch(/pqrsApi\s*\.crear\(/);
      expect(codigo).toContain('radicadoExitoso');
      expect(codigo).toContain('#{radicadoExitoso}');
      expect(codigo).toContain('¡PQRS Radicada con Éxito!');
    });
  });

  describe('app/pqrs/[id].tsx (Detalle de radicado y respuesta oficial)', () => {
    const codigo = sinComentarios(leer('../../../app/pqrs/[id].tsx'));

    it('obtiene el ID de los parámetros de ruta y consulta pqrsApi.obtenerDetalle', () => {
      expect(codigo).toContain('useLocalSearchParams');
      expect(codigo).toMatch(/pqrsApi\s*\.obtenerDetalle\(id\)/);
    });

    it('muestra número de radicado, asunto, descripción y servicio si aplica', () => {
      expect(codigo).toMatch(/Radicado #\$\{pqrs\.radicado\}/);
      expect(codigo).toContain('{pqrs.asunto}');
      expect(codigo).toContain('{pqrs.descripcion}');
      expect(codigo).toContain('pqrs.servicio_id');
    });

    it('renderiza la respuesta oficial del administrador cuando está disponible', () => {
      expect(codigo).toContain('pqrs.respuesta_admin');
      expect(codigo).toContain('Respuesta Oficial del Administrador');
      expect(codigo).toContain('Equipo de Soporte LavaCarTi');
    });

    it('muestra estado en trámite si la solicitud aún no ha sido resuelta', () => {
      expect(codigo).toContain('Respuesta en trámite');
    });
  });
});
