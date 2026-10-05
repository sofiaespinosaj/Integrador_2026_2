import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useRouter, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useSolicitud } from '@/features/servicios/application/SolicitudContext';
import { useExigirSeleccion } from '@/features/servicios/application/useExigirSeleccion';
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

const AVISO_UBICACION = 'Usaremos tu ubicación actual como punto de recogida. Confirma que estás en esa dirección';

// Paso 1 de la solicitud (HU06): dirección, ubicación de recogida e indicaciones de acceso.
export default function DireccionScreen() {
  const router = useRouter();
  const seleccion = useExigirSeleccion();
  const { datos, actualizar } = useSolicitud();
  const [direccionTocada, setDireccionTocada] = useState(false);
  const [cargandoUbicacion, setCargandoUbicacion] = useState(false);
  const [errorUbicacion, setErrorUbicacion] = useState<ErrorUbicacion | null>(null);
  // Evita lanzar dos lecturas con un doble toque (el estado tarda un ciclo en reflejarse).
  const lecturaEnCurso = useRef(false);

  if (!seleccion) return null; // useExigirSeleccion ya lleva a elegir tipo de lavado y vehículo

  const volver = () => (router.canGoBack() ? router.back() : router.replace('/reservar-lavado' as Href));

  const direccionLarga = datos.direccion.trim().length > LIMITES_PROVISIONALES.direccion.max;
  const errorDireccion = direccionTocada || direccionLarga ? validarDireccion(datos.direccion) : null;
  const errorIndicaciones = validarIndicaciones(datos.indicaciones);
  const puedeContinuar =
    validarDireccion(datos.direccion) === null && errorIndicaciones === null && datos.coordenadas !== null;

  // Una sola lectura de la ubicación, por acción de la persona (sin seguimiento).
  const usarUbicacion = async () => {
    if (lecturaEnCurso.current) return;
    lecturaEnCurso.current = true;
    setCargandoUbicacion(true);
    setErrorUbicacion(null);
    try {
      actualizar({ coordenadas: await pedirUbicacionUnaVez() });
    } catch (error) {
      setErrorUbicacion(aErrorUbicacion(error));
    } finally {
      lecturaEnCurso.current = false;
      setCargandoUbicacion(false);
    }
  };

  const textoBotonUbicacion = errorUbicacion
    ? 'Reintentar'
    : datos.coordenadas
      ? 'Actualizar mi ubicación'
      : 'Usar mi ubicación actual';

  return (
    <FondoLavado
      titulo="Dirección de recogida"
      subtitulo="Dinos dónde recogemos tu vehículo"
      encabezadoFijo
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
        onChangeText={(texto) => actualizar({ direccion: texto })}
        onBlur={() => setDireccionTocada(true)}
        placeholder="Ej.: Cra 23 # 45-12, torre 2"
        autoCapitalize="sentences"
        ayuda={errorDireccion ?? undefined}
        ayudaError={errorDireccion !== null}
      />

      <Text style={styles.seccion}>Punto de recogida</Text>
      <Aviso tipo="info" texto={AVISO_UBICACION} />
      {errorUbicacion ? <Aviso texto={errorUbicacion.message} /> : null}
      {datos.coordenadas ? (
        <View style={styles.guardada}>
          <MaterialCommunityIcons name="check-circle" size={20} color={colores.azulMedio} />
          <Text style={styles.guardadaTexto}>Ubicación guardada</Text>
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

      <Boton texto="Continuar" onPress={() => router.push('/solicitar/fecha-hora' as Href)} deshabilitado={!puedeContinuar} />
      {datos.coordenadas === null ? (
        <Text style={styles.pista}>Para continuar, toca «Usar mi ubicación actual».</Text>
      ) : null}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  contexto: { ...tipografia.detalle, color: colores.textoSuave, marginBottom: 16 },
  seccion: { ...tipografia.seccion, color: colores.texto, marginTop: 4, marginBottom: 12 },
  guardada: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  guardadaTexto: { ...tipografia.etiqueta, color: colores.azulProfundo, flexShrink: 1 },
  separado: { marginTop: 12 },
  indicaciones: { marginTop: 20 },
  pista: { ...tipografia.ayuda, color: colores.textoSuave, marginTop: 10, textAlign: 'center' },
});
