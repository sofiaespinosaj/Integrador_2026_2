import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  calcularFrecuenciaPromedioDias,
  evaluarClimaParaLavado,
  UMBRAL_PROBABILIDAD_LLUVIA_DEFAULT,
  type RecordatorioLavado,
} from '../domain/recordatorio.js';
import { SupabaseRecordatoriosRepository } from '../infrastructure/supabase-recordatorios.repository.js';
import { OpenWeatherService } from '../infrastructure/open-weather.service.js';
import { TwilioNotificationService } from '../../verificaciones/twilio-notification.service.js';

export interface ResumenEvaluacionRecordatorios {
  totalClientesEvaluados: number;
  recordatoriosGenerados: number;
  recordatoriosPospuestosClima: number;
  clientesOmitidosSinHistorial: number;
  clientesSinCumplirFrecuencia: number;
}

// Coordenadas de contingencia en caso de que un servicio no contenga coordenadas GPS (Centro Manizales)
const LAT_DEFAULT = 5.0689;
const LON_DEFAULT = -75.5174;

@Injectable()
export class EvaluarRecordatoriosUseCase {
  private readonly logger = new Logger(EvaluarRecordatoriosUseCase.name);

  constructor(
    private readonly repo: SupabaseRecordatoriosRepository,
    private readonly weatherService: OpenWeatherService,
    private readonly twilioService: TwilioNotificationService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  /**
   * Ejecuta el análisis predictivo evaluando clientes activos, frecuencias de lavado
   * y condiciones climáticas favorables en su ubicación habitual.
   */
  async ejecutar(): Promise<ResumenEvaluacionRecordatorios> {
    this.logger.log('Iniciando evaluación de recordatorios predictivos de lavado (HU39)...');

    const resumen: ResumenEvaluacionRecordatorios = {
      totalClientesEvaluados: 0,
      recordatoriosGenerados: 0,
      recordatoriosPospuestosClima: 0,
      clientesOmitidosSinHistorial: 0,
      clientesSinCumplirFrecuencia: 0,
    };

    const clientes = await this.repo.obtenerClientesActivosParaRecordatorio();
    resumen.totalClientesEvaluados = clientes.length;

    for (const cliente of clientes) {
      try {
        const servicios = await this.repo.obtenerHistorialServiciosFinalizados(cliente.id);

        if (!servicios || servicios.length === 0) {
          resumen.clientesOmitidosSinHistorial++;
          continue;
        }

        // 1. Calcular frecuencia habitual o promedio de días entre lavados
        const diasPromedio = calcularFrecuenciaPromedioDias(servicios);

        // 2. Determinar días transcurridos desde el último servicio finalizado
        const ultimoServicio = servicios[servicios.length - 1];
        const fechaUltimoMs = new Date(ultimoServicio.fechaHoraRecogida).getTime();
        const ahoraMs = Date.now();
        const diasDesdeUltimo = Math.floor((ahoraMs - fechaUltimoMs) / (1000 * 60 * 60 * 24));

        // Si aún no se cumple el ciclo promedio estimado, se espera
        if (diasDesdeUltimo < diasPromedio) {
          resumen.clientesSinCumplirFrecuencia++;
          continue;
        }

        // 3. Verificar que no se le haya enviado ya un recordatorio para este ciclo
        const yaNotificado = await this.repo.existeRecordatorioReciente(
          cliente.id,
          ultimoServicio.id,
        );
        if (yaNotificado) {
          continue;
        }

        // 4. Obtener coordenadas del último punto de recogida o habitual
        const lat = ultimoServicio.latitudRecogida ? ultimoServicio.latitudRecogida : LAT_DEFAULT;
        const lon = ultimoServicio.longitudRecogida ? ultimoServicio.longitudRecogida : LON_DEFAULT;

        // 5. Consultar pronóstico meteorológico y evaluar condición
        let evaluacionClima;
        const simularClima = this.configService?.get<string>('SIMULAR_CLIMA_FAVORABLE') === 'true';

        if (simularClima) {
          evaluacionClima = {
            favorable: true,
            descripcion: 'Clima simulado soleado y favorable para pruebas',
          };
        } else {
          const pronostico = await this.weatherService.obtenerPronostico(lat, lon);
          if (!pronostico || pronostico.length === 0) {
            this.logger.warn(
              `Sin pronóstico meteorológico para cliente ${cliente.nombre} (${cliente.id}) en coordenadas [${lat}, ${lon}]. Omitiendo recordatorio.`,
            );
            continue;
          }
          const rawUmbral = this.configService?.get<string>('UMBRAL_PROBABILIDAD_LLUVIA');
          const umbral =
            rawUmbral !== undefined && rawUmbral !== '' && !isNaN(Number(rawUmbral))
              ? Number(rawUmbral)
              : UMBRAL_PROBABILIDAD_LLUVIA_DEFAULT;
          evaluacionClima = evaluarClimaParaLavado(pronostico, umbral);
        }

        // Regla de negocio: Si se pronostican lluvias o tormentas, posponer el recordatorio
        if (!evaluacionClima.favorable) {
          this.logger.log(
            `Recordatorio para cliente ${cliente.nombre} (${cliente.id}) pospuesto por clima: ${evaluacionClima.motivoPostergacion}`,
          );
          resumen.recordatoriosPospuestosClima++;
          continue;
        }

        // 6. Si el clima es favorable, generar notificación In-App y Correo Electrónico
        const titulo = '☀️ ¡Día perfecto para lavar tu vehículo!';
        const mensaje =
          `Han pasado ${diasDesdeUltimo} días desde tu último servicio y el clima en tu zona estará ${evaluacionClima.descripcion.toLowerCase()}. ¡Agenda tu lavado hoy con LavaCarTi!`;

        const recordatorio: RecordatorioLavado = {
          clienteId: cliente.id,
          userId: cliente.userId,
          ultimoServicioId: ultimoServicio.id,
          diasPromedio,
          diasDesdeUltimoLavado: diasDesdeUltimo,
          climaDescripcion: evaluacionClima.descripcion,
          titulo,
          mensaje,
          ruta: '/solicitar',
          leida: false,
          enviadoEmail: false,
        };

        const recordatorioId = await this.repo.guardarRecordatorio(recordatorio);
        if (!recordatorioId) {
          continue;
        }

        // 7. Enviar correo informativo a través del canal de SendGrid Twilio
        if (cliente.correo) {
          const emailEnviado = await this.twilioService.notificarRecordatorioLavado({
            destinatarioEmail: cliente.correo,
            destinatarioNombre: cliente.nombre || 'Cliente',
            diasDesdeUltimoLavado: diasDesdeUltimo,
            pronosticoClima: evaluacionClima.descripcion,
          });

          if (emailEnviado) {
            await this.repo.marcarEmailEnviado(recordatorioId);
          }
        }

        resumen.recordatoriosGenerados++;
        this.logger.log(
          `Recordatorio HU39 enviado exitosamente a ${cliente.nombre} (${cliente.correo})`,
        );
      } catch (err) {
        this.logger.error(
          `Error evaluando recordatorio para cliente ${cliente.id}: ${(err as Error).message}`,
        );
      }
    }

    this.logger.log(
      `Evaluación HU39 finalizada: ${resumen.recordatoriosGenerados} recordatorios generados, ` +
        `${resumen.recordatoriosPospuestosClima} pospuestos por lluvia.`,
    );

    return resumen;
  }
}
