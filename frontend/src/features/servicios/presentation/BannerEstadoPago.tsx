import { MaterialCommunityIcons } from '@expo/vector-icons';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { EstadoPagoServicio } from '../domain/pagos';

interface Props {
  estadoServicio: string;
  estadoPago?: EstadoPagoServicio;
  onReintentar?: () => void;
  onVerificar?: () => void;
  verificando?: boolean;
}

// HU21: el pago solo se gestiona mientras el servicio espera conductor («solicitado»). En un servicio cancelado, en curso
// o finalizado no hay nada que pagar ni reintentar, así que el banner no aparece.
export function BannerEstadoPago({
  estadoServicio,
  estadoPago = 'pendiente',
  onReintentar,
  onVerificar,
  verificando,
}: Props) {
  if (estadoServicio !== 'solicitado' || estadoPago === 'reembolsado') return null;

  if (estadoPago === 'pagado') {
    return (
      <View style={[styles.contenedor, styles.contenedorExito]}>
        <View style={styles.filaEncabezado}>
          <MaterialCommunityIcons name="check-circle" size={24} color={colores.exito} />
          <View style={styles.textos}>
            <Text style={[styles.titulo, styles.tituloExito]}>Servicio confirmado</Text>
            <Text style={styles.descripcion}>
              El pago fue aprobado. Estamos buscando un conductor para tu servicio.
            </Text>
          </View>
        </View>
      </View>
    );
  }

  const esFallido = estadoPago === 'fallido';

  return (
    <View style={[styles.contenedor, esFallido ? styles.contenedorFallido : styles.contenedorAlerta]}>
      <View style={styles.filaEncabezado}>
        <MaterialCommunityIcons
          name={esFallido ? 'alert-circle' : 'clock-alert-outline'}
          size={24}
          color={esFallido ? colores.error : colores.alerta}
        />
        <View style={styles.textos}>
          <Text style={[styles.titulo, esFallido ? styles.tituloFallido : styles.tituloAlerta]}>
            {esFallido ? 'Pago No Aprobado' : 'Pago Pendiente de Confirmación'}
          </Text>
          <Text style={styles.descripcion}>
            {esFallido
              ? 'La transacción anterior no pudo completarse o fue cancelada por la entidad financiera.'
              : 'El servicio no se asignará a un conductor hasta que el pago sea confirmado por tu banco.'}
          </Text>
        </View>
      </View>

      <View style={styles.acciones}>
        {onReintentar ? (
          <Pressable
            style={[styles.boton, styles.botonPrimario]}
            onPress={onReintentar}
            accessibilityRole="button"
            accessibilityLabel="Reintentar pago"
          >
            <MaterialCommunityIcons name="credit-card-refresh-outline" size={18} color={colores.blanco} />
            <Text style={styles.textoBotonPrimario}>Reintentar pago</Text>
          </Pressable>
        ) : null}

        {onVerificar && !esFallido ? (
          <Pressable
            style={[styles.boton, styles.botonSecundario]}
            onPress={onVerificar}
            disabled={verificando}
            accessibilityRole="button"
            accessibilityLabel="Verificar estado del pago"
          >
            {verificando ? (
              <ActivityIndicator size="small" color={colores.azul} />
            ) : (
              <>
                <MaterialCommunityIcons name="sync" size={18} color={colores.azul} />
                <Text style={styles.textoBotonSecundario}>Verificar si ya pagué</Text>
              </>
            )}
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    borderRadius: radio.campo,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
  },
  contenedorExito: {
    backgroundColor: colores.exitoFondo,
    borderColor: colores.exitoBorde,
  },
  contenedorAlerta: {
    backgroundColor: colores.alertaFondo,
    borderColor: colores.alertaBorde,
  },
  contenedorFallido: {
    backgroundColor: colores.errorFondo,
    borderColor: colores.errorBorde,
  },
  filaEncabezado: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  textos: {
    flex: 1,
  },
  titulo: {
    ...tipografia.cuerpoFuerte,
    fontSize: 16,
    marginBottom: 4,
  },
  tituloExito: {
    color: colores.exitoTexto,
  },
  tituloAlerta: {
    color: colores.alertaTexto,
  },
  tituloFallido: {
    color: colores.error,
  },
  descripcion: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    lineHeight: 18,
  },
  acciones: {
    marginTop: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: radio.campo,
    gap: 6,
  },
  botonPrimario: {
    backgroundColor: colores.azul,
  },
  textoBotonPrimario: {
    ...tipografia.etiqueta,
    color: colores.blanco,
  },
  botonSecundario: {
    backgroundColor: colores.blanco,
    borderWidth: 1,
    borderColor: colores.azul,
  },
  textoBotonSecundario: {
    ...tipografia.etiqueta,
    color: colores.azul,
  },
});
