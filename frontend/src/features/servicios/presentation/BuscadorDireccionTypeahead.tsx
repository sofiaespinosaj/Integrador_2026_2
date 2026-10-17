import { MaterialCommunityIcons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { colores, radio, tipografia } from '@/core/ui/tema';
import {
  buscarSugerenciasMapbox,
  type SugerenciaDireccion,
} from '../infrastructure/mapbox-geocoding';

export interface BuscadorDireccionTypeaheadProps {
  valor: string;
  onChangeTexto: (texto: string) => void;
  onSeleccionarSugerencia: (sugerencia: SugerenciaDireccion) => void;
  proximidad?: { latitud: number; longitud: number };
  ayuda?: string;
  ayudaError?: boolean;
  placeholder?: string;
  deshabilitado?: boolean;
  debounceMs?: number;
}

export function BuscadorDireccionTypeahead({
  valor,
  onChangeTexto,
  onSeleccionarSugerencia,
  proximidad,
  ayuda,
  ayudaError,
  placeholder = 'Ej.: Calle 57C # 10C - 20',
  deshabilitado = false,
  debounceMs = 350,
}: BuscadorDireccionTypeaheadProps) {
  const [sugerencias, setSugerencias] = useState<SugerenciaDireccion[]>([]);
  const [cargando, setCargando] = useState(false);
  const [mostrarLista, setMostrarLista] = useState(false);
  const [enfocado, setEnfocado] = useState(false);

  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const seleccionManualRef = useRef(false);

  // Cancela peticiones pendientes al desmontar
  useEffect(() => {
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (abortControllerRef.current) abortControllerRef.current.abort();
    };
  }, []);

  const ejecutarBusqueda = useCallback(
    async (texto: string) => {
      if (texto.trim().length < 3) {
        setSugerencias([]);
        setCargando(false);
        return;
      }

      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      abortControllerRef.current = new AbortController();

      setCargando(true);
      try {
        const resultados = await buscarSugerenciasMapbox(
          texto,
          proximidad,
          abortControllerRef.current.signal,
        );
        setSugerencias(resultados);
        setMostrarLista(resultados.length > 0);
      } catch (error: any) {
        if (error?.name !== 'AbortError') {
          setSugerencias([]);
        }
      } finally {
        setCargando(false);
      }
    },
    [proximidad],
  );

  const manejarCambioTexto = (texto: string) => {
    seleccionManualRef.current = false;
    onChangeTexto(texto);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (texto.trim().length < 3) {
      setSugerencias([]);
      setMostrarLista(false);
      setCargando(false);
      return;
    }

    debounceTimerRef.current = setTimeout(() => {
      void ejecutarBusqueda(texto);
    }, debounceMs);
  };

  const seleccionar = (sugerencia: SugerenciaDireccion) => {
    seleccionManualRef.current = true;
    setMostrarLista(false);
    setSugerencias([]);
    Keyboard.dismiss();
    onSeleccionarSugerencia(sugerencia);
  };

  const limpiarTexto = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (abortControllerRef.current) abortControllerRef.current.abort();
    onChangeTexto('');
    setSugerencias([]);
    setMostrarLista(false);
    setCargando(false);
  };

  return (
    <View style={styles.contenedor}>
      <Text style={styles.etiqueta}>Dirección de recogida</Text>

      <View
        style={[
          styles.cajaInput,
          enfocado && styles.cajaEnfocada,
          ayudaError && styles.cajaError,
          deshabilitado && styles.cajaDeshabilitada,
        ]}
      >
        <MaterialCommunityIcons
          name="map-search-outline"
          size={22}
          color={enfocado ? colores.azul : colores.textoSuave}
          style={styles.iconoIzquierda}
        />

        <TextInput
          value={valor}
          onChangeText={manejarCambioTexto}
          onFocus={() => {
            setEnfocado(true);
            if (sugerencias.length > 0 && !seleccionManualRef.current) {
              setMostrarLista(true);
            }
          }}
          onBlur={() => {
            setEnfocado(false);
            // Delay para permitir que el tap en la sugerencia se registre antes de ocultar
            setTimeout(() => setMostrarLista(false), 250);
          }}
          placeholder={placeholder}
          placeholderTextColor="#9AA8B8"
          autoCapitalize="sentences"
          autoCorrect={false}
          editable={!deshabilitado}
          style={styles.input}
        />

        {cargando && (
          <ActivityIndicator size="small" color={colores.azul} style={styles.iconoDerecha} />
        )}

        {!cargando && valor.length > 0 && (
          <Pressable
            onPress={limpiarTexto}
            hitSlop={8}
            style={styles.iconoDerecha}
            accessibilityLabel="Borrar dirección"
          >
            <MaterialCommunityIcons name="close-circle" size={18} color={colores.textoSuave} />
          </Pressable>
        )}
      </View>

      {ayuda ? (
        <Text style={[styles.ayuda, ayudaError && styles.ayudaError]}>{ayuda}</Text>
      ) : null}

      {/* Lista flotante de sugerencias tipo Typeahead */}
      {mostrarLista && sugerencias.length > 0 && (
        <View style={styles.listaSugerencias}>
          {sugerencias.map((item, index) => {
            if (!item) return null;
            const clave = `${item.id || 'dir'}-${item.textoPrincipal || ''}-${index}`;
            return (
              <TouchableOpacity
                key={clave}
                activeOpacity={0.7}
                style={[
                  styles.itemSugerencia,
                  index === sugerencias.length - 1 && styles.ultimoItem,
                ]}
                onPress={() => seleccionar(item)}
                accessibilityRole="button"
                accessibilityLabel={`Seleccionar dirección ${item.textoPrincipal || ''}`}
              >
                <MaterialCommunityIcons
                  name={item.estaEnManizales ? 'map-marker' : 'map-marker-alert-outline'}
                  size={20}
                  color={item.estaEnManizales ? colores.azul : '#D97706'}
                  style={styles.itemIcono}
                />
                <View style={styles.itemInfo}>
                  <View style={styles.itemTituloFila}>
                    <Text style={styles.itemTextoPrincipal} numberOfLines={1}>
                      {item.textoPrincipal || ''}
                    </Text>
                    {!item.estaEnManizales && (
                      <View style={styles.badgeFuera}>
                        <Text style={styles.badgeTexto}>Fuera de cobertura</Text>
                      </View>
                    )}
                  </View>
                  {item.textoSecundario ? (
                    <Text style={styles.itemTextoSecundario} numberOfLines={1}>
                      {item.textoSecundario}
                    </Text>
                  ) : null}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: {
    position: 'relative',
    zIndex: 20,
    marginBottom: 12,
  },
  etiqueta: {
    ...tipografia.etiqueta,
    color: colores.texto,
    marginBottom: 6,
  },
  cajaInput: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  cajaEnfocada: {
    borderColor: colores.azul,
  },
  cajaError: {
    borderColor: colores.error,
    backgroundColor: colores.errorFondo,
  },
  cajaDeshabilitada: {
    opacity: 0.6,
  },
  iconoIzquierda: {
    marginRight: 8,
  },
  iconoDerecha: {
    marginLeft: 8,
    padding: 2,
  },
  input: {
    flex: 1,
    ...tipografia.cuerpo,
    color: colores.texto,
    paddingVertical: 10,
  },
  ayuda: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    marginTop: 4,
    marginLeft: 4,
  },
  ayudaError: {
    color: colores.error,
  },
  listaSugerencias: {
    position: 'absolute',
    top: 76,
    left: 0,
    right: 0,
    backgroundColor: colores.blanco,
    borderRadius: radio.campo,
    borderWidth: 1,
    borderColor: colores.borde,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
    zIndex: 100,
    overflow: 'hidden',
  },
  itemSugerencia: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
  },
  itemPresionado: {
    backgroundColor: '#F0F7FF',
  },
  ultimoItem: {
    borderBottomWidth: 0,
  },
  itemIcono: {
    marginRight: 10,
  },
  itemInfo: {
    flex: 1,
  },
  itemTituloFila: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  itemTextoPrincipal: {
    ...tipografia.cuerpoFuerte,
    color: colores.texto,
    flexShrink: 1,
  },
  itemTextoSecundario: {
    ...tipografia.ayuda,
    color: colores.textoSuave,
    marginTop: 2,
  },
  badgeFuera: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  badgeTexto: {
    fontSize: 10,
    fontWeight: '700',
    color: '#B45309',
  },
});
