import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('HU39 - Reglas de Código Fuente e Integración UI', () => {
  const baseDir = process.cwd().endsWith('frontend')
    ? process.cwd()
    : path.join(process.cwd(), 'frontend');

  const rutaPerfil = path.join(baseDir, 'src/app/(app)/perfil.tsx');
  const rutaNotificaciones = path.join(baseDir, 'src/app/notificaciones.tsx');
  const rutaLayout = path.join(baseDir, 'src/app/_layout.tsx');

  it('perfil.tsx contiene el Switch vinculado a recibir_recordatorios_lavado', () => {
    const contenido = fs.readFileSync(rutaPerfil, 'utf8');

    expect(contenido).toContain('Switch');
    expect(contenido).toContain('recibirRecordatorios');
    expect(contenido).toContain('actualizarPreferenciaRecordatorios');
    expect(contenido).toContain('Recordatorios de Lavado');
    expect(contenido).toContain('Activar o desactivar recordatorios predictivos de lavado');
  });

  it('notificaciones.tsx maneja recordatorios predictivos con deep linking a /reservar-lavado', () => {
    const contenido = fs.readFileSync(rutaNotificaciones, 'utf8');

    expect(contenido).toContain('useRecordatorios');
    expect(contenido).toContain('/reservar-lavado');
    expect(contenido).toContain('marcarLeidoRecordatorio');
    expect(contenido).toContain('weather-sunny');
  });

  it('_layout.tsx incluye el proveedor global RecordatoriosProvider', () => {
    const contenido = fs.readFileSync(rutaLayout, 'utf8');

    expect(contenido).toContain('RecordatoriosProvider');
  });
});
