// Puente entre los mensajes y el CRM (tablas de Supabase). Lo usan todas las funciones.
// Usa la clave de servicio: solo corre en el servidor, nunca en el navegador.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";
import { runBot, suggestSlots, type BotAction, type BotConfig, type BotData, type BotProperty, type BotState } from "./bot.ts";
import { aiHints } from "./ai.ts";
import { sendInstagramText, sendWhatsAppText, type Inbound, type SendResult } from "./meta.ts";

export const db = (): SupabaseClient =>
  createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });

const phoneKey = (raw: string) => {
  const digits = raw.replace(/\D/g, "");
  return !raw.trim().startsWith("+") && !raw.trim().startsWith("00") && digits.length === 9 ? `34${digits}` : digits.replace(/^00/, "");
};

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

export async function loadSettings(sb: SupabaseClient) {
  const { data } = await sb.from("bot_settings").select("*").single();
  const s = (data ?? {}) as Row;
  const config: Partial<BotConfig> = {
    welcomeText: s.welcome_text,
    handoffText: s.handoff_text,
    outOfHoursText: s.out_of_hours_text,
    hours: s.hours,
    visitMinutes: s.visit_minutes,
    maxRentShare: Number(s.max_rent_share ?? 0.4),
  };
  return { enabled: !!s.enabled, aiEnabled: !!s.ai_enabled, autoCreateLeads: !!s.auto_create_leads, config };
}

/** Propiedades de la cartera en el formato que entiende el bot. */
export async function loadProperties(sb: SupabaseClient): Promise<BotProperty[]> {
  const { data } = await sb
    .from("properties")
    .select("id, reference, title, zone, municipality, address, publish_address, typology, operation, status, price, bedrooms, bathrooms, area, features, description, availability, details, property_units(name, price, status)")
    .is("archived_at", null)
    .in("status", ["Disponible", "Reservada"]);
  return ((data ?? []) as Row[]).map((p) => ({
    id: p.id,
    reference: p.reference,
    title: p.title,
    zone: p.zone,
    municipality: p.municipality,
    address: p.address,
    publishAddress: p.publish_address,
    typology: p.typology ?? undefined,
    operation: p.operation ?? "Alquiler",
    status: p.status,
    price: p.price === null ? null : Number(p.price),
    bedrooms: p.bedrooms,
    bathrooms: p.bathrooms,
    area: p.area === null ? null : Number(p.area),
    features: p.features ?? [],
    description: p.description,
    availability: p.availability || undefined,
    petsAllowed: p.details?.petsAllowed ?? null,
    furnished: p.details?.furnished ?? null,
    lift: p.details?.lift ?? null,
    floor: p.details?.floor ?? undefined,
    requirements: p.details?.requirements ?? undefined,
    units: p.property_units ?? [],
  }));
}

/** Agente para un lead nuevo: el que atiende la zona; si no, el que menos leads abiertos tiene. */
async function pickAgent(sb: SupabaseClient, zone?: string): Promise<string | null> {
  const { data: agents } = await sb.from("profiles").select("id, zones").eq("active", true).eq("role", "agent");
  if (!agents?.length) return null;
  const z = zone?.toLowerCase();
  const byZone = z && agents.find((a: Row) => (a.zones ?? []).some((x: string) => z.includes(x.toLowerCase()) || x.toLowerCase().includes(z)));
  if (byZone) return byZone.id;
  const loads = await Promise.all(
    agents.map(async (a: Row) => {
      const { count } = await sb.from("contacts").select("id", { count: "exact", head: true }).eq("assigned_to", a.id).not("status", "in", "(Cerrado,Archivado)");
      return { id: a.id as string, n: count ?? 0 };
    }),
  );
  return loads.sort((a, b) => a.n - b.n)[0].id;
}

const SOURCE = { whatsapp: "WhatsApp", instagram: "Instagram", web: "Página web" } as const;

/** Crea el contacto del chat (o lo enlaza si el teléfono/email ya existe) y devuelve su id. */
export async function ensureContact(sb: SupabaseClient, conv: Row, data: BotData = {}, extra: { email?: string; phone?: string; name?: string } = {}): Promise<string> {
  if (conv.contact_id) {
    if (Object.keys(data).length) {
      const { data: c } = await sb.from("contacts").select("qualification").eq("id", conv.contact_id).single();
      await sb.from("contacts").update({ qualification: { ...(c?.qualification ?? {}), ...data } }).eq("id", conv.contact_id);
    }
    return conv.contact_id;
  }
  const phone = extra.phone ?? (conv.channel === "whatsapp" ? `+${conv.external_user_id}` : "");
  const key = phone ? phoneKey(phone) : null;
  let id: string | undefined;
  if (key) id = (await sb.from("contacts").select("id").eq("phone_key", key).maybeSingle()).data?.id;
  if (!id && extra.email) id = (await sb.from("contacts").select("id").ilike("email", extra.email).maybeSingle()).data?.id;
  if (!id) {
    const assigned = await pickAgent(sb, data.zone);
    const { data: created, error } = await sb
      .from("contacts")
      .insert({
        name: extra.name || data.name || conv.display_name || `Lead ${conv.external_user_id}`,
        phone,
        phone_key: key,
        email: extra.email ?? "",
        source: SOURCE[conv.channel as keyof typeof SOURCE],
        status: "Nuevo",
        kind: data.interest === "Venta" ? "Comprador" : "Inquilino",
        assigned_to: assigned,
        qualification: data,
      })
      .select("id")
      .single();
    if (error) throw error;
    id = created.id;
    await sb.from("contact_activity").insert({ contact_id: id, action: "Alta automática", by_name: "Sistema", detail: `Entró por ${SOURCE[conv.channel as keyof typeof SOURCE]}` });
  } else if (Object.keys(data).length) {
    const { data: c } = await sb.from("contacts").select("qualification").eq("id", id).single();
    await sb.from("contacts").update({ qualification: { ...(c?.qualification ?? {}), ...data } }).eq("id", id);
  }
  await sb.from("conversations").update({ contact_id: id }).eq("id", conv.id);
  conv.contact_id = id;
  return id!;
}

export async function addMessage(sb: SupabaseClient, conv: Row, m: { direction: "in" | "out"; author: string; body: string; externalId?: string; status?: string; error?: string; userId?: string; kind?: string; at?: string }) {
  const { error } = await sb.from("messages").insert({
    conversation_id: conv.id,
    direction: m.direction,
    author: m.author,
    body: m.body,
    kind: m.kind ?? "text",
    external_id: m.externalId,
    status: m.status ?? (m.direction === "in" ? "received" : "sent"),
    error: m.error,
    user_id: m.userId,
    ...(m.at ? { created_at: m.at } : {}),
  });
  if (error?.code === "23505") return false; // mensaje repetido por Meta: ya estaba guardado
  if (error) throw error;
  const now = new Date().toISOString();
  await sb
    .from("conversations")
    .update({
      last_preview: m.body.slice(0, 140),
      last_message_at: now,
      ...(m.direction === "in" ? { last_inbound_at: m.at ?? now, unread: (conv.unread ?? 0) + 1, status: "Abierta" } : {}),
    })
    .eq("id", conv.id);
  if (m.direction === "in") conv.unread = (conv.unread ?? 0) + 1;
  return true;
}

/** Envía por el canal de la conversación y guarda el mensaje (también si falla, con su error). */
export async function sendAndStore(sb: SupabaseClient, conv: Row, text: string, author: "bot" | "agente", userId?: string): Promise<SendResult> {
  let result: SendResult;
  // Chats del simulador («sim:…»): nunca salen a Meta, solo se guardan.
  if (String(conv.external_user_id).startsWith("sim:")) result = { ok: true };
  else if (conv.channel === "whatsapp") result = await sendWhatsAppText(conv.external_user_id, text);
  else if (conv.channel === "instagram") result = await sendInstagramText(conv.external_user_id, text);
  else result = { ok: true }; // web: el mensaje queda en el CRM; la respuesta sale por email/teléfono
  await addMessage(sb, conv, { direction: "out", author, body: text, externalId: result.externalId, status: result.ok ? "sent" : "failed", error: result.error, userId });
  return result;
}

/** Ejecuta en el CRM lo que el bot ha decidido. */
export async function applyActions(sb: SupabaseClient, conv: Row, actions: BotAction[]) {
  for (const a of actions) {
    if (a.type === "label") {
      conv.labels = [...new Set([...(conv.labels ?? []), a.label])];
      await sb.from("conversations").update({ labels: conv.labels }).eq("id", conv.id);
    } else if (a.type === "save_lead") {
      const id = await ensureContact(sb, conv, a.data);
      await sb.from("contact_activity").insert({ contact_id: id, action: "Bot", detail: a.reason, by_name: "Bot" });
      if (a.propertyId) await sb.from("conversations").update({ property_id: a.propertyId }).eq("id", conv.id);
    } else if (a.type === "schedule_visit") {
      const contactId = await ensureContact(sb, conv);
      const { data: c } = await sb.from("contacts").select("name, assigned_to").eq("id", contactId).single();
      const { data: p } = await sb.from("properties").select("title, operation, price, agent_id").eq("id", a.propertyId).single();
      const agent = p?.agent_id ?? c?.assigned_to ?? null;
      // Oportunidad: se crea si no existe y queda en «Visita agendada».
      const { data: open } = await sb.from("deals").select("id").eq("contact_id", contactId).eq("property_id", a.propertyId).eq("result", "Abierta").maybeSingle();
      let dealId = open?.id;
      if (!dealId) {
        const { data: d } = await sb
          .from("deals")
          .insert({ title: `${p?.operation ?? "Alquiler"} ${p?.title ?? ""} (${c?.name ?? ""})`, property_id: a.propertyId, contact_id: contactId, agent_id: agent, operation: p?.operation, amount: p?.price, stage: "Visita agendada", probability: 25 })
          .select("id")
          .single();
        dealId = d?.id;
      } else await sb.from("deals").update({ stage: "Visita agendada", probability: 25 }).eq("id", dealId);
      if (dealId) await sb.from("deal_history").insert({ deal_id: dealId, action: "Etapa: Visita agendada", detail: "Agendada por el bot", by_name: "Bot" });
      await sb.from("tasks").insert({ title: `Visita ${p?.title ?? ""} con ${c?.name ?? ""}`, date: a.at, type: "Visita", priority: "Alta", property_id: a.propertyId, contact_id: contactId, deal_id: dealId, assigned_to: agent, reminder_hours: 24, reminder_channel: "WhatsApp" });
      await sb.from("contacts").update({ status: "Activo", next_action_title: "Visita", next_action_date: a.at.slice(0, 10) }).eq("id", contactId);
    } else if (a.type === "handoff") {
      const contactId = conv.contact_id ?? (await ensureContact(sb, conv));
      const { data: c } = await sb.from("contacts").select("name, assigned_to").eq("id", contactId).single();
      await sb.from("conversations").update({ mode: "humano", status: "Pendiente", assigned_to: c?.assigned_to ?? null }).eq("id", conv.id);
      conv.mode = "humano";
      await addMessage(sb, conv, { direction: "out", author: "sistema", body: `Traspaso a una persona: ${a.reason}` });
      await sb.from("tasks").insert({ title: `Responder a ${c?.name ?? "lead"} (${SOURCE[conv.channel as keyof typeof SOURCE]})`, date: new Date().toISOString().slice(0, 10), type: "Seguimiento", priority: "Alta", contact_id: contactId, assigned_to: c?.assigned_to ?? null });
    }
  }
}

/** Busca o crea la conversación de un remitente. */
export async function upsertConversation(sb: SupabaseClient, channel: string, externalUserId: string, displayName?: string): Promise<Row> {
  const { data: found } = await sb.from("conversations").select("*").eq("channel", channel).eq("external_user_id", externalUserId).maybeSingle();
  if (found) {
    if (displayName && !found.display_name) await sb.from("conversations").update({ display_name: displayName }).eq("id", found.id);
    return found;
  }
  const { data, error } = await sb.from("conversations").insert({ channel, external_user_id: externalUserId, display_name: displayName }).select("*").single();
  if (error) throw error;
  return data;
}

/**
 * Procesa un mensaje entrante: lo guarda SIEMPRE (la bandeja funciona aunque el bot esté apagado)
 * y, solo si el bot está encendido y el chat no lo lleva una persona, responde.
 */
export async function handleInbound(sb: SupabaseClient, m: Omit<Inbound, "channel"> & { channel: string }, opts: { forceBot?: boolean } = {}): Promise<Row | undefined> {
  const conv = await upsertConversation(sb, m.channel, m.from, m.name);
  const isNew = await addMessage(sb, conv, { direction: "in", author: "contacto", body: m.text, externalId: m.externalId, kind: m.kind, at: m.at });
  if (!isNew) return conv;

  const settings = await loadSettings(sb);
  if (settings.autoCreateLeads) await ensureContact(sb, conv);
  // forceBot: el simulador del CRM ejecuta el bot aunque el interruptor general esté apagado.
  if ((!settings.enabled && !opts.forceBot) || conv.mode !== "bot" || !m.text.trim() || m.kind !== "text") return conv;

  const properties = await loadProperties(sb);
  const now = new Date();
  const { data: busy } = await sb.from("tasks").select("date").eq("type", "Visita").eq("done", false).gte("date", now.toISOString());
  const slots = suggestSlots(((busy ?? []) as Row[]).map((t) => t.date), settings.config, now);
  const hints = settings.aiEnabled ? await aiHints(m.text, properties) : undefined;
  const state = (conv.bot_state?.step ? conv.bot_state : null) as BotState | null;

  const result = runBot({ text: m.text, now, state, properties, slots, config: settings.config, contactName: conv.display_name ?? undefined, hints });
  await sb.from("conversations").update({ bot_state: result.state }).eq("id", conv.id);
  conv.bot_state = result.state;
  for (const reply of result.replies) await sendAndStore(sb, conv, reply, "bot");
  await applyActions(sb, conv, result.actions);
  return conv;
}
