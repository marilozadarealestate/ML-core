// Respuesta de un agente desde el CRM (Conversaciones). verify_jwt = true: solo usuarios con sesión.
// POST { conversationId, text } → envía por el canal del chat, lo guarda y pone el chat en modo «humano».
import { createClient } from "npm:@supabase/supabase-js@2";
import { db, json, sendAndStore } from "../_shared/crm.ts";

const cors = {
  "Access-Control-Allow-Origin": Deno.env.get("CRM_ORIGIN") ?? "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405, cors);

  // Quién llama: se valida su sesión y sus permisos en profiles.
  const asUser = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: auth } = await asUser.auth.getUser();
  if (!auth?.user) return json({ error: "La sesión no es válida o ha caducado." }, 401, cors);
  const sb = db();
  const { data: profile } = await sb.from("profiles").select("id, active, permissions").eq("id", auth.user.id).single();
  if (!profile?.active || !["manageContacts", "edit"].some((p) => profile.permissions.includes(p)))
    return json({ error: "No tienes permiso para responder chats." }, 403, cors);

  const { conversationId, text } = await req.json().catch(() => ({}));
  const body = String(text ?? "").trim();
  if (!conversationId || !body) return json({ error: "Falta el chat o el texto." }, 400, cors);
  const { data: conv } = await sb.from("conversations").select("*").eq("id", conversationId).single();
  if (!conv) return json({ error: "Chat no encontrado." }, 404, cors);

  // WhatsApp solo permite texto libre durante 24 h desde el último mensaje del cliente.
  if (conv.channel === "whatsapp" && (!conv.last_inbound_at || Date.now() - Date.parse(conv.last_inbound_at) > 24 * 36e5))
    return json({ error: "Han pasado más de 24 h desde el último mensaje del cliente: WhatsApp solo permite enviar una plantilla aprobada." }, 409, cors);

  const result = await sendAndStore(sb, conv, body, "agente", profile.id);
  await sb.from("conversations").update({ mode: "humano", unread: 0, assigned_to: conv.assigned_to ?? profile.id }).eq("id", conv.id);
  if (conv.contact_id) await sb.from("contacts").update({ last_followup_at: new Date().toISOString() }).eq("id", conv.contact_id);
  return result.ok ? json({ ok: true }, 200, cors) : json({ error: result.error ?? "No se pudo enviar." }, 502, cors);
});
