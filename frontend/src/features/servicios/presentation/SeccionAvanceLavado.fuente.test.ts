import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string) =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');

describe('SeccionAvanceLavado (HU17)', () => {
  const codigo = leer('./SeccionAvanceLavado.tsx');

  it('exporta el componente SeccionAvanceLavado', () => {
    expect(codigo).toContain('export function SeccionAvanceLavado');
  });

  it('recibe estadoActual, evidencias, cargando, error y callback onReintentar', () => {
    expect(codigo).toContain('estadoActual: string;');
    expect(codigo).toContain('evidencias: EvidenciaLavadoCliente[];');
    expect(codigo).toContain('cargando: boolean;');
    expect(codigo).toContain('error: string | null;');
    expect(codigo).toContain('onReintentar?: () => void;');
  });

  it('identifica estados de lavado completado frente a lavado en proceso', () => {
    expect(codigo).toContain("estadoActual === 'lavado_terminado'");
    expect(codigo).toContain("estadoActual === 'en_camino_regreso'");
    expect(codigo).toContain("estadoActual === 'vehiculo_entregado'");
    expect(codigo).toContain("estadoActual === 'servicio_finalizado'");
    expect(codigo).toContain('Lavado completado');
    expect(codigo).toContain('Avance del lavado');
  });

  it('muestra conteos diferenciados de fotografías y clips de video', () => {
    expect(codigo).toContain("e.tipo === 'foto'");
    expect(codigo).toContain("e.tipo === 'video'");
    expect(codigo).toContain('totalFotos');
    expect(codigo).toContain('totalVideos');
  });

  it('integra el visor interactivo a pantalla completa ModalVisorEvidencias', () => {
    expect(codigo).toContain('<ModalVisorEvidencias');
    expect(codigo).toContain('visible={visorVisible}');
    expect(codigo).toContain('indiceInicial={indiceSeleccionado}');
    expect(codigo).toContain('onCerrar={() => setVisorVisible(false)}');
  });

  it('renderiza miniaturas con badges para distinguir entre foto y video', () => {
    expect(codigo).toContain('badgeMedioFoto');
    expect(codigo).toContain('badgeMedioVideo');
    expect(codigo).toContain("esVideo ? 'Video' : 'Foto'");
  });

  it('renderiza un contenedor dedicado con icono y etiqueta para clips de video', () => {
    expect(codigo).toContain('miniaturaVideo');
    expect(codigo).toContain('Clip de video');
  });
});
