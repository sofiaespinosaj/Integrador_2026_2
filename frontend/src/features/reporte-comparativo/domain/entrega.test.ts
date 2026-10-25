import { describe, expect, it } from 'vitest';
import { estadoBotonEntrega } from '@/features/inspeccion/domain/inspeccionFinal';
import {
  MOTIVO_COMPROBANDO_REPORTE,
  MOTIVO_CON_DESACUERDO,
  MOTIVO_ESPERANDO_AL_CLIENTE,
  MOTIVO_PRIMERO_CONFIRMAR,
  MOTIVO_REPORTE_NO_COMPROBADO,
  estadoEntregaConReporte,
} from './entrega';

// HU19 · T58 · RH19-50, CA 36 — El botón «Confirmar Entrega del Vehículo» FALLA CERRADO: además de la inspección final cerrada (HU18), exige el reporte comparativo VALIDADO por el
// cliente o RESUELTO por administración. Es una ayuda de interfaz: el candado real es el del backend (capa 1) y ES426 (capa 2). Si la final no está lista, se conserva el mensaje
// de la final (es el primer paso). Todo en español y sin «null», «undefined» ni «NaN».
const finalLista = estadoBotonEntrega('ok', { iniciada: true, cerrada: true, cubiertos: 10, total: 10, puedeCerrar: true });
const finalPendiente = estadoBotonEntrega('ok', { iniciada: true, cerrada: false, cubiertos: 3, total: 10, puedeCerrar: false });
const finalConError = estadoBotonEntrega('error', null);

describe('con la inspección final NO lista, manda el mensaje de la final (primer paso)', () => {
  it('sin cerrar o sin poder comprobarla: se conserva tal cual, sin importar el reporte', () => {
    expect(estadoEntregaConReporte(finalPendiente, 'ok', 'validado_cliente')).toEqual(finalPendiente);
    expect(estadoEntregaConReporte(finalConError, 'ok', 'resuelto_admin')).toEqual(finalConError);
    expect(estadoEntregaConReporte(finalPendiente, 'error', null)).toEqual(finalPendiente);
  });
});

describe('con la final cerrada, decide el reporte comparativo', () => {
  it('validado por el cliente o resuelto por administración: habilitado', () => {
    for (const estado of ['validado_cliente', 'resuelto_admin'] as const) {
      expect(estadoEntregaConReporte(finalLista, 'ok', estado)).toEqual({ habilitado: true, motivo: null, accion: 'ninguna' });
    }
  });

  it('comprobando: deshabilitado, sin acción', () => {
    expect(estadoEntregaConReporte(finalLista, 'cargando', null)).toEqual({ habilitado: false, motivo: MOTIVO_COMPROBANDO_REPORTE, accion: 'ninguna' });
  });

  it('no se pudo comprobar (error, o «ok» sin datos, o un valor desconocido): deshabilitado con «Reintentar»; nunca se asume que está validado', () => {
    for (const [comp, estado] of [['error', null], ['ok', null], ['ok', 'inventado'], ['raro', 'validado_cliente']] as const) {
      expect(estadoEntregaConReporte(finalLista, comp as never, estado as never), `${comp}/${estado}`).toEqual({ habilitado: false, motivo: MOTIVO_REPORTE_NO_COMPROBADO, accion: 'reintentar' });
    }
  });

  it('sin reporte, en generación o en borrador: «primero confirma el reporte», con acceso al reporte', () => {
    for (const estado of ['sin_reporte', 'generando', 'borrador_ia', 'borrador_manual'] as const) {
      expect(estadoEntregaConReporte(finalLista, 'ok', estado), estado).toEqual({ habilitado: false, motivo: MOTIVO_PRIMERO_CONFIRMAR, accion: 'abrir_reporte' });
    }
  });

  it('confirmado por el conductor: esperando al cliente (el silencio nunca valida); el administrador lo resuelve si hay desacuerdo', () => {
    expect(estadoEntregaConReporte(finalLista, 'ok', 'confirmado_conductor')).toEqual({ habilitado: false, motivo: MOTIVO_ESPERANDO_AL_CLIENTE, accion: 'abrir_reporte' });
    expect(estadoEntregaConReporte(finalLista, 'ok', 'con_desacuerdo')).toEqual({ habilitado: false, motivo: MOTIVO_CON_DESACUERDO, accion: 'abrir_reporte' });
  });

  it('los motivos están en español, son distintos entre sí y no hablan de la inspección', () => {
    const motivos = [MOTIVO_COMPROBANDO_REPORTE, MOTIVO_CON_DESACUERDO, MOTIVO_ESPERANDO_AL_CLIENTE, MOTIVO_PRIMERO_CONFIRMAR, MOTIVO_REPORTE_NO_COMPROBADO];
    expect(new Set(motivos).size).toBe(motivos.length);
    for (const m of motivos) {
      expect(m).not.toMatch(/undefined|null|NaN/);
      expect(m).not.toMatch(/inspecci/i);
    }
    expect(MOTIVO_CON_DESACUERDO).toMatch(/administraci/i);
    expect(MOTIVO_ESPERANDO_AL_CLIENTE).toMatch(/cliente/);
  });
});
