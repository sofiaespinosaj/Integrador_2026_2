import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ObtenerHistorialAdminUseCase } from './application/admin-chat.use-case.js';
import { EnviarMensajeUseCase } from './application/enviar-mensaje.use-case.js';
import { ListarMensajesUseCase } from './application/listar-mensajes.use-case.js';
import { ListarNotificacionesNoLeidasUseCase } from './application/listar-notificaciones-no-leidas.use-case.js';
import { MarcarLeidoUseCase } from './application/marcar-leido.use-case.js';
import { ObtenerEstadoChatUseCase } from './application/obtener-estado-chat.use-case.js';
import { ChatRepositorio } from './domain/chat.repositorio.js';
import { ConsultaAvisoChat } from './domain/consulta-aviso-chat.js';
import { AvisoChatAdapter } from './infrastructure/aviso-chat.adapter.js';
import { SupabaseChatRepositorio } from './infrastructure/supabase-chat.repositorio.js';
import { AdminChatController } from './presentation/admin-chat.controller.js';
import { ChatController } from './presentation/chat.controller.js';
import { NotificacionesChatController } from './presentation/notificaciones-chat.controller.js';
import { AdminDashboardModule } from '../admin-dashboard/admin-dashboard.module.js';
import { LegalModule } from '../legal/legal.module.js';

@Module({
  imports: [ConfigModule, AdminDashboardModule, LegalModule],
  controllers: [ChatController, AdminChatController, NotificacionesChatController],
  providers: [
    {
      provide: ChatRepositorio,
      useClass: SupabaseChatRepositorio,
    },
    {
      provide: ConsultaAvisoChat,
      useClass: AvisoChatAdapter,
    },
    ObtenerEstadoChatUseCase,
    ListarMensajesUseCase,
    ListarNotificacionesNoLeidasUseCase,
    EnviarMensajeUseCase,
    MarcarLeidoUseCase,
    ObtenerHistorialAdminUseCase,
  ],
  exports: [
    ChatRepositorio,
    ObtenerEstadoChatUseCase,
    ListarMensajesUseCase,
    ListarNotificacionesNoLeidasUseCase,
    EnviarMensajeUseCase,
    MarcarLeidoUseCase,
    ObtenerHistorialAdminUseCase,
  ],
})
export class ChatModule {}
