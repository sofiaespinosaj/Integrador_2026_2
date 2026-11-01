import { useEffect, useRef, useState, type FC } from 'react';
import mapboxgl from 'mapbox-gl';
import 'mapbox-gl/dist/mapbox-gl.css';
import { env } from '../../config/env';
import type { ConductorEnVivoDto } from '../../api/tipos';
import { Compass } from 'lucide-react';

interface Props {
  conductores: ConductorEnVivoDto[];
  conductorSeleccionadoId?: string | null;
  onSeleccionarConductor?: (conductor: ConductorEnVivoDto | null) => void;
}

// Coordenadas oficiales de Manizales, Caldas
const MANIZALES_CENTRO: [number, number] = [-75.51738, 5.06889];
const ZOOM_INICIAL = 13.5;

export const MapaConductoresEnVivo: FC<Props> = ({
  conductores,
  conductorSeleccionadoId,
  onSeleccionarConductor,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<mapboxgl.Map | null>(null);
  const markersRef = useRef<Map<string, mapboxgl.Marker>>(new Map());
  const [mapaListo, setMapaListo] = useState<boolean>(false);

  // 1. Inicializar el mapa de Mapbox
  useEffect(() => {
    if (!mapContainerRef.current) return;

    mapboxgl.accessToken = env.mapboxToken;

    const map = new mapboxgl.Map({
      container: mapContainerRef.current,
      style: 'mapbox://styles/mapbox/streets-v12',
      center: MANIZALES_CENTRO,
      zoom: ZOOM_INICIAL,
      pitch: 25,
      bearing: 0,
      attributionControl: true,
    });

    // Controles de navegación y brújula
    map.addControl(new mapboxgl.NavigationControl({ visualizePitch: true }), 'top-right');
    map.addControl(new mapboxgl.FullscreenControl(), 'top-right');

    map.on('load', () => {
      mapRef.current = map;
      setMapaListo(true);
    });

    const markersSnapshot = markersRef.current;

    return () => {
      // Limpiar marcadores y mapa
      markersSnapshot.forEach((marker) => marker.remove());
      markersSnapshot.clear();
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // 2. Sincronización eficiente de marcadores en tiempo real
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapaListo) return;

    const idsActuales = new Set<string>();

    conductores.forEach((c) => {
      idsActuales.add(c.id);
      const coords: [number, number] = [c.longitud, c.latitud];

      // A. Si el marcador ya existe, actualizamos su coordenada suavemente sin reconstruir el DOM
      const markerExistente = markersRef.current.get(c.id);
      if (markerExistente) {
        markerExistente.setLngLat(coords);
        return;
      }

      // B. Crear nuevo marcador DOM personalizado con animación de disponibilidad
      const el = document.createElement('div');
      el.className = 'hum3-marker-conductor';
      el.style.width = '38px';
      el.style.height = '38px';
      el.style.display = 'flex';
      el.style.alignItems = 'center';
      el.style.justifyContent = 'center';
      el.style.cursor = 'pointer';
      el.style.position = 'relative';

      el.innerHTML = `
        <div style="
          position: absolute;
          width: 100%;
          height: 100%;
          border-radius: 50%;
          background: rgba(16, 185, 129, 0.35);
          animation: hum3-pulse 2s infinite ease-out;
        "></div>
        <div style="
          width: 32px;
          height: 32px;
          border-radius: 50%;
          background: #047857;
          border: 2.5px solid #ffffff;
          box-shadow: 0 4px 12px rgba(4, 120, 87, 0.45);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 2;
          color: white;
          font-weight: 700;
          font-size: 13px;
        ">
          🚗
        </div>
      `;

      // Popup informativo al hacer clic en el marcador
      const fechaHora = c.ultimaActualizacion
        ? new Date(c.ultimaActualizacion).toLocaleTimeString('es-CO', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })
        : 'Reciente';

      const popupHtml = `
        <div style="padding: 10px 12px; font-family: 'Plus Jakarta Sans', sans-serif;">
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 6px;">
            <div style="width: 8px; height: 8px; border-radius: 50%; background: #10B981;"></div>
            <span style="font-size: 10px; font-weight: 700; text-transform: uppercase; color: #047857; letter-spacing: 0.5px;">
              Disponible para servicios
            </span>
          </div>
          <h4 style="margin: 0 0 4px; font-size: 14px; font-weight: 800; color: #0D1B2A;">
            ${c.nombreCompleto}
          </h4>
          ${c.telefono ? `<p style="margin: 0 0 6px; font-size: 12px; color: #5B6B7F;">📞 ${c.telefono}</p>` : ''}
          <div style="font-size: 11px; color: #8A99AD; border-top: 1px solid #E2E8F0; padding-top: 6px; margin-top: 6px;">
            Último reporte GPS: <strong>${fechaHora}</strong>
          </div>
        </div>
      `;

      const popup = new mapboxgl.Popup({ offset: 25, closeButton: false }).setHTML(popupHtml);

      el.addEventListener('click', () => {
        if (onSeleccionarConductor) onSeleccionarConductor(c);
      });

      const nuevoMarker = new mapboxgl.Marker({ element: el })
        .setLngLat(coords)
        .setPopup(popup)
        .addTo(map);

      markersRef.current.set(c.id, nuevoMarker);
    });

    // C. Criterio 4: Si un conductor ya no está en la lista de disponibles, remover marcador del mapa
    markersRef.current.forEach((marker, id) => {
      if (!idsActuales.has(id)) {
        marker.remove();
        markersRef.current.delete(id);
      }
    });
  }, [conductores, mapaListo, onSeleccionarConductor]);

  // 3. Volar al conductor seleccionado si se especifica
  useEffect(() => {
    if (!mapRef.current || !conductorSeleccionadoId) return;
    const cond = conductores.find((c) => c.id === conductorSeleccionadoId);
    if (cond) {
      mapRef.current.flyTo({
        center: [cond.longitud, cond.latitud],
        zoom: 15.5,
        essential: true,
      });
      // Abrir el popup correspondiente
      const marker = markersRef.current.get(cond.id);
      if (marker && marker.getPopup() && !marker.getPopup()?.isOpen()) {
        marker.togglePopup();
      }
    }
  }, [conductorSeleccionadoId, conductores]);

  // Recenter en Manizales
  const handleRecentrar = () => {
    if (!mapRef.current) return;
    mapRef.current.flyTo({
      center: MANIZALES_CENTRO,
      zoom: ZOOM_INICIAL,
      pitch: 25,
      bearing: 0,
      essential: true,
    });
    if (onSeleccionarConductor) onSeleccionarConductor(null);
  };

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%', minHeight: '620px', borderRadius: '14px', overflow: 'hidden', border: '1px solid var(--border-color)', boxShadow: 'var(--shadow-card)' }}>
      {/* Canvas del Mapa de Mapbox */}
      <div ref={mapContainerRef} style={{ width: '100%', height: '100%' }} />

      {/* Botón flotante para recentrar en Manizales */}
      <div style={{ position: 'absolute', bottom: '24px', left: '20px', zIndex: 10, display: 'flex', gap: '8px' }}>
        <button
          type="button"
          onClick={handleRecentrar}
          className="btn btn-secondary"
          style={{
            background: 'rgba(255, 255, 255, 0.95)',
            backdropFilter: 'blur(8px)',
            boxShadow: '0 4px 14px rgba(13, 27, 42, 0.12)',
            border: '1px solid var(--border-color)',
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontSize: '13px',
            fontWeight: 600,
            padding: '8px 14px',
            borderRadius: '8px',
            color: 'var(--text-main)',
            cursor: 'pointer',
          }}
          title="Centrar mapa en la cobertura urbana de Manizales"
        >
          <Compass size={16} color="var(--primary)" />
          <span>Centrar en Manizales</span>
        </button>
      </div>

      {/* Animación CSS para halo de conductor disponible */}
      <style>{`
        @keyframes hum3-pulse {
          0% {
            transform: scale(0.85);
            opacity: 0.9;
          }
          70% {
            transform: scale(2.0);
            opacity: 0;
          }
          100% {
            transform: scale(2.0);
            opacity: 0;
          }
        }
        .mapboxgl-popup-content {
          border-radius: 10px !important;
          padding: 0 !important;
          box-shadow: 0 10px 25px rgba(13, 27, 42, 0.15) !important;
          border: 1px solid #E2E8F0 !important;
        }
      `}</style>
    </div>
  );
};
