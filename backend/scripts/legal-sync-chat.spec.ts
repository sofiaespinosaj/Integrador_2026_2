import { leerExcluidos, parsearDocumento, planificar, TIPO_POR_ARCHIVO } from './legal-sync.js';

// HU45, T-07: el documento del aviso del chat se sincroniza como tipo «chat».
// El contenido es de ejemplo: la prueba no lee legal/ (el borrador sigue sin aprobar).
const AVISO_CHAT = '# Aviso de privacidad y términos de uso del chat\n\n- **Versión:** 1.0\n- **Vigente desde:** [FECHA]\n\nTexto.\n';

describe('legal:sync y el tipo «chat» (HU45)', () => {
  it('aviso-chat.md corresponde al tipo chat', () => {
    expect(TIPO_POR_ARCHIVO['aviso-chat']).toBe('chat');
    const d = parsearDocumento('aviso-chat.md', AVISO_CHAT);
    expect(d).toMatchObject({ tipo: 'chat', slug: 'aviso-chat', version: '1.0' });
  });

  it('--excluir acepta chat y sigue rechazando tipos que no existen', () => {
    expect(leerExcluidos(['--excluir', 'privacidad,aviso,chat'])).toEqual(new Set(['privacidad', 'aviso', 'chat']));
    expect(() => leerExcluidos(['--excluir', 'inventado'])).toThrow(/tipos válidos/);
  });

  it('un aviso-chat.md nuevo se inserta y se activa; los excluidos no se tocan (Q-08)', () => {
    const chat = parsearDocumento('aviso-chat.md', AVISO_CHAT);
    const privacidad = { tipo: 'privacidad', slug: 'politica-tratamiento-datos', titulo: 'P', version: '2.1', contenido: '# P\n' };
    const aviso = { tipo: 'aviso', slug: 'aviso-privacidad', titulo: 'A', version: '1.3', contenido: '# A\n' };
    const plan = planificar([chat, privacidad, aviso], [], new Set(['privacidad', 'aviso']));
    expect(plan.map((p) => [p.tipo, p.accion])).toEqual([
      ['chat', 'insertar_y_activar'],
      ['privacidad', 'excluido'],
      ['aviso', 'excluido'],
    ]);
  });

  it('cambiar el texto del aviso sin subir la versión falla (obliga a aceptar de nuevo)', () => {
    const chat = parsearDocumento('aviso-chat.md', AVISO_CHAT);
    const publicada = { tipo: 'chat', version: '1.0', activo: true, contenido_md: '# otro texto\n' };
    expect(() => planificar([chat], [publicada], new Set())).toThrow(/sin subir la versión/);
  });
});
