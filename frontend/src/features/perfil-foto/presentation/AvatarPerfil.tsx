import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, tipografia } from '@/core/ui/tema';
import { iniciales } from '@/features/home/domain/saludo';
import { useFotoPerfil } from '../application/useFotoPerfil';
import { HojaCambiarFoto } from './HojaCambiarFoto';

interface Props {
  nombres?: string | null;
  apellidos?: string | null;
  // RF-15: el conductor solo puede CAMBIAR su foto, no quitarla (el servidor también lo impide). Por defecto se puede quitar.
  permiteQuitar?: boolean;
}

const LADO = 96;

// HU44 · RF-01, RF-02, RF-13 — Avatar de la persona (cliente o conductor) en su perfil: foto, o iniciales si no tiene (ícono si tampoco hay
// nombre). Tocarlo abre la hoja para tomar, elegir o quitar la foto. `cachePolicy="none"`: las URLs son privadas y cambian, y la foto no
// debe quedar guardada en el disco del teléfono (R-08).
export function AvatarPerfil({ nombres, apellidos, permiteQuitar = true }: Props) {
  const foto = useFotoPerfil();
  const [hojaAbierta, setHojaAbierta] = useState(false);
  const [imagenRota, setImagenRota] = useState<string | null>(null);

  const ocupado = foto.estado.fase === 'subiendo' || foto.estado.fase === 'quitando';
  const mostrada = foto.imagen && foto.imagen !== imagenRota ? foto.imagen : null;
  const letras = iniciales(nombres, apellidos);
  const conFoto = foto.estado.url !== null;

  const abrirHoja = () => {
    if (foto.estado.fase === 'error_carga') void foto.recargar(); // B3: tocar reintenta la carga
    if (foto.puedeCambiar) setHojaAbierta(true);
  };
  const cerrarHoja = () => {
    setHojaAbierta(false);
    foto.cerrarPermiso();
  };

  const alTomar = async () => {
    await foto.tomar();
    setHojaAbierta(false);
  };
  const alElegir = async () => {
    await foto.elegir();
    setHojaAbierta(false);
  };
  const confirmarQuitar = () => {
    setHojaAbierta(false);
    Alert.alert('¿Quitar tu foto de perfil?', 'Se borrará de LavaCarTi y volverás a ver tus iniciales.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Quitar', style: 'destructive', onPress: () => void foto.quitar() },
    ]);
  };

  return (
    <View style={styles.contenedor}>
      <Pressable
        onPress={abrirHoja}
        disabled={ocupado}
        accessibilityRole="button"
        accessibilityLabel="Foto de perfil. Toca para cambiarla"
        accessibilityState={{ busy: ocupado, disabled: ocupado }}
        style={styles.avatarArea}
      >
        <View style={styles.avatar}>
          {foto.estado.fase === 'cargando' ? (
            <ActivityIndicator color={colores.azul} />
          ) : mostrada ? (
            <Image
              source={{ uri: mostrada }}
              style={[styles.imagen, ocupado && styles.atenuada]}
              contentFit="cover"
              cachePolicy="none"
              accessibilityIgnoresInvertColors
              onError={() => setImagenRota(mostrada)}
            />
          ) : letras ? (
            <Text style={styles.iniciales}>{letras}</Text>
          ) : (
            <MaterialCommunityIcons name="account" size={48} color={colores.azul} />
          )}
          {ocupado ? (
            <View style={styles.cubierta}>
              <ActivityIndicator color={colores.blanco} />
            </View>
          ) : null}
        </View>
        <View style={styles.insignia}>
          <MaterialCommunityIcons name="camera" size={16} color={colores.blanco} />
        </View>
      </Pressable>

      <Text style={styles.ayuda}>{foto.estado.fase === 'quitando' ? 'Quitando foto…' : ocupado ? 'Subiendo foto…' : conFoto ? 'Cambiar foto' : 'Agregar foto'}</Text>

      {foto.estado.error ? (
        <View style={styles.error}>
          <Aviso texto={foto.estado.error} />
          {foto.hayReintento ? <Boton texto="Reintentar" variante="secundario" onPress={() => void foto.reintentar()} /> : null}
        </View>
      ) : null}

      <HojaCambiarFoto
        visible={hojaAbierta}
        puedeQuitar={permiteQuitar && foto.puedeQuitar}
        permiso={foto.permiso}
        onTomar={() => void alTomar()}
        onElegir={() => void alElegir()}
        onQuitar={confirmarQuitar}
        onCerrar={cerrarHoja}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { alignItems: 'center', marginBottom: 16, gap: 6 },
  avatarArea: { width: LADO + 12, height: LADO + 12, alignItems: 'center', justifyContent: 'center' },
  avatar: {
    width: LADO,
    height: LADO,
    borderRadius: LADO / 2,
    overflow: 'hidden',
    backgroundColor: colores.espuma,
    borderWidth: 2,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  imagen: { width: LADO, height: LADO },
  atenuada: { opacity: 0.5 },
  cubierta: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(13,27,42,0.25)' },
  iniciales: { ...tipografia.titulo, color: colores.azulProfundo },
  insignia: {
    position: 'absolute',
    right: 4,
    bottom: 4,
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: colores.azul,
    borderWidth: 2,
    borderColor: colores.blanco,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ayuda: { ...tipografia.detalle, color: colores.textoSuave },
  error: { alignSelf: 'stretch', marginTop: 8 },
});
