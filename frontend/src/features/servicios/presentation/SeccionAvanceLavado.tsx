import React, { useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Image } from 'expo-image';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { ModalVisorEvidencias } from '@/features/conductor/presentation/ModalVisorEvidencias';
import type { EvidenciaLavadoCliente } from '../infrastructure/evidencias.api';

interface SeccionAvanceLavadoProps {
  estadoActual: string;
  evidencias: EvidenciaLavadoCliente[];
  cargando: boolean;
  error: string | null;
  onReintentar?: () => void;
}

export function SeccionAvanceLavado({
  estadoActual,
  evidencias,
  cargando,
  error,
  onReintentar,
}: SeccionAvanceLavadoProps) {
  const [visorVisible, setVisorVisible] = useState(false);
  const [indiceSeleccionado, setIndiceSeleccionado] = useState(0);

  const esTerminado =
    estadoActual === 'lavado_terminado' ||
    estadoActual === 'en_camino_regreso' ||
    estadoActual === 'vehiculo_entregado' ||
    estadoActual === 'servicio_finalizado';

  const abrirVisor = (indice: number) => {
    setIndiceSeleccionado(indice);
    setVisorVisible(true);
  };

  const totalFotos = evidencias.filter((e) => e.tipo === 'foto').length;
  const totalVideos = evidencias.filter((e) => e.tipo === 'video').length;

  const formatearHora = (fechaIso?: string) => {
    if (!fechaIso) return '';
    try {
      const d = new Date(fechaIso);
      return isNaN(d.getTime())
        ? ''
        : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
    } catch {
      return '';
    }
  };

  return (
    <View style={styles.contenedor}>
      {/* Encabezado de la sección */}
      <View style={styles.encabezado}>
        <View style={styles.tituloFila}>
          <MaterialCommunityIcons
            name={esTerminado ? 'check-decagram' : 'water-sync'}
            size={22}
            color={esTerminado ? '#059669' : colores.azul}
          />
          <Text style={styles.titulo} accessibilityRole="header">
            {esTerminado ? 'Lavado completado' : 'Avance del lavado'}
          </Text>
        </View>

        <View style={[styles.badgeEstado, esTerminado ? styles.badgeTerminado : styles.badgeEnProceso]}>
          <Text style={[styles.badgeTexto, esTerminado ? styles.badgeTextoTerminado : styles.badgeTextoEnProceso]}>
            {esTerminado ? 'Completado' : 'En proceso'}
          </Text>
        </View>
      </View>

      <Text style={styles.descripcion}>
        {esTerminado
          ? 'El lavado de tu vehículo ha finalizado. Revisa las evidencias del resultado.'
          : 'Sigue el avance de tu lavado con fotografías, clips cortos y notas compartidas por el conductor.'}
      </Text>

      {/* Resumen de evidencias disponibles */}
      {evidencias.length > 0 ? (
        <View style={styles.conteoFila}>
          {totalFotos > 0 && (
            <View style={styles.chipConteo}>
              <MaterialCommunityIcons name="camera" size={14} color={colores.azulMedio} />
              <Text style={styles.chipTexto}>
                {totalFotos} {totalFotos === 1 ? 'fotografía' : 'fotografías'}
              </Text>
            </View>
          )}
          {totalVideos > 0 && (
            <View style={styles.chipConteo}>
              <MaterialCommunityIcons name="video" size={14} color="#7C3AED" />
              <Text style={styles.chipTexto}>
                {totalVideos} {totalVideos === 1 ? 'clip de video' : 'clips de video'}
              </Text>
            </View>
          )}
        </View>
      ) : null}

      {/* Estados de carga, error y lista */}
      {cargando && evidencias.length === 0 ? (
        <View style={styles.estadoVacio}>
          <ActivityIndicator size="small" color={colores.azulMedio} />
          <Text style={styles.textoVacio}>Actualizando evidencias del lavado...</Text>
        </View>
      ) : error && evidencias.length === 0 ? (
        <View style={styles.estadoError}>
          <MaterialCommunityIcons name="alert-circle-outline" size={24} color="#DC2626" />
          <Text style={styles.textoError}>{error}</Text>
          {onReintentar ? (
            <TouchableOpacity style={styles.botonReintentar} onPress={onReintentar} activeOpacity={0.8}>
              <Text style={styles.botonReintentarTexto}>Reintentar</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : evidencias.length === 0 ? (
        <View style={styles.estadoVacio}>
          <MaterialCommunityIcons name="camera-timer" size={32} color={colores.textoSuave} />
          <Text style={styles.textoVacio}>
            El conductor está preparando el vehículo en el lavadero. Las fotografías y notas aparecerán aquí tan pronto sean publicadas.
          </Text>
        </View>
      ) : (
        <View style={styles.gridEvidencias}>
          {evidencias.map((evidencia, index) => {
            const esVideo = evidencia.tipo === 'video';
            const hora = formatearHora(evidencia.creadoAt);

            return (
              <Pressable
                key={evidencia.id}
                onPress={() => abrirVisor(index)}
                style={({ pressed }) => [styles.tarjetaEvidencia, pressed && styles.tarjetaPresionada]}
                accessibilityRole="button"
                accessibilityLabel={`Evidencia ${index + 1}: ${evidencia.nota || (esVideo ? 'Video' : 'Foto')}. Toca para ampliar.`}
              >
                <View style={styles.contenedorMiniatura}>
                  {esVideo ? (
                    <View style={styles.miniaturaVideo}>
                      <MaterialCommunityIcons
                        name="play-circle"
                        size={36}
                        color={colores.blanco}
                      />
                      <Text style={styles.miniaturaVideoTexto}>Clip de video</Text>
                    </View>
                  ) : evidencia.urlFirmada ? (
                    <Image
                      source={{ uri: evidencia.urlFirmada }}
                      style={styles.miniatura}
                      contentFit="cover"
                      transition={150}
                    />
                  ) : (
                    <View style={styles.miniaturaPlaceholder}>
                      <MaterialCommunityIcons
                        name="image"
                        size={28}
                        color={colores.textoSuave}
                      />
                    </View>
                  )}

                  {/* Badge sobre la miniatura (Foto o Video) */}
                  <View style={[styles.badgeTipoMedio, esVideo ? styles.badgeMedioVideo : styles.badgeMedioFoto]}>
                    <MaterialCommunityIcons
                      name={esVideo ? 'play-circle' : 'camera'}
                      size={12}
                      color={colores.blanco}
                    />
                    <Text style={styles.badgeMedioTexto}>{esVideo ? 'Video' : 'Foto'}</Text>
                  </View>
                </View>

                {/* Nota y Metadatos */}
                <View style={styles.cuerpoEvidencia}>
                  <Text style={styles.notaEvidencia} numberOfLines={2}>
                    {evidencia.nota || (esVideo ? 'Clip de avance del lavado' : 'Fotografía del proceso')}
                  </Text>
                  {hora ? <Text style={styles.horaEvidencia}>{hora}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Visor interactivo en pantalla completa */}
      <ModalVisorEvidencias
        visible={visorVisible}
        evidencias={evidencias.map((e) => ({
          id: e.id,
          servicioId: e.servicioId,
          tipo: e.tipo,
          archivoPath: '',
          urlFirmada: e.urlFirmada,
          nota: e.nota,
          subidoPor: null,
          publicado: true,
          creadoAt: e.creadoAt,
        }))}
        indiceInicial={indiceSeleccionado}
        onCerrar={() => setVisorVisible(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    backgroundColor: colores.blanco,
    borderRadius: radio.tarjeta,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  tituloFila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  titulo: {
    ...tipografia.seccion,
    color: colores.texto,
  },
  badgeEstado: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: radio.campo,
  },
  badgeEnProceso: {
    backgroundColor: colores.espuma,
  },
  badgeTerminado: {
    backgroundColor: colores.fondo,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  badgeTexto: {
    ...tipografia.ayuda,
    fontWeight: '700',
  },
  badgeTextoEnProceso: {
    color: colores.azul,
  },
  badgeTextoTerminado: {
    color: colores.azulProfundo,
  },
  descripcion: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    marginBottom: 12,
  },
  conteoFila: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  chipConteo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colores.espuma,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  chipTexto: {
    ...tipografia.ayuda,
    color: colores.texto,
    fontWeight: '600',
  },
  gridEvidencias: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  tarjetaEvidencia: {
    width: '47.5%',
    backgroundColor: colores.fondo,
    borderRadius: radio.campo,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colores.borde,
  },
  tarjetaPresionada: {
    opacity: 0.85,
  },
  contenedorMiniatura: {
    width: '100%',
    height: 100,
    backgroundColor: colores.fondo,
    position: 'relative',
  },
  miniatura: {
    width: '100%',
    height: '100%',
  },
  miniaturaPlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniaturaVideo: {
    width: '100%',
    height: '100%',
    backgroundColor: '#0F172A',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  miniaturaVideoTexto: {
    ...tipografia.ayuda,
    color: '#94A3B8',
    fontSize: 11,
    fontWeight: '600',
  },
  badgeTipoMedio: {
    position: 'absolute',
    bottom: 6,
    left: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  badgeMedioFoto: {
    backgroundColor: colores.azul,
  },
  badgeMedioVideo: {
    backgroundColor: colores.azulProfundo,
  },
  badgeMedioTexto: {
    ...tipografia.ayuda,
    color: colores.blanco,
    fontWeight: '700',
  },
  cuerpoEvidencia: {
    padding: 8,
    gap: 4,
  },
  notaEvidencia: {
    ...tipografia.ayuda,
    color: colores.texto,
    fontWeight: '600',
  },
  horaEvidencia: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
  },
  estadoVacio: {
    paddingVertical: 20,
    alignItems: 'center',
    gap: 8,
  },
  textoVacio: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    textAlign: 'center',
    maxWidth: 280,
  },
  estadoError: {
    paddingVertical: 16,
    alignItems: 'center',
    gap: 8,
  },
  textoError: {
    ...tipografia.detalle,
    color: colores.error,
    textAlign: 'center',
  },
  botonReintentar: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: colores.azul,
    borderRadius: 6,
    marginTop: 4,
  },
  botonReintentarTexto: {
    ...tipografia.ayuda,
    color: colores.blanco,
    fontWeight: '700',
  },
});
