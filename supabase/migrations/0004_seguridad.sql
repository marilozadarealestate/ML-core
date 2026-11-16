-- Endurecimiento tras revisar los avisos de seguridad de Supabase.
-- El disparador no debe poder llamarse como función desde la API.
revoke execute on function conversation_label_to_contact() from public, anon, authenticated;
-- has_perm / is_member las necesitan las políticas RLS de usuarios con sesión, no los anónimos.
revoke execute on function has_perm(text) from public, anon;
revoke execute on function is_member() from public, anon;
grant execute on function has_perm(text) to authenticated;
grant execute on function is_member() to authenticated;
-- deals_public (operaciones sin importes) es solo para el equipo.
revoke all on deals_public from anon;
-- public_catalogue y public_catalogue_units siguen siendo vistas «definer» A PROPÓSITO:
-- son la única ventana pública a la tabla de propiedades y solo exponen columnas no sensibles
-- de inmuebles autorizados. La web las lee con la clave anónima.
