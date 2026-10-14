import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, useLocalSearchParams, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useSolicitud } from '@/features/servicios/application/SolicitudContext';
import { useExigirSeleccion } from '@/features/servicios/application/useExigirSeleccion';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { asignarLavadero } from '@/features/lavaderos/infrastructure/lavaderos.api';
import { buscarCoordenadasNominatim } from '@/features/servicios/infrastructure/geocoding';
import {
  contadorIndicaciones,
  LIMITES_PROVISIONALES,
  validarDireccion,
  validarIndicaciones,
} from '@/features/servicios/domain/validaciones';
import {
  aErrorUbicacion,
  pedirUbicacionUnaVez,
  type ErrorUbicacion,
} from '@/features/servicios/infrastructure/ubicacion';
import { MapaPinFijo, type MapaPinFijoRef } from '@/features/servicios/presentation/MapaPinFijo';
import { mensajeDeError } from '@/core/api/client';

const AVISO_UBICACION = 'Mueve el mapa para ubicar el pin en el punto exacto de recogida';

// Paso 1 de la solicitud (HU06): dirección, ubicación de recogida e indicaciones de acceso.
export default function DireccionScreen() {
  const router = useRouter();
  const seleccion = useExigirSeleccion();
  const { modo } = useLocalSearchParams<{ modo: 'manual' | 'express' }>();
  const { datos, actualizar } = useSolicitud();
  const { guardar: guardarLavadero } = useLavaderoAsignado();
  const mapaRef = useRef<MapaPinFijoRef>(null);

  const [direccionTocada, setDireccionTocada] = useState(false);
  const [cargandoUbicacion, setCargandoUbicacion] = useState(false);
  const [errorUbicacion, setErrorUbicacion] = useState<ErrorUbicacion | null>(null);
  const [asignando, setAsignando] = useState(false);
  const [errorAsignacion, setErrorAsignacion] = useState<string | null>(null);
  const [scrollHabilitado, setScrollHabilitado] = useState(true);
  const [buscandoGeocoding, setBuscandoGeocoding] = useState(false);
  const [feedbackGeocoding, setFeedbackGeocoding] = useState<{
    tipo: 'info' | 'error';
    mensaje: string;
  } | null>(null);
  const lecturaEnCurso = useRef(false);

  if (!seleccion) return null; // useExigirSeleccion ya lleva a elegir tipo de lavado y vehículo

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/reservar-lavado' as Href));

  const direccionLarga = datos.direccion.trim().length > LIMITES_PROVISIONALES.direccion.max;
  const errorDireccion = direccionTocada || direccionLarga ? validarDireccion(datos.direccion) : null;
  const errorIndicaciones = validarIndicaciones(datos.indicaciones);
  const puedeContinuar =
    validarDireccion(datos.direccion) === null && errorIndicaciones === null && datos.coordenadas !== null && !asignando;

  // Busca coordenadas mediante Nominatim con normalización y discriminación de calidad
  const buscarDireccionEnMapa = async (texto?: string) => {
    const dir = (texto ?? datos.direccion).trim();
    if (!dir || dir.length < 3) return;
    setBuscandoGeocoding(true);
    setFeedbackGeocoding(null);
    try {
      const res = await buscarCoordenadasNominatim(dir);
      if (res.coordenadas && (res.calidad === 'exacta' || res.calidad === 'aproximada')) {
        actualizar({ coordenadas: res.coordenadas });
        mapaRef.current?.moverA(res.coordenadas.latitud, res.coordenadas.longitud);
        setFeedbackGeocoding({
          tipo: 'info',
          mensaje: res.mensaje,
        });
      } else {
        // En caso de no encontrar la vía/número, NO se mueve el mapa ni se sobreescriben las coordenadas
        setFeedbackGeocoding({
          tipo: 'error',
          mensaje: res.mensaje,
        });
      }
    } catch {
      setFeedbackGeocoding({
        tipo: 'error',
        mensaje: 'No fue posible conectar con el servicio de búsqueda de mapas. Por favor, ubica el pin manualmente.',
      });
    } finally {
      setBuscandoGeocoding(false);
    }
  };

  // Una sola lectura de la ubicación, por acción de la persona (sin seguimiento).
  const usarUbicacion = async () => {
    if (lecturaEnCurso.current) return;
    lecturaEnCurso.current = true;
    setCargandoUbicacion(true);
    setErrorUbicacion(null);
    setFeedbackGeocoding(null);
    try {
      const coords = await pedirUbicacionUnaVez();
      actualizar({ coordenadas: coords });
      mapaRef.current?.moverA(coords.latitud, coords.longitud);
    } catch (error) {
      setErrorUbicacion(aErrorUbicacion(error));
    } finally {
      lecturaEnCurso.current = false;
      setCargandoUbicacion(false);
    }
  };

  const continuar = async () => {
    if (!puedeContinuar) return;
    setErrorAsignacion(null);

    // Flujo 1: el usuario ya eligió su lavadero aliado en el paso previo (HU37)
    if (modo === 'manual') {
      router.push('/solicitar/fecha-hora' as Href);
      return;
    }

    // Flujo 2: el sistema asigna el más cercano y salta directo a fecha-hora
    setAsignando(true);
    try {
      const lavadero = await asignarLavadero({
        latitud: datos.coordenadas!.latitud,
        longitud: datos.coordenadas!.longitud,
      });
      guardarLavadero(lavadero);
      router.push('/solicitar/fecha-hora' as Href);
    } catch (error) {
      setErrorAsignacion(mensajeDeError(error));
    } finally {
      setAsignando(false);
    }
  };

  const textoBotonUbicacion = errorUbicacion
    ? 'Reintentar ubicación'
    : 'Usar mi ubicación actual';

  return (
    <FondoLavado
      titulo="Dirección de recogida"
      subtitulo="Dinos dónde recogemos tu vehículo"
      encabezadoFijo
      sinTarjeta
      scrollEnabled={scrollHabilitado}
      onVolver={volver}
    >
      <Text style={styles.contexto} numberOfLines={2} ellipsizeMode="tail">
        {seleccion.resumen.tipoNombre} · {seleccion.resumen.vehiculoEtiqueta}
      </Text>

      <CampoTexto
        etiqueta="Dirección"
        icono="map-marker-outline"
        lineas={2}
        value={datos.direccion}
        onChangeText={(texto) => {
          actualizar({ direccion: texto });
          if (feedbackGeocoding) setFeedbackGeocoding(null);
        }}
        onBlur={() => {
          setDireccionTocada(true);
          void buscarDireccionEnMapa();
        }}
        placeholder="Ej.: Cra 23 # 45-12, torre 2"
        autoCapitalize="sentences"
        ayuda={errorDireccion ?? undefined}
        ayudaError={errorDireccion !== null}
      />

      <View style={styles.botonBuscarContainer}>
        <Boton
          texto={buscandoGeocoding ? 'Buscando en mapa...' : 'Buscar dirección en mapa'}
          variante="secundario"
          icono="magnify"
          onPress={() => void buscarDireccionEnMapa()}
          cargando={buscandoGeocoding}
          deshabilitado={datos.direccion.trim().length < 3 || buscandoGeocoding}
        />
      </View>

      {feedbackGeocoding ? (
        <Aviso tipo={feedbackGeocoding.tipo} texto={feedbackGeocoding.mensaje} />
      ) : null}

      <Text style={styles.seccion}>Punto de recogida</Text>
      <Aviso tipo="info" texto={AVISO_UBICACION} />
      
      <View
        style={styles.mapaContenedor}
        onTouchStart={() => setScrollHabilitado(false)}
        onTouchEnd={() => setScrollHabilitado(true)}
        onTouchCancel={() => setScrollHabilitado(true)}
      >
        <MapaPinFijo
          ref={mapaRef}
          onCoordenadas={(c) => actualizar({ coordenadas: c })}
          latitudInicial={datos.coordenadas?.latitud}
          longitudInicial={datos.coordenadas?.longitud}
        />
      </View>

      {errorUbicacion ? <Aviso texto={errorUbicacion.message} /> : null}
      {datos.coordenadas ? (
        <View style={styles.guardada}>
          <MaterialCommunityIcons name="check-circle" size={20} color={colores.azulMedio} />
          <Text style={styles.guardadaTexto}>Ubicación marcada en el mapa</Text>
        </View>
      ) : null}

      <Boton
        texto={textoBotonUbicacion}
        variante={datos.coordenadas && !errorUbicacion ? 'secundario' : 'primario'}
        icono="crosshairs-gps"
        onPress={() => void usarUbicacion()}
        cargando={cargandoUbicacion}
      />
      {errorUbicacion?.codigo === 'no_puede_preguntar' ? (
        <View style={styles.separado}>
          <Boton texto="Abrir ajustes" variante="secundario" icono="cog-outline" onPress={() => void Linking.openSettings()} />
        </View>
      ) : null}

      <View style={styles.indicaciones}>
        <CampoTexto
          etiqueta="Indicaciones de acceso (opcional)"
          icono="key-outline"
          lineas={4}
          value={datos.indicaciones}
          onChangeText={(texto) => actualizar({ indicaciones: texto })}
          placeholder="Ej.: Llaves en portería, torre 2, apto 502"
          autoCapitalize="sentences"
          ayuda={errorIndicaciones ?? contadorIndicaciones(datos.indicaciones)}
          ayudaError={errorIndicaciones !== null}
        />
      </View>

      {errorAsignacion ? (
        <View style={styles.separado}>
          <Aviso texto={errorAsignacion} />
        </View>
      ) : null}

      <Boton 
        texto="Continuar" 
        onPress={() => void continuar()} 
        deshabilitado={!puedeContinuar}
        cargando={asignando} 
      />
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  contexto: { ...tipografia.detalle, color: colores.textoSuave, marginBottom: 16 },
  botonBuscarContainer: { marginTop: 8, marginBottom: 16 },
  seccion: { ...tipografia.seccion, color: colores.texto, marginTop: 4, marginBottom: 12 },
  mapaContenedor: { height: 300, marginBottom: 12 },
  guardada: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  guardadaTexto: { ...tipografia.etiqueta, color: colores.azulProfundo, flexShrink: 1 },
  separado: { marginTop: 12 },
  indicaciones: { marginTop: 20 },
});
