import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, radio } from '@/core/ui/tema';
import { mensajeDeError } from '@/core/api/client';
import { WashTypeCard } from '@/features/servicios/presentation/WashTypeCard';
import { VehicleSelector } from '@/features/servicios/presentation/VehicleSelector';
import { getCatalogo, getVehiculosSeleccionables } from '@/features/servicios/infrastructure/servicios.api';
import { useSeleccionLavado } from '@/features/servicios/application/SeleccionLavadoContext';
import { formatearCop } from '@/features/servicios/domain/precio';
import { construirSeleccion, tipoSeleccionable } from '@/features/servicios/domain/seleccion';
import type { TipoLavado, VehiculoSeleccionable } from '@/features/servicios/domain/tipos';

type Fase = 'cargando' | 'error' | 'listo';

export default function ReservarLavadoScreen() {
  const router = useRouter();
  const { guardar, limpiar } = useSeleccionLavado();
  const [fase, setFase] = useState<Fase>('cargando');
  const [mensajeError, setMensajeError] = useState('');
  const [tipos, setTipos] = useState<TipoLavado[]>([]);
  const [vehiculos, setVehiculos] = useState<VehiculoSeleccionable[]>([]);
  // Se guardan los IDs elegidos: si tras recargar ya no existen, la selección se descarta sola (abajo).
  const [tipoId, setTipoId] = useState<string | null>(null);
  const [vehiculoId, setVehiculoId] = useState<string | null>(null);
  const [continuado, setContinuado] = useState(false);
  const hayDatos = useRef(false);

  // Un tipo sin precio válido nunca queda elegido (la tarjeta tampoco deja tocarlo).
  const tipoElegido = tipos.find((t) => t.id === tipoId && tipoSeleccionable(t)) ?? null;
  const vehiculoElegido = vehiculos.find((v) => v.id === vehiculoId) ?? null;

  const cargar = useCallback(async () => {
    try {
      // En paralelo: el catálogo y mis vehículos.
      const [nuevosTipos, nuevosVehiculos] = await Promise.all([getCatalogo(), getVehiculosSeleccionables()]);
      setTipos(nuevosTipos);
      setVehiculos(nuevosVehiculos);
      hayDatos.current = true;
      setFase('listo');
    } catch (error) {
      // Las elecciones ya hechas se conservan: viven en esta pantalla, que sigue montada.
      setMensajeError(mensajeDeError(error));
      setFase('error');
    }
  }, []);

  // Al abrir y al volver de «Registrar vehículo»: recarga (sin spinner si ya hay datos).
  useFocusEffect(
    useCallback(() => {
      void cargar();
    }, [cargar]),
  );

  const reintentar = () => {
    if (!hayDatos.current) setFase('cargando');
    void cargar();
  };

  const elegirTipo = (tipo: TipoLavado) => {
    if (!tipoSeleccionable(tipo)) return;
    setTipoId(tipo.id);
    setContinuado(false);
    limpiar();
  };

  const elegirVehiculo = (vehiculo: VehiculoSeleccionable) => {
    setVehiculoId(vehiculo.id);
    setContinuado(false);
    limpiar();
  };

  // No crea nada en la base ni llama a la API: deja la selección para la HU06.
  const continuar = () => {
    if (!tipoElegido || !vehiculoElegido) return;
    guardar(construirSeleccion(tipoElegido, vehiculoElegido));
    setContinuado(true);
  };

  if (fase === 'cargando') {
    return (
      <View style={styles.centro}>
        <ActivityIndicator size="large" color={colores.azulMedio} />
      </View>
    );
  }

  if (fase === 'error') {
    return (
      <View style={styles.centro}>
        <Aviso texto={mensajeError} />
        <Boton texto="Reintentar" onPress={reintentar} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.contenedor} contentContainerStyle={styles.contenido}>
      <Text style={styles.titulo}>Reservar lavado</Text>

      <Text style={styles.seccion}>1. Selecciona tu vehículo</Text>
      {vehiculos.length === 0 ? (
        <View style={styles.vacio}>
          <Aviso tipo="info" texto="Aún no tienes vehículos registrados" />
          <Boton texto="Registrar vehículo" onPress={() => router.push('/escanear-tarjeta' as never)} />
        </View>
      ) : (
        <VehicleSelector vehiculos={vehiculos} vehiculoSeleccionado={vehiculoElegido} onSelect={elegirVehiculo} />
      )}

      <Text style={styles.seccion}>2. Elige el tipo de lavado</Text>
      {tipos.length === 0 ? (
        <View style={styles.vacio}>
          <Aviso tipo="info" texto="Por ahora no hay tipos de lavado disponibles" />
          <Boton texto="Reintentar" variante="secundario" onPress={reintentar} />
        </View>
      ) : (
        tipos.map((tipo) => (
          <WashTypeCard key={tipo.id} tipo={tipo} selected={tipoElegido?.id === tipo.id} onSelect={elegirTipo} />
        ))
      )}

      {tipoElegido && vehiculoElegido ? (
        <View style={styles.resumen}>
          <Text style={styles.resumenTitulo}>Resumen</Text>
          <Text style={styles.resumenTexto}>{tipoElegido.nombre}</Text>
          <Text style={styles.resumenPrecio}>{formatearCop(tipoElegido.precioBase)}</Text>
          <Text style={styles.resumenTexto}>{construirSeleccion(tipoElegido, vehiculoElegido).resumen.vehiculoEtiqueta}</Text>
        </View>
      ) : null}

      <View style={styles.pie}>
        <Boton texto="Continuar" onPress={continuar} deshabilitado={!tipoElegido || !vehiculoElegido} />
        {continuado ? <Text style={styles.siguiente}>Siguiente paso: dirección y hora (próximamente)</Text> : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  contenedor: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, paddingBottom: 40 },
  centro: { flex: 1, backgroundColor: colores.fondo, justifyContent: 'center', padding: 20 },
  titulo: { fontSize: 24, fontWeight: 'bold', color: colores.azulProfundo, marginBottom: 8 },
  seccion: { fontSize: 18, fontWeight: 'bold', color: colores.texto, marginTop: 10, marginBottom: 15 },
  vacio: { marginBottom: 20 },
  resumen: {
    backgroundColor: colores.espuma,
    borderRadius: radio.campo,
    padding: 16,
    marginTop: 4,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  resumenTitulo: { fontSize: 14, fontWeight: 'bold', color: colores.textoSuave, marginBottom: 6 },
  resumenTexto: { fontSize: 16, color: colores.texto },
  resumenPrecio: { fontSize: 20, fontWeight: 'bold', color: colores.azulProfundo, marginVertical: 2 },
  pie: { marginTop: 20 },
  siguiente: { marginTop: 12, textAlign: 'center', color: colores.textoSuave, fontSize: 14 },
});
