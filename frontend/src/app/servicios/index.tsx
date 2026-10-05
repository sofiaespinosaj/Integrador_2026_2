import { useFocusEffect, useRouter, type Href } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { mensajeDeError } from '@/core/api/client';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, radio, tipografia } from '@/core/ui/tema';
import { TOPE_LISTA_SERVICIOS, type FiltroServicios, type ServicioDetalle } from '@/features/servicios/domain/detalle';
import { listarServicios } from '@/features/servicios/infrastructure/servicios.api';
import { TarjetaServicio } from '@/features/servicios/presentation/TarjetaServicio';

const PESTANAS: { filtro: FiltroServicios; texto: string }[] = [
  { filtro: 'activos', texto: 'Activos' },
  { filtro: 'historial', texto: 'Historial' },
];

const VACIO: Record<FiltroServicios, string> = {
  activos: 'Aún no tienes servicios activos',
  historial: 'Tu historial está vacío',
};

// «Mis servicios» (HU06, ampliación): los servicios del cliente en dos pestañas. Se pide la lista al abrir, al
// volver a la pantalla (después de editar o cancelar) y al cambiar de pestaña. El orden y el tope los pone el
// backend; la app no calcula nada con la hora del teléfono.
export default function MisServiciosScreen() {
  const router = useRouter();
  const [filtro, setFiltro] = useState<FiltroServicios>('activos');
  const [listas, setListas] = useState<Partial<Record<FiltroServicios, ServicioDetalle[]>>>({});
  const [cargando, setCargando] = useState(true);
  // Falló la carga de esta pestaña: sin datos previos es un error; con datos, un aviso que no los tapa.
  const [errorCarga, setErrorCarga] = useState<string | null>(null);
  // Respuestas fuera de orden: solo cuenta la última petición de cada pestaña.
  const ultima = useRef<Record<FiltroServicios, number>>({ activos: 0, historial: 0 });

  const cargar = useCallback(async (cual: FiltroServicios) => {
    const numero = ++ultima.current[cual];
    setCargando(true);
    setErrorCarga(null);
    try {
      const lista = await listarServicios(cual);
      if (numero !== ultima.current[cual]) return;
      setListas((previas) => ({ ...previas, [cual]: lista }));
    } catch (error) {
      if (numero !== ultima.current[cual]) return;
      setErrorCarga(mensajeDeError(error));
    } finally {
      if (numero === ultima.current[cual]) setCargando(false);
    }
  }, []);

  // Al abrir, al volver y al cambiar de pestaña.
  useFocusEffect(
    useCallback(() => {
      void cargar(filtro);
    }, [cargar, filtro]),
  );

  const lista = listas[filtro];
  const volver = () => (router.canGoBack() ? router.back() : router.replace('/' as Href));
  const abrir = (id: string) => router.push(`/servicios/${encodeURIComponent(id)}` as Href);
  const topeAlcanzado = filtro === 'historial' && (lista?.length ?? 0) >= TOPE_LISTA_SERVICIOS;

  return (
    <FondoLavado titulo="Mis servicios" subtitulo="Tus reservas de lavado" encabezadoFijo onVolver={volver}>
      <View style={styles.pestanas} accessibilityRole="tablist">
        {PESTANAS.map((p) => {
          const elegida = p.filtro === filtro;
          return (
            <Pressable
              key={p.filtro}
              onPress={() => setFiltro(p.filtro)}
              accessibilityRole="tab"
              accessibilityState={{ selected: elegida }}
              style={[styles.pestana, elegida && styles.pestanaElegida]}
            >
              <Text style={[styles.pestanaTexto, elegida && styles.pestanaTextoElegida]} numberOfLines={1}>
                {p.texto}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {errorCarga && lista ? (
        <Aviso tipo="info" texto="No pudimos actualizar la lista. Revisa tu conexión; te mostramos lo último que conocíamos" />
      ) : null}

      {!lista && cargando ? (
        <View style={styles.centro}>
          <ActivityIndicator size="large" color={colores.azulMedio} />
        </View>
      ) : !lista && errorCarga ? (
        <View>
          <Aviso texto={errorCarga} />
          <Boton texto="Reintentar" onPress={() => void cargar(filtro)} />
        </View>
      ) : lista && lista.length === 0 ? (
        <Text style={styles.vacio}>{VACIO[filtro]}</Text>
      ) : lista ? (
        <View>
          {lista.map((servicio) => (
            <TarjetaServicio key={servicio.id} servicio={servicio} onPress={() => abrir(servicio.id)} />
          ))}
          {topeAlcanzado ? <Text style={styles.tope}>Mostrando los últimos {TOPE_LISTA_SERVICIOS}</Text> : null}
          {errorCarga ? <Boton texto="Reintentar" variante="secundario" onPress={() => void cargar(filtro)} /> : null}
        </View>
      ) : null}
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  pestanas: {
    flexDirection: 'row',
    backgroundColor: colores.espuma,
    borderRadius: radio.campo,
    padding: 4,
    marginBottom: 16,
  },
  pestana: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: radio.campo - 4 },
  pestanaElegida: { backgroundColor: colores.blanco },
  pestanaTexto: { ...tipografia.etiqueta, color: colores.textoSuave },
  pestanaTextoElegida: { color: colores.azulProfundo },
  centro: { paddingVertical: 32, alignItems: 'center' },
  vacio: { ...tipografia.cuerpo, color: colores.textoSuave, textAlign: 'center', paddingVertical: 32 },
  tope: { ...tipografia.ayuda, color: colores.textoSuave, textAlign: 'center', marginBottom: 12 },
});
