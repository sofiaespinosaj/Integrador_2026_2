import { useRouter, type Href } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { getCatalogoLavaderos } from '@/features/lavaderos/infrastructure/lavaderos.api';
import type { LavaderoSalida } from '@/features/lavaderos/domain/lavadero';
import { LavaderoCatalogoCard } from '@/features/lavaderos/presentation/LavaderoCatalogoCard';

export default function CatalogoLavaderosScreen() {
  const router = useRouter();
  const [lavaderos, setLavaderos] = useState<LavaderoSalida[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarLavaderos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const data = await getCatalogoLavaderos();
      setLavaderos(data);
    } catch (e: any) {
      console.error('[CatalogoLavaderosScreen] Error al cargar lavaderos:', e?.response?.data ?? e?.message ?? e);
      setError('No pudimos cargar los lavaderos aliados disponibles. Revisa tu conexión.');
    } finally {
      setCargando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void cargarLavaderos();
    }, [cargarLavaderos])
  );

  const irADetalle = (lavadero: LavaderoSalida) => {
    router.push(`/solicitar/detalle-lavadero?lavaderoId=${encodeURIComponent(lavadero.id)}` as Href);
  };

  return (
    <FondoLavado
      titulo="Lavaderos aliados"
      subtitulo="Elige tu establecimiento favorito en Manizales"
      encabezadoFijo
      sinTarjeta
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
            <Text style={styles.instrucciones}>
              Selecciona un lavadero para ver sus paquetes y servicios disponibles:
            </Text>
          }
          ListEmptyComponent={
            cargando ? (
              <View style={styles.centro}>
                <ActivityIndicator size="large" color={colores.azulMedio} />
                <Text style={styles.textoCargando}>Cargando catálogo de lavaderos aliados...</Text>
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
            <LavaderoCatalogoCard lavadero={item} onPress={irADetalle} />
          )}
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
    ...tipografia.cuerpo,
    marginBottom: 16,
    color: colores.textoSuave,
  },
  textoCargando: {
    ...tipografia.cuerpoFuerte,
    color: colores.textoSuave,
  },
  lista: {
    paddingBottom: 32,
  },
});
