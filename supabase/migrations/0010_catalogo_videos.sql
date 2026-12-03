-- La web también muestra los vídeos de cada inmueble (no restringidos), con su portada (poster).
-- Se añade la columna «videos» al final de public_catalogue; el resto queda igual que en producción.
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
    and p.status in ('Disponible', 'Reservada');

grant select on public_catalogue to anon;
