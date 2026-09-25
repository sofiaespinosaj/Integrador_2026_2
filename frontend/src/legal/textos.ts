// TEXTOS PROVISIONALES (decisión 8.3): no tienen validez legal. Se reemplazan cuando
// FlashWash tenga los documentos definitivos; al cambiarlos, subir la versión aceptada (hoy 1.0).
export type DocLegal = 'terminos' | 'privacidad';

export const TEXTOS_LEGALES: Record<DocLegal, { titulo: string; parrafos: string[] }> = {
  terminos: {
    titulo: 'Términos y condiciones',
    parrafos: [
      'FlashWash conecta a personas que necesitan lavar su vehículo con conductores que prestan el servicio a domicilio.',
      'Al crear una cuenta te comprometes a dar información veraz y a usar la plataforma de buena fe.',
      'Los precios, tiempos y condiciones de cada servicio se informarán antes de confirmarlo.',
      'FlashWash puede suspender cuentas que incumplan estas condiciones.',
      'Este texto es un borrador del proyecto integrador y será reemplazado por los términos definitivos.',
    ],
  },
  privacidad: {
    titulo: 'Política de privacidad',
    parrafos: [
      'Usamos tu correo para crear y proteger tu cuenta, y para comunicarnos contigo sobre tus servicios.',
      'Tus datos se guardan en servidores con acceso restringido y no se venden a terceros.',
      'Puedes pedir la consulta, corrección o eliminación de tus datos en cualquier momento.',
      'Guardamos la fecha y la versión de esta política cuando la aceptas.',
      'Este texto es un borrador del proyecto integrador y será reemplazado por la política definitiva, conforme a la Ley 1581 de 2012.',
    ],
  },
};
