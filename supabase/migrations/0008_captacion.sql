-- Captación: propietarios que aún no han firmado el encargo (prospectos).
-- Al firmar, la función «core» crea el contacto propietario y la propiedad, y los enlaza aquí.
-- Datos personales: solo la función «core» (service role) accede.
create table prospects (
  id uuid primary key default gen_random_uuid(),
  owner_name text not null default '',
  phone text not null default '',
  email text,
  address text not null default '',
  zone text not null default '',
  municipality text not null default '',
  typology text,
  operation text check (operation in ('Alquiler', 'Venta', 'Alquiler temporal')),
  expected_price numeric(12, 2),
  valuation numeric(12, 2),
  source text not null default 'Otro',
  stage text not null default 'Nuevo' check (stage in ('Nuevo', 'Contactado', 'Visita de valoración', 'Propuesta enviada', 'Encargo firmado', 'Descartado')),
  captured_by text,
  assigned_to uuid references profiles (id) on delete set null,
  next_action jsonb,
  notes text not null default '',
  lost_reason text,
  property_id uuid references properties (id) on delete set null,
  contact_id uuid references contacts (id) on delete set null,
  history jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index prospects_stage on prospects (stage);
alter table prospects enable row level security;
