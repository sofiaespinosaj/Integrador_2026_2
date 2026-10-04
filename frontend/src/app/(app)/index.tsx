import { MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState, type ComponentProps } from 'react';
import { router, type Href } from 'expo-router';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authApi } from '@/features/auth/infrastructure/auth';
import { mensajeDeError } from '@/core/api/client';
import type { Rol } from '@/features/auth/domain/tipos';
import { useAuth } from '@/features/auth/application/AuthContext';
import { Aviso } from '@/core/ui/Aviso';
import { Boton } from '@/core/ui/Boton';
import { colores, degradado, radio } from '@/core/ui/tema';

type Icono = ComponentProps<typeof MaterialCommunityIcons>['name'];

// Contenido mínimo del Home de cada rol (RF-23). Los módulos reales llegan en otras HU.
const POR_ROL: Record<Rol, { nombre: string; icono: Icono; mensaje: string }> = {
  cliente: {
    nombre: 'Cliente',
    icono: 'car-side',
    mensaje: 'Muy pronto podrás pedir un lavado a domicilio desde aquí.',
  },
  conductor: {
    nombre: 'Conductor',
    icono: 'steering',
    mensaje: 'Muy pronto verás aquí los servicios de lavado asignados.',
  },
  admin: {
    nombre: 'Administrador',
    icono: 'shield-account',
    mensaje: 'Muy pronto gestionarás la operación de LavaCarTi desde aquí.',
  },
};

export default function Home() {
  const { user, logout } = useAuth();
  const insets = useSafeAreaInsets();
  const [saliendo, setSaliendo] = useState(false);
  const [probando, setProbando] = useState(false);
  const [resultadoAdmin, setResultadoAdmin] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    if (user) {
      if (!user.role) {
        router.replace('/completar-registro');
      } else if (user.role !== 'admin' && !user.identidadVerificada) {
        router.replace('/perfil');
      }
    }
  }, [user]);

  if (!user?.role || (user.role !== 'admin' && !user.identidadVerificada)) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: colores.fondo }}>
        <ActivityIndicator size="large" color={colores.azul} />
      </View>
    );
  }
  const rol = POR_ROL[user.role];

  const cerrarSesion = async () => {
    setSaliendo(true);
    await logout();
  };

  // Prueba del RBAC desde el celular: GET /admin/ping (CA-15).
  const probarAccesoAdmin = async () => {
    setProbando(true);
    try {
      await authApi.adminPing();
      setResultadoAdmin({ ok: true, texto: 'Acceso de administrador confirmado' });
    } catch (e) {
      setResultadoAdmin({ ok: false, texto: mensajeDeError(e) });
    } finally {
      setProbando(false);
    }
  };

  const nombreUsuario = user.names ? user.names.split(' ')[0] : '';
  const saludo = nombreUsuario ? `¡Hola, ${nombreUsuario}!` : '¡Hola!';

  return (
    <View style={styles.raiz}>
      <StatusBar style="light" />
      <LinearGradient colors={degradado} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.encabezado, { paddingTop: insets.top + 24 }]}>
        <Text style={styles.hola}>{saludo}</Text>
        <Text style={styles.correo} numberOfLines={1}>
          {user.email}
        </Text>
        <View style={styles.chip}>
          <MaterialCommunityIcons name={rol.icono} size={16} color={colores.azul} />
          <Text style={styles.chipTexto}>Tu rol: {rol.nombre}</Text>
        </View>
      </LinearGradient>

      <ScrollView style={styles.lista} contentContainerStyle={[styles.contenido, { paddingBottom: insets.bottom + 24 }]}>
        <View style={styles.tarjeta}>
          <View style={styles.iconoTarjeta}>
            <MaterialCommunityIcons name="car-wash" size={36} color={colores.azul} />
          </View>
          <Text style={styles.tituloTarjeta}>Bienvenido a LavaCarTi</Text>
          <Text style={styles.textoTarjeta}>{rol.mensaje}</Text>
        </View>

        {user.role === 'admin' && (
          <View>
            {resultadoAdmin ? <Aviso texto={resultadoAdmin.texto} tipo={resultadoAdmin.ok ? 'info' : 'error'} /> : null}
            <Boton texto="Probar acceso admin" onPress={probarAccesoAdmin} cargando={probando} />
          </View>
        )}

        {user.role === 'cliente' && (
          <Boton texto="Reservar un Lavado" onPress={() => router.push('/reservar-lavado' as Href)} />
        )}

        <Boton texto="Cerrar sesión" variante="secundario" onPress={cerrarSesion} cargando={saliendo} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  raiz: { flex: 1, backgroundColor: colores.fondo },
  encabezado: { paddingHorizontal: 24, paddingBottom: 48, borderBottomLeftRadius: 32, borderBottomRightRadius: 32 },
  hola: { fontSize: 30, fontWeight: '800', color: colores.blanco },
  correo: { marginTop: 4, fontSize: 16, color: colores.espuma },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: colores.blanco,
  },
  chipTexto: { fontSize: 14, fontWeight: '600', color: colores.azul },
  lista: { marginTop: -28 },
  contenido: { padding: 20, gap: 16 },
  tarjeta: {
    alignItems: 'center',
    padding: 24,
    borderRadius: radio.tarjeta,
    backgroundColor: colores.blanco,
    shadowColor: colores.azulProfundo,
    shadowOpacity: 0.1,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 4,
  },
  iconoTarjeta: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  tituloTarjeta: { fontSize: 20, fontWeight: '700', color: colores.texto },
  textoTarjeta: { marginTop: 6, fontSize: 15, color: colores.textoSuave, textAlign: 'center' },
});
