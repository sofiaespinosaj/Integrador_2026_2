import { router } from 'expo-router';
import { StyleSheet, Text } from 'react-native';
import type { RolRegistrable } from '@/features/auth/domain/tipos';
import { Casilla } from '@/core/ui/Casilla';
import { colores } from '@/core/ui/tema';
import { AvisoPrivacidad } from './AvisoPrivacidad';
import type { TipoDocumento } from './documentos';
import { DOCUMENTOS_REGISTRO } from './registro';
import { useDocumentos } from './useDocumentos';

// Texto de cada casilla: lo que va antes del enlace y el enlace al documento.
const CASILLAS: Partial<Record<TipoDocumento, [string, string]>> = {
  terminos: ['Acepto los ', 'términos y condiciones'],
  terminos_conductor: ['Acepto los ', 'términos y condiciones para conductores'],
  privacidad: ['Acepto la ', 'política de tratamiento de datos personales'],
  antecedentes: ['Autorizo la ', 'consulta de mis antecedentes'],
};

interface Props {
  rol: RolRegistrable | null;
  marcadas: ReadonlySet<TipoDocumento>;
  onCambiar: (tipo: TipoDocumento, marcada: boolean) => void;
}

// Aviso de privacidad y una casilla NO premarcada por cada documento del registro del rol (RF-07, RF-08).
export function CasillasRegistro({ rol, marcadas, onCambiar }: Props) {
  const { deTipo } = useDocumentos();

  return (
    <>
      <AvisoPrivacidad />
      {rol === null ? (
        <Text style={styles.ayuda}>Elige cómo vas a usar la app para ver los documentos que debes aceptar.</Text>
      ) : (
        DOCUMENTOS_REGISTRO[rol].map((tipo) => {
          const [antes, enlace] = CASILLAS[tipo] ?? ['Acepto ', tipo];
          const documento = deTipo(tipo);
          return (
            <Casilla key={tipo} marcada={marcadas.has(tipo)} onCambiar={(marcada) => onCambiar(tipo, marcada)}>
              {antes}
              {documento ? (
                <Text
                  style={styles.enlace}
                  onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: documento.slug } })}
                >
                  {enlace}
                </Text>
              ) : (
                enlace
              )}
            </Casilla>
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  ayuda: { fontSize: 14, color: colores.textoSuave, marginBottom: 14 },
  enlace: { color: colores.azul, fontWeight: '700' },
});
