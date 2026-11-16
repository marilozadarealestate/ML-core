-- Plantillas de mensajes (WhatsApp / email) editables desde el CRM.
-- Vacío = el CRM usa las plantillas de partida (src/core/templates.ts).
alter table automation_settings add column message_templates jsonb not null default '[]';
