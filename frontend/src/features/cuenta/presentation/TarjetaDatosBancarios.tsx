import React, { useState } from 'react';
import { StyleSheet, Text, View, Pressable, ActivityIndicator } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { colores, radio, tipografia } from '@/core/ui/tema';
import type { DatosBancariosRespuesta } from '../domain/datosBancarios';

interface TarjetaDatosBancariosProps {
  datos: DatosBancariosRespuesta | null;
  cargando?: boolean;
}

export function TarjetaDatosBancarios({
  datos,
  cargando = false,
}: TarjetaDatosBancariosProps) {
  const [abierta, setAbierta] = useState(false);

  if (cargando) {
    return (
      <View style={styles.desplegableContenedor}>
        <ActivityIndicator color={colores.azul} size="small" style={{ padding: 20 }} />
      </View>
    );
  }

  const estaRegistrado = datos?.registrado === true;

  return (
    <View style={styles.desplegableContenedor}>
      {/* Encabezado desplegable (idéntico a información personal y licencia de perfil) */}
      <Pressable
        style={[
          styles.desplegableEncabezado,
          abierta && styles.desplegableEncabezadoAbierto,
        ]}
        onPress={() => setAbierta((prev) => !prev)}
        accessibilityRole="button"
        accessibilityLabel="Alternar desplegable de información bancaria"
      >
        <View style={styles.desplegableIcono}>
          <MaterialCommunityIcons name="bank-outline" size={24} color={colores.azul} />
        </View>
        <View style={styles.desplegableTexto}>
          <Text style={styles.desplegableTitulo}>Información Bancaria</Text>
          <Text style={styles.desplegableSubtitulo}>
            {estaRegistrado && datos
              ? `${datos.banco} • ${datos.numero_cuenta_mascara} (${
                  datos.estado_verificacion === 'aprobado' ? 'Aprobada' : 'En revisión'
                })`
              : 'Liquidación quincenal de nómina'}
          </Text>
        </View>
        <MaterialCommunityIcons
          name={abierta ? 'chevron-up' : 'chevron-down'}
          size={24}
          color={colores.textoSuave}
        />
      </Pressable>

      {/* Cuerpo desplegable */}
      {abierta && (
        <View style={styles.desplegableCuerpo}>
          {/* Badge según los 3 estados: sin_registrar, pendiente, aprobado */}
          {estaRegistrado && datos ? (
            datos.estado_verificacion === 'aprobado' ? (
              <View style={styles.badgeVerificado}>
                <MaterialCommunityIcons name="shield-check" size={22} color="#2E7D32" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.badgeTitulo}>Cuenta Bancaria Aprobada</Text>
                  <Text style={styles.badgeSubtitulo}>
                    Cuenta verificada por la administración y habilitada para operar y recibir transferencias
                  </Text>
                </View>
              </View>
            ) : datos.motivo_rechazo ? (
              <View style={styles.badgeRechazado}>
                <MaterialCommunityIcons name="alert-octagon" size={22} color="#DC2626" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.badgeRechazadoTitulo}>Documentación Rechazada</Text>
                  <Text style={styles.badgeRechazadoSubtitulo}>
                    Motivo: {datos.motivo_rechazo}. Por favor actualiza tus datos o sube una nueva certificación.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.badgeAlerta}>
                <MaterialCommunityIcons name="clock-outline" size={22} color="#D97706" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.badgeAlertaTitulo}>Pendiente de Aprobación por Administrador</Text>
                  <Text style={styles.badgeAlertaSubtitulo}>
                    Tus datos y certificación están en revisión. Podrás ponerte en línea una vez sea aprobada por la administración.
                  </Text>
                </View>
              </View>
            )
          ) : (
            <View style={styles.badgeAlerta}>
              <MaterialCommunityIcons name="alert-circle" size={22} color="#D97706" />
              <View style={{ flex: 1 }}>
                <Text style={styles.badgeAlertaTitulo}>Pendiente de Registro</Text>
                <Text style={styles.badgeAlertaSubtitulo}>Requerido para activar disponibilidad y recibir pagos</Text>
              </View>
            </View>
          )}

          {estaRegistrado && datos ? (
            <View style={styles.seccionDatos}>
              {/* Titular con salto de línea si es muy largo */}
              <View style={styles.filaDatoTitular}>
                <View style={styles.filaEtiqueta}>
                  <MaterialCommunityIcons name="account" size={18} color={colores.azul} />
                  <Text style={styles.etiqueta}>Titular de la cuenta:</Text>
                </View>
                <Text style={styles.valorTitular}>{datos.titular_nombre}</Text>
              </View>

              <View style={styles.filaDato}>
                <View style={styles.filaEtiqueta}>
                  <MaterialCommunityIcons name="card-account-details-outline" size={18} color={colores.azul} />
                  <Text style={styles.etiqueta}>Documento:</Text>
                </View>
                <Text style={styles.valor}>
                  {datos.tipo_documento} {datos.numero_documento}
                </Text>
              </View>

              <View style={styles.filaDato}>
                <View style={styles.filaEtiqueta}>
                  <MaterialCommunityIcons name="bank" size={18} color={colores.azul} />
                  <Text style={styles.etiqueta}>Entidad Financiera:</Text>
                </View>
                <Text style={styles.valor}>{datos.banco}</Text>
              </View>

              <View style={styles.filaDato}>
                <View style={styles.filaEtiqueta}>
                  <MaterialCommunityIcons name="wallet-outline" size={18} color={colores.azul} />
                  <Text style={styles.etiqueta}>Tipo / Cuenta:</Text>
                </View>
                <Text style={styles.valor}>
                  {datos.tipo_cuenta} • {datos.numero_cuenta_mascara}
                </Text>
              </View>

              {/* Correo de comprobantes en su propia línea para correos largos */}
              {datos.correo_notificacion ? (
                <View style={styles.filaDatoCorreo}>
                  <View style={styles.filaEtiqueta}>
                    <MaterialCommunityIcons name="email-outline" size={18} color={colores.azul} />
                    <Text style={styles.etiqueta}>Correo para comprobantes:</Text>
                  </View>
                  <Text style={styles.valorCorreo}>{datos.correo_notificacion}</Text>
                </View>
              ) : null}

              <Pressable
                style={styles.botonSecundario}
                onPress={() => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any))}
                accessibilityRole="button"
                accessibilityLabel="Actualizar datos bancarios"
              >
                <MaterialCommunityIcons name="pencil-outline" size={18} color={colores.azul} />
                <Text style={styles.textoBotonSecundario}>Actualizar información bancaria</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.pendienteContenedor}>
              <Text style={styles.textoPendiente}>
                Debes registrar tu cuenta bancaria (o monedero digital Nequi/Daviplata) para que la
                administración pueda liquidar periódicamente tus ingresos por servicios completados.
              </Text>
              <Pressable
                style={styles.botonPrimario}
                onPress={() => (router.navigate ? router.navigate('/datos-bancarios' as any) : router.push('/datos-bancarios' as any))}
                accessibilityRole="button"
                accessibilityLabel="Registrar cuenta bancaria"
              >
                <MaterialCommunityIcons name="plus-circle-outline" size={18} color={colores.blanco} />
                <Text style={styles.textoBotonPrimario}>Registrar cuenta bancaria</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  desplegableContenedor: {
    backgroundColor: colores.blanco,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: colores.borde,
    overflow: 'hidden',
    marginTop: 14,
  },
  desplegableEncabezado: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    backgroundColor: colores.fondo,
    gap: 12,
  },
  desplegableEncabezadoAbierto: {
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  desplegableIcono: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colores.espuma,
    alignItems: 'center',
    justifyContent: 'center',
  },
  desplegableTexto: {
    flex: 1,
  },
  desplegableTitulo: {
    fontSize: 16,
    fontWeight: '700',
    color: colores.texto,
  },
  desplegableSubtitulo: {
    fontSize: 12,
    color: colores.textoSuave,
    marginTop: 2,
  },
  desplegableCuerpo: {
    padding: 14,
    backgroundColor: colores.blanco,
  },
  badgeVerificado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#E8F5E9',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  badgeTitulo: {
    fontSize: 13,
    fontWeight: '700',
    color: '#1B5E20',
  },
  badgeSubtitulo: {
    fontSize: 11,
    color: '#2E7D32',
    marginTop: 2,
  },
  badgeAlerta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FEF3C7',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  badgeAlertaTitulo: {
    fontSize: 13,
    fontWeight: '700',
    color: '#92400E',
  },
  badgeAlertaSubtitulo: {
    fontSize: 11,
    color: '#B45309',
    marginTop: 2,
  },
  badgeRechazado: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#FEE2E2',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#FCA5A5',
  },
  badgeRechazadoTitulo: {
    fontSize: 13,
    fontWeight: '700',
    color: '#991B1B',
  },
  badgeRechazadoSubtitulo: {
    fontSize: 11,
    color: '#B91C1C',
    marginTop: 2,
  },
  seccionDatos: {
    gap: 12,
  },
  filaDato: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  filaDatoTitular: {
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  filaDatoCorreo: {
    paddingVertical: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  filaEtiqueta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  etiqueta: {
    fontSize: 13,
    color: colores.textoSuave,
    fontWeight: '500',
  },
  valor: {
    fontSize: 13,
    color: colores.texto,
    fontWeight: '600',
    textAlign: 'right',
  },
  valorTitular: {
    fontSize: 14,
    color: colores.texto,
    fontWeight: '600',
    marginTop: 4,
    marginLeft: 26,
    flexWrap: 'wrap',
  },
  valorCorreo: {
    fontSize: 13,
    color: colores.texto,
    fontWeight: '600',
    marginTop: 4,
    marginLeft: 26,
    flexWrap: 'wrap',
  },
  pendienteContenedor: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  textoPendiente: {
    ...tipografia.cuerpo,
    color: colores.textoSuave,
    fontSize: 13,
    lineHeight: 18,
    textAlign: 'center',
    marginBottom: 14,
  },
  botonPrimario: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colores.azul,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: radio.boton,
    width: '100%',
  },
  textoBotonPrimario: {
    color: colores.blanco,
    fontWeight: '700',
    fontSize: 14,
  },
  botonSecundario: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colores.espuma,
    paddingVertical: 12,
    borderRadius: radio.boton,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#BAE6FD',
  },
  textoBotonSecundario: {
    color: colores.azul,
    fontWeight: '700',
    fontSize: 14,
  },
});
