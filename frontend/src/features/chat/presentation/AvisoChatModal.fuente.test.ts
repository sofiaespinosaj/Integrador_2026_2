import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// No hay librería de pruebas de componentes: estas pruebas leen el código y fijan las reglas de la HU45 que no deben
// romperse por descuido (el modal no se cierra tocando fuera ni habilita el chat al salir, el texto sale del servidor).
const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('AvisoChatModal (código del componente)', () => {
  const codigo = sinComentarios(leer('./AvisoChatModal.tsx'));

  it('es un Modal a pantalla completa y Atrás/cerrar SALE de la pantalla (nunca habilita el chat)', () => {
    expect(codigo).toContain('<Modal');
    expect(codigo).toContain('visible');
    expect(codigo).toContain('presentationStyle="fullScreen"');
    expect(codigo).toContain('onRequestClose={onSalir}');
    expect(codigo).not.toMatch(/onRequestClose=\{[^}]*onAceptado/);
  });

  it('tiene una flecha atrás arriba que SALE del chat (área táctil de 44) y no lo habilita', () => {
    expect(codigo).toContain('name="arrow-left"');
    expect(codigo).toContain('accessibilityLabel="Salir del chat"');
    expect(codigo).toMatch(/<Pressable\s+onPress=\{onSalir\}/);
    expect(codigo).toContain('minHeight: 44');
  });

  it('no hay capa tocable fuera del contenido que lo cierre', () => {
    expect(codigo).not.toMatch(/TouchableWithoutFeedback|TouchableOpacity|Backdrop|onDismiss/);
  });

  it('muestra el título como encabezado accesible y el texto del servidor con el renderizador compartido', () => {
    expect(codigo).toContain('accessibilityRole="header"');
    expect(codigo).toContain('{TITULO_AVISO_CHAT}');
    expect(codigo).toContain('<MarkdownLegal contenido={');
    expect(codigo).not.toContain('Se monitorean');
  });

  it('el botón principal usa las constantes, se deshabilita según la fase y «Ahora no» sale', () => {
    expect(codigo).toContain('puedeAceptarAviso(');
    expect(codigo).toContain('BOTON_ACEPTAR');
    expect(codigo).toContain('BOTON_GUARDANDO');
    expect(codigo).toContain('BOTON_SALIR');
    expect(codigo).toMatch(/texto=\{BOTON_SALIR\}[^>]*onPress=\{onSalir\}|onPress=\{onSalir\}[^>]*texto=\{BOTON_SALIR\}/s);
  });

  it('no usa el reloj del teléfono ni guarda nada en disco', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|AsyncStorage|SecureStore|localStorage/);
  });
});

describe('useAvisoChat (código del hook)', () => {
  const codigo = sinComentarios(leer('../application/useAvisoChat.ts'));

  it('pide el texto al servidor por el slug y acepta el tipo chat con la versión que mostró', () => {
    expect(codigo).toContain('obtenerDocumento(SLUG_AVISO_CHAT)');
    expect(codigo).toContain('aceptar(TIPO_AVISO_CHAT, documento.version)');
  });

  it('el doble toque no registra dos veces (cerrojo) y el 409 recarga el texto sin registrar', () => {
    expect(codigo).toContain('useRef');
    expect(codigo).toContain('esVersionNoVigente(');
    expect(codigo).toContain('MSG_VERSION_NUEVA');
  });

  it('no guarda la aceptación en el teléfono ni usa el reloj', () => {
    expect(codigo).not.toMatch(/Date\.now\s*\(|new\s+Date\s*\(|AsyncStorage|SecureStore|localStorage/);
  });
});

describe('integración en el chat (código de useChatServicio y de la pantalla)', () => {
  const hook = sinComentarios(leer('../application/useChatServicio.ts'));
  const pantalla = sinComentarios(leer('../../../app/(app)/servicios/[id]/chat.tsx'));

  it('reconoce el 403 del aviso al cargar y al enviar', () => {
    expect(hook.match(/esAvisoChatPendiente\(/g)?.length).toBeGreaterThanOrEqual(2);
    expect(hook).toContain('avisoPendiente');
  });

  it('no abre el canal en tiempo real hasta saber que el historial cargó (sin aviso pendiente)', () => {
    const cargarAntes = hook.indexOf('await cargar()');
    const canal = hook.indexOf('await iniciarCanal()');
    expect(cargarAntes).toBeGreaterThan(-1);
    expect(canal).toBeGreaterThan(cargarAntes);
  });

  it('no marca como leído al ganar foco mientras el aviso esté pendiente', () => {
    const foco = hook.slice(hook.indexOf('if (estaEnFoco'), hook.indexOf('const marcarLeidosRemotos'));
    expect(foco).toContain('avisoPendiente');
  });

  it('al fallar el envío por el aviso quita el mensaje temporal (no queda «fallido») y relanza para conservar el texto', () => {
    const catchEnvio = hook.slice(hook.indexOf('const guardado = await chatApi.enviarMensaje'));
    expect(catchEnvio).toContain('esAvisoChatPendiente(err)');
    expect(catchEnvio).toMatch(/filter\(\(m\) => m\.id !== tempId\)/);
    expect(catchEnvio).toContain('throw err');
  });

  it('el botón de enviar queda deshabilitado mientras el aviso esté pendiente', () => {
    expect(pantalla).toContain('deshabilitado={avisoPendiente}');
  });

  it('la recarga posterior a abrir el canal es silenciosa y el botón «Reintentar» no la activa', () => {
    expect(hook).toContain('void cargar({ silencioso: true })');
    expect(hook).toContain('opciones?.silencioso !== true');
  });

  it('la pantalla muestra el modal solo con aviso pendiente y «salir» es volver al servicio', () => {
    expect(pantalla).toContain('{avisoPendiente');
    expect(pantalla).toContain('<AvisoChatModal');
    expect(pantalla).toContain('onSalir={volver}');
    expect(pantalla).toContain('onAceptado={alAceptarAviso}');
  });
});
