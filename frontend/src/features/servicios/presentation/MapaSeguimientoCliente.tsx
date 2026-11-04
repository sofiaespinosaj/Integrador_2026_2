import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { StyleSheet, View, Text, Platform, ActivityIndicator, Pressable } from 'react-native';
// @ts-ignore
import { WebView } from 'react-native-webview';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { MAPBOX_CONFIG } from '@/core/config/mapbox';
import { colores, radio, tipografia } from '@/core/ui/tema';
import {
  consultarRutaMapbox,
  type RutaDirections,
} from '../infrastructure/mapbox-directions';
import {
  getTrackingServicio,
  type ServicioTrackingResponse,
} from '../infrastructure/servicios.api';
// HU44: foto del conductor asignado (mini-tarjeta, ventana emergente y marcador del mapa).
import { iniciales } from '@/features/home/domain/saludo';
import { useConductorAsignado } from '@/features/perfil-foto/application/useConductorAsignado';
import { AvatarConductor } from '@/features/perfil-foto/presentation/AvatarConductor';
import { ModalConductor } from '@/features/perfil-foto/presentation/ModalConductor';

export interface MapaSeguimientoClienteProps {
  servicioId: string;
  estadoActual: string;
}

// Estados operativos donde el conductor está en movimiento sobre el mapa
const ESTADOS_EN_MOVIMIENTO = ['conductor_asignado', 'en_camino_recogida', 'en_camino_lavadero', 'en_camino_regreso'];

function generarHtmlTracking(token: string): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Seguimiento Mapbox</title>
  <link href="https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.css" rel="stylesheet" />
  <script src="https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body, #map { width: 100%; height: 100%; background: #E4ECF5; overflow: hidden; touch-action: none; }
    
    /* Marcador del vehículo del conductor con pulso radar */
    .driver-marker {
      width: 44px;
      height: 44px;
      display: flex;
      align-items: center;
      justify-content: center;
      position: relative;
    }
    .driver-pulse {
      position: absolute;
      width: 44px;
      height: 44px;
      border-radius: 50%;
      background: rgba(2, 132, 199, 0.25);
      animation: pulseAnim 2s infinite ease-out;
    }
    .driver-pulse.desvio {
      background: rgba(220, 38, 38, 0.45);
      animation: pulseAnim 1.2s infinite ease-out;
    }
    .driver-icon-box {
      width: 32px;
      height: 32px;
      border-radius: 50%;
      background: #0284C7;
      border: 2.5px solid #FFFFFF;
      box-shadow: 0 4px 10px rgba(0,0,0,0.3);
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      z-index: 2;
      transition: transform 0.4s ease-out, background 0.3s ease;
    }
    .driver-icon-box.desvio {
      background: #DC2626;
      border-color: #FEE2E2;
    }
    /* HU44: foto del conductor dentro del marcador */
    .driver-icon-box.con-foto { width: 40px; height: 40px; overflow: hidden; padding: 0; }
    .driver-foto { width: 100%; height: 100%; object-fit: cover; border-radius: 50%; display: block; }
    @keyframes pulseAnim {
      0% { transform: scale(0.6); opacity: 0.9; }
      100% { transform: scale(1.6); opacity: 0; }
    }

    /* Marcador de parada fija (Recogida / Lavadero / Entrega) */
    .point-marker {
      display: flex;
      flex-direction: column;
      align-items: center;
    }
    .point-pin {
      width: 30px;
      height: 30px;
      border-radius: 50%;
      display: flex;
      align-items: center;
      justify-content: center;
      color: #FFF;
      font-weight: bold;
      border: 2px solid #FFF;
      box-shadow: 0 4px 10px rgba(0,0,0,0.25);
    }
    .point-recogida { background: #0284C7; }
    .point-lavadero { background: #0D9488; }
    .point-entrega { background: #059669; }
    .point-label {
      background: rgba(15, 23, 42, 0.85);
      color: #FFF;
      font-size: 11px;
      font-family: -apple-system, sans-serif;
      font-weight: 600;
      padding: 3px 8px;
      border-radius: 6px;
      margin-top: 4px;
      white-space: nowrap;
      box-shadow: 0 2px 6px rgba(0,0,0,0.2);
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    mapboxgl.accessToken = '${token}';
    var map;
    var markerConductor = null;
    var fotoConductorActual = null;
    var markerDestino = null;
    var markerOrigen = null;
    var posAnterior = null;
    var animFrameId = null;
    var mapaCargado = false;
    var ultimoPayload = null;

    function animarMarcador(inicio, fin, duracionMs) {
      if (animFrameId) cancelAnimationFrame(animFrameId);
      var inicioTiempo = performance.now();

      var dLon = fin[0] - inicio[0];
      var dLat = fin[1] - inicio[1];
      var heading = Math.atan2(dLon, dLat) * (180 / Math.PI);

      function paso(ahora) {
        var progreso = Math.min((ahora - inicioTiempo) / duracionMs, 1);
        var t = 1 - Math.pow(1 - progreso, 3);
        var curLng = inicio[0] + (fin[0] - inicio[0]) * t;
        var curLat = inicio[1] + (fin[1] - inicio[1]) * t;

        if (markerConductor) {
          markerConductor.setLngLat([curLng, curLat]);
          var iconBox = document.getElementById('driver-icon-inner');
          if (iconBox && (Math.abs(dLon) > 0.00001 || Math.abs(dLat) > 0.00001)) {
            iconBox.style.transform = 'rotate(' + Math.round(heading) + 'deg)';
          }
        }

        if (progreso < 1) {
          animFrameId = requestAnimationFrame(paso);
        } else {
          posAnterior = fin;
        }
      }

      animFrameId = requestAnimationFrame(paso);
    }

    function aplicarTracking(payload) {
      if (!map || !mapaCargado || !payload) return;

      // 1. Actualizar polilínea de la ruta
      var src = map.getSource('ruta-linea-src');
      if (src && Array.isArray(payload.coordenadasRuta)) {
        src.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates: payload.coordenadasRuta
          }
        });
      }

      // 2. Marcador del Destino (Recogida / Lavadero / Entrega)
      if (payload.destino && Number.isFinite(payload.destino.longitud) && Number.isFinite(payload.destino.latitud)) {
        if (markerDestino) {
          markerDestino.remove();
          markerDestino = null;
        }
        var elDest = document.createElement('div');
        elDest.className = 'point-marker';
        var iconPin = payload.destino.tipo === 'lavadero' ? '🚿' : '📍';
        var tipoSeguro = (payload.destino.tipo === 'lavadero' || payload.destino.tipo === 'recogida' || payload.destino.tipo === 'entrega') ? payload.destino.tipo : 'punto';
        var pinEl = document.createElement('div');
        pinEl.className = 'point-pin point-' + tipoSeguro;
        pinEl.textContent = iconPin;
        var labelEl = document.createElement('div');
        labelEl.className = 'point-label';
        labelEl.textContent = payload.destino.titulo || 'Punto';
        elDest.appendChild(pinEl);
        elDest.appendChild(labelEl);
        markerDestino = new mapboxgl.Marker(elDest)
          .setLngLat([payload.destino.longitud, payload.destino.latitud])
          .addTo(map);
      } else if (markerDestino) {
        markerDestino.remove();
        markerDestino = null;
      }

      // 3. Marcador del Conductor (con animación suave o remoción si es null)
      if (payload.conductorPos && Number.isFinite(payload.conductorPos.longitud) && Number.isFinite(payload.conductorPos.latitud)) {
        var coordsFin = [payload.conductorPos.longitud, payload.conductorPos.latitud];
        if (!markerConductor) {
          var elCond = document.createElement('div');
          elCond.className = 'driver-marker';
          elCond.innerHTML = '<div class="driver-pulse"></div><div id="driver-icon-inner" class="driver-icon-box">🚗</div>';
          markerConductor = new mapboxgl.Marker(elCond)
            .setLngLat(coordsFin)
            .addTo(map);
          posAnterior = coordsFin;
        } else {
          animarMarcador(posAnterior || coordsFin, coordsFin, 1200);
        }

        var pulseEl = markerConductor.getElement().querySelector('.driver-pulse');
        var iconEl = markerConductor.getElement().querySelector('#driver-icon-inner');
        var fotoUrl = (typeof payload.conductorFotoUrl === 'string' && payload.conductorFotoUrl.indexOf('https://') === 0) ? payload.conductorFotoUrl : null;
        if (iconEl && fotoUrl !== fotoConductorActual) {
          fotoConductorActual = fotoUrl;
          if (fotoUrl) {
            var imgFoto = document.createElement('img');
            imgFoto.className = 'driver-foto';
            imgFoto.alt = '';
            imgFoto.onerror = function () {
              fotoConductorActual = null;
              iconEl.classList.remove('con-foto');
              iconEl.textContent = '🚗';
            };
            imgFoto.src = fotoUrl;
            iconEl.textContent = '';
            iconEl.classList.add('con-foto');
            iconEl.appendChild(imgFoto);
          } else {
            iconEl.classList.remove('con-foto');
            iconEl.textContent = '🚗';
          }
        }
        if (payload.desvioDetectado) {
          if (pulseEl) pulseEl.classList.add('desvio');
          if (iconEl) iconEl.classList.add('desvio');
        } else {
          if (pulseEl) pulseEl.classList.remove('desvio');
          if (iconEl) iconEl.classList.remove('desvio');
        }
      } else if (markerConductor) {
        markerConductor.remove();
        markerConductor = null;
        posAnterior = null;
      }

      // 4. Ajustar encuadre de cámara (fitBounds o flyTo si solo hay un punto)
      if (payload.bounds && payload.bounds.length === 4 && payload.bounds.every(Number.isFinite)) {
        var minLng = payload.bounds[0];
        var minLat = payload.bounds[1];
        var maxLng = payload.bounds[2];
        var maxLat = payload.bounds[3];
        if (Math.abs(minLng - maxLng) < 0.0001 && Math.abs(minLat - maxLat) < 0.0001) {
          map.flyTo({
            center: [minLng, minLat],
            zoom: 15,
            duration: 1000
          });
        } else {
          map.fitBounds([
            [minLng, minLat],
            [maxLng, maxLat]
          ], {
            padding: { top: 60, bottom: 60, left: 40, right: 40 },
            maxZoom: 16,
            duration: 1000
          });
        }
      }
    }

    try {
      map = new mapboxgl.Map({
        container: 'map',
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [-75.5173, 5.0689],
        zoom: 14,
        attributionControl: false
      });
      map.addControl(new mapboxgl.AttributionControl({ compact: true }), 'bottom-right');

      map.on('load', function() {
        map.addSource('ruta-linea-src', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: { type: 'LineString', coordinates: [] }
          }
        });

        map.addLayer({
          id: 'ruta-linea-casing',
          type: 'line',
          source: 'ruta-linea-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#0369A1',
            'line-width': 7,
            'line-opacity': 0.4
          }
        });

        map.addLayer({
          id: 'ruta-linea',
          type: 'line',
          source: 'ruta-linea-src',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': '#0284C7',
            'line-width': 4.5,
            'line-opacity': 0.95
          }
        });

        mapaCargado = true;
        if (ultimoPayload) {
          aplicarTracking(ultimoPayload);
        }

        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({ tipo: 'MAPA_LISTO' }));
        }
      });
    } catch(e) {
      // Ignorar error de carga inicial de mapa
    }

    function procesarMensaje(raw) {
      try {
        var msg = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (msg && msg.tipo === 'ACTUALIZAR_TRACKING') {
          ultimoPayload = msg.payload;
          if (mapaCargado) {
            aplicarTracking(msg.payload);
          }
        }
      } catch (e) {
        // Ignorar payload malformado
      }
    }

    function validarYProcesar(e) {
      if (!e) return;
      var esOrigenValido = (e.source === window.parent) || (e.origin && e.origin === window.location.origin);
      if (!esOrigenValido && window.ReactNativeWebView) {
        esOrigenValido = true;
      }
      if (esOrigenValido) {
        procesarMensaje(e.data);
      }
    }

    window.procesarMensaje = procesarMensaje;
    window.addEventListener('message', validarYProcesar);
    document.addEventListener('message', validarYProcesar);
  </script>
</body>
</html>
  `;
}

function distanciaPuntoACoordenadasMetros(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const R = 6371e3;
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) *
    Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c;
}

function calcularDistanciaMinimaARuta(
  pos: { latitud: number; longitud: number },
  puntosRuta: [number, number][],
): number {
  if (!pos || !puntosRuta || puntosRuta.length === 0) return 0;
  let minDist = Infinity;
  for (let i = 0; i < puntosRuta.length; i++) {
    const [lng, lat] = puntosRuta[i];
    const d = distanciaPuntoACoordenadasMetros(pos.latitud, pos.longitud, lat, lng);
    if (d < minDist) minDist = d;
  }
  return minDist;
}

const LAVADERO_FALLBACK = {
  id: 'lavadero-default',
  nombre: 'AutoSpa Palogrande (Lavadero Aliado)',
  direccion: 'Cra 23 # 62-10, Palogrande, Manizales',
  latitud: 5.0560,
  longitud: -75.4890,
};

export function MapaSeguimientoCliente({ servicioId, estadoActual }: MapaSeguimientoClienteProps) {
  const webViewRef = useRef<WebView>(null);
  const [mapaListo, setMapaListo] = useState(false);
  const [trackingData, setTrackingData] = useState<ServicioTrackingResponse | null>(null);
  const [rutaInfo, setRutaInfo] = useState<RutaDirections | null>(null);
  const [cargandoInicial, setCargandoInicial] = useState(true);
  const [modalConductor, setModalConductor] = useState(false);
  // HU44: foto y nombre completo del conductor asignado (se renueva al cambiar el conductor o el estado).
  const conductorAsignado = useConductorAsignado(servicioId, trackingData?.conductor?.id ?? null, estadoActual);
  const fotoConductorUrl = conductorAsignado.fotoUrl;

  // HU Seguridad: Detección de desviación de ruta comparando GPS en tiempo real contra el corredor autorizado
  const desvioDetectado = useMemo(() => {
    if (
      !trackingData ||
      !ESTADOS_EN_MOVIMIENTO.includes(estadoActual) ||
      !rutaInfo?.coordenadasGeoJson ||
      rutaInfo.coordenadasGeoJson.length === 0
    ) {
      return false;
    }

    let conductorPos: { latitud: number; longitud: number } | null = null;
    if (estadoActual === 'en_camino_recogida' || estadoActual === 'conductor_asignado') {
      conductorPos = trackingData.ultimaUbicacionConductor;
    } else if (estadoActual === 'en_camino_lavadero') {
      conductorPos = trackingData.ultimaUbicacionConductor || {
        latitud: Number(trackingData.recogida.latitud),
        longitud: Number(trackingData.recogida.longitud),
      };
    } else if (estadoActual === 'en_camino_regreso') {
      const lav =
        trackingData.lavadero?.latitud && trackingData.lavadero?.longitud
          ? trackingData.lavadero
          : LAVADERO_FALLBACK;
      conductorPos = trackingData.ultimaUbicacionConductor || {
        latitud: Number(lav.latitud),
        longitud: Number(lav.longitud),
      };
    }

    if (!conductorPos) return false;
    const distMinMetros = calcularDistanciaMinimaARuta(conductorPos, rutaInfo.coordenadasGeoJson);
    return distMinMetros > 1200;
  }, [trackingData, estadoActual, rutaInfo]);

  // Cargar datos espaciales del servicio
  const cargarTracking = useCallback(async () => {
    try {
      const data = await getTrackingServicio(servicioId);
      setTrackingData(data);
    } catch {
      // Silenciar error en sondeo periódico
    } finally {
      setCargandoInicial(false);
    }
  }, [servicioId]);

  useEffect(() => {
    let cancelado = false;
    getTrackingServicio(servicioId)
      .then((data) => {
        if (!cancelado) setTrackingData(data);
      })
      .catch(() => {
        // Silenciar error en carga inicial
      })
      .finally(() => {
        if (!cancelado) setCargandoInicial(false);
      });
    return () => {
      cancelado = true;
    };
  }, [servicioId, estadoActual]);

  // Sondeo inteligente: solo en estados de traslado activo cada 4 segundos
  useEffect(() => {
    if (!ESTADOS_EN_MOVIMIENTO.includes(estadoActual)) return;

    const interval = setInterval(() => {
      void cargarTracking();
    }, 4000);

    return () => clearInterval(interval);
  }, [estadoActual, cargarTracking]);

  // Recalcular ruta según la etapa operativa del servicio (HU12)
  useEffect(() => {
    if (!trackingData) return;

    let origenCoords: { latitud: number; longitud: number } | null = null;
    let destinoCoords: { latitud: number; longitud: number } | null = null;

    const lavaderoEfectivo =
      trackingData.lavadero?.latitud && trackingData.lavadero?.longitud
        ? trackingData.lavadero
        : LAVADERO_FALLBACK;

    if (estadoActual === 'en_camino_recogida' || estadoActual === 'conductor_asignado') {
      // Etapa 1: Conductor se desplaza al punto de recogida
      if (trackingData.ultimaUbicacionConductor) {
        origenCoords = trackingData.ultimaUbicacionConductor;
      }
      destinoCoords = trackingData.recogida;
    } else if (estadoActual === 'en_camino_lavadero') {
      // Etapa 3: Traslado al lavadero aliado (origen: recogida del vehículo, destino: lavadero)
      origenCoords = trackingData.recogida;
      destinoCoords = {
        latitud: Number(lavaderoEfectivo.latitud),
        longitud: Number(lavaderoEfectivo.longitud),
      };
    } else if (estadoActual === 'en_camino_regreso') {
      // Etapa 5: Retorno al domicilio (origen: lavadero aliado, destino: recogida/entrega)
      origenCoords = {
        latitud: Number(lavaderoEfectivo.latitud),
        longitud: Number(lavaderoEfectivo.longitud),
      };
      destinoCoords = trackingData.entrega?.latitud ? trackingData.entrega : trackingData.recogida;
    } else {
      // En etapas estáticas (inspeccion_inicial, en_lavadero, lavado_en_proceso, lavado_terminado, entregado):
      // NO HAY RUTA EN CARRETERA
      origenCoords = null;
      destinoCoords = null;
    }

    let cancelado = false;
    if (origenCoords && destinoCoords) {
      void consultarRutaMapbox(origenCoords, destinoCoords).then((res) => {
        if (!cancelado && res) setRutaInfo(res);
      });
    } else {
      void Promise.resolve().then(() => {
        if (!cancelado) setRutaInfo(null);
      });
    }

    return () => {
      cancelado = true;
    };
  }, [trackingData, estadoActual]);

  // Sincronizar datos con el WebView de Mapbox
  useEffect(() => {
    if (!mapaListo || !trackingData) return;

    let destinoItem: { latitud: number; longitud: number; titulo: string; tipo: string } | null = null;
    let conductorPos: { latitud: number; longitud: number } | null = null;

    const lavaderoEfectivo =
      trackingData.lavadero?.latitud && trackingData.lavadero?.longitud
        ? trackingData.lavadero
        : LAVADERO_FALLBACK;

    if (estadoActual === 'en_camino_recogida' || estadoActual === 'solicitado' || estadoActual === 'conductor_asignado') {
      destinoItem = {
        latitud: trackingData.recogida.latitud,
        longitud: trackingData.recogida.longitud,
        titulo: 'Punto de recogida',
        tipo: 'recogida',
      };
      conductorPos = trackingData.ultimaUbicacionConductor;
    } else if (estadoActual === 'inspeccion_inicial') {
      // Conductor en domicilio; solo el pin del vehículo en inspección
      destinoItem = {
        latitud: trackingData.recogida.latitud,
        longitud: trackingData.recogida.longitud,
        titulo: 'Vehículo en inspección',
        tipo: 'recogida',
      };
      conductorPos = null;
    } else if (estadoActual === 'en_camino_lavadero') {
      destinoItem = {
        latitud: Number(lavaderoEfectivo.latitud),
        longitud: Number(lavaderoEfectivo.longitud),
        titulo: lavaderoEfectivo.nombre || 'Lavadero aliado',
        tipo: 'lavadero',
      };
      const recCoord = {
        latitud: Number(trackingData.recogida.latitud),
        longitud: Number(trackingData.recogida.longitud),
      };
      // En camino a lavadero, el viaje arranca desde el punto de recogida hacia el establecimiento.
      conductorPos = trackingData.ultimaUbicacionConductor || recCoord;
    } else if (
      estadoActual === 'en_lavadero' ||
      estadoActual === 'lavado_en_proceso' ||
      estadoActual === 'lavado_terminado'
    ) {
      // ¡EL AUTO ESTÁ EN EL LAVADERO!
      // Se muestra ÚNICAMENTE el pin de la ubicación del lavadero; sin conductor ni ruta
      destinoItem = {
        latitud: Number(lavaderoEfectivo.latitud),
        longitud: Number(lavaderoEfectivo.longitud),
        titulo: lavaderoEfectivo.nombre || 'Lavadero aliado',
        tipo: 'lavadero',
      };
      conductorPos = null;
    } else if (estadoActual === 'en_camino_regreso') {
      destinoItem = {
        latitud: trackingData.entrega?.latitud ? trackingData.entrega.latitud : trackingData.recogida.latitud,
        longitud: trackingData.entrega?.longitud ? trackingData.entrega.longitud : trackingData.recogida.longitud,
        titulo: 'Punto de entrega',
        tipo: 'entrega',
      };
      const lavCoord = {
        latitud: Number(lavaderoEfectivo.latitud),
        longitud: Number(lavaderoEfectivo.longitud),
      };
      // En camino de regreso, el auto parte desde el lavadero aliado hacia el domicilio del cliente.
      conductorPos = trackingData.ultimaUbicacionConductor || lavCoord;
    } else if (estadoActual === 'vehiculo_entregado' || estadoActual === 'servicio_finalizado') {
      destinoItem = {
        latitud: trackingData.entrega?.latitud ? trackingData.entrega.latitud : trackingData.recogida.latitud,
        longitud: trackingData.entrega?.longitud ? trackingData.entrega.longitud : trackingData.recogida.longitud,
        titulo: 'Vehículo entregado',
        tipo: 'entrega',
      };
      conductorPos = null;
    }

    // Calcular límites de encuadre (bounds)
    let minLng = -75.52, minLat = 5.06, maxLng = -75.51, maxLat = 5.07;
    const puntosParaBounds: [number, number][] = [];

    if (conductorPos && Number.isFinite(conductorPos.longitud) && Number.isFinite(conductorPos.latitud)) {
      puntosParaBounds.push([conductorPos.longitud, conductorPos.latitud]);
    }
    if (destinoItem && Number.isFinite(destinoItem.longitud) && Number.isFinite(destinoItem.latitud)) {
      puntosParaBounds.push([destinoItem.longitud, destinoItem.latitud]);
    }
    if (rutaInfo?.coordenadasGeoJson && ESTADOS_EN_MOVIMIENTO.includes(estadoActual)) {
      rutaInfo.coordenadasGeoJson.forEach((c) => {
        if (Number.isFinite(c[0]) && Number.isFinite(c[1])) {
          puntosParaBounds.push(c);
        }
      });
    }

    if (puntosParaBounds.length > 0) {
      minLng = Math.min(...puntosParaBounds.map((p) => p[0]));
      maxLng = Math.max(...puntosParaBounds.map((p) => p[0]));
      minLat = Math.min(...puntosParaBounds.map((p) => p[1]));
      maxLat = Math.max(...puntosParaBounds.map((p) => p[1]));
    }

    const payload = {
      tipo: 'ACTUALIZAR_TRACKING',
      payload: {
        coordenadasRuta: ESTADOS_EN_MOVIMIENTO.includes(estadoActual) ? (rutaInfo?.coordenadasGeoJson || []) : [],
        conductorPos,
        destino: destinoItem,
        bounds: [minLng, minLat, maxLng, maxLat],
        desvioDetectado,
        conductorFotoUrl: fotoConductorUrl,
      },
    };

    const mensajeStr = JSON.stringify(payload);
    if (Platform.OS === 'web') {
      const iframe = document.getElementById('mapa-tracking-iframe') as HTMLIFrameElement;
      const targetOrigin = typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '*';
      iframe?.contentWindow?.postMessage(mensajeStr, targetOrigin);
    } else {
      webViewRef.current?.postMessage(mensajeStr);
      webViewRef.current?.injectJavaScript(`
        if (typeof window.procesarMensaje === 'function') {
          window.procesarMensaje(${JSON.stringify(payload)});
        }
        true;
      `);
    }
  }, [mapaListo, trackingData, rutaInfo, estadoActual, desvioDetectado, fotoConductorUrl]);

  const html = useMemo(() => generarHtmlTracking(MAPBOX_CONFIG.accessToken), []);

  // Textos y etiquetas de la etapa según HU12
  const obtenerInfoEtapa = () => {
    switch (estadoActual) {
      case 'solicitado':
        return {
          titulo: 'Solicitud Recibida',
          subtitulo: 'Buscando el mejor conductor aliado disponible.',
          icono: 'clock-outline',
          color: '#64748B',
        };
      case 'conductor_asignado':
        return {
          titulo: 'Conductor Asignado',
          subtitulo: rutaInfo
            ? `A ~${rutaInfo.duracionMinutos} min · ${(rutaInfo.distanciaMetros / 1000).toFixed(1)} km · Pronto iniciará su ruta.`
            : 'Pronto iniciará su ruta hacia tu ubicación.',
          icono: 'account-check',
          color: '#0284C7',
        };
      case 'en_camino_recogida':
        return {
          titulo: 'Conductor en Camino',
          subtitulo: rutaInfo
            ? `Llegada estimada en ${rutaInfo.duracionMinutos} min · ${(rutaInfo.distanciaMetros / 1000).toFixed(1)} km`
            : trackingData?.ultimaUbicacionConductor
              ? 'Calculando ruta hacia tu vehículo...'
              : 'En ruta hacia tu vehículo · Obteniendo señal GPS...',
          icono: 'car-side',
          color: '#0284C7',
        };
      case 'inspeccion_inicial':
        return {
          titulo: 'Inspección del Vehículo',
          subtitulo: 'El conductor está registrando las fotos iniciales en tu domicilio.',
          icono: 'camera-outline',
          color: '#D97706',
        };
      case 'en_camino_lavadero':
        return {
          titulo: 'Traslado al Lavadero Aliado',
          subtitulo: rutaInfo
            ? `Hacia ${trackingData?.lavadero?.nombre || 'el lavadero'} en ~${rutaInfo.duracionMinutos} min · ${(rutaInfo.distanciaMetros / 1000).toFixed(1)} km`
            : 'En camino al establecimiento de lavado.',
          icono: 'car-arrow-right',
          color: '#0284C7',
        };
      case 'en_lavadero':
      case 'lavado_en_proceso':
        return {
          titulo: 'Vehículo en el Lavadero',
          subtitulo: `${trackingData?.lavadero?.nombre || 'Lavadero aliado'} · Lavado en proceso.`,
          icono: 'water',
          color: '#0D9488',
        };
      case 'lavado_terminado':
        return {
          titulo: 'Lavado Terminado',
          subtitulo: 'Vehículo listo. El conductor iniciará la devolución en breve.',
          icono: 'check-decagram',
          color: '#059669',
        };
      case 'en_camino_regreso':
        return {
          titulo: 'En Camino de Regreso',
          subtitulo: rutaInfo
            ? `Devolución estimada en ${rutaInfo.duracionMinutos} min · ${(rutaInfo.distanciaMetros / 1000).toFixed(1)} km`
            : 'El conductor está llevando tu vehículo de vuelta.',
          icono: 'car-back',
          color: '#059669',
        };
      case 'vehiculo_entregado':
      case 'servicio_finalizado':
        return {
          titulo: 'Vehículo Entregado',
          subtitulo: 'Servicio completado con éxito. ¡Gracias por confiar en nosotros!',
          icono: 'flag-checkered',
          color: '#059669',
        };
      default:
        return {
          titulo: 'Servicio en Curso',
          subtitulo: 'Actualizaciones de recorrido en tiempo real.',
          icono: 'map-marker',
          color: '#0284C7',
        };
    }
  };

  const etapa = obtenerInfoEtapa();
  const conductor = trackingData?.conductor;

  return (
    <View style={styles.contenedor}>
      {/* Banner flotante superior con el estado operativo de la HU12 */}
      <View style={styles.bannerEstado}>
        <View style={[styles.circuloIconoEstado, { backgroundColor: `${etapa.color}15` }]}>
          <MaterialCommunityIcons name={etapa.icono as any} size={20} color={etapa.color} />
        </View>
        <View style={styles.bloqueTextosEstado}>
          <Text style={[styles.tituloEstado, { color: etapa.color }]}>{etapa.titulo}</Text>
          <Text style={styles.subtituloEstado} numberOfLines={2}>
            {etapa.subtitulo}
          </Text>
        </View>
      </View>

      {/* Alerta de Desvío de Ruta (HU Seguridad y Monitoreo Espacial) */}
      {desvioDetectado ? (
        <View style={styles.bannerAlertaDesvio}>
          <MaterialCommunityIcons name="alert-octagon" size={20} color="#DC2626" />
          <View style={styles.bloqueTextosDesvio}>
            <Text style={styles.tituloAlertaDesvio}>Alerta de Seguridad: Desvío de Ruta</Text>
            <Text style={styles.textoAlertaDesvio}>
              El vehículo se encuentra fuera del corredor autorizado hacia su destino. El sistema está registrando la telemetría en tiempo real.
            </Text>
          </View>
        </View>
      ) : null}

      {/* Contenedor del Mapa WebGL con Mapbox */}
      <View style={styles.contenedorMapa}>
        {Platform.OS === 'web' ? (
          <iframe
            id="mapa-tracking-iframe"
            srcDoc={html}
            style={{ width: '100%', height: '100%', border: 'none' }}
            onLoad={() => setMapaListo(true)}
          />
        ) : (
          <WebView
            ref={webViewRef}
            source={{ html }}
            style={styles.webView}
            scrollEnabled={false}
            nestedScrollEnabled={false}
            onMessage={(e: any) => {
              try {
                const data = JSON.parse(e.nativeEvent.data);
                if (data.tipo === 'MAPA_LISTO') {
                  setMapaListo(true);
                }
              } catch {}
            }}
          />
        )}

        {cargandoInicial ? (
          <View style={styles.overlayCargando}>
            <ActivityIndicator size="large" color={colores.azul} />
            <Text style={styles.textoCargando}>Cargando mapa en tiempo real...</Text>
          </View>
        ) : null}
      </View>

      {/* Mini-tarjeta inferior con los datos del conductor asignado */}
      {conductor ? (
        <View style={styles.tarjetaConductor}>
          {/* HU44: tocar la foto o el nombre abre la ventana del conductor (se renueva la URL de la foto, que vive 2 minutos) */}
          <Pressable
            style={styles.zonaConductor}
            onPress={() => {
              conductorAsignado.recargar();
              setModalConductor(true);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Ver a tu conductor, ${conductor.nombre} ${conductor.apellido}`}
          >
            <AvatarConductor fotoUrl={conductorAsignado.fotoUrl} lado={44} onErrorImagen={conductorAsignado.alFallarImagen} />
            <View style={styles.datosConductor}>
              <Text style={styles.nombreConductor}>
                {conductor.nombre} {conductor.apellido}
              </Text>
              <Text style={styles.vehiculoConductor}>
                {conductor.vehiculo
                  ? `${conductor.vehiculo.marca} ${conductor.vehiculo.linea} · ${conductor.vehiculo.placa}`
                  : 'Conductor Verificado'}
              </Text>
            </View>
          </Pressable>
          <View style={styles.badgeGpsEnVivo}>
            <View style={styles.puntoVerde} />
            <Text style={styles.textoGpsEnVivo}>GPS ACTIVO</Text>
          </View>
        </View>
      ) : null}

      {conductor ? (
        <ModalConductor
          visible={modalConductor}
          nombreCompleto={conductorAsignado.datos?.nombreCompleto || `${conductor.nombre} ${conductor.apellido}`.trim()}
          fotoUrl={conductorAsignado.fotoUrl}
          iniciales={iniciales(conductor.nombre, conductor.apellido)}
          resumen={conductorAsignado.datos?.resumen ?? null}
          onErrorImagen={conductorAsignado.alFallarImagen}
          onCerrar={() => setModalConductor(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
  },
  bannerEstado: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: '#F8FAFC',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
    gap: 12,
  },
  circuloIconoEstado: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bloqueTextosEstado: {
    flex: 1,
  },
  tituloEstado: {
    ...tipografia.cuerpoFuerte,
    fontSize: 14.5,
    fontWeight: '700',
  },
  subtituloEstado: {
    ...tipografia.etiqueta,
    fontSize: 12.5,
    color: '#475569',
    marginTop: 2,
    lineHeight: 16,
  },
  bannerAlertaDesvio: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: '#FEF2F2',
    borderBottomWidth: 1,
    borderBottomColor: '#FCA5A5',
    gap: 10,
  },
  bloqueTextosDesvio: {
    flex: 1,
  },
  tituloAlertaDesvio: {
    ...tipografia.cuerpoFuerte,
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
  },
  textoAlertaDesvio: {
    ...tipografia.etiqueta,
    fontSize: 11.5,
    color: '#B91C1C',
    marginTop: 2,
    lineHeight: 15,
  },
  contenedorMapa: {
    width: '100%',
    height: 260,
    backgroundColor: '#E4ECF5',
    position: 'relative',
  },
  webView: {
    flex: 1,
    backgroundColor: '#E4ECF5',
  },
  overlayCargando: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(248, 250, 252, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  textoCargando: {
    ...tipografia.etiqueta,
    color: '#475569',
    fontWeight: '600',
  },
  tarjetaConductor: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    backgroundColor: colores.blanco,
    gap: 10,
  },
  zonaConductor: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 44,
  },
  datosConductor: {
    flex: 1,
  },
  nombreConductor: {
    fontSize: 13.5,
    fontWeight: '700',
    color: colores.texto,
  },
  vehiculoConductor: {
    fontSize: 11.5,
    fontWeight: '500',
    color: '#64748B',
    marginTop: 1,
  },
  badgeGpsEnVivo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  puntoVerde: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#059669',
  },
  textoGpsEnVivo: {
    fontSize: 10,
    fontWeight: '700',
    color: '#059669',
  },
});
