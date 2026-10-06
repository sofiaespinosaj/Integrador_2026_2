import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDocumentos } from '@/core/legal/useDocumentos';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { Casilla } from '@/core/ui/Casilla';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores, tipografia } from '@/core/ui/tema';
import { useAuth } from '@/features/auth/application/AuthContext';
import { useReactivarCuenta } from '@/features/cuenta/application/useReactivarCuenta';
import {
  ETIQUETA_REAUTORIZAR,
  SUBTITULO_DESACTIVADA,
  TEXTO_DESACTIVADA,
  TEXTO_PASO_VERIFICAR,
  TITULO_DESACTIVADA,
  puedeAutorizar,
} from '@/features/cuenta/domain/cuenta';
import { EnlaceEliminarCuenta } from '@/features/cuenta/presentation/EnlaceEliminarCuenta';
import { BotonVerificacionDidit } from '@/features/didit/presentation/BotonVerificacionDidit';

// Estado cuentaDesactivada (HU33, entrega 2, RF-72 a RF-75): la persona revocó su autorización biométrica. Puede reactivarse
// (autorizar de nuevo y verificar su identidad), eliminar su cuenta o cerrar sesión; nada más.
export default function CuentaDesactivada() {
  const { logout } = useAuth();
  const { deTipo } = useDocumentos();
  const documento = deTipo('biometria');
  const reactivacion = useReactivarCuenta(documento?.version ?? null);
  const [saliendo, setSaliendo] = useState(false);

  const errorAutorizar = reactivacion.faseAutorizar.fase === 'error' ? reactivacion.faseAutorizar.error : null;
  const errorReactivar = reactivacion.faseReactivar.fase === 'error' ? reactivacion.faseReactivar.error : null;
  const enviandoAutorizar = reactivacion.faseAutorizar.fase === 'enviando';
  const reactivando = reactivacion.faseReactivar.fase === 'enviando' || reactivacion.faseReactivar.fase === 'completada';

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  return (
    <FondoLavado titulo={TITULO_DESACTIVADA} subtitulo={SUBTITULO_DESACTIVADA}>
      <Text style={styles.texto}>{TEXTO_DESACTIVADA}</Text>

      {reactivacion.paso === 'autorizar' ? (
        <View style={styles.bloque}>
          {documento ? (
            <Text
              style={styles.enlace}
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: documento.slug } })}
            >
              Leer la autorización completa
            </Text>
          ) : null}
          {errorAutorizar ? <Aviso texto={errorAutorizar.mensaje} /> : null}
          <Casilla marcada={reactivacion.marcada} onCambiar={reactivacion.setMarcada}>
            {ETIQUETA_REAUTORIZAR}
          </Casilla>
          <Boton
            texto={errorAutorizar?.tipo === 'sinConexion' ? 'Reintentar' : 'Autorizar y continuar'}
            onPress={reactivacion.autorizar}
            cargando={enviandoAutorizar}
            deshabilitado={!puedeAutorizar(reactivacion.marcada, documento?.version ?? null)}
          />
        </View>
      ) : (
        <View style={styles.bloque}>
          <Aviso tipo="info" texto={TEXTO_PASO_VERIFICAR} />
          {errorReactivar ? <Aviso texto={errorReactivar.mensaje} /> : null}
          <BotonVerificacionDidit
            texto="Verificar mi identidad"
            deshabilitado={reactivando}
            onVerificacionExitosa={() => void reactivacion.reactivar()}
          />
        </View>
      )}

      <View style={styles.botones}>
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={reactivando} />
        <EnlaceEliminarCuenta />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  texto: { ...tipografia.cuerpo, color: colores.textoSuave, marginBottom: 16 },
  bloque: { gap: 12 },
  enlace: { ...tipografia.etiqueta, color: colores.azul, minHeight: 44, textAlignVertical: 'center' },
  botones: { marginTop: 20, gap: 12 },
});
