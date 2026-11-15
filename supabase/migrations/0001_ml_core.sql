-- ML CORE · esquema inicial para Supabase (Postgres 15+).
-- Refleja el modelo de src/core/types.ts. Pensado para compartir la tabla de propiedades
-- con la web pública (vista public_catalogue), tal como se propuso en el informe.
-- Fase 2: aplicar con `supabase db push` y sustituir el servidor simulado (src/demo/server.ts).

create extension if not exists "pgcrypto";

-- ---------- Equipo y permisos ----------
create type role as enum ('admin', 'manager', 'agent', 'assistant', 'atc');

create table profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  username text unique not null,
  email text unique not null,
  role role not null default 'agent',
  permissions text[] not null default '{}',
  access_profile text not null default 'full',
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create or replace function has_perm(p text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active and p = any (permissions));
$$;

create or replace function is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and active);
$$;

-- ---------- Propiedades ----------
create table properties (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,
  slug text unique,
  title text not null,
  description text not null default '',
  address text not null default '',
  zone text not null default '',
  municipality text not null default '',
  province text,
  postal_code text,
  typology text,
  operation text check (operation in ('Alquiler', 'Venta', 'Alquiler temporal')),
  status text check (status in ('Disponible', 'Reservada', 'Alquilada', 'Vendida', 'Retirada')),
  price numeric(12, 2),
  price_status text,
  bedrooms smallint,
  bathrooms smallint,
  area numeric(8, 2),
  availability text not null default '',
  availability_status text not null default 'Pendiente de confirmar',
  availability_confirmed_at timestamptz,
  availability_policy_days smallint default 15,
  approved_for_marketing boolean not null default false,  -- autoriza mostrarla en la web pública
  publish_address boolean not null default false,         -- dirección exacta solo con permiso del propietario
  details jsonb not null default '{}',                    -- campos de la ficha completa (ver PROPERTY_FIELDS)
  field_status jsonb not null default '{}',
  features text[] not null default '{}',
  lat double precision,
  lng double precision,
  agent_id uuid references profiles (id),
  portfolio text,
  source text not null default 'manual',
  notes text not null default '',
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index properties_search on properties using gin (to_tsvector('spanish', title || ' ' || zone || ' ' || municipality));
create index properties_status on properties (status, operation) where archived_at is null;

create table property_media (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  storage_path text not null,           -- bucket privado "property-media"
  kind text not null default 'image',
  name text,
  position smallint not null default 0,
  is_cover boolean not null default false,
  restricted boolean not null default false,
  created_at timestamptz not null default now()
);

create table property_owners (   -- datos confidenciales
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  name text not null,
  phone text,
  email text,
  share numeric(5, 2),
  notes text
);

-- ---------- Clientes y demandas ----------
create table contacts (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text not null default '',
  email text not null default '',
  language text,
  nationality text,
  source text not null default '',
  status text not null default 'Nuevo',
  kind text not null default 'Inquilino',
  assigned_to uuid references profiles (id),
  consent boolean not null default false,
  consent_at timestamptz,
  tags text[] not null default '{}',
  last_followup_at timestamptz,
  next_action_title text,
  next_action_date date,
  created_at timestamptz not null default now()
);

create table contact_activity (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts (id) on delete cascade,
  action text not null,
  detail text,
  by_user uuid references profiles (id),
  at timestamptz not null default now()
);

create table demands (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts (id) on delete cascade,
  operation text not null,
  budget numeric(12, 2),
  zones text[] not null default '{}',
  any_zone boolean not null default false,
  required_types text[] not null default '{}',
  any_type boolean not null default false,
  min_bedrooms smallint not null default 0,
  min_area numeric(8, 2) not null default 0,
  required_features text[] not null default '{}',
  preferred_features text[] not null default '{}',
  move_in_date date,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now()
);

-- ---------- Agenda y operaciones ----------
create table deals (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  property_id uuid not null references properties (id),
  contact_id uuid references contacts (id),
  stage text not null default 'Contacto' check (stage in ('Contacto', 'Visita', 'Oferta', 'Reserva', 'Contrato', 'Cerrada')),
  cancelled boolean not null default false,
  agent_id uuid references profiles (id),
  expected_fee numeric(12, 2),      -- confidencial
  collected_fee numeric(12, 2),
  invoice_expected numeric(12, 2),
  invoice_collected numeric(12, 2),
  close_date date,
  notes text,
  created_at timestamptz not null default now()
);

create table tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  date text not null,               -- 'YYYY-MM-DD' (día) o ISO con hora, como en el original
  type text not null default 'Seguimiento',
  priority text not null default 'Normal',
  status text not null default 'Pendiente',
  done boolean not null default false,
  property_id uuid references properties (id) on delete set null,
  contact_id uuid references contacts (id) on delete set null,
  deal_id uuid references deals (id) on delete set null,
  assigned_to uuid references profiles (id),
  created_at timestamptz not null default now()
);

create table task_comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references tasks (id) on delete cascade,
  text text not null,
  author uuid references profiles (id),
  created_at timestamptz not null default now()
);

-- Historial unificado (propiedades, operaciones…) para auditoría.
create table audit_log (
  id bigint generated always as identity primary key,
  entity text not null,
  entity_id uuid not null,
  action text not null,
  detail jsonb,
  by_user uuid references profiles (id),
  at timestamptz not null default now()
);

-- ---------- Seguridad (RLS) ----------
alter table profiles enable row level security;
alter table properties enable row level security;
alter table property_media enable row level security;
alter table property_owners enable row level security;
alter table contacts enable row level security;
alter table contact_activity enable row level security;
alter table demands enable row level security;
alter table deals enable row level security;
alter table tasks enable row level security;
alter table task_comments enable row level security;
alter table audit_log enable row level security;

create policy "equipo ve perfiles" on profiles for select using (is_member());
create policy "admin gestiona perfiles" on profiles for all using (has_perm('manageUsers'));

create policy "equipo ve propiedades" on properties for select using (is_member());
create policy "editar propiedades" on properties for all using (has_perm('edit')) with check (has_perm('edit'));
create policy "equipo ve fotos" on property_media for select using (is_member());
create policy "editar fotos" on property_media for all using (has_perm('edit'));
create policy "propietarios confidenciales" on property_owners for all using (has_perm('confidential'));

create policy "equipo ve clientes" on contacts for select using (is_member());
create policy "gestionar clientes" on contacts for all using (has_perm('manageContacts') or has_perm('edit'));
create policy "ver actividad" on contact_activity for select using (is_member());
create policy "registrar actividad" on contact_activity for insert with check (has_perm('manageContacts') or has_perm('edit'));
create policy "equipo ve demandas" on demands for select using (is_member());
create policy "gestionar demandas" on demands for all using (has_perm('manageDemands') or has_perm('edit'));

-- Los importes de deals solo con 'confidential': el resto lee la vista deals_public.
create policy "operaciones confidenciales" on deals for all using (has_perm('confidential'));
create view deals_public with (security_invoker = false) as
  select id, title, property_id, contact_id, stage, cancelled, agent_id, close_date, notes, created_at
  from deals where is_member();

create policy "equipo ve tareas" on tasks for select using (is_member());
create policy "gestionar tareas" on tasks for all using (has_perm('manageTasks') or has_perm('edit'));
create policy "ver comentarios" on task_comments for select using (is_member());
create policy "comentar" on task_comments for insert with check (is_member());
create policy "auditoría solo admin" on audit_log for select using (has_perm('manageUsers'));

-- ---------- Web pública ----------
-- Solo propiedades autorizadas, sin datos internos; dirección exacta solo si publish_address.
create view public_catalogue with (security_invoker = false) as
  select p.id, p.slug, p.reference, p.title, p.description, p.zone, p.municipality, p.province,
         p.typology, p.operation, p.status, p.price, p.bedrooms, p.bathrooms, p.area, p.features,
         case when p.publish_address then p.address end as address,
         case when p.publish_address then p.lat end as lat,
         case when p.publish_address then p.lng end as lng,
         (select array_agg(m.storage_path order by m.is_cover desc, m.position)
            from property_media m where m.property_id = p.id and not m.restricted) as media
  from properties p
  where p.approved_for_marketing and p.archived_at is null and p.status in ('Disponible', 'Reservada');
grant select on public_catalogue to anon;
