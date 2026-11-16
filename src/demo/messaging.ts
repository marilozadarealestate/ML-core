// Mensajería en el servidor simulado: misma lógica que supabase/functions/_shared/crm.ts,
// pero sobre la base de datos del navegador. Usa el MISMO cerebro del bot (bot.ts), así que
// lo que se prueba aquí es exactamente lo que responderá el bot real por WhatsApp.
import { runBot, suggestSlots, type BotAction, type BotData, type BotProperty, type BotState } from "../../supabase/functions/_shared/bot";
import { phoneKey } from "../core/leads";
import type { ChannelKind, ChatMessage, Contact, Conversation, CoreState, Property, User } from "../core/types";

type Db = Omit<CoreState, "database">;
export interface MessagingCtx {
  db: Db;
  user: User;
  uid: (p: string) => string;
  pickAgent: (zone?: string) => string | undefined;
}

const now = () => new Date().toISOString();
const SOURCE: Record<ChannelKind, string> = { whatsapp: "WhatsApp", instagram: "Instagram", web: "Página web" };

/** Ficha del CRM → lo que el bot puede contar de un piso. */
export function toBotProperty(p: Property): BotProperty {
  const d = p.details ?? {};
  const bool = (v: unknown) => (typeof v === "boolean" ? v : null);
  return {
    id: p.id, reference: p.reference, title: p.title, zone: p.zone, municipality: p.municipality, address: p.address,
    publishAddress: p.publishAddress, typology: p.typology, operation: p.operation || "Alquiler", status: p.status, price: p.price,
    bedrooms: p.bedrooms, bathrooms: p.bathrooms, area: p.area, features: p.features, description: p.description,
    availability: p.availability || undefined, petsAllowed: bool(d.petsAllowed), furnished: bool(d.furnished), lift: bool(d.lift),
    floor: d.floor ? String(d.floor) : undefined, requirements: d.requirements ? String(d.requirements) : undefined,
    units: (p.units ?? []).map((u) => ({ name: u.name, price: u.price, status: u.status })),
  };
}

function push(ctx: MessagingCtx, cv: Conversation, m: Omit<ChatMessage, "id" | "at">) {
  cv.messages.push({ id: ctx.uid("m"), at: now(), ...m });
  cv.lastMessageAt = now();
  if (m.direction === "in") {
    cv.unread++;
    if (cv.status === "Cerrada") cv.status = "Abierta";
  }
}

/** Crea el contacto del chat o lo enlaza si el teléfono/email ya existe. */
function ensureContact(ctx: MessagingCtx, cv: Conversation, data: BotData = {}): Contact {
  const { db } = ctx;
  let c = db.contacts.find((x) => x.id === cv.contactId);
  if (!c) {
    const phone = cv.channel === "whatsapp" ? `+${cv.externalUserId.replace(/\D/g, "")}` : "";
    const key = phoneKey(phone);
    const email = cv.channel === "web" && cv.externalUserId.includes("@") ? cv.externalUserId : "";
    c = db.contacts.find((x) => (key && (x.phoneKey ?? phoneKey(x.phone)) === key) || (email && x.email.toLowerCase() === email.toLowerCase()));
    if (!c) {
      c = {
        id: ctx.uid("c"), name: data.name || cv.displayName || `Lead ${cv.externalUserId}`, phone, phoneKey: key, email,
        source: SOURCE[cv.channel], status: "Nuevo", kind: data.interest === "Venta" ? "Comprador" : "Inquilino", consent: false, tags: [],
        notes: [], history: [{ id: ctx.uid("h"), at: now(), by: "Sistema", action: "Alta desde el chat", detail: `Entró por ${SOURCE[cv.channel]}` }],
        nextAction: null, assignedTo: ctx.pickAgent(data.zone), qualification: {}, createdAt: now(),
      };
      db.contacts.unshift(c);
    }
    cv.contactId = c.id;
  }
  if (Object.keys(data).length) {
    const { name: _name, incomeAmount: _amount, bedrooms: _beds, moveIn: _move, ...q } = data;
    c.qualification = { ...c.qualification, ...q };
  }
  return c;
}

function apply(ctx: MessagingCtx, cv: Conversation, actions: BotAction[]) {
  const { db } = ctx;
  for (const a of actions) {
    if (a.type === "label") cv.labels = [...new Set([...cv.labels, a.label])];
    else if (a.type === "save_lead") {
      const c = ensureContact(ctx, cv, a.data);
      c.history = [{ id: ctx.uid("h"), at: now(), by: "Bot", action: "Bot", detail: a.reason }, ...c.history];
      if (a.propertyId) cv.propertyId = a.propertyId;
    } else if (a.type === "schedule_visit") {
      const c = ensureContact(ctx, cv);
      const p = db.properties.find((x) => x.id === a.propertyId);
      const agent = p?.agentId ?? c.assignedTo;
      let deal = db.deals.find((d) => d.result === "Abierta" && d.contactId === c.id && d.propertyId === a.propertyId);
      if (!deal) {
        deal = {
          id: ctx.uid("deal"), title: `${p?.operation || "Alquiler"} ${p?.title ?? ""} (${c.name})`, propertyId: a.propertyId, contactId: c.id,
          operation: (p?.operation || "Alquiler") as "Alquiler", stage: "Visita agendada", result: "Abierta", probability: 25, amount: p?.price ?? null,
          agentId: agent, expectedFee: null, collectedFee: null, history: [], createdAt: now(),
        };
        db.deals.unshift(deal);
      } else {
        deal.stage = "Visita agendada";
        deal.probability = Math.max(deal.probability, 25);
      }
      deal.history = [{ id: ctx.uid("h"), at: now(), by: "Bot", action: "Etapa: Visita agendada", detail: "Agendada por el bot" }, ...deal.history];
      db.tasks.unshift({
        id: ctx.uid("t"), title: `Visita ${p?.title ?? ""} con ${c.name}`, date: a.at, type: "Visita", priority: "Alta", status: "Pendiente", done: false,
        propertyId: a.propertyId, contactId: c.id, dealId: deal.id, assignedTo: agent, comments: [], reminder: { hoursBefore: 24, channel: "WhatsApp" }, createdAt: now(),
      });
      c.status = "Activo";
      c.nextAction = { title: "Visita", date: a.at.slice(0, 10) };
    } else if (a.type === "handoff") {
      const c = ensureContact(ctx, cv);
      cv.mode = "humano";
      cv.status = "Pendiente";
      cv.assignedTo = cv.assignedTo ?? c.assignedTo;
      push(ctx, cv, { direction: "out", author: "sistema", body: `Traspaso a una persona: ${a.reason}` });
      db.tasks.unshift({
        id: ctx.uid("t"), title: `Responder a ${c.name} (${SOURCE[cv.channel]})`, date: now().slice(0, 10), type: "Seguimiento", priority: "Alta",
        status: "Pendiente", done: false, contactId: c.id, assignedTo: c.assignedTo, comments: [], createdAt: now(),
      });
    }
  }
}

/** Regla «etiqueta → cliente»: igual que el disparador conversation_label_to_contact de la base de datos. */
function labelRule(ctx: MessagingCtx, cv: Conversation) {
  if (cv.contactId || !cv.labels.some((l) => ctx.db.bot.saveLabels.includes(l))) return;
  const c = ensureContact(ctx, cv, ((cv.botState as BotState | undefined)?.data ?? {}) as BotData);
  if (c.status === "Nuevo") c.status = "Activo";
  c.history = [{ id: ctx.uid("h"), at: now(), by: ctx.user.name, action: "Guardado desde el chat", detail: `Etiquetas: ${cv.labels.join(", ")}` }, ...c.history];
}

/** Rutas de mensajería. Devuelve undefined si la ruta no es suya. */
export function messagingRoutes(ctx: MessagingCtx, seg: string[], M: string, b: Record<string, unknown>): unknown {
  const { db } = ctx;

  if (seg[0] === "bot-settings" && M === "PATCH") {
    Object.assign(db.bot, b);
    return db.bot;
  }
  if (seg[0] !== "conversations") return undefined;

  // Mensaje entrante simulado (lo que en producción hace el webhook de Meta o el formulario web).
  if (seg[1] === "simulate" && M === "POST") {
    const channel = (b.channel as ChannelKind) ?? "whatsapp";
    const from = String(b.from ?? "").trim() || `sim-${Date.now()}`;
    const text = String(b.text ?? "").trim();
    let cv = db.conversations.find((x) => x.channel === channel && x.externalUserId === from);
    if (!cv) {
      cv = { id: ctx.uid("cv"), channel, externalUserId: from, displayName: String(b.name ?? "").trim() || from, status: "Abierta", mode: "bot", labels: [], unread: 0, lastMessageAt: now(), messages: [] };
      db.conversations.unshift(cv);
    }
    push(ctx, cv, { direction: "in", author: "contacto", body: text });
    if (db.bot.autoCreateLeads) ensureContact(ctx, cv);
    // En la demo el simulador ejecuta el bot aunque el interruptor general esté apagado (b.runBot).
    if ((db.bot.enabled || b.runBot === true) && cv.mode === "bot" && text) {
      const at = new Date();
      const busy = db.tasks.filter((t) => t.type === "Visita" && !t.done).map((t) => t.date);
      const cfg = { welcomeText: db.bot.welcomeText, handoffText: db.bot.handoffText, outOfHoursText: db.bot.outOfHoursText, hours: db.bot.hours, visitMinutes: db.bot.visitMinutes, maxRentShare: db.bot.maxRentShare };
      const r = runBot({
        text, now: at, state: (cv.botState as BotState | undefined) ?? null, properties: db.properties.filter((p) => !p.archivedAt).map(toBotProperty),
        slots: suggestSlots(busy, cfg, at), config: cfg, contactName: cv.displayName.startsWith("sim-") ? undefined : cv.displayName,
      });
      cv.botState = r.state;
      for (const reply of r.replies) push(ctx, cv, { direction: "out", author: "bot", body: reply });
      apply(ctx, cv, r.actions);
    }
    labelRule(ctx, cv);
    return cv;
  }

  const cv = db.conversations.find((x) => x.id === seg[1]);
  if (!cv) return undefined;

  if (seg[2] === "messages" && M === "POST") {
    const text = String(b.text ?? "").trim();
    if (!text) throw new Error("Escribe un mensaje.");
    push(ctx, cv, { direction: "out", author: "agente", body: text, userName: ctx.user.name });
    cv.mode = "humano";
    cv.unread = 0;
    cv.assignedTo = cv.assignedTo ?? ctx.user.id;
    const c = db.contacts.find((x) => x.id === cv.contactId);
    if (c) c.lastFollowupAt = now();
    return cv;
  }
  if (M === "PATCH") {
    Object.assign(cv, b);
    // Devolver el chat al bot reinicia su guion.
    if (b.mode === "bot") cv.botState = undefined;
    labelRule(ctx, cv);
    return cv;
  }
  return undefined;
}
