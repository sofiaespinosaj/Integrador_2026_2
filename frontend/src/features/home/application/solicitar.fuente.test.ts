import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// «Solicitar servicio» en Inicio debe comportarse exactamente como «Reservar lavado»: mismas reglas, mismo contexto,
// misma ruta y ninguna pre-comprobación propia (el máximo de servicios activos lo valida el servidor al crear).
// Si alguien agrega una pre-comprobación en `reservar-lavado`, esta prueba y el README obligan a replicarla aquí.
const leer = (relativa: string) => readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('Inicio solicita igual que «Reservar lavado»', () => {
  const hook = sinComentarios(leer('./useHomeCliente.ts'));
  const decision = sinComentarios(leer('../domain/solicitar.ts'));
  const reservar = sinComentarios(leer('../../../app/(app)/reservar-lavado.tsx'));

  it('decide con las mismas funciones que la pantalla de reservar', () => {
    for (const fuente of [decision, reservar]) {
      expect(fuente).toContain('construirSeleccion');
      expect(fuente).toContain('tipoSeleccionable');
    }
    expect(hook).toContain('decidirSolicitud(tipo, seleccionado)');
  });

  it('guarda la selección en el mismo contexto y sigue a la misma ruta', () => {
    expect(hook).toContain('useSeleccionLavado');
    expect(hook).toContain('guardar(decision.seleccion)');
    expect(hook).toContain("router.push('/solicitar/direccion' as Href)");
    expect(reservar).toMatch(/router\.push\([`'"]\/solicitar\/direccion/);
  });

  it('sin vehículo avisa con un solo botón y lleva a registrar uno', () => {
    expect(hook).toContain("Alert.alert('Agrega tu vehículo'");
    expect(hook).toContain("text: 'Continuar'");
    expect(hook).toContain("router.push('/escanear-tarjeta' as never)");
  });

  it('no hay pre-comprobaciones propias: ni reglas ni máximo de activos, y la pantalla de reservar tampoco las tiene', () => {
    expect(hook).not.toMatch(/getReglas|maxActivas/);
    expect(reservar).not.toMatch(/getReglas|maxActivas/);
  });

  it('el botón se apaga mientras no se sepa qué vehículos hay', () => {
    expect(hook).toContain('solicitarDeshabilitado: vehiculos.estado.datos === null');
  });
});
