import type { FC } from 'react';
import type { HistorialChatAdminRespuesta } from '../../api/tipos';
import { MessageSquare, CheckCheck } from 'lucide-react';

export const ChatDisputa: FC<{ chat: HistorialChatAdminRespuesta }> = ({ chat }) => {
  if (!chat.mensajes || chat.mensajes.length === 0) {
    return (
      <div style={{ textAlign: 'center', padding: '36px', color: 'var(--text-sub)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '8px' }}>
        <MessageSquare size={28} />
        <p>No se intercambiaron mensajes de chat en este servicio.</p>
      </div>
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', paddingBottom: '12px', marginBottom: '16px', borderBottom: '1px solid var(--border-color)', fontSize: '13px' }}>
        <div>
          <span style={{ color: 'var(--text-sub)' }}>Cliente: </span>
          <strong style={{ color: 'var(--text-main)' }}>{chat.cliente.nombre}</strong>
        </div>
        <div>
          <span style={{ color: 'var(--text-sub)' }}>Conductor: </span>
          <strong style={{ color: 'var(--text-main)' }}>{chat.conductor?.nombre || 'No asignado'}</strong>
        </div>
      </div>

      <div className="chat-container">
        {chat.mensajes.map((m) => {
          const esCliente = m.remitenteRol === 'cliente';
          return (
            <div key={m.id} className={`chat-bubble ${esCliente ? 'cliente' : 'conductor'}`}>
              <div style={{ fontWeight: 600, fontSize: '12px', marginBottom: '2px', opacity: 0.9 }}>
                {m.remitenteNombre || (esCliente ? 'Cliente' : 'Conductor')}
              </div>
              <div>{m.contenido}</div>
              <div className="chat-meta">
                <span>{new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                {m.leidoAt && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                    <CheckCheck size={12} />
                    <span>Leído</span>
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
