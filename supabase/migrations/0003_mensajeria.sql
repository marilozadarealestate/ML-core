-- ML CORE · mensajería unificada: WhatsApp (Cloud API oficial), Instagram y formularios web.
-- TODO NACE DESACTIVADO: canales inactivos y bot apagado. Se enciende desde el CRM
-- (Conversaciones → Ajustes) cuando estén las credenciales de Meta.

-- ---------- Canales ----------
create table channels (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('whatsapp', 'instagram', 'web')),
  name text not null,
  external_id text,            -- phone_number_id (WhatsApp) / id de la cuenta de Instagram
  display text,                -- número o @usuario visible
  active boolean not null default false,
  created_at timestamptz not null default now(),
  unique (kind, external_id)
);
insert into channels (kind, name, display) values
  ('whatsapp', 'WhatsApp Mari Lozada Real Estate', '+34 641 21 21 54'),
  ('instagram', 'Instagram', null),
  ('web', 'Formularios de marilozada.com', 'marilozada.com');

-- ---------- Ajustes del bot (una sola fila) ----------
create table bot_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,              -- interruptor general del bot
  auto_create_leads boolean not null default false,    -- crear lead con el primer mensaje
  save_labels text[] not null default '{Cliente,Lead cualificado}',  -- etiquetas que guardan el chat como cliente
  welcome_text text not null default 'Gracias por escribirnos, te estás comunicando con Mari Lozada Real Estate. Trabajamos con el objetivo de responder en un máximo de 10 minutos, aunque en momentos puntuales puede ser algo más. ¡Estamos manos a la obra para atenderte lo antes posible!',
  handoff_text text not null default 'Te paso con una persona del equipo para que te atienda personalmente. En breve te escribimos por aquí.',
  out_of_hours_text text not null default 'Ahora mismo estamos fuera de horario, pero he guardado tu consulta y el equipo te responderá en cuanto abramos.',
  hours jsonb not null default '{"days":[1,2,3,4,5],"from":"09:30","to":"19:00"}',
  visit_minutes smallint not null default 45,
  max_rent_share numeric(4, 2) not null default 0.40,  -- la renta no debe superar este % de los ingresos
  ai_enabled boolean not null default false,           -- usar IA para entender respuestas libres
  updated_at timestamptz not null default now()
);
insert into bot_settings default values;

-- ---------- Conversaciones y mensajes ----------
create table conversations (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('whatsapp', 'instagram', 'web')),
  external_user_id text not null,     -- teléfono (WhatsApp), id de usuario (Instagram) o email/teléfono (web)
  display_name text,
  contact_id uuid references contacts (id) on delete set null,
  property_id uuid references properties (id) on delete set null,
  status text not null default 'Abierta' check (status in ('Abierta', 'Pendiente', 'Cerrada')),
  mode text not null default 'bot' check (mode in ('bot', 'humano')),
  assigned_to uuid references profiles (id),
  labels text[] not null default '{}',
  bot_state jsonb not null default '{}',
  unread integer not null default 0,
  last_preview text,
  last_message_at timestamptz,
  last_inbound_at timestamptz,        -- ventana de 24 h de WhatsApp para responder con texto libre
  created_at timestamptz not null default now(),
  unique (channel, external_user_id)
);
create index conversations_recent on conversations (last_message_at desc);
create index conversations_contact on conversations (contact_id);

create table messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations (id) on delete cascade,
  direction text not null check (direction in ('in', 'out')),
  author text not null check (author in ('contacto', 'bot', 'agente', 'sistema')),
  user_id uuid references profiles (id),
  kind text not null default 'text',
  body text not null default '',
  media jsonb,
  external_id text unique,            -- id del mensaje en Meta (evita duplicados)
  status text not null default 'sent' check (status in ('queued', 'sent', 'delivered', 'read', 'failed', 'received')),
  error text,
  created_at timestamptz not null default now()
);
create index messages_thread on messages (conversation_id, created_at);

-- Plantillas aprobadas por Meta (obligatorias para escribir fuera de la ventana de 24 h).
create table message_templates (
  name text primary key,
  language text not null default 'es',
  category text not null default 'UTILITY',
  body text not null,
  approved boolean not null default false
);
insert into message_templates (name, body) values
  ('recordatorio_visita', 'Hola {{1}}, te recordamos tu visita a {{2}} el {{3}}. Si necesitas cambiarla, respóndenos por aquí. Mari Lozada Real Estate'),
  ('seguimiento_lead', 'Hola {{1}}, soy del equipo de Mari Lozada Real Estate. ¿Sigues buscando vivienda? Tenemos novedades que pueden encajarte.'),
  ('renovacion_contrato', 'Hola {{1}}, tu contrato de {{2}} finaliza el {{3}}. ¿Quieres renovarlo? Te ayudamos con lo que necesites.');

create table web_form_submissions (
  id uuid primary key default gen_random_uuid(),
  form text not null default 'contacto',
  payload jsonb not null,
  source_url text,
  contact_id uuid references contacts (id) on delete set null,
  conversation_id uuid references conversations (id) on delete set null,
  created_at timestamptz not null default now()
);

-- Registro de lo que envía Meta (depuración e idempotencia).
create table webhook_events (
  id bigint generated always as identity primary key,
  source text not null,
  payload jsonb not null,
  signature_ok boolean,
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz
);

-- ---------- Etiqueta → cliente ----------
-- Al poner en un chat una de las etiquetas de bot_settings.save_labels, el contacto se crea
-- en el CRM (o se enlaza si el teléfono ya existe) con lo que el bot haya recogido.
create or replace function conversation_label_to_contact() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cfg bot_settings;
  key text;
  cid uuid;
begin
  if new.contact_id is not null then return new; end if;
  select * into cfg from bot_settings limit 1;
  if not (new.labels && cfg.save_labels) then return new; end if;

  key := case when new.channel = 'whatsapp' then regexp_replace(new.external_user_id, '\D', '', 'g') end;
  if key is not null and key <> '' then
    select id into cid from contacts where phone_key = key;
  end if;
  if cid is null then
    insert into contacts (name, phone, phone_key, email, source, status, qualification)
    values (
      coalesce(nullif(new.display_name, ''), 'Lead ' || new.external_user_id),
      case when new.channel = 'whatsapp' then '+' || key else '' end,
      key,
      case when new.channel = 'web' and new.external_user_id like '%@%' then new.external_user_id else '' end,
      case new.channel when 'whatsapp' then 'WhatsApp' when 'instagram' then 'Instagram' else 'Página web' end,
      'Activo',
      coalesce(new.bot_state -> 'data', '{}'::jsonb)
    )
    returning id into cid;
    insert into contact_activity (contact_id, action, detail)
    values (cid, 'Guardado desde el chat', 'Etiquetas: ' || array_to_string(new.labels, ', '));
  end if;
  new.contact_id := cid;
  return new;
end $$;

create trigger conversations_label_to_contact
  before insert or update of labels on conversations
  for each row execute function conversation_label_to_contact();

-- ---------- Seguridad (RLS) ----------
alter table channels enable row level security;
alter table bot_settings enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table message_templates enable row level security;
alter table web_form_submissions enable row level security;
alter table webhook_events enable row level security;

create policy "canales: equipo ve" on channels for select using (is_member());
create policy "canales: admin" on channels for all using (has_perm('manageUsers'));
create policy "bot: equipo ve" on bot_settings for select using (is_member());
create policy "bot: dirección ajusta" on bot_settings for update using (has_perm('manageUsers') or has_perm('confidential'));
create policy "chats: equipo ve" on conversations for select using (is_member());
create policy "chats: atender" on conversations for update using (has_perm('manageContacts') or has_perm('edit'));
create policy "mensajes: equipo ve" on messages for select using (is_member());
create policy "plantillas: equipo ve" on message_templates for select using (is_member());
create policy "plantillas: admin" on message_templates for all using (has_perm('manageUsers'));
create policy "formularios: equipo ve" on web_form_submissions for select using (is_member());
create policy "webhooks: admin" on webhook_events for select using (has_perm('manageUsers'));
-- Los mensajes y eventos los escriben las funciones del servidor (service role), no el navegador.

-- Tiempo real para la bandeja del CRM.
alter publication supabase_realtime add table conversations, messages;
