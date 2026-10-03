import { router } from 'expo-router';
import { useState, type ComponentProps } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { mensajeDeError, refrescarSesion } from '@/core/api/client';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { CampoTexto } from '@/core/ui/CampoTexto';
import { FondoLavado } from '@/core/ui/FondoLavado';
import { colores } from '@/core/ui/tema';
import { BotonEscanearCedula } from '@/features/ocr/presentation/BotonEscanearCedula';
import { BotonVerificacionDidit } from '@/features/didit/presentation/BotonVerificacionDidit';
import { ConAutorizacionBiometrica } from '@/features/legal/ConAutorizacionBiometrica';
import type { DatosExtraidos } from '@/features/ocr/domain/tipos';
import { Pressable } from 'react-native';

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

function ItemPerfil({ icono, etiqueta, valor }: { icono: Icono; etiqueta: string; valor?: string }) {
  if (!valor) return null;
  return (
    <View style={styles.itemPerfil}>
      <View style={styles.itemIcono}>
        <MaterialCommunityIcons name={icono} size={20} color={colores.azul} />
      </View>
      <View style={styles.itemInfo}>
        <Text style={styles.itemEtiqueta}>{etiqueta}</Text>
        <Text style={styles.itemValor}>{valor}</Text>
      </View>
    </View>
  );
}

export default function PerfilScreen() {
  const { user, updateProfile, logout, refrescarUsuario } = useAuth();

  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [saliendo, setSaliendo] = useState(false);

  // Campos para el modo de completar perfil (onboarding inicial)
  const [numeroCedula, setNumeroCedula] = useState('');
  const [nombres, setNombres] = useState('');
  const [apellidos, setApellidos] = useState('');
  const [fechaNacimiento, setFechaNacimiento] = useState('');
  const [tipoSangre, setTipoSangre] = useState('');
  const [fechaExpedicion, setFechaExpedicion] = useState('');
  const [lugarExpedicion, setLugarExpedicion] = useState('');
  const [genero, setGenero] = useState('');
  const [autocompletado, setAutocompletado] = useState(false);

  const handleDatosExtraidos = (datos: DatosExtraidos) => {
    setNumeroCedula(datos.documentNumber || '');
    setNombres(datos.names || '');
    setApellidos(datos.lastNames || '');
    setFechaNacimiento(datos.birthDate || '');
    setTipoSangre(datos.bloodType || '');
    setFechaExpedicion(datos.expeditionDate || '');
    setLugarExpedicion(datos.expeditionPlace || '');
    setGenero(datos.gender || '');

    setAutocompletado(true);
    setTimeout(() => setAutocompletado(false), 3500);
  };

  const valido = numeroCedula.length > 5 && nombres.length > 2 && apellidos.length > 2;

  const continuar = async () => {
    setEnviando(true);
    setError(null);
    try {
      await updateProfile({
        names: nombres.trim(),
        lastNames: apellidos.trim(),
        documentNumber: numeroCedula.trim(),
        birthDate: fechaNacimiento.trim() || undefined,
        bloodType: tipoSangre.trim() || undefined,
        expeditionDate: fechaExpedicion.trim() || undefined,
        expeditionPlace: lugarExpedicion.trim() || undefined,
        gender: genero.trim() || undefined,
      });
      router.replace('/');
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  };

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  // MODO 1: Perfil ya completado -> Modo solo lectura con opción de cerrar sesión
  if (user?.profileCompleted) {
    const textoGenero =
      user.gender === 'F' ? 'Femenino (F)' : user.gender === 'M' ? 'Masculino (M)' : user.gender;

    return (
      <FondoLavado
        titulo="Mi Perfil"
        subtitulo={user.identidadVerificada ? 'Información personal verificada' : 'Información personal'}
      >
        {/* Estado de la verificación: los datos vienen de la API (clientes/conductores), no del token (S-4) */}
        {user.identidadVerificada ? (
          <View style={styles.badgeVerificado}>
            <MaterialCommunityIcons name="shield-check" size={22} color="#2E7D32" />
            <View style={{ flex: 1 }}>
              <Text style={styles.badgeTitulo}>Identidad Verificada</Text>
              <Text style={styles.badgeSubtitulo}>Documento oficial registrado en LavaCarTi</Text>
            </View>
          </View>
        ) : (
          <Aviso tipo="info" texto="Tu identidad todavía no está verificada." />
        )}

        {/* Tarjeta con los datos de sólo lectura */}
        <View style={styles.seccionDatos}>
          <ItemPerfil icono="card-account-details" etiqueta="Número de documento" valor={user.documentNumber} />
          <ItemPerfil icono="account" etiqueta="Nombres" valor={user.names} />
          <ItemPerfil icono="account-outline" etiqueta="Apellidos" valor={user.lastNames} />
          <ItemPerfil icono="email-outline" etiqueta="Correo electrónico" valor={user.email} />
          <ItemPerfil icono="account-badge" etiqueta="Rol de cuenta" valor={user.role ?? undefined} />
          <ItemPerfil icono="calendar" etiqueta="Fecha de Nacimiento" valor={user.birthDate} />
          <ItemPerfil icono="water-outline" etiqueta="Tipo de Sangre" valor={user.bloodType} />
          <ItemPerfil icono="calendar-check" etiqueta="Fecha de Expedición" valor={user.expeditionDate} />
          <ItemPerfil icono="map-marker-outline" etiqueta="Lugar de Expedición" valor={user.expeditionPlace} />
          <ItemPerfil icono="gender-male-female" etiqueta="Sexo" valor={textoGenero} />
        </View>

        <Text style={styles.avisoBloqueado}>
          <MaterialCommunityIcons name="lock-outline" size={14} color={colores.textoSuave} /> Los datos oficiales de identidad no pueden ser modificados.
        </Text>

        {/* Acceso a registrar vehículo (HU03) — solo cuando tiene identidad verificada */}
        {user.identidadVerificada && (
          <Pressable
            style={styles.botonAgregarVehiculo}
            onPress={() => router.push('/escanear-tarjeta' as never)}
            accessibilityRole="button"
            accessibilityLabel="Agregar vehículo"
          >
            <MaterialCommunityIcons name="car-outline" size={22} color={colores.blanco} />
            <Text style={styles.botonAgregarVehiculoTexto}>Agregar Vehículo</Text>
          </Pressable>
        )}

        <View style={styles.botones}>
          <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} />
        </View>
      </FondoLavado>
    );
  }

  // MODO 2: Completar perfil (Onboarding inicial por cédula)
  return (
    <FondoLavado titulo="Completa tu perfil" subtitulo="Necesitamos tus datos para continuar">
      <Text style={styles.hola}>
        Tu rol actual: <Text style={styles.rol}>{user?.role}</Text>
      </Text>
      {error ? <Aviso texto={error} tipo="error" /> : null}

      {/* Banner de autocompletado exitoso */}
      {autocompletado && (
        <View style={styles.bannerExito}>
          <MaterialCommunityIcons name="check-circle" size={18} color="#2E7D32" />
          <Text style={styles.bannerTexto}>¡Datos de cédula extraídos! Revisa y confirma.</Text>
        </View>
      )}

      {/* Botón de verificación de identidad biométrica con Didit, después de la autorización biométrica (HU32) */}
      <ConAutorizacionBiometrica>
        <BotonVerificacionDidit
          texto="Verificar identidad con Didit"
          onVerificacionExitosa={async (res) => {
            if (res.datos_actualizados?.cedula) setNumeroCedula(res.datos_actualizados.cedula);
            if (res.datos_actualizados?.nombre) setNombres(res.datos_actualizados.nombre);
            if (res.datos_actualizados?.apellido) setApellidos(res.datos_actualizados.apellido);
            setAutocompletado(true);
            try {
              await refrescarUsuario();
              router.replace('/');
            } catch {
              // Continuar si la sesión se refresca más adelante
            }
          }}
        />
      </ConAutorizacionBiometrica>

      {/* Campos de identidad - Visibles al escanear la cédula */}
      {numeroCedula || nombres || apellidos ? (
        <>
          <CampoTexto
            etiqueta="Número de cédula"
            icono="card-account-details"
            placeholder="Ej: 1032456789"
            value={numeroCedula}
            onChangeText={setNumeroCedula}
            keyboardType="numeric"
            editable={false}
          />
          <CampoTexto
            etiqueta="Nombres"
            icono="account-outline"
            placeholder="Ej: JUAN CARLOS"
            value={nombres}
            onChangeText={setNombres}
            autoCapitalize="characters"
            editable={false}
          />
          <CampoTexto
            etiqueta="Apellidos"
            icono="account-outline"
            placeholder="Ej: PEREZ GOMEZ"
            value={apellidos}
            onChangeText={setApellidos}
            autoCapitalize="characters"
            editable={false}
          />
          {fechaNacimiento ? (
            <CampoTexto
              etiqueta="Fecha de Nacimiento"
              icono="calendar"
              placeholder="Ej: 12-DIC-1995"
              value={fechaNacimiento}
              onChangeText={setFechaNacimiento}
              editable={false}
            />
          ) : null}
          {tipoSangre ? (
            <CampoTexto
              etiqueta="Tipo de Sangre"
              icono="water-outline"
              placeholder="Ej: O+"
              value={tipoSangre}
              onChangeText={setTipoSangre}
              editable={false}
            />
          ) : null}
          {fechaExpedicion ? (
            <CampoTexto
              etiqueta="Fecha de Expedición"
              icono="calendar-check"
              placeholder="Ej: 05-ENE-2015"
              value={fechaExpedicion}
              onChangeText={setFechaExpedicion}
              editable={false}
            />
          ) : null}
          {lugarExpedicion ? (
            <CampoTexto
              etiqueta="Lugar de Expedición"
              icono="map-marker-outline"
              placeholder="Ej: BOGOTA D.C."
              value={lugarExpedicion}
              onChangeText={setLugarExpedicion}
              editable={false}
            />
          ) : null}
          {genero ? (
            <CampoTexto
              etiqueta="Sexo"
              icono="gender-male-female"
              placeholder="Ej: F o M"
              value={genero === 'F' ? 'Femenino (F)' : genero === 'M' ? 'Masculino (M)' : genero}
              onChangeText={setGenero}
              editable={false}
            />
          ) : null}
        </>
      ) : null}

      <View style={styles.botones}>
        <Boton texto="Guardar perfil" onPress={continuar} cargando={enviando} deshabilitado={!valido || saliendo} />
        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} deshabilitado={enviando} />
      </View>
    </FondoLavado>
  );
}

const styles = StyleSheet.create({
  hola: { marginTop: -8, marginBottom: 18, fontSize: 15, color: colores.textoSuave },
  rol: { fontWeight: '700', color: colores.texto, textTransform: 'capitalize' },
  botones: { marginTop: 12, gap: 12 },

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

  badgeVerificado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#E8F5E9',
    borderRadius: 16,
    padding: 14,
    marginBottom: 18,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  badgeTitulo: { fontSize: 14, fontWeight: '700', color: '#1B5E20' },
  badgeSubtitulo: { fontSize: 12, color: '#2E7D32', marginTop: 2 },

  seccionDatos: {
    gap: 10,
    backgroundColor: colores.fondo,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: colores.borde,
  },
  itemPerfil: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colores.borde,
  },
  itemIcono: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemInfo: { flex: 1 },
  itemEtiqueta: { fontSize: 11, color: colores.textoSuave, textTransform: 'uppercase', fontWeight: '600', letterSpacing: 0.4 },
  itemValor: { fontSize: 15, fontWeight: '600', color: colores.texto, marginTop: 2 },

  avisoBloqueado: {
    fontSize: 12,
    color: colores.textoSuave,
    marginTop: 14,
    marginBottom: 6,
    textAlign: 'center',
  },

  botonAgregarVehiculo: {
    backgroundColor: colores.azulMedio,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    borderRadius: 16,
    elevation: 4,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  botonAgregarVehiculoTexto: {
    color: colores.blanco,
    fontWeight: '800',
    fontSize: 16,
  },
});


