# Frontend

**Stack decidido:** [React Native](https://reactnative.dev/) + TypeScript — aplicación **móvil** para el MVP (cliente y conductor). Los paneles de lavadero y administrador (HU24, HU26) están pendientes de definir en cuanto a plataforma.

Ver el detalle y la justificación en [`docs/03-arquitectura/documento-arquitectura.md`](../docs/03-arquitectura/documento-arquitectura.md).

## Cómo correrlo

```powershell
npm install
npx expo start           # escanear el QR con Expo Go (celular en la misma red)
npm test                 # pruebas del cliente HTTP
```

App Expo SDK 57 con expo-router: pantallas en `src/app/`, el resto del código en `src/` (`api/`, `auth/`, `ui/` con el tema azul de FlashWash). `frontend/.env.local` es opcional para correo/contraseña; para Google en Expo Go hace falta `npx expo start --tunnel`. Variables, redes y problemas frecuentes en [`specs/HU01-auth/README.md`](../specs/HU01-auth/README.md).
