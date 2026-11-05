import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useRef } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { useSeleccionLavado } from '@/features/servicios/application/SeleccionLavadoContext';
import { useSolicitud } from '@/features/servicios/application/SolicitudContext';
import { etiquetaEstadoServicio } from '@/features/servicios/domain/estados';
import { formatearFechaHora } from '@/features/servicios/domain/horario';
import { formatearCop } from '@/features/servicios/domain/precio';
import { ResumenSolicitud, type FilaResumen } from '@/features/servicios/presentation/ResumenSolicitud';

// Paso 4 de la solicitud (HU06): «Solicitud creada». Muestra lo que guardó el servidor (incluido el precio
// que fijó la base), no lo que se escribió. Al salir se descartan la selección, los datos y el id.
export default function ConfirmacionScreen() {
  const router = useRouter();
  const { servicioCreado, utcOffsetMinutos, limpiar: limpiarSolicitud } = useSolicitud();
  const { seleccion, limpiar: limpiarSeleccion } = useSeleccionLavado();
  const { lavadero, limpiar: limpiarLavadero } = useLavaderoAsignado();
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
  // HU21: pendiente o rechazado → aún no hay pago y no se busca conductor; pagado → confirmado, buscando conductor.
  const estadoVisible = etiquetaEstadoServicio(servicioCreado.estado, servicioCreado.estadoPago);
  const esPendientePago = estadoVisible.esPendientePago;

  const filas: FilaResumen[] = [
    { etiqueta: 'Estado', valor: estadoVisible.texto },
    { etiqueta: 'Tipo de lavado', valor: servicioCreado.tipoLavado.nombre },
    { etiqueta: 'Precio', valor: formatearCop(servicioCreado.precio) },
  ];
  if (seleccion) filas.push({ etiqueta: 'Vehículo', valor: seleccion.resumen.vehiculoEtiqueta });
  if (lavadero) {
    filas.push({ etiqueta: 'Lavadero asignado', valor: lavadero.nombre });
    if (lavadero.direccion) {
      filas.push({ etiqueta: 'Dirección del lavadero', valor: lavadero.direccion });
    }
  }
  filas.push(
    { etiqueta: 'Dirección de recogida', valor: servicioCreado.direccion },
    { etiqueta: 'Fecha y hora', valor: formatearFechaHora(servicioCreado.fechaHoraRecogida, desfase) },
  );
  if (servicioCreado.indicacionesAcceso) {
    filas.push({ etiqueta: 'Indicaciones de acceso', valor: servicioCreado.indicacionesAcceso });
  }
  if (servicioCreado.notas) {
    filas.push({ etiqueta: 'Recomendaciones especiales', valor: servicioCreado.notas });
  }

  return (
    <FondoLavado titulo={esPendientePago ? 'Reserva creada' : 'Solicitud confirmada'} subtitulo="" encabezadoFijo sinTarjeta>
      {/* Banner Hero */}
      <View style={[styles.heroExito, esPendientePago && styles.heroPendiente]}>
        <View style={[styles.circuloExito, esPendientePago && styles.circuloPendiente]}>
          <MaterialCommunityIcons
            name={esPendientePago ? 'clock-alert-outline' : 'check-circle'}
            size={44}
            color={esPendientePago ? colores.alerta : colores.exito}
          />
        </View>
        <Text style={[styles.tituloExito, esPendientePago && styles.tituloPendiente]}>
          {esPendientePago ? 'Reserva pendiente de pago' : '¡Solicitud confirmada!'}
        </Text>
        <Text style={styles.subtituloExito}>
          {esPendientePago
            ? 'Tu lavado está reservado temporalmente en la plataforma.'
            : 'Tu lavado ha sido programado con éxito en la plataforma.'}
        </Text>
      </View>

      <View style={styles.aviso}>
        <Aviso
          tipo="info"
          texto={
            esPendientePago
              ? 'No se asignará ningún conductor hasta que el pago quede aprobado. Puedes completarlo o reintentarlo desde el detalle del servicio.'
              : 'Aún no hay un conductor asignado; te avisaremos cuando lo haya'
          }
        />
      </View>

      <ResumenSolicitud filas={filas} nota="El vehículo se devolverá en la misma dirección." />

      <View style={styles.botonContenedor}>
        <Boton texto="Volver al inicio" onPress={volverAlInicio} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  heroExito: {
    alignItems: 'center',
    backgroundColor: colores.blanco,
    borderRadius: 20,
    paddingVertical: 20,
    paddingHorizontal: 16,
    marginBottom: 16,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  circuloExito: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: '#ECFDF5',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
    borderWidth: 2,
    borderColor: '#A7F3D0',
  },
  tituloExito: {
    ...tipografia.seccion,
    fontSize: 20,
    fontWeight: '800',
    color: colores.texto,
    marginBottom: 4,
  },
  subtituloExito: {
    ...tipografia.cuerpo,
    fontSize: 13,
    color: colores.textoSuave,
    textAlign: 'center',
    lineHeight: 18,
  },
  aviso: {
    marginBottom: 12,
  },
  botonContenedor: {
    marginTop: 4,
    marginBottom: 24,
  },
  heroPendiente: {
    borderColor: colores.alertaBorde,
    backgroundColor: colores.alertaFondo,
  },
  circuloPendiente: {
    backgroundColor: colores.alertaFondo,
    borderColor: colores.alertaBorde,
  },
  tituloPendiente: {
    color: colores.alertaTexto,
  },
});
