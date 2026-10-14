import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { useEliminarCuenta } from '@/features/cuenta/application/useEliminarCuenta';
import { textoBotonEliminar } from '@/features/cuenta/domain/cuenta';

// Estado eliminacionPendiente (HU33, RF-31, RF-33): la eliminación de la cuenta quedó a medias. Mientras tanto el servidor
// no atiende nada más; la misma llamada continúa donde quedó. La persona ya confirmó, así que no se le pide otra vez.
export default function EliminacionPendiente() {
  const { logout } = useAuth();
  const { fase, eliminar } = useEliminarCuenta();
  const [saliendo, setSaliendo] = useState(false);

  const enviando = fase.fase === 'enviando' || fase.fase === 'completada';
  const error = fase.fase === 'error' ? fase.error : null;

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  return (
    <FondoLavado titulo="Tu eliminación quedó a medias" subtitulo="Termínala para continuar">
      <Text style={styles.texto}>
        Empezamos a eliminar tu cuenta pero no alcanzamos a terminar. Mientras no la termines, no puedes usar la app.
      </Text>

      {error ? <Aviso tipo="error" texto={error.mensaje} /> : null}

      <View style={styles.botones}>
        <Boton
          texto={error ? textoBotonEliminar(error) : 'Terminar de eliminar'}
          onPress={eliminar}
          cargando={fase.fase === 'enviando'}
          deshabilitado={saliendo}
        />
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  texto: { ...tipografia.cuerpo, color: colores.textoSuave, marginBottom: 16 },
  botones: { marginTop: 8, gap: 12 },
});
