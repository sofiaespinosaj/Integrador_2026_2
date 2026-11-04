import { Injectable } from '@nestjs/common';
import { Reloj } from '../domain/reloj.js';
import { REGLAS_SOLICITUD } from '../domain/reglas-solicitud.js';

// Respuesta de GET /servicios/reglas: las reglas vigentes y la hora del servidor (UTC), para que la app
// calcule las franjas sin depender del reloj del celular.
export interface ReglasConHoraDelServidor {
  ahoraUtc: string;
  zonaHoraria: string;
  utcOffsetMinutos: number;
  plazoMinimoMinutos: number;
  horizonteDias: number;
  franjaMinutos: number;
  diasHabiles: number[];
  horario: { desde: string; hasta: string };
  maxActivas: number;
  direccion: { min: number; max: number };
  indicacionesMax: number;
  notasMax: number;
}

@Injectable()
export class ObtenerReglasUseCase {
  constructor(private readonly reloj: Reloj) {}

  execute(): ReglasConHoraDelServidor {
    const r = REGLAS_SOLICITUD;
    return {
      ahoraUtc: this.reloj.ahora().toISOString(),
      zonaHoraria: r.zonaHoraria,
      utcOffsetMinutos: r.utcOffsetMinutos,
      plazoMinimoMinutos: r.plazoMinimoMinutos,
      horizonteDias: r.horizonteDias,
      franjaMinutos: r.franjaMinutos,
      diasHabiles: [...r.diasHabiles],
      horario: { ...r.horario },
      maxActivas: r.maxActivas,
      direccion: { ...r.direccion },
      indicacionesMax: r.indicacionesMax,
      notasMax: r.notasMax,
    };
  }
}
