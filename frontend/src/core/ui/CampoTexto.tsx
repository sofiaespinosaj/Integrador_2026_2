import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useState, type ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native';
import { colores, radio } from './tema';

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

interface Props extends TextInputProps {
  etiqueta: string;
  icono: Icono;
  // Muestra el botón de ojo para ver u ocultar el texto.
  esContrasena?: boolean;
  ayuda?: string;
  // Muestra la ayuda en rojo (p. ej. contraseña que no cumple la regla).
  ayudaError?: boolean;
}

export function CampoTexto({ etiqueta, icono, esContrasena, ayuda, ayudaError, style, ...input }: Props) {
  const [enfocado, setEnfocado] = useState(false);
  const [oculto, setOculto] = useState(true);

  return (
    <View style={styles.contenedor}>
      <Text style={styles.etiqueta}>{etiqueta}</Text>
      <View style={[styles.caja, enfocado && styles.cajaEnfocada, ayudaError && styles.cajaError]}>
        <MaterialCommunityIcons name={icono} size={20} color={enfocado ? colores.azul : colores.textoSuave} />
        <TextInput
          {...input}
          style={[styles.input, style]}
          placeholderTextColor="#9AA8B8"
          secureTextEntry={esContrasena && oculto}
          onFocus={(e) => {
            setEnfocado(true);
            input.onFocus?.(e);
          }}
          onBlur={(e) => {
            setEnfocado(false);
            input.onBlur?.(e);
          }}
        />
        {esContrasena && (
          <Pressable
            onPress={() => setOculto((v) => !v)}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={oculto ? 'Mostrar contraseña' : 'Ocultar contraseña'}
          >
            <MaterialCommunityIcons name={oculto ? 'eye-outline' : 'eye-off-outline'} size={20} color={colores.textoSuave} />
          </Pressable>
        )}
      </View>
      {ayuda ? <Text style={[styles.ayuda, ayudaError && styles.ayudaError]}>{ayuda}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  contenedor: { marginBottom: 16 },
  etiqueta: { marginBottom: 6, fontSize: 14, fontWeight: '600', color: colores.texto },
  caja: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    height: 52,
    borderRadius: radio.campo,
    borderWidth: 1.5,
    borderColor: colores.borde,
    backgroundColor: colores.fondo,
  },
  cajaEnfocada: { borderColor: colores.azulMedio, backgroundColor: colores.blanco },
  input: { flex: 1, fontSize: 16, color: colores.texto },
  cajaError: { borderColor: colores.error },
  ayuda: { marginTop: 6, fontSize: 12, color: colores.textoSuave },
  ayudaError: { color: colores.error },
});
