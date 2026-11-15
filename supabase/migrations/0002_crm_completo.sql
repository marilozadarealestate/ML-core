-- ML CORE · ampliación del esquema: leads, alquiler por habitaciones, documentos, pipeline,
-- contratos, rentas, facturas, metas de agentes y automatizaciones.
-- Refleja src/core/types.ts. Aplicar después de 0001_ml_core.sql.

-- ---------- Agentes: zonas, comisión y metas ----------
alter table profiles
  add column phone text,
  add column zones text[] not null default '{}',
  add column commission_pct numeric(5, 2) not null default 0;

create table agent_goals (
  user_id uuid not null references profiles (id) on delete cascade,
  month text not null check (month ~ '^\d{4}-\d{2}$'),
  fees numeric(12, 2) not null default 0,
  deals smallint not null default 0,
  primary key (user_id, month)
);

-- ---------- Propiedades: modalidad, unidades (habitaciones / plantas) y documentos ----------
alter table properties
  add column rental_mode text not null default 'Completo' check (rental_mode in ('Completo', 'Por habitaciones', 'Por plantas')),
  add column publish_on_web boolean not null default true;

create table property_units (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  kind text not null default 'Habitación' check (kind in ('Habitación', 'Piso')),
  name text not null,
  area numeric(8, 2),
  price numeric(12, 2),
  status text not null default 'Disponible' check (status in ('Disponible', 'Reservada', 'Alquilada', 'No disponible')),
  private_bathroom boolean not null default false,
  furnished boolean not null default false,
  notes text
);

-- Documentos de inmuebles, clientes y contratos (bucket privado "documents").
create table documents (
  id uuid primary key default gen_random_uuid(),
  owner_kind text not null check (owner_kind in ('property', 'contact', 'contract')),
  owner_id uuid not null,
  kind text not null,              -- Escritura, Nota simple, Certificado energético…
  name text not null,
  storage_path text not null,
  size bigint,
  expires_at date,
  uploaded_by uuid references profiles (id),
  uploaded_at timestamptz not null default now()
);
create index documents_owner on documents (owner_kind, owner_id);
create index documents_expiry on documents (expires_at) where expires_at is not null;

-- ---------- Leads: teléfono normalizado (clave de importación) y cualificación ----------
alter table contacts
  add column phone_key text,
  add column qualification jsonb not null default '{}',  -- interés, ocupantes, ingresos, mascotas, aval, clasificación…
  add column import_batch text;
create unique index contacts_phone_key on contacts (phone_key) where phone_key is not null and phone_key <> '';

create table contact_notes (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references contacts (id) on delete cascade,
  text text not null,
  author uuid references profiles (id),
  created_at timestamptz not null default now()
);

-- ---------- Pipeline ----------
alter table deals drop constraint if exists deals_stage_check;
alter table deals
  add constraint deals_stage_check check (stage in ('Contacto inicial', 'Visita agendada', 'Visita realizada', 'Negociación', 'Cierre')),
  alter column stage set default 'Contacto inicial',
  add column unit_id uuid references property_units (id),
  add column operation text,
  add column result text not null default 'Abierta' check (result in ('Abierta', 'Ganada', 'Perdida')),
  add column lost_reason text,
  add column amount numeric(12, 2),
  add column probability smallint not null default 10 check (probability between 0 and 100),
  add column expected_close_date date,
  add column agent_paid_at timestamptz;

create table deal_history (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references deals (id) on delete cascade,
  action text not null,
  detail text,
  by_user uuid references profiles (id),
  at timestamptz not null default now()
);

-- ---------- Agenda: recordatorios de visita ----------
alter table tasks
  add column reminder_hours smallint,
  add column reminder_channel text check (reminder_channel in ('WhatsApp', 'Email', 'SMS')),
  add column reminder_sent_at timestamptz;

-- ---------- Contratos ----------
create table contracts (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null,        -- CT-AAAA-NNNN
  type text not null,
  status text not null default 'Borrador' check (status in ('Borrador', 'Pendiente de firma', 'Firmado', 'Finalizado', 'Rescindido')),
  property_id uuid not null references properties (id),
  unit_id uuid references property_units (id),
  contact_id uuid references contacts (id),
  deal_id uuid references deals (id),
  owner_name text not null,
  counterpart_name text not null,
  counterpart_id text,                   -- DNI/NIE: dato personal, acceso restringido
  start_date date not null,
  end_date date,
  amount numeric(12, 2),
  deposit numeric(12, 2),
  payment_day smallint,
  auto_renew boolean not null default false,
  notice_days smallint,
  clauses text,
  created_at timestamptz not null default now()
);
create index contracts_end on contracts (end_date) where status = 'Firmado';

create table contract_signatures (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references contracts (id) on delete cascade,
  party text not null,
  name text not null,
  signed_at timestamptz,
  provider_ref text                      -- id de la firma electrónica (Signaturit, DocuSign…)
);

-- ---------- Finanzas ----------
create table rent_payments (
  id uuid primary key default gen_random_uuid(),
  contract_id uuid not null references contracts (id) on delete cascade,
  period text not null check (period ~ '^\d{4}-\d{2}$'),
  amount numeric(12, 2) not null,
  due_date date not null,
  paid_at timestamptz,
  paid_amount numeric(12, 2),
  method text,
  unique (contract_id, period)
);
create index rent_payments_unpaid on rent_payments (due_date) where paid_at is null;

create table invoices (
  id uuid primary key default gen_random_uuid(),
  number text unique not null,           -- MLRE-AAAA-NNNN (correlativa)
  date date not null default current_date,
  customer_name text not null,
  customer_tax_id text,
  contact_id uuid references contacts (id),
  deal_id uuid references deals (id),
  contract_id uuid references contracts (id),
  concept text not null,
  base numeric(12, 2) not null,
  vat_pct numeric(5, 2) not null default 21,
  status text not null default 'Emitida' check (status in ('Emitida', 'Cobrada', 'Anulada')),
  paid_at date
);

-- ---------- Automatizaciones ----------
create table automation_settings (
  id boolean primary key default true check (id),   -- una sola fila
  cold_lead_days smallint not null default 7,
  contract_notice_days smallint not null default 60,
  visit_reminder_hours smallint not null default 24,
  rent_grace_days smallint not null default 5,
  auto_assign_leads boolean not null default true,
  document_expiry_days smallint not null default 60
);
insert into automation_settings default values;

create table dismissed_alerts (
  alert_id text primary key,
  dismissed_by uuid references profiles (id),
  at timestamptz not null default now()
);

-- ---------- Seguridad (RLS) ----------
alter table agent_goals enable row level security;
alter table property_units enable row level security;
alter table documents enable row level security;
alter table contact_notes enable row level security;
alter table deal_history enable row level security;
alter table contracts enable row level security;
alter table contract_signatures enable row level security;
alter table rent_payments enable row level security;
alter table invoices enable row level security;
alter table automation_settings enable row level security;
alter table dismissed_alerts enable row level security;

create policy "metas: propias o dirección" on agent_goals for select using (user_id = auth.uid() or has_perm('confidential'));
create policy "metas: dirección edita" on agent_goals for all using (has_perm('confidential'));
create policy "unidades: equipo ve" on property_units for select using (is_member());
create policy "unidades: editar" on property_units for all using (has_perm('edit'));
create policy "documentos: equipo ve" on documents for select using (is_member());
create policy "documentos: editar" on documents for all using (has_perm('edit'));
create policy "notas: equipo ve" on contact_notes for select using (is_member());
create policy "notas: crear" on contact_notes for insert with check (has_perm('manageContacts') or has_perm('edit'));
create policy "historial: equipo ve" on deal_history for select using (is_member());
create policy "contratos: equipo ve" on contracts for select using (is_member());
create policy "contratos: editar" on contracts for all using (has_perm('edit'));
create policy "firmas: equipo ve" on contract_signatures for select using (is_member());
create policy "firmas: editar" on contract_signatures for all using (has_perm('edit'));
create policy "rentas: confidencial" on rent_payments for all using (has_perm('confidential'));
create policy "facturas: confidencial" on invoices for all using (has_perm('confidential'));
create policy "ajustes: equipo ve" on automation_settings for select using (is_member());
create policy "ajustes: dirección" on automation_settings for update using (has_perm('confidential') or has_perm('manageUsers'));
create policy "alertas: equipo" on dismissed_alerts for all using (is_member());

-- ---------- Web pública: una ficha por habitación libre ----------
create or replace view public_catalogue_units with (security_invoker = false) as
  select p.id as property_id, u.id as unit_id, p.slug, p.reference, u.name || ' · ' || p.title as title, p.description,
         p.zone, p.municipality, p.operation, 'Habitación'::text as typology, u.price, u.area, p.features
  from properties p join property_units u on u.property_id = p.id
  where p.approved_for_marketing and p.publish_on_web and p.archived_at is null
    and p.rental_mode <> 'Completo' and u.status = 'Disponible';
grant select on public_catalogue_units to anon;
