import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View, ScrollView, Alert, ActivityIndicator } from 'react-native';
import { Stack, useRouter, type Href } from 'expo-router';
import { Boton } from '@/core/ui/Boton';
import { colores } from '@/core/ui/tema';
import { WashTypeCard } from '@/features/servicios/presentation/WashTypeCard';
import { VehicleSelector } from '@/features/servicios/presentation/VehicleSelector';
import {
  getCatalogoTiposLavado,
  getMisVehiculos,
  solicitarServicioLavado,
} from '@/features/servicios/infrastructure/servicios.api';
import type { TipoLavado, Vehiculo } from '@/features/servicios/domain/tipos';
import { mensajeDeError } from '@/core/api/client';

export default function ReservarLavadoScreen() {
  const router = useRouter();
  const [cargando, setCargando] = useState(true);
  const [procesando, setProcesando] = useState(false);
  const [errorDesc, setErrorDesc] = useState<string | null>(null);

  const [tiposLavado, setTiposLavado] = useState<TipoLavado[]>([]);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);

  const [lavadoSeleccionado, setLavadoSeleccionado] = useState<TipoLavado | null>(null);
  const [vehiculoSeleccionado, setVehiculoSeleccionado] = useState<Vehiculo | null>(null);

  useEffect(() => {
    cargarDatos();
  }, []);

  const cargarDatos = async () => {
    try {
      setCargando(true);
      setErrorDesc(null);
      const [tipos, misVehiculos] = await Promise.all([
        getCatalogoTiposLavado(),
        getMisVehiculos(),
      ]);
      setTiposLavado(tipos);
      setVehiculos(misVehiculos);
    } catch (error) {
      setErrorDesc(mensajeDeError(error));
    } finally {
      setCargando(false);
    }
  };

  const solicitarServicio = async () => {
    if (!lavadoSeleccionado || !vehiculoSeleccionado) return;

    try {
      setProcesando(true);
      await solicitarServicioLavado({
        tipoLavadoId: lavadoSeleccionado.id,
        vehiculoId: vehiculoSeleccionado.id,
      });
      Alert.alert('¡Éxito!', 'Servicio solicitado exitosamente', [
        { text: 'OK', onPress: () => router.push('/' as Href) },
      ]);
    } catch (error) {
      Alert.alert('Error', mensajeDeError(error));
    } finally {
      setProcesando(false);
    }
  };

  if (cargando) {
    return (
      <View style={styles.centerContenedor}>
        <ActivityIndicator size="large" color={colores.azulMedio} />
      </View>
    );
  }

  if (errorDesc) {
    return (
      <View style={styles.centerContenedor}>
        <Text style={styles.errorTexto}>{errorDesc}</Text>
        <Boton texto="Reintentar" onPress={cargarDatos} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.contenedor} contentContainerStyle={styles.scrollContent}>
      <Stack.Screen options={{ title: 'Reservar Lavado' }} />

      <Text style={styles.sectionTitle}>1. Selecciona tu Vehículo</Text>
      <VehicleSelector
        vehiculos={vehiculos}
        vehiculoSeleccionado={vehiculoSeleccionado}
        onSelect={setVehiculoSeleccionado}
      />

      <Text style={styles.sectionTitle}>2. Elige el Tipo de Lavado</Text>
      {tiposLavado.map((tipo) => (
        <WashTypeCard
          key={tipo.id}
          tipo={tipo}
          selected={lavadoSeleccionado?.id === tipo.id}
          onSelect={setLavadoSeleccionado}
        />
      ))}

      <View style={styles.footer}>
        <Boton
          texto={procesando ? 'Procesando...' : 'Confirmar Reserva'}
          onPress={solicitarServicio}
          deshabilitado={!lavadoSeleccionado || !vehiculoSeleccionado || procesando}
        />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    flex: 1,
    backgroundColor: colores.fondo,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  centerContenedor: {
    flex: 1,
    backgroundColor: colores.fondo,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorTexto: {
    color: colores.error,
    fontSize: 16,
    marginBottom: 20,
    textAlign: 'center',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: colores.texto,
    marginTop: 10,
    marginBottom: 15,
  },
  footer: {
    marginTop: 20,
  },
});
