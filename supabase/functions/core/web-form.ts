// Formularios de marilozada.com → CRM. La web hace un POST con JSON a:
//   https://<proyecto>.supabase.co/functions/v1/core/web-form
// Crea (o enlaza) el lead, abre la conversación del canal «web», guarda el mensaje
// y deja la tarea «Primera respuesta». verify_jwt = false (es un formulario público);
// se protege con lista de orígenes, campo trampa y límites de tamaño.
import { addMessage, db, ensureContact, json, upsertConversation } from "../_shared/crm.ts";

const ORIGINS = (Deno.env.get("WEB_FORM_ORIGINS") ?? "https://www.marilozada.com,https://marilozada.com").split(",").map((s) => s.trim());
const cors = (origin: string | null) => ({
  "Access-Control-Allow-Origin": origin && ORIGINS.includes(origin) ? origin : ORIGINS[0],
  "Access-Control-Allow-Headers": "content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  Vary: "Origin",
});
const clean = (v: unknown, max: number) => String(v ?? "").trim().slice(0, max);

export async function webForm(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(origin) });
  if (req.method !== "POST") return json({ error: "Método no permitido" }, 405, cors(origin));
  if (origin && !ORIGINS.includes(origin)) return json({ error: "Origen no permitido" }, 403, cors(origin));

  const sb = db();
  const { data: channel } = await sb.from("channels").select("active").eq("kind", "web").single();
  if (!channel?.active) return json({ error: "El formulario aún no está conectado." }, 503, cors(origin));

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "JSON no válido" }, 400, cors(origin));
  }
  // Campo trampa: los robots lo rellenan, las personas no lo ven. Se responde OK sin guardar.
  if (clean(body.website, 200)) return json({ ok: true }, 200, cors(origin));

  const name = clean(body.name, 120);
  const email = clean(body.email, 160).toLowerCase();
  const phone = clean(body.phone, 30);
  const message = clean(body.message, 3000);
  const propertyRef = clean(body.propertyRef, 40);
  const form = clean(body.form, 40) || "contacto";
  if (!email && !phone) return json({ error: "Indica un email o un teléfono." }, 400, cors(origin));
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: "Email no válido." }, 400, cors(origin));
  if (body.consent !== true) return json({ error: "Falta aceptar la política de privacidad." }, 400, cors(origin));

  const conv = await upsertConversation(sb, "web", email || phone, name);
  const { data: property } = propertyRef ? await sb.from("properties").select("id, reference, title").eq("reference", propertyRef).maybeSingle() : { data: null };
  const contactId = await ensureContact(sb, conv, property ? { propertyOfInterest: `${property.reference} · ${property.title}` } : {}, { email, phone, name });
  await sb.from("contacts").update({ consent: true, consent_at: new Date().toISOString() }).eq("id", contactId);
  if (property) await sb.from("conversations").update({ property_id: property.id }).eq("id", conv.id);
  await addMessage(sb, conv, { direction: "in", author: "contacto", body: `[Formulario «${form}»${property ? ` · ${property.reference}` : ""}]\n${message || "(sin mensaje)"}` });
  await sb.from("web_form_submissions").insert({ form, payload: { name, email, phone, message, propertyRef }, source_url: clean(body.sourceUrl, 300) || origin, contact_id: contactId, conversation_id: conv.id });

  const { data: c } = await sb.from("contacts").select("assigned_to").eq("id", contactId).single();
  await sb.from("tasks").insert({ title: `Primera respuesta a ${name || email || phone} (web)`, date: new Date().toISOString().slice(0, 10), type: "Llamada", priority: "Alta", contact_id: contactId, property_id: property?.id ?? null, assigned_to: c?.assigned_to ?? null });
  return json({ ok: true }, 200, cors(origin));
}
