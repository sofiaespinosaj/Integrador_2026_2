import * as WebBrowser from 'expo-web-browser';

// Mismo enlace al que redirige el retorno del backend (DEEP_LINK_PAGO en pagos.controller.ts) con el esquema de
// app.json. Debe ser EXACTAMENTE igual: iOS cierra la sesión del navegador al ver una redirección a este esquema, aunque
// la app que corre (Expo Go en desarrollo) no lo tenga registrado. No se usa Linking.createURL: en Expo Go da
// exp://…/--/pago-completado, no coincide con la redirección y Safari intenta abrir lavacarti:// por su cuenta (error).
export const URL_PAGO_COMPLETADO = 'lavacarti://pago-completado';

// Abre PSE en el navegador del sistema y espera a que la pasarela vuelva a la app (o a que la persona lo cierre).
// No lanza: al volver, quien llama consulta el estado real del pago en el backend.
export async function abrirPasarelaPSE(pseURL: string): Promise<void> {
  try {
    await WebBrowser.openAuthSessionAsync(pseURL, URL_PAGO_COMPLETADO);
  } catch {
    // Navegador cerrado o no disponible.
  }
}
