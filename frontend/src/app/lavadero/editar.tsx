import { MaterialCommunityIcons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import {
  actualizarMiLavadero,
  getMiLavadero,
  subirFotoLavadero,
} from '@/features/lavaderos/infrastructure/lavaderos.api';
import {
  geocodificarInversaMapbox,
  type SugerenciaDireccion,
} from '@/features/servicios/infrastructure/mapbox-geocoding';
import {
  aErrorUbicacion,
  pedirUbicacionUnaVez,
  type ErrorUbicacion,
} from '@/features/servicios/infrastructure/ubicacion';
import { BuscadorDireccionTypeahead } from '@/features/servicios/presentation/BuscadorDireccionTypeahead';
import { MapaPinFijo, type MapaPinFijoRef } from '@/features/servicios/presentation/MapaPinFijo';
import { mensajeDeError } from '@/core/api/client';

export default function EditarLavaderoScreen() {
  const router = useRouter();
  const mapaRef = useRef<MapaPinFijoRef>(null);

  // Estados de datos
  const [cargandoInicial, setCargandoInicial] = useState(true);
  const [lavaderoId, setLavaderoId] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [telefono, setTelefono] = useState('');
  const [horarios, setHorarios] = useState('');

  // Ubicación
  const [direccion, setDireccion] = useState('');
  const [coordenadas, setCoordenadas] = useState<{ latitud: number; longitud: number } | null>(null);
  const [calibrandoPin, setCalibrandoPin] = useState(false);

  // Foto
  const [fotoUrl, setFotoUrl] = useState<string | null>(null);
  const [subiendoFoto, setSubiendoFoto] = useState(false);

  // Controles
  const [cargandoUbicacion, setCargandoUbicacion] = useState(false);
  const [errorUbicacion, setErrorUbicacion] = useState<ErrorUbicacion | null>(null);
  const [scrollHabilitado, setScrollHabilitado] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const timerInversaRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let cancelado = false;
    getMiLavadero()
      .then((lav) => {
        if (!cancelado && lav) {
          setLavaderoId(lav.id);
          setNombre(lav.nombre || '');
          setTelefono(lav.telefono || '');
          setHorarios(lav.horarios || '');
          setDireccion(lav.direccion || '');
          setFotoUrl(lav.fotoUrl || null);
          if (lav.latitud != null && lav.longitud != null) {
            setCoordenadas({ latitud: lav.latitud, longitud: lav.longitud });
          }
        }
      })
      .catch((e) => {
        if (!cancelado) setErrorGeneral(mensajeDeError(e));
      })
      .finally(() => {
        if (!cancelado) setCargandoInicial(false);
      });

    return () => {
      cancelado = true;
      if (timerInversaRef.current) clearTimeout(timerInversaRef.current);
    };
  }, []);

  const manejarCoordenadasMapa = useCallback((coords: { latitud: number; longitud: number }) => {
    setCoordenadas(coords);
    if (timerInversaRef.current) clearTimeout(timerInversaRef.current);
    timerInversaRef.current = setTimeout(async () => {
      setCalibrandoPin(true);
      try {
        const resultado = await geocodificarInversaMapbox(coords.latitud, coords.longitud);
        if (resultado.direccion && !resultado.direccion.startsWith('Ubicación (')) {
          setDireccion(resultado.direccion);
        }
      } catch {
        // Fallback silencioso preservando coordenadas
      } finally {
        setCalibrandoPin(false);
      }
    }, 400);
  }, []);

  const manejarSeleccionSugerencia = (sugerencia: SugerenciaDireccion) => {
    setDireccion(sugerencia.textoPrincipal);
    setCoordenadas(sugerencia.coordenadas);
    mapaRef.current?.moverA(sugerencia.coordenadas.latitud, sugerencia.coordenadas.longitud);
  };

  const usarUbicacionActual = async () => {
    setCargandoUbicacion(true);
    setErrorUbicacion(null);
    try {
      const coords = await pedirUbicacionUnaVez();
      setCoordenadas(coords);
      mapaRef.current?.moverA(coords.latitud, coords.longitud);

      try {
        const resultado = await geocodificarInversaMapbox(coords.latitud, coords.longitud);
        if (resultado.direccion && !resultado.direccion.startsWith('Ubicación (')) {
          setDireccion(resultado.direccion);
        }
      } catch {}
    } catch (error) {
      setErrorUbicacion(aErrorUbicacion(error));
    } finally {
      setCargandoUbicacion(false);
    }
  };

  const seleccionarFotoGaleria = async () => {
    try {
      const resultado = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: [16, 9],
      });

      if (!resultado.canceled && resultado.assets?.[0]?.uri) {
        await procesarSubidaFoto(resultado.assets[0].uri);
      }
    } catch {
      setErrorGeneral('No se pudo acceder a la galería de fotos.');
    }
  };

  const tomarFotoCamara = async () => {
    try {
      const permisos = await ImagePicker.requestCameraPermissionsAsync();
      if (!permisos.granted) {
        setErrorGeneral('Se requiere permiso para usar la cámara.');
        return;
      }

      const resultado = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: [16, 9],
      });

      if (!resultado.canceled && resultado.assets?.[0]?.uri) {
        await procesarSubidaFoto(resultado.assets[0].uri);
      }
    } catch {
      setErrorGeneral('No se pudo abrir la cámara.');
    }
  };

  const procesarSubidaFoto = async (uri: string) => {
    setSubiendoFoto(true);
    setErrorGeneral(null);
    try {
      const urlPublica = await subirFotoLavadero(uri);
      setFotoUrl(urlPublica);
    } catch (err: any) {
      setErrorGeneral(mensajeDeError(err));
    } finally {
      setSubiendoFoto(false);
    }
  };

  const guardarCambios = async () => {
    if (!telefono.trim() || telefono.trim().length < 7) {
      setErrorGeneral('Por favor ingresa un número de teléfono de contacto válido.');
      return;
    }
    if (!horarios.trim() || horarios.trim().length < 4) {
      setErrorGeneral('Por favor ingresa los horarios de atención del lavadero.');
      return;
    }
    if (!direccion.trim() || !coordenadas) {
      setErrorGeneral('Por favor selecciona una ubicación válida en el mapa.');
      return;
    }

    setGuardando(true);
    setErrorGeneral(null);

    try {
      await actualizarMiLavadero(
        {
          telefono: telefono.trim(),
          horarios: horarios.trim(),
          direccion: direccion.trim(),
          latitud: coordenadas.latitud,
          longitud: coordenadas.longitud,
          fotoUrl: fotoUrl || undefined,
        },
        lavaderoId || undefined,
      );

      Alert.alert(
        'Perfil actualizado',
        'La información operativa de tu establecimiento fue actualizada con éxito.',
        [{ text: 'Aceptar', onPress: () => router.back() }],
      );
    } catch (e: any) {
      setErrorGeneral(mensajeDeError(e));
    } finally {
      setGuardando(false);
    }
  };

  if (cargandoInicial) {
    return (
      <View style={styles.centrado}>
        <ActivityIndicator size="large" color={colores.azul} />
        <Text style={styles.textoCargando}>Cargando datos del establecimiento...</Text>
      </View>
    );
  }

  return (
    <FondoLavado
      titulo="Editar Establecimiento"
      subtitulo={nombre || 'Actualiza los datos operativos de tu lavadero'}
      encabezadoFijo
      sinTarjeta
      scrollEnabled={scrollHabilitado}
      onVolver={() => router.back()}
    >
      {errorGeneral ? <Aviso tipo="error" texto={errorGeneral} /> : null}

      <Text style={styles.seccionTitulo}>Información de Contacto y Operación</Text>

      <CampoTexto
        etiqueta="Teléfono de contacto / WhatsApp"
        icono="phone-outline"
        placeholder="Ej.: 310 123 4567"
        value={telefono}
        onChangeText={setTelefono}
        keyboardType="phone-pad"
      />

      <CampoTexto
        etiqueta="Horarios de atención"
        icono="clock-time-four-outline"
        placeholder="Ej.: Lunes a Sábado: 07:30 - 18:00"
        value={horarios}
        onChangeText={setHorarios}
      />

      {/* Foto del Establecimiento */}
      <Text style={styles.seccionTitulo}>Fotografía del Establecimiento</Text>
      <Text style={styles.seccionSubtitulo}>
        Foto de la fachada o instalaciones que verán los clientes en la plataforma.
      </Text>

      {fotoUrl ? (
        <View style={styles.previewContenedor}>
          <Image source={{ uri: fotoUrl }} style={styles.previewImagen} resizeMode="cover" />
          {subiendoFoto ? (
            <View style={styles.overlayCargando}>
              <Text style={styles.textoSubiendo}>Subiendo foto a Supabase Storage...</Text>
            </View>
          ) : (
            <View style={styles.badgeFoto}>
              <MaterialCommunityIcons name="check-circle" size={16} color={colores.blanco} />
              <Text style={styles.badgeFotoTexto}>Foto actualizada</Text>
            </View>
          )}
        </View>
      ) : null}

      <View style={styles.filaBotonesFoto}>
        <View style={styles.botonFotoItem}>
          <Boton
            texto="Tomar foto"
            icono="camera-outline"
            variante="secundario"
            onPress={() => void tomarFotoCamara()}
            deshabilitado={subiendoFoto}
          />
        </View>
        <View style={styles.botonFotoItem}>
          <Boton
            texto="Galería"
            icono="image-outline"
            variante="secundario"
            onPress={() => void seleccionarFotoGaleria()}
            deshabilitado={subiendoFoto}
          />
        </View>
      </View>

      {/* Ubicación y Mapbox */}
      <Text style={styles.seccionTitulo}>Ubicación y Dirección</Text>
      <Text style={styles.seccionSubtitulo}>
        Ajusta la dirección o mueve el pin en el mapa interactivo para actualizar latitud y longitud.
      </Text>

      <BuscadorDireccionTypeahead
        valor={direccion}
        onChangeTexto={setDireccion}
        onSeleccionarSugerencia={manejarSeleccionSugerencia}
        proximidad={coordenadas ?? undefined}
        placeholder="Ej.: Carrera 23 # 62-10, Palogrande"
      />

      <View
        style={styles.mapaContenedor}
        onTouchStart={() => setScrollHabilitado(false)}
        onTouchEnd={() => setScrollHabilitado(true)}
        onTouchCancel={() => setScrollHabilitado(true)}
      >
        <MapaPinFijo
          ref={mapaRef}
          onCoordenadas={manejarCoordenadasMapa}
          latitudInicial={coordenadas?.latitud}
          longitudInicial={coordenadas?.longitud}
        />
      </View>

      {calibrandoPin ? (
        <Text style={styles.textoCalibrando}>Extrayendo dirección desde el mapa...</Text>
      ) : null}

      {errorUbicacion ? <Aviso texto={errorUbicacion.message} /> : null}

      {coordenadas ? (
        <View style={styles.coordenadasConfirmadas}>
          <MaterialCommunityIcons name="map-marker-check" size={20} color={colores.azul} />
          <Text style={styles.coordenadasTexto}>
            Coordenadas: {coordenadas.latitud.toFixed(4)}, {coordenadas.longitud.toFixed(4)}
          </Text>
        </View>
      ) : null}

      <Boton
        texto="Calibrar con mi ubicación actual"
        variante="secundario"
        icono="crosshairs-gps"
        onPress={() => void usarUbicacionActual()}
        cargando={cargandoUbicacion}
      />

      <View style={styles.bloqueBotonFinal}>
        <Boton
          texto="Guardar cambios"
          onPress={() => void guardarCambios()}
          cargando={guardando}
          deshabilitado={subiendoFoto || guardando}
        />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  centrado: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
    backgroundColor: colores.fondo,
  },
  textoCargando: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    marginTop: 12,
  },
  seccionTitulo: {
    ...tipografia.seccion,
    color: colores.texto,
    fontSize: 17,
    marginTop: 20,
    marginBottom: 6,
  },
  seccionSubtitulo: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 13,
    marginBottom: 14,
    lineHeight: 18,
  },
  filaBotonesFoto: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  botonFotoItem: {
    flex: 1,
  },
  previewContenedor: {
    width: '100%',
    height: 180,
    borderRadius: radio.tarjeta,
    overflow: 'hidden',
    backgroundColor: '#E2E8F0',
    marginBottom: 12,
    position: 'relative',
    borderWidth: 1.5,
    borderColor: colores.borde,
  },
  previewImagen: {
    width: '100%',
    height: '100%',
  },
  overlayCargando: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(15, 23, 42, 0.65)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  textoSubiendo: {
    color: colores.blanco,
    fontSize: 13,
    fontWeight: '600',
  },
  badgeFoto: {
    position: 'absolute',
    bottom: 10,
    left: 10,
    backgroundColor: 'rgba(16, 185, 129, 0.9)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  badgeFotoTexto: {
    color: colores.blanco,
    fontSize: 12,
    fontWeight: '700',
  },
  mapaContenedor: {
    height: 280,
    borderRadius: radio.campo,
    overflow: 'hidden',
    marginBottom: 10,
    borderWidth: 1.5,
    borderColor: colores.borde,
  },
  textoCalibrando: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    textAlign: 'center',
    marginBottom: 8,
  },
  coordenadasConfirmadas: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingHorizontal: 6,
  },
  coordenadasTexto: {
    ...tipografia.detalle,
    color: colores.azulProfundo,
    fontWeight: '600',
  },
  bloqueBotonFinal: {
    marginTop: 28,
    marginBottom: 40,
  },
});
