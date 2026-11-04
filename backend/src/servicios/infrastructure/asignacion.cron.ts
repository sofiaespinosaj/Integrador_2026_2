// HU08 – Cron que busca servicios a ~2 h de su inicio y emite ofertas en broadcast
// a los 5 conductores disponibles más cercanos (PostGIS / Haversine via Supabase RPC).
//
// Estrategia de concurrencia:
//   1. El cron usa Redis (vía AsignacionService) para controlar el TTL de 120s.
//      Solo emite si no hay oferta activa vigente para ese servicio.
//   2. Al expirar el TTL (2 min), la siguiente ejecución del cron detecta que ya no
//      hay oferta activa y lanza un nuevo lote, excluyendo a los ya notificados.
//   3. Si todos los candidatos ya fueron notificados en lotes anteriores, se reutilizan
//      los mismos conductores disponibles.

import { Injectable, Logger, Optional } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { ConfigService } from '@nestjs/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { randomUUID } from 'crypto';
import { AsignacionService } from '../application/asignacion.service.js';
import { AsignacionBroadcastGateway } from '../application/asignacion-broadcast.gateway.js';
import { FotoObligatoriaConductor } from '../../perfil-foto/application/foto-obligatoria-conductor.js';

// Ventana flexible: buscar servicios entre ahora y los próximos 120 minutos.
const VENTANA_MAX_MINUTOS = 120; // 2 horas
const MAX_CANDIDATOS = 5;
const COMISION_CONDUCTOR = 0.15; // 15 %

interface FilaServicioAsignable {
  id: string;
  latitud_recogida: number;
  longitud_recogida: number;
  direccion_recogida: string;
  latitud_lavadero: number | null;
  longitud_lavadero: number | null;
  precio: number;
  clientes: { nombre: string | null; apellido: string | null } | null;
  vehiculos: { placa: string; marca: string; linea: string } | null;
}

interface FilaConductorCandidato {
  conductor_id: string;
  distancia_m: number;
}

@Injectable()
export class AsignacionCron {
  private readonly logger = new Logger(AsignacionCron.name);
  private readonly admin: SupabaseClient;

  constructor(
    private readonly asignacionService: AsignacionService,
    private readonly broadcast: AsignacionBroadcastGateway,
    config: ConfigService,
    @Optional() private readonly fotos?: FotoObligatoriaConductor,
  ) {
    this.admin = createClient(
      config.getOrThrow<string>('SUPABASE_URL'),
      config.getOrThrow<string>('SUPABASE_SERVICE_ROLE_KEY'),
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
  }

  /**
   * Se ejecuta cada minuto para orquestar las asignaciones automáticas.
   */
  @Cron('*/1 * * * *', { name: 'hu08-asignacion-conductores' })
  async handleAsignacion(): Promise<void> {
    const ahora = new Date();
    // Calcular ventana: desde ahora (lower) hasta +120 minutos (upper).
    const lower = ahora; // ahora mismo (UTC)
    const upper = new Date(ahora.getTime() + VENTANA_MAX_MINUTOS * 60_000);

    // 1. Buscar servicios en 'solicitado' dentro de la ventana de ~2 horas
    const { data, error: errSvc } = await this.admin
      .from('servicios')
      .select(
        'id, latitud_recogida, longitud_recogida, direccion_recogida, ' +
          'latitud_lavadero:lavaderos(latitud), longitud_lavadero:lavaderos(longitud), ' +
          'precio, clientes(nombre, apellido), vehiculos(placa, marca, linea)',
      )
      .eq('estado', 'solicitado')
      .eq('estado_pago', 'pagado')
      .gte('fecha_hora_recogida', lower.toISOString())
      .lte('fecha_hora_recogida', upper.toISOString()); // Se asegura de incluir servicios programados en los próximos 2h

    if (errSvc) {
      this.logger.error(`Error leyendo servicios asignables: ${errSvc.code} - ${errSvc.message}`);
      return;
    }

    const servicios = (data as unknown as FilaServicioAsignable[]) ?? [];
    const cantidadServicios = servicios.length;
    const idsServicios = servicios.map((s) => s.id);
    this.logger.log(
      `¿Cuántos servicios pendientes se encontraron? ${cantidadServicios}. IDs: [${idsServicios.join(', ')}]`,
    );

    if (servicios.length === 0) return;

    for (const raw of servicios) {
      this.logger.log(`Procesando servicio [${raw.id}]...`);
      await this.procesarServicio(raw);
    }
  }

  private async procesarServicio(svc: FilaServicioAsignable): Promise<void> {
    // Si hay oferta activa con TTL de 120s vigente en Redis, no re-enviar aún
    const expirada = await this.asignacionService.ofertaExpirada(svc.id);
    if (!expirada) {
      this.logger.debug(`Servicio ${svc.id}: oferta vigente en Redis (TTL 120s), esperando respuesta`);
      return;
    }

    // 2. Obtener conductores ya notificados en rondas previas
    const yaNotificados = await this.asignacionService.yaNotificados(svc.id);
    const listaNotificados = Array.from(yaNotificados);
    this.logger.log(
      `Conductores en Redis ya notificados para este servicio: [${listaNotificados.join(', ') || 'ninguno'}]`,
    );

    // 3. Buscar los 5 conductores disponibles más cercanos (PostGIS / Haversine)
    this.logger.log(`Buscando conductores para el servicio [${svc.id}]...`);
    let candidatos = await this.buscarCandidatos(svc, yaNotificados);
    this.logger.log(
      `Conductores restantes tras filtrar Redis: [Cantidad: ${candidatos.length}, IDs: [${candidatos.map((c) => c.conductor_id).join(', ')}]]`,
    );

    // 4. Fallback y Reset (Si la cantidad llega a 0)
    if (candidatos.length === 0) {
      this.logger.warn(`Candidatos = 0. Ejecutando query de fallback / reseteando Redis...`);
      await this.asignacionService.resetAlreadyNotified(svc.id);
      // Reintentar sin exclusiones
      candidatos = await this.buscarCandidatos(svc, new Set<string>());
      this.logger.log(
        `Conductores encontrados por fallback: [Cantidad: ${candidatos.length}, IDs: [${candidatos.map((c) => c.conductor_id).join(', ')}]]`,
      );
    }

    if (candidatos.length === 0) {
      this.logger.warn(`Servicio ${svc.id}: no hay conductores disponibles en la zona`);
      return;
    }

    const idsCandidatos = candidatos.map((c) => c.conductor_id);

    // 4. Guardar oferta efímera en Redis con TTL = 120s
    const pudoIniciar = await this.asignacionService.iniciarOferta(svc.id, idsCandidatos);
    if (!pudoIniciar) {
      this.logger.warn(`Servicio ${svc.id}: no se pudo iniciar oferta en Redis (oferta activa o conflicto)`);
      return;
    }

    // 5. Broadcast a los conductores seleccionados vía Supabase Realtime
    const ofertaId = randomUUID();
    const lat1 = svc.latitud_recogida;
    const lon1 = svc.longitud_recogida;
    const distanciaPrincipalM = candidatos[0]?.distancia_m ?? 0;
    // Estimación aproximada: 400 metros por minuto en tráfico urbano (~24 km/h)
    const etaMinutos = Math.max(3, Math.round(distanciaPrincipalM / 400));

    // Nombre del cliente: concatenación de nombre + apellido con fallback seguro
    const clienteNombre = svc.clientes
      ? `${svc.clientes.nombre ?? ''} ${svc.clientes.apellido ?? ''}`.trim() || 'Cliente LavaCar'
      : 'Cliente LavaCar';

    for (const cId of idsCandidatos) {
      this.logger.log(`Preparando broadcast para el conductor [${cId}]`);
    }

    await this.broadcast.broadcastOferta(idsCandidatos, {
      ofertaId,
      servicioId: svc.id,
      cliente: { nombre: clienteNombre },
      vehiculo: {
        placa: svc.vehiculos?.placa ?? '',
        marca: svc.vehiculos?.marca ?? '',
        linea: svc.vehiculos?.linea ?? '',
      },
      puntoRecogida: {
        latitud: lat1,
        longitud: lon1,
        direccion: svc.direccion_recogida,
      },
      puntoLavado: {
        latitud: svc.latitud_lavadero ?? lat1,
        longitud: svc.longitud_lavadero ?? lon1,
      },
      distanciaRecogidaM: distanciaPrincipalM,
      tiempoEstimadoMinutos: etaMinutos,
      gananciaEstimada: Math.round(svc.precio * COMISION_CONDUCTOR),
    });

    this.logger.log(
      `Servicio ${svc.id}: oferta ${ofertaId} emitida a ${candidatos.length} conductores disponibles`,
    );
  }

  // HU44 · RF-15 — Quita de las ofertas NUEVAS a quien no tenga foto cuando la regla está activa. Solo decide a quién se le ofrece un servicio
  // sin conductor (estado `solicitado`): no toca servicios ya asignados ni en curso, ni cambia la disponibilidad de nadie. Si no se puede
  // comprobar la foto, el error sube y la ronda no ofrece nada (el cron reintenta al minuto).
  private async soloConFoto(filas: FilaConductorCandidato[]): Promise<FilaConductorCandidato[]> {
    const aptos = (await this.fotos?.conductoresAptos(filas.map((f) => f.conductor_id))) ?? null;
    return aptos ? filas.filter((f) => aptos.has(f.conductor_id)) : filas;
  }

  private async buscarCandidatos(
    svc: FilaServicioAsignable,
    excluir: Set<string>,
  ): Promise<FilaConductorCandidato[]> {
    try {
      // 1. Invocar la función RPC PostGIS / Haversine en PostgreSQL
      this.logger.debug(`Ejecutando RPC conductores_cercanos para servicio [${svc.id}]...`);
      const { data, error } = await this.admin.rpc('conductores_cercanos', {
        p_lat: svc.latitud_recogida,
        p_lon: svc.longitud_recogida,
        p_limite: MAX_CANDIDATOS + (excluir.size || 0),
      });

      // HU44 · RF-15: con la regla activa, solo conductores con foto. Si ninguno de los más cercanos la tiene, se cae a la consulta directa
      // (que revisa a todos los disponibles) en vez de dar el servicio por sin conductores.
      const conFoto = !error && Array.isArray(data) ? await this.soloConFoto(data as FilaConductorCandidato[]) : [];
      if (conFoto.length > 0) {
        const filas = conFoto;
        this.logger.log(
          `Conductores disponibles encontrados en BD (RPC conductores_cercanos): [Cantidad: ${filas.length}, IDs: [${filas.map((f) => f.conductor_id).join(', ')}]]`,
        );
        const filtrados = excluir.size > 0 ? filas.filter((f) => !excluir.has(f.conductor_id)) : filas;

        // Si todos fueron excluidos en rondas previas, reutilizar el lote completo (reintento)
        const candidatosFinales = filtrados.length > 0 ? filtrados : filas;
        return candidatosFinales.slice(0, MAX_CANDIDATOS);
      }
    } catch (err) {
      this.logger.warn(`RPC conductores_cercanos falló, usando consulta SQL directa: ${String(err)}`);
    }

    // 2. Consulta fallback directa cruzando conductores y ubicaciones_conductor
    try {
      this.logger.debug(`Consultando tabla conductores con estado_disponibilidad='disponible'...`);
      const { data: conductoresDisp } = await this.admin
        .from('conductores')
        .select('id, user_id, estado_disponibilidad')
        .eq('estado_disponibilidad', 'disponible');

      const cantDisp = conductoresDisp?.length ?? 0;
      const idsDisp = conductoresDisp?.map((c) => c.id) ?? [];
      this.logger.log(
        `Conductores disponibles encontrados en BD: [Cantidad: ${cantDisp}, IDs: [${idsDisp.join(', ')}]]`,
      );

      if (!conductoresDisp || conductoresDisp.length === 0) return [];

      // HU44 · RF-15 (null = regla apagada, sin filtro).
      const aptos = (await this.fotos?.conductoresAptos(conductoresDisp.map((c) => c.id))) ?? null;
      const listaConDistancia: FilaConductorCandidato[] = [];

      for (const cond of conductoresDisp.filter((c) => !aptos || aptos.has(c.id))) {
        // Obtener la última posición registrada en ubicaciones_conductor
        const { data: ultUbic } = await this.admin
          .from('ubicaciones_conductor')
          .select('latitud, longitud')
          .eq('conductor_id', cond.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (ultUbic?.latitud && ultUbic?.longitud) {
          const dist = this.calcularDistanciaM(
            svc.latitud_recogida,
            svc.longitud_recogida,
            ultUbic.latitud,
            ultUbic.longitud,
          );
          this.logger.debug(`Conductor [${cond.id}]: ubicación (${ultUbic.latitud}, ${ultUbic.longitud}), distancia: ${dist}m`);
          listaConDistancia.push({ conductor_id: cond.id, distancia_m: dist });
        } else {
          this.logger.warn(`Conductor [${cond.id}] NO tiene registros en ubicaciones_conductor`);
        }
      }

      this.logger.log(
        `Conductores con ubicación calculada: [Cantidad: ${listaConDistancia.length}, IDs: [${listaConDistancia.map((c) => c.conductor_id).join(', ')}]]`,
      );

      listaConDistancia.sort((a, b) => a.distancia_m - b.distancia_m);

      const filtrados =
        excluir.size > 0 ? listaConDistancia.filter((c) => !excluir.has(c.conductor_id)) : listaConDistancia;

      const resultado = filtrados.length > 0 ? filtrados : listaConDistancia;
      return resultado.slice(0, MAX_CANDIDATOS);
    } catch (e) {
      this.logger.error(`Error en búsqueda fallback de conductores: ${String(e)}`);
      return [];
    }
  }

  private calcularDistanciaM(lat1: number, lon1: number, lat2: number, lon2: number): number {
    const R = 6371000; // Radio terrestre en metros
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLon = ((lon2 - lon1) * Math.PI) / 180;
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) *
        Math.cos((lat2 * Math.PI) / 180) *
        Math.sin(dLon / 2) *
        Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return Math.round(R * c);
  }
}
