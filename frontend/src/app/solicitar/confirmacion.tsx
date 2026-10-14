import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useRef } from 'react';
import { BackHandler, StyleSheet, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { useSeleccionLavado } from '@/features/servicios/application/SeleccionLavadoContext';
import { useSolicitud } from '@/features/servicios/application/SolicitudContext';
import { nombreEstado } from '@/features/servicios/domain/estados';
import { formatearFechaHora } from '@/features/servicios/domain/horario';
import { formatearCop } from '@/features/servicios/domain/precio';
import { ResumenSolicitud, type FilaResumen } from '@/features/servicios/presentation/ResumenSolicitud';

// Paso 4 de la solicitud (HU06): «Solicitud creada». Muestra lo que guardó el servidor (incluido el precio
// que fijó la base), no lo que se escribió. Al salir se descartan la selección, los datos y el id.
export default function ConfirmacionScreen() {
  const router = useRouter();
  const { servicioCreado, utcOffsetMinutos, limpiar: limpiarSolicitud } = useSolicitud();
  const { seleccion, limpiar: limpiarSeleccion } = useSeleccionLavado();
  const { limpiar: limpiarLavadero } = useLavaderoAsignado();
  const saliendo = useRef(false);

  const volverAlInicio = useCallback(() => {
    saliendo.current = true;
    // Primero se sale (se quita todo el flujo de la solicitud) y después se descarta lo guardado.
    router.dismissTo('/' as Href);
    limpiarSolicitud();
    limpiarSeleccion();
    limpiarLavadero();
  }, [router, limpiarSolicitud, limpiarSeleccion, limpiarLavadero]);

  // Sin servicio creado (por ejemplo, se llegó aquí por error) no hay nada que mostrar: al inicio.
  useFocusEffect(
    useCallback(() => {
      if (!servicioCreado && !saliendo.current) router.replace('/' as Href);
    }, [servicioCreado, router]),
  );

  // Android: el botón «atrás» no vuelve a los pasos de la solicitud (ya quedó creada): lleva al inicio.
  useFocusEffect(
    useCallback(() => {
      const suscripcion = BackHandler.addEventListener('hardwareBackPress', () => {
        volverAlInicio();
        return true;
      });
      return () => suscripcion.remove();
    }, [volverAlInicio]),
  );

  if (!servicioCreado) return null;

  // El desfase llega con el servicio; si faltara, Colombia es UTC-5 todo el año.
  const desfase = utcOffsetMinutos ?? -300;
  const filas: FilaResumen[] = [
    { etiqueta: 'Estado', valor: nombreEstado(servicioCreado.estado) },
    { etiqueta: 'Tipo de lavado', valor: servicioCreado.tipoLavado.nombre },
    { etiqueta: 'Precio', valor: formatearCop(servicioCreado.precio) },
  ];
  if (seleccion) filas.push({ etiqueta: 'Vehículo', valor: seleccion.resumen.vehiculoEtiqueta });
  filas.push(
    { etiqueta: 'Dirección de recogida', valor: servicioCreado.direccion },
    { etiqueta: 'Fecha y hora', valor: formatearFechaHora(servicioCreado.fechaHoraRecogida, desfase) },
  );
  if (servicioCreado.indicacionesAcceso) {
    filas.push({ etiqueta: 'Indicaciones de acceso', valor: servicioCreado.indicacionesAcceso });
  }

  return (
    <FondoLavado titulo="Solicitud creada" subtitulo="Tu solicitud quedó registrada" encabezadoFijo>
      <View style={styles.aviso}>
        <Aviso tipo="info" texto="Aún no hay un conductor asignado; te avisaremos cuando lo haya" />
      </View>
      <ResumenSolicitud filas={filas} nota="El vehículo se devolverá en la misma dirección." />
      <Boton texto="Volver al inicio" onPress={volverAlInicio} />
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  aviso: { marginBottom: 4 },
});
