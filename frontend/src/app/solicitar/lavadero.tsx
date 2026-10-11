import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useLavaderoAsignado } from '@/features/lavaderos/application/LavaderoAsignadoContext';
import { getCatalogoLavaderos } from '@/features/lavaderos/infrastructure/lavaderos.api';
import type { LavaderoSalida } from '@/features/lavaderos/domain/lavadero';
import { LavaderoCard } from '@/features/lavaderos/presentation/LavaderoCard';

export default function SeleccionLavaderoScreen() {
  const router = useRouter();
  const { guardar } = useLavaderoAsignado();
  
  const [lavaderos, setLavaderos] = useState<LavaderoSalida[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [seleccionado, setSeleccionado] = useState<LavaderoSalida | null>(null);

  const cargarLavaderos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await getCatalogoLavaderos();
      setLavaderos(data);
    } catch (e: any) {
      console.error('[SeleccionLavaderoScreen] Error al cargar lavaderos:', e?.response?.data ?? e?.message ?? e);
      setError('No pudimos cargar los lavaderos disponibles. Revisa tu conexión.');
    } finally {
      setCargando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void cargarLavaderos();
    }, [cargarLavaderos])
  );

  const continuar = () => {
    if (!seleccionado) return;
    guardar(seleccionado);
    router.push('/solicitar/fecha-hora' as Href);
  };

  return (
    <FondoLavado
      titulo="Elige un lavadero"
      subtitulo=""
      encabezadoFijo
      sinScroll
      onVolver={() => router.back()}
    >
      <View style={styles.contenido}>
        <FlatList
          data={lavaderos}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.lista}
          showsVerticalScrollIndicator={false}
          ListHeaderComponent={
            <Text style={styles.instrucciones}>Selecciona dónde quieres que lavemos tu vehículo</Text>
          }
          ListEmptyComponent={
            cargando ? (
              <View style={styles.centro}>
                <ActivityIndicator size="large" color={colores.azulMedio} />
                <Text style={styles.textoCargando}>Buscando lavaderos disponibles...</Text>
              </View>
            ) : error ? (
              <View style={styles.centro}>
                <Aviso texto={error} />
                <Boton texto="Reintentar" onPress={() => void cargarLavaderos()} />
              </View>
            ) : (
              <View style={styles.centro}>
                <Aviso texto="En este momento no hay lavaderos activos en la plataforma. Intenta más tarde." />
              </View>
            )
          }
          renderItem={({ item }) => (
            <LavaderoCard
              lavadero={item}
              selected={seleccionado?.id === item.id}
              onSelect={setSeleccionado}
            />
          )}
        />
      </View>

      <View style={styles.footer}>
        <Boton 
          texto="Confirmar lavadero" 
          deshabilitado={!seleccionado || cargando} 
          onPress={continuar} 
        />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  contenido: {
    flex: 1,
    minHeight: 200,
  },
  centro: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
  },
  instrucciones: {
    marginBottom: 20,
    fontSize: 15,
    color: colores.textoSuave,
  },
  textoCargando: {
    ...tipografia.cuerpoFuerte,
    color: colores.textoSuave,
  },
  lista: {
    paddingBottom: 20,
  },
  footer: {
    marginTop: 16,
  },
});
