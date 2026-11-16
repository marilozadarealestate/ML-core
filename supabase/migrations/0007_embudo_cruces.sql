-- Embudo de cruces (como Inmovilla): seguimiento de cada pareja propiedad ↔ demanda.
-- Etapas: Pendiente de valorar → No enviado → Enviado → Descartado / Interesante → Visita → Oferta.
-- Un cruce sin fila aquí está «Pendiente de valorar». Solo la función «core» (service role) accede.
create table match_tracks (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references properties (id) on delete cascade,
  demand_id uuid not null references demands (id) on delete cascade,
  contact_id uuid references contacts (id) on delete set null,
  stage text not null check (stage in ('Pendiente de valorar', 'No enviado', 'Enviado', 'Descartado', 'Interesante', 'Visita', 'Oferta')),
  note text,
  deal_id uuid references deals (id) on delete set null,
  task_id uuid references tasks (id) on delete set null,
  history jsonb not null default '[]',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (property_id, demand_id)
);
create index match_tracks_stage on match_tracks (stage);
create index match_tracks_contact on match_tracks (contact_id);
alter table match_tracks enable row level security;
