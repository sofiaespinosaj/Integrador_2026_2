export interface RecordatorioLavado {
  id?: string;
  clienteId: string;
  userId: string;
  ultimoServicioId?: string | null;
  diasPromedio: number;
  diasDesdeUltimoLavado: number;
  climaDescripcion: string;
  titulo: string;
  mensaje: string;
  ruta: string;
  leida?: boolean;
  enviadoEmail?: boolean;
  createdAt?: string;
}

export interface ClienteParaRecordatorio {
  id: string;
  userId: string;
  nombre: string;
  apellido: string;
  correo: string;
  recibirRecordatoriosLavado: boolean;
}

export interface ServicioCompletado {
  id: string;
  clienteId: string;
  fechaHoraRecogida: string;
  latitudRecogida?: number | null;
  longitudRecogida?: number | null;
  direccionRecogida?: string | null;
  createdAt?: string;
}

export interface PronosticoClimaItem {
  dt?: number;
  dt_txt?: string;
  weather?: Array<{
    id: number;
    main: string;
    description: string;
    icon?: string;
  }>;
  pop?: number;
  rain?: Record<string, number>;
}

export interface EvaluacionClimaResultado {
  favorable: boolean;
  descripcion: string;
  motivoPostergacion?: string;
}

/**
 * Frecuencia estándar por defecto cuando el cliente solo cuenta con 1 servicio finalizado histórico.
 */
export const DIAS_PROMEDIO_POR_DEFECTO = 15;

/**
 * Calcula la frecuencia habitual o días promedio transcurridos entre lavados anteriores.
 * Requiere servicios ordenados cronológicamente (ascendente por fecha de recogida).
 */
export function calcularFrecuenciaPromedioDias(servicios: ServicioCompletado[]): number {
  if (servicios.length <= 1) {
    return DIAS_PROMEDIO_POR_DEFECTO;
  }

  const primerServicio = new Date(servicios[0].fechaHoraRecogida).getTime();
  const ultimoServicio = new Date(servicios[servicios.length - 1].fechaHoraRecogida).getTime();

  if (isNaN(primerServicio) || isNaN(ultimoServicio) || ultimoServicio <= primerServicio) {
    return DIAS_PROMEDIO_POR_DEFECTO;
  }

  const diasTotales = (ultimoServicio - primerServicio) / (1000 * 60 * 60 * 24);
  const intervalos = servicios.length - 1;
  const promedio = Math.round(diasTotales / intervalos);

  return promedio > 0 ? promedio : 1;
}

/**
 * Evalúa si el pronóstico meteorológico es favorable para el lavado en los próximos días.
 * Si detecta códigos de lluvia/tormenta (2xx, 3xx, 5xx) o probabilidad alta de precipitaciones (pop >= 0.4),
 * pospone el recordatorio para evitar sugerir el lavado en días lluviosos.
 */
export const UMBRAL_PROBABILIDAD_LLUVIA_DEFAULT = 0.5; // 50%

export function evaluarClimaParaLavado(
  itemsPronostico: PronosticoClimaItem[],
  umbralProbabilidad: number = UMBRAL_PROBABILIDAD_LLUVIA_DEFAULT,
): EvaluacionClimaResultado {
  if (!itemsPronostico || itemsPronostico.length === 0) {
    // Si no hay datos, asumimos condiciones neutras favorables
    return {
      favorable: true,
      descripcion: 'Clima despejado y favorable',
    };
  }

  // Evaluar hasta las próximas 48-72 horas (los primeros 16 intervalos de 3h representan 48h)
  const horizonte = itemsPronostico.slice(0, 16);

  for (const item of horizonte) {
    const weather = item.weather?.[0];
    const codigoClima = weather?.id ?? 800;
    const pop = item.pop ?? 0;
    const lluviaRegistrada = item.rain && Object.values(item.rain).some((val) => val > 0.1);

    // Tormentas (2xx) o lluvia torrencial / intensa (>= 502)
    const esTormentaOFuerte =
      (codigoClima >= 200 && codigoClima < 300) || (codigoClima >= 502 && codigoClima < 600);

    // Lluvia ligera (500, 501) o llovizna (3xx)
    const esLluviaLigera =
      (codigoClima >= 300 && codigoClima < 400) || codigoClima === 500 || codigoClima === 501;

    const posponerPorTormenta = esTormentaOFuerte && pop >= 0.3;
    const posponerPorLluviaLigera = esLluviaLigera && pop >= umbralProbabilidad;
    const posponerPorAltaProbabilidad = pop >= umbralProbabilidad;

    if (posponerPorTormenta || posponerPorLluviaLigera || posponerPorAltaProbabilidad || lluviaRegistrada) {
      const descLluvia = weather?.description || 'lluvias previstas';
      return {
        favorable: false,
        descripcion: descLluvia,
        motivoPostergacion: `Pronóstico de ${descLluvia} (probabilidad ${Math.round(pop * 100)}%). Recordatorio pospuesto.`,
      };
    }
  }

  // Si ninguno de los intervalos indicó lluvia, el clima es favorable
  const primerItem = horizonte[0]?.weather?.[0];
  const descripcionClima = primerItem?.description
    ? primerItem.description.charAt(0).toUpperCase() + primerItem.description.slice(1)
    : 'Soleado y despejado';

  return {
    favorable: true,
    descripcion: descripcionClima,
  };
}

