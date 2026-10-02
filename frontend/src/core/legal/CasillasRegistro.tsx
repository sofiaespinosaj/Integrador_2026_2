import { router } from 'expo-router';
import { ActivityIndicator, StyleSheet, Text } from 'react-native';
import type { RolRegistrable } from '@/features/auth/domain/tipos';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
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
// Las casillas solo aparecen con todos sus documentos cargados: aceptar sin poder leer el documento
// no es una autorización informada (Ley 1581, art. 9), así que si la carga falla se avisa y se puede reintentar.
export function CasillasRegistro({ rol, marcadas, onCambiar }: Props) {
  const { deTipo, cargando, error, reintentar } = useDocumentos();
  const requeridos = rol ? DOCUMENTOS_REGISTRO[rol] : [];
  const faltantes = requeridos.some((tipo) => !deTipo(tipo));

  return (
    <>
      <AvisoPrivacidad />
      {rol === null ? (
        <Text style={styles.ayuda}>Elige cómo vas a usar la app para ver los documentos que debes aceptar.</Text>
      ) : cargando ? (
        <ActivityIndicator color={colores.azul} style={styles.cargando} />
      ) : error || faltantes ? (
        <>
          <Aviso texto={error ?? 'No pudimos cargar todos los documentos que debes aceptar.'} />
          <Boton texto="Reintentar" variante="secundario" onPress={reintentar} />
        </>
      ) : (
        requeridos.map((tipo) => {
          const [antes, enlace] = CASILLAS[tipo] ?? ['Acepto ', tipo];
          const documento = deTipo(tipo)!;
          return (
            <Casilla key={tipo} marcada={marcadas.has(tipo)} onCambiar={(marcada) => onCambiar(tipo, marcada)}>
              {antes}
              <Text
                style={styles.enlace}
                onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: documento.slug } })}
              >
                {enlace}
              </Text>
            </Casilla>
          );
        })
      )}
    </>
  );
}

const styles = StyleSheet.create({
  ayuda: { fontSize: 14, color: colores.textoSuave, marginBottom: 14 },
  cargando: { marginVertical: 16 },
  enlace: { color: colores.azul, fontWeight: '700' },
});
