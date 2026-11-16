-- ML CORE · ajustes para la API real del CRM (función «core»).
-- Las listas pequeñas que siempre viajan con su ficha (propietarios, fotos, documentos, firmas,
-- metas) pasan a columnas JSON de la propia fila: menos tablas y una API más simple.
-- Siguen siendo tablas: unidades/habitaciones (las referencian oportunidades y contratos),
-- actividad y notas de contactos, comentarios de tareas, historial de oportunidades y mensajes.

-- ---------- Propiedades ----------
drop view if exists public_catalogue;
drop view if exists public_catalogue_units;
drop table if exists property_owners, property_media, documents;

alter table properties
  add column owners jsonb not null default '[]',       -- confidencial: la API solo lo entrega con permiso
  add column media jsonb not null default '[]',        -- [{id, url, type, name, cover, restricted}]
  add column documents jsonb not null default '[]',    -- [{id, kind, name, url, expiresAt, …}]
  add column history jsonb not null default '[]',
  add column map_point jsonb,
  add column feature_facts jsonb,
  add column collaborator_ids text[] not null default '{}',
  add column is_own_confirmed boolean,
  add column external_url text,
  drop column lat,
  drop column lng;

create view public_catalogue with (security_invoker = false) as
  select p.id, p.slug, p.reference, p.title, p.description, p.zone, p.municipality,
         p.details ->> 'province' as province, p.details ->> 'postalCode' as postal_code,
         p.typology, p.operation, p.status, p.price, p.bedrooms, p.bathrooms, p.area, p.features, p.rental_mode,
         case when p.publish_address then p.address end as address,
         case when p.publish_address then p.map_point end as map_point,
         (select coalesce(jsonb_agg(jsonb_build_object('id', m ->> 'id', 'url', m ->> 'url')), '[]'::jsonb)
            from jsonb_array_elements(p.media) m
           where m ->> 'type' like 'image/%' and coalesce((m ->> 'restricted')::boolean, false) = false) as media
  from properties p
  where p.approved_for_marketing and p.publish_on_web and p.archived_at is null and p.status in ('Disponible', 'Reservada');
grant select on public_catalogue to anon;

create view public_catalogue_units with (security_invoker = false) as
  select p.id as property_id, u.id as unit_id, p.slug, p.reference, u.name || ' · ' || p.title as title, p.description,
         p.zone, p.municipality, p.operation, 'Habitación'::text as typology, u.price, u.area, p.features
  from properties p join property_units u on u.property_id = p.id
  where p.approved_for_marketing and p.publish_on_web and p.archived_at is null
    and p.rental_mode <> 'Completo' and u.status = 'Disponible';
grant select on public_catalogue_units to anon;

-- ---------- Contactos, tareas, oportunidades ----------
alter table contacts add column documents jsonb not null default '[]';
alter table contact_activity add column by_name text;
alter table contact_notes add column author_name text;
alter table task_comments add column author_name text;
alter table deal_history add column by_name text;

-- ---------- Contratos ----------
drop table if exists contract_signatures;
alter table contracts
  add column signatures jsonb not null default '[]',
  add column documents jsonb not null default '[]';

-- ---------- Equipo ----------
drop table if exists agent_goals;
alter table profiles add column goals jsonb not null default '[]';

-- ---------- Archivos ----------
-- Fotos: públicas (las muestra la web). Documentos: privados, se sirven con enlaces temporales firmados.
insert into storage.buckets (id, name, public) values ('media', 'media', true), ('documents', 'documents', false)
on conflict (id) do nothing;
