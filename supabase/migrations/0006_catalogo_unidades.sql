-- El catálogo público por habitaciones solo debe mostrar inmuebles disponibles o reservados.
create or replace view public_catalogue_units with (security_invoker = false) as
  select p.id as property_id, u.id as unit_id, p.slug, p.reference, u.name || ' · ' || p.title as title, p.description,
         p.zone, p.municipality, p.operation, 'Habitación'::text as typology, u.price, u.area, p.features
  from properties p join property_units u on u.property_id = p.id
  where p.approved_for_marketing and p.publish_on_web and p.archived_at is null
    and p.status in ('Disponible', 'Reservada')
    and p.rental_mode <> 'Completo' and u.status = 'Disponible';
