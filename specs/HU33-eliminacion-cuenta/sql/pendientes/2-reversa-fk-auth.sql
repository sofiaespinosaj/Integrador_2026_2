-- HU33 · Reversa de la migración 2. Vuelve a crear las FK NOT VALID (no revisa filas ya anonimizadas, que tienen UUID
-- huérfano). Los nombres y reglas son los reales (T01): CASCADE en clientes y conductores; NO ACTION en las otras cinco.
-- Si el notice de la migración 2 mostró otros nombres, ajustar. NO está en supabase/migrations/.
begin;
alter table public.clientes           add constraint clientes_user_id_fkey           foreign key (user_id)       references auth.users(id) on delete cascade not valid;
alter table public.conductores        add constraint conductores_user_id_fkey        foreign key (user_id)       references auth.users(id) on delete cascade not valid;
alter table public.servicios          add constraint servicios_cancelado_por_fkey    foreign key (cancelado_por) references auth.users(id) not valid;
alter table public.historial_estados  add constraint historial_estados_cambiado_por_fkey foreign key (cambiado_por) references auth.users(id) not valid;
alter table public.mensajes           add constraint mensajes_remitente_id_fkey      foreign key (remitente_id)  references auth.users(id) not valid;
alter table public.pqrs               add constraint pqrs_usuario_id_fkey            foreign key (usuario_id)    references auth.users(id) not valid;
alter table public.evidencias_lavado  add constraint evidencias_lavado_subido_por_fkey foreign key (subido_por)   references auth.users(id) not valid;
commit;
