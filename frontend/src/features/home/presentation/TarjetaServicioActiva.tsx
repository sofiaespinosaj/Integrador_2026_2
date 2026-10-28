import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { ModeloTarjetaActiva } from '../domain/tarjetaActiva';

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Props {
  modelo: ModeloTarjetaActiva;
  onAbrir: () => void;
  onVerActivos: () => void;
}

// Servicio activo del cliente. Todo sale del modelo (`modeloTarjetaActiva`): el conductor, el ETA y «Rastrear en
// vivo» son espacios opcionales que solo existen si el modelo trae datos reales, sin huecos ni botones muertos.
export function TarjetaServicioActiva({ modelo, onAbrir, onVerActivos }: Props) {
  return (
    <View>
      <View style={styles.tarjeta}>
        <Pressable
          onPress={onAbrir}
          accessibilityRole="button"
          accessibilityLabel={`Servicio activo: ${modelo.tipoLavado}, ${modelo.estadoTexto}, ${modelo.fechaHora}. Ver detalle`}
          style={({ pressed }) => [styles.contenido, pressed && styles.presionada]}
        >
          <View style={styles.fila}>
            <View style={[styles.estado, modelo.esPendientePago && styles.estadoPendiente]}>
              <Text style={[styles.estadoTexto, modelo.esPendientePago && styles.estadoTextoPendiente]} numberOfLines={2}>
                {modelo.estadoTexto}
              </Text>
            </View>
            {modelo.etaTexto ? (
              <View style={styles.eta}>
                <Text style={styles.etaTexto} numberOfLines={1}>
                  {modelo.etaTexto}
                </Text>
              </View>
            ) : null}
          </View>

          {modelo.esPendientePago ? (
            <View style={styles.avisoPendientePago}>
              <MaterialCommunityIcons name="clock-alert-outline" size={16} color={colores.alertaTexto} />
              <Text style={styles.avisoPendientePagoTexto}>
                Pendiente de pago: conductor en espera de confirmación
              </Text>
            </View>
          ) : null}

          <Text style={styles.tipo} numberOfLines={2} ellipsizeMode="tail">
            {modelo.tipoLavado}
          </Text>
          <Dato icono="car-outline" texto={modelo.vehiculo} lineas={2} />
          <Dato icono="calendar-clock-outline" texto={modelo.fechaHora} lineas={1} />

          {modelo.conductor ? (
            <View style={styles.conductor}>
              <View style={styles.avatar}>
                {modelo.conductor.fotoUrl ? (
                  <Image source={{ uri: modelo.conductor.fotoUrl }} style={styles.foto} accessibilityLabel="Foto del conductor" />
                ) : modelo.conductor.iniciales ? (
                  <Text style={styles.iniciales}>{modelo.conductor.iniciales}</Text>
                ) : (
                  <MaterialCommunityIcons name="account-outline" size={20} color={colores.azul} />
                )}
              </View>
              <Text style={styles.conductorTexto} numberOfLines={1} ellipsizeMode="tail">
                Conductor: {modelo.conductor.nombre}
              </Text>
            </View>
          ) : null}

          {modelo.progreso ? (
            <View style={styles.progreso}>
              <Text style={styles.paso}>{modelo.progreso.texto}</Text>
              <View
                style={styles.pista}
                accessibilityRole="progressbar"
                accessibilityLabel={modelo.progreso.texto}
                accessibilityValue={{ min: 1, max: modelo.progreso.total, now: modelo.progreso.paso }}
              >
                <View style={[styles.relleno, { width: `${modelo.progreso.fraccion * 100}%` }]} />
              </View>
            </View>
          ) : null}
        </Pressable>

        {modelo.rastreo ? (
          <Pressable onPress={modelo.rastreo.onPress} accessibilityRole="button" style={styles.rastreo}>
            <Text style={styles.rastreoTexto}>Rastrear en vivo</Text>
            <MaterialCommunityIcons name="arrow-right" size={18} color={colores.azul} />
          </Pressable>
        ) : null}
      </View>

      {modelo.verActivos ? (
        <Pressable onPress={onVerActivos} accessibilityRole="link" style={styles.verActivos}>
          <Text style={styles.verActivosTexto}>{modelo.verActivos}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function Dato({ icono, texto, lineas }: { icono: Icono; texto: string; lineas: number }) {
  return (
    <View style={styles.dato}>
      <MaterialCommunityIcons name={icono} size={18} color={colores.textoSuave} />
      <Text style={styles.datoTexto} numberOfLines={lineas} ellipsizeMode="tail">
        {texto}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    borderRadius: radio.tarjeta,
    backgroundColor: colores.espuma,
    borderWidth: 1,
    borderColor: colores.borde,
    overflow: 'hidden',
  },
  contenido: { padding: 16, gap: 8 },
  presionada: { opacity: 0.85 },
  fila: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  estado: { flexShrink: 1, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 4, backgroundColor: colores.azul },
  estadoPendiente: { backgroundColor: colores.alertaFondo, borderWidth: 1, borderColor: colores.alertaBorde },
  estadoTexto: { ...tipografia.ayuda, fontWeight: '700', color: colores.blanco },
  estadoTextoPendiente: { color: colores.alertaTexto },
  avisoPendientePago: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colores.alertaFondo,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colores.alertaBorde,
  },
  avisoPendientePagoTexto: {
    ...tipografia.ayuda,
    color: colores.alertaTexto,
    fontWeight: '600',
    flex: 1,
  },
  eta: { flexShrink: 0, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: colores.blanco },
  etaTexto: { ...tipografia.ayuda, fontWeight: '700', color: colores.azul },
  tipo: { ...tipografia.seccion, color: colores.texto },
  dato: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  datoTexto: { ...tipografia.detalle, flex: 1, color: colores.texto },
  conductor: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  foto: { width: 40, height: 40 },
  iniciales: { ...tipografia.etiqueta, color: colores.azulProfundo },
  conductorTexto: { ...tipografia.cuerpoFuerte, flex: 1, color: colores.texto },
  progreso: { gap: 6, marginTop: 4 },
  paso: { ...tipografia.ayuda, fontWeight: '600', color: colores.azulProfundo },
  pista: { height: 8, borderRadius: 4, overflow: 'hidden', backgroundColor: colores.borde },
  relleno: { height: 8, borderRadius: 4, backgroundColor: colores.azul },
  rastreo: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 6,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  rastreoTexto: { ...tipografia.etiqueta, color: colores.azul },
  verActivos: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  verActivosTexto: { ...tipografia.etiqueta, color: colores.azul },
});
