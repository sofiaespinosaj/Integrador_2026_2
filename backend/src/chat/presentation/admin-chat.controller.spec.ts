import { readFileSync } from 'node:fs';

const leer = (relativa: string) => readFileSync(new URL(relativa, import.meta.url), 'utf8');
const sinComentarios = (codigo: string) => codigo.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

describe('AdminChatController y guards de administración', () => {
  const codigo = () => sinComentarios(leer('./admin-chat.controller.ts'));

  it('unifica la seguridad de administración con @AllowWithoutRole y AdministradorGuard', () => {
    expect(codigo()).toContain('@AllowWithoutRole()');
    expect(codigo()).toMatch(/@UseGuards\([^)]*AdministradorGuard/);
  });
});
