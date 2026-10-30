import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const leer = (relativa: string): string =>
  readFileSync(fileURLToPath(new URL(relativa, import.meta.url).href), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('SelectorMetodoPago (criterios HU21)', () => {
  const componente = leer('./SelectorMetodoPago.tsx');
  const codigo = sinComentarios(componente);

  it('habilita la opción de Pago Virtual / Pasarela Digital con distintivo Recomendado', () => {
    expect(codigo).toContain('Pago Virtual / Pasarela Digital');
    expect(codigo).toContain('Recomendado');
    expect(codigo).toContain('styles.tarjetaSeleccionada');
  });

  it('ofrece exclusivamente los métodos PSE y Bre-B para Megapagos', () => {
    expect(codigo).toContain("onCambioSubMetodo('pse')");
    expect(codigo).toContain("onCambioSubMetodo('breb')");
    expect(codigo).toContain('PSE');
    expect(codigo).toContain('Bre-B');
    // No debe contener otros métodos no soportados
    expect(codigo).not.toMatch(/bancolombia_qr|nequi_push|tarjeta_credito/);
  });

  it('la opción de Efectivo está deshabilitada y muestra el distintivo «Próximamente»', () => {
    expect(codigo).toContain('Pago en Efectivo');
    expect(codigo).toContain('Próximamente');
    expect(codigo).toContain('styles.tarjetaDeshabilitada');
    expect(codigo).toContain('styles.chipProximamente');
  });

  it('incluye el mensaje de seguridad de pagos anticipados para el efectivo bloqueado', () => {
    expect(codigo).toContain('Por seguridad de clientes y conductores, actualmente solo admitimos pagos digitales anticipados');
  });

  it('dispone de un modal buscador de bancos para el flujo PSE', () => {
    expect(codigo).toContain('Elige tu entidad bancaria');
    expect(codigo).toContain('Buscar banco...');
    expect(codigo).toContain('accessibilityRole="combobox"');
  });

  it('cuenta con roles y etiquetas de accesibilidad apropiadas', () => {
    expect(codigo).toContain('accessibilityRole="radio"');
    expect(codigo).toContain('accessibilityLabel="Pagar con PSE"');
    expect(codigo).toContain('accessibilityLabel="Pagar con Bre-B"');
    expect(codigo).toContain('accessibilityLabel="Selector de banco para PSE"');
  });

  it('renderiza los campos de facturación obligatorios para la pasarela PSE', () => {
    expect(codigo).toContain('Datos del pagador (Facturación PSE)');
    expect(codigo).toContain('Tipo de persona *');
    expect(codigo).toContain('Persona Natural');
    expect(codigo).toContain('Persona Jurídica');
    expect(codigo).toContain('Tipo de documento *');
    expect(codigo).toContain('Número de documento *');
    expect(codigo).toContain('Nombre y apellidos del titular *');
    expect(codigo).toContain('Correo electrónico *');
    expect(codigo).toContain('Teléfono celular *');
    expect(codigo).toContain('Dirección de facturación *');
  });

  it('el cambio de tipo de persona es UN solo cambio de estado (persona y documento juntos)', () => {
    expect(codigo).toContain("onCambioDatosPagadorPse(cambiarTipoPersona(datosPse, 'company'))");
    expect(codigo).toContain("onCambioDatosPagadorPse(cambiarTipoPersona(datosPse, 'person'))");
    expect(codigo).not.toContain("actualizarCampo('personType'");
  });

  it('si los bancos no cargan, lo dice y ofrece reintentar', () => {
    expect(codigo).toContain('No pudimos cargar los bancos. Toca para reintentar.');
  });
});

describe('Regreso desde la pasarela (HU21)', () => {
  it('la sesión del navegador espera exactamente el deep link del backend, con el esquema de app.json', () => {
    // Sin quitar comentarios: el filtro de «//» también cortaría «lavacarti://».
    const pasarela = leer('../infrastructure/pasarela.ts');
    const backend = leer('../../../../../backend/src/pagos/presentation/pagos.controller.ts');
    const { expo } = JSON.parse(leer('../../../../app.json')) as { expo: { scheme: string } };

    expect(pasarela).toContain(`URL_PAGO_COMPLETADO = '${expo.scheme}://pago-completado'`);
    expect(backend).toContain(`DEEP_LINK_PAGO = '${expo.scheme}://pago-completado'`);
    expect(pasarela).toContain('openAuthSessionAsync(pseURL, URL_PAGO_COMPLETADO)');
    expect(sinComentarios(pasarela)).not.toContain('createURL(');
  });
});

describe('Pantallas de pago (HU21)', () => {
  const pantallas = ['../../../app/solicitar/resumen.tsx', './ModalReintentarPago.tsx'].map((r) => sinComentarios(leer(r)));

  it('no envían URL de retorno ni datos inventados: la URL la fija el backend y los datos salen del formulario o del perfil', () => {
    for (const codigo of pantallas) {
      expect(codigo).not.toMatch(/urlRetorno|lavavirtual:|lavacarti\.com|Cliente Lavacarti|Calle 10 # 20-30/);
      expect(codigo).toContain('datosPagadorIniciales(');
      expect(codigo).toContain('abrirPasarelaPSE(');
      expect(codigo).toContain('sondearEstadoPago(');
    }
  });
});

describe('ModalPagoBreb (criterios HU21 Bre-B)', () => {
  const modalBreb = leer('./ModalPagoBreb.tsx');
  const codigoBreb = sinComentarios(modalBreb);

  it('renderiza la imagen QR en base64 y la llave dinámica', () => {
    expect(codigoBreb).toContain('Pago con Bre-B');
    expect(codigoBreb).toContain('base64Qr');
    expect(codigoBreb).toContain('Llave dinámica Bre-B:');
    expect(codigoBreb).toContain('accessibilityLabel="Código QR para pago Bre-B"');
  });

  it('provee botón para copiar la llave y botón de confirmación de pago realizado', () => {
    expect(codigoBreb).toContain('Clipboard.setStringAsync(pago.key)');
    expect(codigoBreb).toContain('Ya realicé la transferencia');
    expect(codigoBreb).toContain('onVerificarPago');
  });

  it('informa sobre la expiración temporal y la verificación', () => {
    expect(codigoBreb).toContain('Esta transacción es válida por');
    expect(codigoBreb).toContain('minutos');
  });
});
