import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { mensajeDeError } from '@/core/api/client';
import type { RolRegistrable } from '@/features/auth/domain/tipos';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { Casilla } from '@/core/ui/Casilla';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { SelectorRol } from '@/core/ui/SelectorRol';
import { colores } from '@/core/ui/tema';
import { BotonEscanearCedula } from '@/features/ocr/presentation/BotonEscanearCedula';
import { BotonVerificacionDidit } from '@/features/didit/presentation/BotonVerificacionDidit';
import type { DatosExtraidos } from '@/features/ocr/domain/tipos';

// Primer ingreso con Google: la cuenta existe pero no tiene rol ni aceptaciones (RF-29, RF-30).
export default function CompletarRegistro() {
  const { user, completarRegistro, logout, refrescarUsuario } = useAuth();
  const params = useLocalSearchParams<{ numeroCedula?: string; nombres?: string; apellidos?: string }>();

  const [rol, setRol] = useState<RolRegistrable | null>(null);
  // No premarcadas (RF-02).
  const [aceptaTerminos, setAceptaTerminos] = useState(false);
  const [aceptaPrivacidad, setAceptaPrivacidad] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  // Campos de identidad (pre-llenados vía OCR si vienen como params)
  const [numeroCedula, setNumeroCedula] = useState(params.numeroCedula ?? '');
  const [nombres, setNombres] = useState(params.nombres ?? '');
  const [apellidos, setApellidos] = useState(params.apellidos ?? '');
  const [autocompletado, setAutocompletado] = useState(
    Boolean(params.numeroCedula || params.nombres || params.apellidos)
  );

  useEffect(() => {
    if (autocompletado) {
      const timer = setTimeout(() => setAutocompletado(false), 3000);
      return () => clearTimeout(timer);
    }
  }, [autocompletado]);

  const handleDatosExtraidos = (datos: DatosExtraidos) => {
    if (datos.documentNumber) setNumeroCedula(datos.documentNumber);
    if (datos.names) setNombres(datos.names);
    if (datos.lastNames) setApellidos(datos.lastNames);
    setAutocompletado(true);
    setTimeout(() => setAutocompletado(false), 3500);
  };

  const valido = rol !== null && aceptaTerminos && aceptaPrivacidad;

  const continuar = async () => {
    if (!rol) return;
    setEnviando(true);
    setError(null);
    try {
      await completarRegistro(rol, aceptaTerminos, aceptaPrivacidad);
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  return (
    <FondoLavado titulo="Completa tu registro" subtitulo="Solo falta un paso para empezar">
      <Text style={styles.hola}>
        Hola, <Text style={styles.correo}>{user?.email}</Text>
      </Text>
      {error ? <Aviso texto={error} /> : null}

      {/* Banner de autocompletado exitoso */}
      {autocompletado && (
        <View style={styles.bannerExito}>
          <MaterialCommunityIcons name="check-circle" size={18} color="#2E7D32" />
          <Text style={styles.bannerTexto}>¡Datos de cédula extraídos! Revisa y confirma.</Text>
        </View>
      )}

      {/* Botón de verificación de identidad biométrica con Didit */}
      <BotonVerificacionDidit
        texto="Verificar identidad con Didit"
        onVerificacionExitosa={async (res) => {
          if (res.datos_actualizados?.cedula) setNumeroCedula(res.datos_actualizados.cedula);
          if (res.datos_actualizados?.nombre) setNombres(res.datos_actualizados.nombre);
          if (res.datos_actualizados?.apellido) setApellidos(res.datos_actualizados.apellido);
          setAutocompletado(true);
          try {
            await refrescarUsuario();
          } catch {
            // Continuar si la sesión se refresca más adelante
          }
        }}
      />

      {/* Campos de identidad - Visibles al escanear la cédula */}
      {(numeroCedula || nombres || apellidos) ? (
        <View style={{ marginBottom: 16, gap: 12 }}>
          <CampoTexto
            etiqueta="Número de cédula"
            icono="card-account-details"
            placeholder="Ej: 1032456789"
            value={numeroCedula}
            onChangeText={setNumeroCedula}
            editable={false}
          />
          <CampoTexto
            etiqueta="Nombres"
            icono="account-outline"
            placeholder="Ej: JUAN CARLOS"
            value={nombres}
            onChangeText={setNombres}
            editable={false}
          />
          <CampoTexto
            etiqueta="Apellidos"
            icono="account-outline"
            placeholder="Ej: PEREZ GOMEZ"
            value={apellidos}
            onChangeText={setApellidos}
            editable={false}
          />
        </View>
      ) : null}

      <SelectorRol valor={rol} onCambiar={setRol} />

      <Casilla marcada={aceptaTerminos} onCambiar={setAceptaTerminos}>
        Acepto los{' '}
        <Text style={styles.enlace} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'terminos' } })}>
          términos y condiciones
        </Text>
      </Casilla>
      <Casilla marcada={aceptaPrivacidad} onCambiar={setAceptaPrivacidad}>
        Acepto la{' '}
        <Text style={styles.enlace} onPress={() => router.push({ pathname: '/legal/[doc]', params: { doc: 'privacidad' } })}>
          política de privacidad
        </Text>
      </Casilla>

      <View style={styles.botones}>
        <Boton texto="Continuar" onPress={continuar} cargando={enviando} deshabilitado={!valido || saliendo} />
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  hola: { marginTop: -8, marginBottom: 18, fontSize: 15, color: colores.textoSuave },
  correo: { fontWeight: '700', color: colores.texto },
  enlace: { color: colores.azul, fontWeight: '700' },
  botones: { marginTop: 8, gap: 12 },

  bannerExito: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  bannerTexto: { flex: 1, fontSize: 13, color: '#1B5E20', fontWeight: '500' },

  botonEscanear: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: colores.azulMedio,
    backgroundColor: colores.espuma,
    marginBottom: 16,
  },
  botonEscanearTexto: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: colores.azul,
  },
});
