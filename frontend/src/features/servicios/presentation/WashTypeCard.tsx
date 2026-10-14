import { MaterialCommunityIcons } from '@expo/vector-icons';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { colores, tipografia } from '@/core/ui/tema';
import { formatearCop } from '../domain/precio';
import { tipoSeleccionable } from '../domain/seleccion';
import type { TipoLavado } from '../domain/tipos';
import { formatearDuracionMinutos } from '@/features/lavaderos/domain/catalogo';

interface WashTypeCardProps {
  tipo: TipoLavado;
  selected: boolean;
  onSelect: (tipo: TipoLavado) => void;
}

export function WashTypeCard({ tipo, selected, onSelect }: WashTypeCardProps) {
  // Sin precio válido se muestra «Precio no disponible» y no se puede elegir.
  const disponible = tipoSeleccionable(tipo);
  const duracion = tipo.duracionMinutos ?? 45;

  return (
    <TouchableOpacity
      activeOpacity={0.85}
      disabled={!disponible}
      onPress={() => onSelect(tipo)}
      style={[
        styles.tarjeta,
        selected && styles.tarjetaSeleccionada,
        !disponible && styles.tarjetaNoDisponible,
      ]}
      accessibilityRole="radio"
      accessibilityState={{ disabled: !disponible, selected }}
      accessibilityLabel={`${tipo.nombre}, precio ${formatearCop(tipo.precioBase)}, duración estimada ${formatearDuracionMinutos(duracion)}`}
    >
      <View style={styles.encabezado}>
        <View style={styles.infoPrincipal}>
          <Text style={[styles.nombre, selected && styles.nombreSeleccionado]}>{tipo.nombre}</Text>
          <View style={styles.chipDuracion}>
            <MaterialCommunityIcons name="clock-outline" size={13} color={colores.azul} />
            <Text style={styles.textoDuracion}>{formatearDuracionMinutos(duracion)}</Text>
          </View>
        </View>

        <View style={styles.radioContenedor}>
          <View style={[styles.radioExterior, selected && styles.radioExteriorSeleccionado]}>
            {selected && <View style={styles.radioInterior} />}
          </View>
        </View>
      </View>

      {tipo.descripcion ? (
        <Text style={styles.descripcion} numberOfLines={3}>
          {tipo.descripcion}
        </Text>
      ) : null}

      <View style={styles.pie}>
        <Text style={styles.etiquetaPrecio}>Precio</Text>
        <Text style={[styles.precio, selected && styles.precioSeleccionado]}>
          {formatearCop(tipo.precioBase)}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.blanco,
    borderRadius: 16,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  tarjetaSeleccionada: {
    backgroundColor: '#F0F7FF',
    borderColor: colores.azul,
    shadowColor: colores.azul,
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 3,
  },
  tarjetaNoDisponible: {
    opacity: 0.55,
  },
  encabezado: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  infoPrincipal: {
    flex: 1,
    paddingRight: 12,
    gap: 6,
  },
  nombre: {
    ...tipografia.cuerpoFuerte,
    fontSize: 16,
    fontWeight: '700',
    color: colores.texto,
    letterSpacing: 0.1,
  },
  nombreSeleccionado: {
    color: colores.azulProfundo,
  },
  chipDuracion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#EFF6FF',
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DBEAFE',
  },
  textoDuracion: {
    ...tipografia.detalle,
    color: colores.azulProfundo,
    fontSize: 12,
    fontWeight: '700',
  },
  radioContenedor: {
    paddingTop: 2,
  },
  radioExterior: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: '#CBD5E1',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colores.blanco,
  },
  radioExteriorSeleccionado: {
    borderColor: colores.azul,
    backgroundColor: colores.blanco,
  },
  radioInterior: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: colores.azul,
  },
  descripcion: {
    ...tipografia.cuerpo,
    fontSize: 13,
    color: colores.textoSuave,
    lineHeight: 18,
    marginBottom: 12,
  },
  pie: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    paddingTop: 10,
  },
  etiquetaPrecio: {
    ...tipografia.detalle,
    color: colores.textoSuave,
    fontSize: 12,
    fontWeight: '500',
  },
  precio: {
    ...tipografia.seccion,
    fontSize: 18,
    fontWeight: '700',
    color: colores.texto,
  },
  precioSeleccionado: {
    color: colores.azulProfundo,
    fontWeight: '800',
    fontSize: 19,
  },
});
