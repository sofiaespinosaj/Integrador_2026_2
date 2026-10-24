import React, { useRef, useImperativeHandle, forwardRef, useMemo, useEffect } from 'react';
import { StyleSheet, View, Platform, ActivityIndicator, Text } from 'react-native';
// @ts-ignore
import { WebView } from 'react-native-webview';
import { MAPBOX_CONFIG } from '@/core/config/mapbox';
import { colores } from '@/core/ui/tema';

export interface MapaPinFijoProps {
  onCoordenadas?: (coords: { latitud: number; longitud: number }) => void;
  latitudInicial?: number;
  longitudInicial?: number;
}

export interface MapaPinFijoRef {
  moverA: (latitud: number, longitud: number) => void;
}

function generarHtmlMapbox(latInicial: number, lngInicial: number, token: string): string {
  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <title>Mapa Recogida Mapbox</title>
  <link href="https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.css" rel="stylesheet" />
  <script src="https://api.mapbox.com/mapbox-gl-js/v2.15.0/mapbox-gl.js"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    html, body {
      width: 100%;
      height: 100%;
      background: #E4ECF5;
      overflow: hidden;
      touch-action: none;
      position: relative;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    #map {
      width: 100%;
      height: 100%;
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
    }

    /* Contenedor del Pin Fijo con microanimación interactiva de elevación y Pin Drop */
    .pin-container {
      position: absolute;
      top: 50%;
      left: 50%;
      /* La punta inferior de la aguja física descansa exactamente en el centro (50%, 50%) */
      transform: translate(-50%, -100%);
      z-index: 1000;
      pointer-events: none;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-end;
      transition: transform 0.22s cubic-bezier(0.25, 1, 0.5, 1);
    }

    .pin-svg {
      filter: drop-shadow(0 4px 8px rgba(11, 61, 145, 0.35));
      transition: transform 0.22s ease-out;
      transform-origin: bottom center;
    }

    .pin-sombra {
      width: 14px;
      height: 5px;
      background: rgba(13, 27, 42, 0.28);
      border-radius: 50%;
      margin-top: -2px;
      transition: transform 0.22s ease-out, opacity 0.22s ease-out;
      transform-origin: center center;
    }

    /* Estado elevado cuando el usuario mueve/arrastra el mapa (estilo Rappi) */
    .pin-container.arrastrando {
      transform: translate(-50%, -125%);
    }
    .pin-container.arrastrando .pin-svg {
      transform: scale(1.1);
    }
    .pin-container.arrastrando .pin-sombra {
      transform: scale(0.55);
      opacity: 0.15;
    }

    /* Efecto rebote suave al aterrizar (Pin Drop) */
    @keyframes pinDrop {
      0% {
        transform: translate(-50%, -125%) scale(1.1);
      }
      50% {
        transform: translate(-50%, -96%) scale(0.96);
      }
      75% {
        transform: translate(-50%, -102%) scale(1.02);
      }
      100% {
        transform: translate(-50%, -100%) scale(1);
      }
    }

    .pin-container.rebotando {
      animation: pinDrop 0.35s cubic-bezier(0.34, 1.56, 0.64, 1) forwards;
    }

    /* Ocultar logo y atribuciones redundantes para mantener la vista limpia */
    .mapboxgl-ctrl-bottom-left, .mapboxgl-ctrl-bottom-right {
      display: none !important;
    }
    .mapboxgl-ctrl-attrib {
      display: none !important;
    }
  </style>
</head>
<body>
  <div id="map"></div>

  <!-- Pin interactivo centrado con aguja calibrada en punta -->
  <div class="pin-container" id="pinContainer">
    <svg class="pin-svg" width="40" height="48" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 0C5.37258 0 0 5.37258 0 12C0 19.5 12 30 12 30C12 30 24 19.5 24 12C24 5.37258 18.6274 0 12 0Z" fill="#1565C0"/>
      <circle cx="12" cy="11" r="5" fill="#FFFFFF"/>
      <circle cx="12" cy="11" r="2.5" fill="#0B3D91"/>
    </svg>
    <div class="pin-sombra"></div>
  </div>

  <script>
    var map;
    var pinEl = document.getElementById('pinContainer');

    try {
      mapboxgl.accessToken = "${token}";

      map = new mapboxgl.Map({
        container: 'map',
        style: 'mapbox://styles/mapbox/streets-v12',
        center: [${lngInicial}, ${latInicial}],
        zoom: 15.5,
        maxBounds: [[-75.75, 4.88], [-75.30, 5.28]],
        attributionControl: false
      });

      // Controles compactos
      map.addControl(new mapboxgl.NavigationControl({ showCompass: false }), 'top-right');

      function sincronizarTamano() {
        if (map) map.resize();
      }

      window.addEventListener('resize', sincronizarTamano);
      setTimeout(sincronizarTamano, 250);
      setTimeout(sincronizarTamano, 600);

      function reportarCoordenadas() {
        if (!map) return;
        var center = map.getCenter();
        var payload = JSON.stringify({
          tipo: 'COORDS',
          latitud: center.lat,
          longitud: center.lng
        });
        if (window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(payload);
        } else if (window.parent) {
          window.parent.postMessage(payload, '*');
        }
      }

      // Animación interactiva: eleva el pin al comenzar el movimiento
      map.on('movestart', function() {
        if (pinEl) {
          pinEl.classList.remove('rebotando');
          pinEl.classList.add('arrastrando');
        }
      });

      // Animación interactiva: deja caer el pin (pin drop) al detenerse y reporta coordenadas
      map.on('moveend', function() {
        if (pinEl) {
          pinEl.classList.remove('arrastrando');
          pinEl.classList.add('rebotando');
        }
        reportarCoordenadas();
      });

      // Reporte inicial tras carga del estilo
      map.on('load', function() {
        sincronizarTamano();
        reportarCoordenadas();
      });

    } catch (e) {
      console.error('Error inicializando Mapbox GL:', e);
    }

    // Recibir comandos desde React Native (ej. moverA)
    function procesarMensaje(data) {
      try {
        var msg = typeof data === 'string' ? JSON.parse(data) : data;
        if (msg.tipo === 'MOVER_A' && map) {
          map.resize();
          map.flyTo({
            center: [msg.longitud, msg.latitud],
            zoom: 16,
            essential: true,
            duration: 1000
          });
        }
      } catch (err) {}
    }

    window.addEventListener('message', function(e) { procesarMensaje(e.data); });
    document.addEventListener('message', function(e) { procesarMensaje(e.data); });
  </script>
</body>
</html>
  `;
}

export const MapaPinFijo = forwardRef<MapaPinFijoRef, MapaPinFijoProps>(
  function MapaPinFijo({ onCoordenadas, latitudInicial = 5.0689, longitudInicial = -75.5173 }, ref) {
    const webViewRef = useRef<WebView<object>>(null);
    const coordsMontajeRef = useRef({
      lat: latitudInicial ?? 5.0689,
      lng: longitudInicial ?? -75.5173,
    });

    useImperativeHandle(ref, () => ({
      moverA: (latitud: number, longitud: number) => {
        const payload = JSON.stringify({ tipo: 'MOVER_A', latitud, longitud });
        if (Platform.OS === 'web') {
          if (typeof window !== 'undefined') {
            const iframe = document.getElementById('mapa-iframe') as HTMLIFrameElement;
            iframe?.contentWindow?.postMessage(payload, '*');
          }
        } else {
          webViewRef.current?.postMessage(payload);
        }
      },
    }));

    // HTML base memoizado con el token de Mapbox
    const htmlContent = useMemo(
      () =>
        generarHtmlMapbox(
          coordsMontajeRef.current.lat,
          coordsMontajeRef.current.lng,
          MAPBOX_CONFIG.accessToken,
        ),
      [],
    );

    useEffect(() => {
      if (Platform.OS !== 'web') return;
      const handleWebMsg = (e: MessageEvent) => {
        try {
          const data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data;
          if (data?.tipo === 'COORDS' && onCoordenadas) {
            onCoordenadas({ latitud: data.latitud, longitud: data.longitud });
          }
        } catch {}
      };
      window.addEventListener('message', handleWebMsg);
      return () => window.removeEventListener('message', handleWebMsg);
    }, [onCoordenadas]);

    if (Platform.OS === 'web') {
      return (
        <View style={styles.contenedor}>
          {/* @ts-ignore */}
          <iframe
            id="mapa-iframe"
            srcDoc={htmlContent}
            style={{ width: '100%', height: '100%', border: 'none' }}
            title="Mapa Pin Fijo Mapbox"
          />
        </View>
      );
    }

    return (
      <View style={styles.contenedor}>
        <WebView<object>
          ref={webViewRef}
          originWhitelist={['*']}
          source={{ html: htmlContent }}
          style={styles.webview}
          javaScriptEnabled={true}
          domStorageEnabled={true}
          scrollEnabled={false}
          nestedScrollEnabled={true}
          bounces={false}
          overScrollMode="never"
          startInLoadingState={true}
          onMessage={(e: any) => {
            try {
              const msg = JSON.parse(e.nativeEvent.data);
              if (msg.tipo === 'COORDS' && onCoordenadas) {
                onCoordenadas({ latitud: msg.latitud, longitud: msg.longitud });
              }
            } catch {}
          }}
          renderLoading={() => (
            <View style={styles.cargando}>
              <ActivityIndicator size="small" color={colores.azul} />
              <Text style={styles.textoCargando}>Cargando mapa Mapbox...</Text>
            </View>
          )}
        />
      </View>
    );
  },
);

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    minHeight: 260,
    backgroundColor: '#E4ECF5',
    borderRadius: 14,
    overflow: 'hidden',
  },
  webview: {
    flex: 1,
    backgroundColor: '#E4ECF5',
  },
  cargando: {
    ...StyleSheet.absoluteFill,
    backgroundColor: '#E4ECF5',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    zIndex: 10,
  },
  textoCargando: {
    fontSize: 12,
    color: colores.textoSuave,
    fontWeight: '600',
  },
});
