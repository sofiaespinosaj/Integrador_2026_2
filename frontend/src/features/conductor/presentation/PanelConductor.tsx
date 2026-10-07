import React from 'react';
import { StyleSheet, View, ScrollView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { colores } from '@/core/ui/tema';
import { usePanelConductor } from '../application/usePanelConductor';
import { EncabezadoConductor } from './EncabezadoConductor';
import { BarraDisponibilidad } from './BarraDisponibilidad';
import { TarjetasMetricas } from './TarjetasMetricas';
import { MapaDemandaConductor } from './MapaDemandaConductor';
import { ModuloServiciosAsignados } from './ModuloServiciosAsignados';
import { ModuloInspeccionIA } from './ModuloInspeccionIA';
import { ModalProximamente } from './ModalProximamente';

export function PanelConductor() {
  const insets = useSafeAreaInsets();
  const {
    user,
    infoLicencia,
    enLinea,
    cambiarDisponibilidad,
    modalVisible,
    modalContenido,
    abrirModal,
    cerrarModal,
  } = usePanelConductor();

  const manejarPressLicencia = () => {
    if (infoLicencia.estado === 'sin_registrar') {
      router.push({
        pathname: '/(app)/perfil',
        params: { seccion: 'licencia' },
      });
      return;
    }
    abrirModal(
      `Estado: ${infoLicencia.etiqueta}`,
      infoLicencia.descripcion,
    );
  };

  const manejarCambioDisponibilidad = () => {
    if (enLinea) {
      // Si ya está en línea, puede pausar libremente
      cambiarDisponibilidad();
      return;
    }

    if (infoLicencia.estado === 'sin_registrar') {
      abrirModal(
        'Licencia no registrada',
        'Aún no has registrado tu licencia de conducción. Para poder ponerte en línea y recibir solicitudes de servicios en LavaCarTi, primero debes escanear y validar tu licencia física oficial.',
      );
      return;
    }

    if (infoLicencia.estado === 'en_revision') {
      abrirModal(
        'Licencia en revisión',
        'Tu licencia de conducción se encuentra en proceso de validación ante el RUNT y consulta de antecedentes. Podrás ponerte en línea una vez sea aprobada por el sistema.',
      );
      return;
    }

    if (infoLicencia.estado === 'rechazado') {
      abrirModal(
        'Licencia no aprobada',
        'Tu licencia de conducción presentó inconsistencias durante la validación oficial. Por favor realiza un nuevo escaneo con fotos nítidas en tu perfil para poder habilitar tu disponibilidad.',
      );
      return;
    }

    cambiarDisponibilidad();
  };

  const nombreConductor = user?.names || '';

  return (
    <View style={styles.raiz}>
      {/* Encabezado fijo con marca, campana, avatar y saludo prominente */}
      <EncabezadoConductor
        infoLicencia={infoLicencia}
        nombreConductor={nombreConductor}
        onPressLicencia={manejarPressLicencia}
        onPressNotificaciones={() =>
          abrirModal('Notificaciones', 'No tienes notificaciones pendientes en este momento.')
        }
      />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.columna}>
          {/* Barra de estado y disponibilidad (Bloqueada si licencia no aprobada) */}
          <BarraDisponibilidad
            enLinea={enLinea}
            bloqueado={infoLicencia.estado !== 'aprobado'}
            onCambiarDisponibilidad={manejarCambioDisponibilidad}
            onPressGps={() =>
              abrirModal(
                'Transmisión GPS',
                'Próximamente se implementará: La transmisión de ubicación GPS en tiempo real se activará automáticamente al aceptar un servicio.',
              )
            }
          />

          {/* Métricas rápidas del día (Hoy $0 COP, 0 Servicios completados - Rating eliminado) */}
          <TarjetasMetricas
            gananciasHoy="$0 COP"
            serviciosCompletados={0}
          />

          {/* Mapa interactivo y visualizador de demanda */}
          <MapaDemandaConductor
            onAccionTrafico={() =>
              abrirModal(
                'Capa de Tráfico',
                'Próximamente se implementará: Visualización de congestión vial en tiempo real.',
              )
            }
            onAccionUbicacion={() =>
              abrirModal(
                'Centrar Ubicación',
                'Próximamente se implementará: Geolocalización satelital de alta precisión.',
              )
            }
          />

          {/* Sección de Servicios Asignados (Estado vacío idéntico al mockup) */}
          <ModuloServiciosAsignados
            onPressFiltros={() =>
              abrirModal(
                'Filtros de Servicios',
                'Próximamente se implementará: Filtros automáticos por zona y tipo de vehículo.',
              )
            }
          />

          {/* Módulo de Inspección & Reportes de IA */}
          <ModuloInspeccionIA
            onPressInspeccion={() =>
              abrirModal(
                'Inspección de Vehículo',
                'Próximamente se implementará: Captura fotográfica guiada de 6 ángulos con verificación de IA (HU18).',
              )
            }
            onPressReportes={() =>
              abrirModal(
                'Reportes de IA',
                'Próximamente se implementará: Consulta de reportes comparativos y detección de daños por IA (HU19).',
              )
            }
          />
        </View>
      </ScrollView>

      {/* Modal informativo reutilizable */}
      <ModalProximamente
        visible={modalVisible}
        titulo={modalContenido?.titulo}
        descripcion={modalContenido?.descripcion}
        onCerrar={cerrarModal}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: {
    flex: 1,
    backgroundColor: colores.fondo,
  },
  scroll: {
    flex: 1,
  },
  contenido: {
    flexGrow: 1,
  },
  columna: {
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingTop: 16,
    gap: 20,
  },
});
