-- OFF MARKET | Cartera privada.
-- Un inmueble es «off market» cuando details.market = 'Off market'. Los datos de la cartera privada
-- (origen, colaborador, autorización del propietario) también viven en details:
--   offMarketSource ('Colaborador' | 'Particular'), collaboratorName, collaboratorContact, collaboratorTerms,
--   authDate, authShare (compartir con clientes), authPhotos (enseñar fotos), authAddress (dar la dirección), authNotes.
-- Regla de oro: un inmueble off market NUNCA sale en la web pública, aunque alguien active «Mostrar en la web».

-- 1) Las vistas públicas lo excluyen siempre.
create or replace view public_catalogue with (security_invoker = false) as
  select p.id, p.slug, p.reference, p.title, p.description, p.zone, p.municipality,
         p.details ->> 'province' as province, p.details ->> 'postalCode' as postal_code,
         p.typology, p.operation, p.status, p.price, p.bedrooms, p.bathrooms, p.area, p.features, p.rental_mode,
         case when p.publish_address then p.address else null end as address,
         case when p.publish_address then p.map_point else null end as map_point,
         (select coalesce(jsonb_agg(jsonb_build_object('id', m.value ->> 'id', 'url', m.value ->> 'url')), '[]'::jsonb)
            from jsonb_array_elements(p.media) m(value)
           where (m.value ->> 'type') like 'image/%' and coalesce((m.value ->> 'restricted')::boolean, false) = false) as media,
         (select coalesce(jsonb_agg(jsonb_build_object('id', m.value ->> 'id', 'url', m.value ->> 'url', 'poster', m.value ->> 'poster', 'name', m.value ->> 'name')), '[]'::jsonb)
            from jsonb_array_elements(p.media) m(value)
           where (m.value ->> 'type') like 'video/%' and coalesce((m.value ->> 'restricted')::boolean, false) = false) as videos
  from properties p
  where p.approved_for_marketing and p.publish_on_web and p.archived_at is null
    and p.status in ('Disponible', 'Reservada')
    and coalesce(p.details ->> 'market', '') <> 'Off market';

create or replace view public_catalogue_units with (security_invoker = false) as
  select p.id as property_id, u.id as unit_id, p.slug, p.reference, u.name || ' · ' || p.title as title, p.description,
         p.zone, p.municipality, p.operation, 'Habitación'::text as typology, u.price, u.area, p.features
  from properties p join property_units u on u.property_id = p.id
  where p.approved_for_marketing and p.publish_on_web and p.archived_at is null
    and p.status in ('Disponible', 'Reservada')
    and p.rental_mode <> 'Completo' and u.status = 'Disponible'
    and coalesce(p.details ->> 'market', '') <> 'Off market';

grant select on public_catalogue to anon;
grant select on public_catalogue_units to anon;

-- 2) Doble seguro: al guardar un inmueble off market se desactiva «Mostrar en la web».
create or replace function properties_off_market_guard() returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(new.details ->> 'market', '') = 'Off market' then
    new.publish_on_web := false;
  end if;
  return new;
end $$;

drop trigger if exists properties_off_market_guard on properties;
create trigger properties_off_market_guard before insert or update on properties
  for each row execute function properties_off_market_guard();

-- 3) Enlaces privados: uno por cliente, con caducidad, anulables y con registro de visitas.
-- Solo la función «privado» (service role) accede; el token no se puede adivinar (32 bytes aleatorios).
create table share_links (
  id uuid primary key default gen_random_uuid(),
  token text not null unique,
  property_id uuid not null references properties (id) on delete cascade,
  contact_id uuid references contacts (id) on delete set null,
  demand_id uuid references demands (id) on delete set null,
  note text,
  created_by uuid references profiles (id) on delete set null,
  created_by_name text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  views integer not null default 0,
  first_viewed_at timestamptz,
  last_viewed_at timestamptz
);
create index share_links_property on share_links (property_id);
create index share_links_contact on share_links (contact_id);
alter table share_links enable row level security;
