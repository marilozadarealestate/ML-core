// ML CORE · backend real del CRM. Una sola función de Supabase con todas las rutas:
//   /core/auth/*, /core/state, /core/properties, /core/contacts… → API del CRM (misma forma que el servidor demo)
//   /core/webhooks/meta   → mensajes de WhatsApp e Instagram (Meta)
//   /core/web-form        → formularios de marilozada.com
//   /core/cron/reminders  → recordatorios de visita
// Se despliega con verify_jwt = false porque incluye rutas públicas (Meta, formulario, alta inicial);
// las rutas del CRM validan aquí la sesión de Supabase Auth y los permisos del perfil.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import { addMessage, db, handleInbound, sendAndStore } from "../_shared/crm.ts";
import { leadPatch, phoneKey, previewImport, type LeadRow } from "../_shared/leads.ts";
import { metaWebhook } from "./meta-webhook.ts";
import { webForm } from "./web-form.ts";
import { reminders } from "./reminders.ts";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;
type Body = Record<string, unknown>;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
};
const reply = (data: unknown, status = 200) => new Response(data === undefined ? null : JSON.stringify(data), { status: data === undefined ? 204 : status, headers: { "Content-Type": "application/json", ...CORS } });

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const fail = (status: number, message: string): never => {
  throw new ApiError(status, message);
};

// ---------- camelCase (CRM) ↔ snake_case (base de datos) ----------
const snake = (s: string) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const camel = (s: string) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const fromRow = (r: Row): Row => Object.fromEntries(Object.entries(r).map(([k, v]) => [camel(k), v]));
const NULL_IF_EMPTY = /(Id|Date|At|To)$|^(operation|typology|priceStatus)$/;
/** Solo pasan los campos permitidos; las cadenas vacías en ids y fechas se guardan como null. */
function toRow(o: Body, keys: string[]): Row {
  const out: Row = {};
  for (const k of keys) {
    if (o[k] === undefined) continue;
    out[snake(k)] = o[k] === "" && NULL_IF_EMPTY.test(k) ? null : o[k];
  }
  return out;
}

const F = {
  property: "title description address zone municipality typology operation status price priceStatus bedrooms bathrooms area availability availabilityStatus availabilityConfirmedAt availabilityPolicyDays approvedForMarketing isOwnConfirmed details fieldStatus features featureFacts rentalMode publishOnWeb publishAddress collaboratorIds agentId notes source portfolio externalUrl mapPoint archivedAt".split(" "),
  contact: "name phone email language nationality source status kind assignedTo consent tags qualification lastFollowupAt".split(" "),
  demand: "contactId operation budget zones anyZone requiredTypes anyType minBedrooms minArea requiredFeatures preferredFeatures moveInDate notes active".split(" "),
  task: "title date type priority status done propertyId contactId dealId assignedTo".split(" "),
  deal: "title propertyId unitId contactId operation stage result lostReason cancelled agentId amount probability expectedCloseDate closeDate notes".split(" "),
  dealMoney: "expectedFee collectedFee invoiceExpected invoiceCollected agentPaidAt".split(" "),
  contract: "type status propertyId unitId contactId dealId ownerName counterpartName counterpartId startDate endDate amount deposit paymentDay autoRenew noticeDays clauses signatures".split(" "),
  payment: "paidAt paidAmount method".split(" "),
  invoice: "date customerName customerTaxId contactId dealId contractId concept base vatPct status paidAt".split(" "),
  user: "name email username phone role zones commissionPct goals permissions active accessProfile".split(" "),
  agent: "phone zones commissionPct goals".split(" "),
  settings: "coldLeadDays contractNoticeDays visitReminderHours rentGraceDays autoAssignLeads documentExpiryDays messageTemplates".split(" "),
  bot: "enabled autoCreateLeads saveLabels welcomeText handoffText outOfHoursText hours visitMinutes maxRentShare aiEnabled".split(" "),
  conversation: "status mode assignedTo labels unread propertyId".split(" "),
  prospect: "ownerName phone email address zone municipality typology operation expectedPrice valuation source stage capturedBy assignedTo nextAction notes lostReason".split(" "),
};
const ALL_PERMISSIONS = ["publish", "confidential", "manageUsers", "export", "edit", "validateOwnCatalogue", "manageContacts", "manageDemands", "manageTasks"];
const PROSPECT_STAGES = ["Nuevo", "Contactado", "Visita de valoración", "Propuesta enviada", "Encargo firmado", "Descartado"];
const MATCH_STAGES = ["Pendiente de valorar", "No enviado", "Enviado", "Descartado", "Interesante", "Visita", "Oferta"];
const STAGE_PROBABILITY: Record<string, number> = { "Contacto inicial": 10, "Visita agendada": 25, "Visita realizada": 40, Negociación: 65, Cierre: 90 };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const today = () => new Date().toISOString().slice(0, 10);
const nowIso = () => new Date().toISOString();

// ---------- acceso a datos ----------
async function all(sb: SupabaseClient, table: string, order = "created_at", ascending = false): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb.from(table).select("*").order(order, { ascending }).range(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}
async function one(sb: SupabaseClient, table: string, id: string, what: string): Promise<Row> {
  if (!UUID.test(id)) fail(404, `${what} no encontrado.`);
  const { data, error } = await sb.from(table).select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data ?? fail(404, `${what} no encontrado.`);
}
async function insert(sb: SupabaseClient, table: string, row: Row): Promise<Row> {
  const { data, error } = await sb.from(table).insert(row).select("*").single();
  if (error) throw error;
  return data;
}
async function update(sb: SupabaseClient, table: string, id: string, row: Row): Promise<void> {
  if (!Object.keys(row).length) return;
  const { error } = await sb.from(table).update(row).eq("id", id);
  if (error) throw error;
}

// ---------- archivos: fotos (públicas) y documentos (privados, enlace firmado) ----------
function decodeDataUrl(url: string): { bytes: Uint8Array; type: string } {
  const m = url.match(/^data:([^;,]+)?(;base64)?,(.*)$/s) ?? fail(400, "Archivo no válido.");
  const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
  return { bytes: Uint8Array.from(bin, (c) => c.charCodeAt(0)), type: m[1] ?? "application/octet-stream" };
}
const safeName = (s: string) => s.normalize("NFD").replace(/[^\w.-]+/g, "-").slice(-80);

/** Sube los archivos nuevos (llegan como data URL) y devuelve la lista lista para guardar. */
async function storeFiles(sb: SupabaseClient, items: unknown, bucket: "media" | "documents", folder: string): Promise<Row[]> {
  const out: Row[] = [];
  for (const raw of Array.isArray(items) ? (items as Row[]) : []) {
    const item = { ...raw };
    if (typeof item.url === "string" && item.url.startsWith("data:")) {
      const { bytes, type } = decodeDataUrl(item.url);
      const path = `${folder}/${crypto.randomUUID()}-${safeName(String(item.name ?? "archivo"))}`;
      const { error } = await sb.storage.from(bucket).upload(path, bytes, { contentType: type });
      if (error) throw error;
      item.path = path;
      item.url = bucket === "media" ? sb.storage.from(bucket).getPublicUrl(path).data.publicUrl : "";
    } else if (bucket === "documents" && item.path) item.url = ""; // el enlace firmado no se guarda
    out.push(item);
  }
  return out;
}
/** Pone enlaces temporales (1 h) a los documentos privados antes de enviarlos al CRM. */
async function signDocuments(sb: SupabaseClient, holders: Row[]) {
  const docs = holders.flatMap((h) => (h.documents ?? []) as Row[]).filter((d) => d.path);
  if (!docs.length) return;
  const { data } = await sb.storage.from("documents").createSignedUrls(docs.map((d) => d.path), 3600);
  for (const s of data ?? []) for (const d of docs) if (d.path === s.path && s.signedUrl) d.url = s.signedUrl;
}

// ---------- estado completo (lo que el CRM pide al entrar) ----------
function group(rows: Row[], key: string): Map<string, Row[]> {
  const m = new Map<string, Row[]>();
  for (const r of rows) m.set(r[key], [...(m.get(r[key]) ?? []), r]);
  return m;
}
const log = (r: Row) => ({ id: r.id, at: r.at, by: r.by_name ?? "Sistema", action: r.action, detail: r.detail ?? undefined });

async function loadState(sb: SupabaseClient, u: Row) {
  const confidential = u.permissions.includes("confidential");
  const [properties, units, contacts, activity, notes, demands, tasks, comments, deals, dealHistory, profiles, contracts, payments, invoices, settings, dismissed, conversations, messages, bot, channels, matchTracks, prospects] = await Promise.all([
    all(sb, "properties"), all(sb, "property_units", "name", true), all(sb, "contacts"), all(sb, "contact_activity", "at"), all(sb, "contact_notes"),
    all(sb, "demands"), all(sb, "tasks"), all(sb, "task_comments", "created_at", true), all(sb, "deals"), all(sb, "deal_history", "at"),
    all(sb, "profiles", "created_at", true), all(sb, "contracts"),
    confidential ? all(sb, "rent_payments", "due_date", true) : Promise.resolve([]), confidential ? all(sb, "invoices", "date") : Promise.resolve([]),
    sb.from("automation_settings").select("*").single(), all(sb, "dismissed_alerts", "at"),
    all(sb, "conversations", "last_message_at"), all(sb, "messages", "created_at", true),
    sb.from("bot_settings").select("*").single(), all(sb, "channels", "created_at", true),
    all(sb, "match_tracks", "updated_at"),
    all(sb, "prospects", "updated_at"),
  ]);
  const names = new Map(profiles.map((p) => [p.id, p.name]));
  const by = { units: group(units, "property_id"), activity: group(activity, "contact_id"), notes: group(notes, "contact_id"), comments: group(comments, "task_id"), dealHistory: group(dealHistory, "deal_id"), messages: group(messages, "conversation_id") };
  await signDocuments(sb, [...properties, ...contacts, ...contracts]);

  return {
    properties: properties.map((p) => ({
      ...fromRow(p),
      operation: p.operation ?? "",
      status: p.status ?? "",
      owners: confidential ? p.owners : (p.owners as Row[]).map((o) => ({ ...o, phone: undefined, email: undefined })),
      units: (by.units.get(p.id) ?? []).map(fromRow),
    })),
    contacts: contacts.map((c) => ({
      ...fromRow(c),
      nextAction: c.next_action_title ? { title: c.next_action_title, date: c.next_action_date ?? "" } : null,
      history: (by.activity.get(c.id) ?? []).map(log),
      notes: (by.notes.get(c.id) ?? []).map((n) => ({ id: n.id, text: n.text, author: n.author_name ?? "", createdAt: n.created_at })),
    })),
    demands: demands.map(fromRow),
    tasks: tasks.map((t) => ({
      ...fromRow(t),
      reminder: t.reminder_channel ? { hoursBefore: t.reminder_hours ?? 24, channel: t.reminder_channel, sentAt: t.reminder_sent_at ?? undefined } : undefined,
      comments: (by.comments.get(t.id) ?? []).map((c) => ({ id: c.id, text: c.text, author: c.author_name ?? "", createdAt: c.created_at })),
    })),
    deals: deals.map((d) => ({
      ...fromRow(d),
      ...(confidential ? {} : { expectedFee: null, collectedFee: null, invoiceExpected: null, invoiceCollected: null }),
      history: (by.dealHistory.get(d.id) ?? []).map(log),
    })),
    users: profiles.map((p) => (confidential || p.id === u.id ? fromRow(p) : { ...fromRow(p), goals: undefined, commissionPct: undefined })),
    contracts: contracts.map(fromRow),
    payments: payments.map(fromRow),
    invoices: invoices.map(fromRow),
    settings: { ...fromRow(settings.data ?? {}), dismissed: dismissed.map((d) => d.alert_id) },
    conversations: conversations.map((c) => ({
      ...fromRow(c),
      lastMessageAt: c.last_message_at ?? c.created_at,
      messages: (by.messages.get(c.id) ?? []).map((m) => ({ id: m.id, direction: m.direction, author: m.author, body: m.body, at: m.created_at, status: m.status, userName: names.get(m.user_id) })),
    })),
    bot: { ...fromRow(bot.data ?? {}), channels: channels.map((c) => ({ kind: c.kind, name: c.name, display: c.display ?? "Sin conectar", active: c.active })) },
    matchTracks: matchTracks.map(fromRow),
    prospects: prospects.map(fromRow),
    database: { connected: true, mode: "api", revision: Date.now() },
  };
}

// ---------- reglas de negocio compartidas ----------
async function pickAgent(sb: SupabaseClient, zone?: string): Promise<string | null> {
  const { data: agents } = await sb.from("profiles").select("id, zones").eq("active", true).eq("role", "agent");
  if (!agents?.length) return null;
  const z = zone?.toLowerCase();
  const byZone = z && agents.find((a: Row) => (a.zones ?? []).some((x: string) => z.includes(x.toLowerCase()) || x.toLowerCase().includes(z)));
  if (byZone) return byZone.id;
  const { data: open } = await sb.from("contacts").select("assigned_to").not("status", "in", "(Cerrado,Archivado)");
  const load = (id: string) => (open ?? []).filter((c: Row) => c.assigned_to === id).length;
  return [...agents].sort((a: Row, b: Row) => load(a.id) - load(b.id))[0].id;
}
async function settingsRow(sb: SupabaseClient): Promise<Row> {
  return (await sb.from("automation_settings").select("*").single()).data ?? {};
}
async function nextNumber(sb: SupabaseClient, table: string, column: string, prefix: string): Promise<string> {
  const { count } = await sb.from(table).select("id", { count: "exact", head: true }).like(column, `${prefix}%`);
  return `${prefix}${String((count ?? 0) + 1).padStart(4, "0")}`;
}
/** Sustituye las unidades (habitaciones/plantas) de un inmueble por la lista que envía el CRM. */
async function syncUnits(sb: SupabaseClient, propertyId: string, units: unknown) {
  if (!Array.isArray(units)) return;
  const fields = "kind name area price status privateBathroom furnished notes".split(" ");
  const keep: string[] = [];
  for (const u of units as Row[]) {
    const row = { ...toRow(u, fields), property_id: propertyId };
    if (UUID.test(String(u.id))) {
      await update(sb, "property_units", u.id, row);
      keep.push(u.id);
    } else keep.push((await insert(sb, "property_units", row)).id);
  }
  const { data: existing } = await sb.from("property_units").select("id").eq("property_id", propertyId);
  for (const e of existing ?? []) {
    if (keep.includes(e.id)) continue;
    // Si una oportunidad o contrato la referencia no se puede borrar: se marca como no disponible.
    const { error } = await sb.from("property_units").delete().eq("id", e.id);
    if (error) await update(sb, "property_units", e.id, { status: "No disponible" });
  }
}

// ---------- rutas del CRM (requieren sesión) ----------
async function api(sb: SupabaseClient, u: Row, M: string, seg: string[], b: Body): Promise<unknown> {
  const can = (...perms: string[]) => perms.some((p) => u.permissions.includes(p));
  const need = (...perms: string[]) => can(...perms) || fail(403, "No tienes permiso para realizar esta acción.");
  const hist = (action: string, detail?: string) => ({ id: crypto.randomUUID(), at: nowIso(), by: u.name, action, detail });
  const route = `/${seg.join("/")}`;

  if (route === "/auth/me") return { user: fromRow(u) };
  if (route === "/auth/password" && M === "POST") {
    if (String(b.password ?? "").length < 10) fail(400, "La contraseña debe tener al menos 10 caracteres.");
    const { error } = await sb.auth.admin.updateUserById(u.id, { password: String(b.password) });
    if (error) fail(400, error.message);
    return { ok: true };
  }
  if (route === "/state") return await loadState(sb, u);

  if (route === "/control-summary") {
    const [{ data: tasks }, { data: deals }, { count: captured }, { data: agents }] = await Promise.all([
      sb.from("tasks").select("type, done, date, assigned_to"), sb.from("deals").select("result, agent_id"),
      sb.from("properties").select("id", { count: "exact", head: true }), sb.from("profiles").select("id, name").eq("role", "agent"),
    ]);
    const t = tasks ?? [], d = deals ?? [];
    return {
      activeProspects: (await sb.from("prospects").select("id", { count: "exact", head: true }).not("stage", "in", "(\"Encargo firmado\",\"Descartado\")")).count ?? 0,
      captured: captured ?? 0,
      conversion: d.length ? Math.round((d.filter((x: Row) => x.result === "Ganada").length / d.length) * 100) : 0,
      productivity: (agents ?? []).map((a: Row) => ({
        name: a.name,
        completed: t.filter((x: Row) => x.done && x.assigned_to === a.id).length,
        overdue: t.filter((x: Row) => !x.done && x.assigned_to === a.id && x.date < today()).length,
        operations: d.filter((x: Row) => x.agent_id === a.id).length,
      })),
    };
  }

  if (route === "/settings" && M === "PATCH") {
    need("manageUsers", "confidential");
    const { error } = await sb.from("automation_settings").update(toRow(b, F.settings)).eq("id", true);
    if (error) throw error;
    return { ok: true };
  }
  if (route === "/alerts/dismiss" && M === "POST") {
    const ids = ((b.ids as string[]) ?? []).slice(0, 500);
    if (ids.length) await sb.from("dismissed_alerts").upsert(ids.map((alert_id) => ({ alert_id, dismissed_by: u.id })));
    return { ok: true };
  }
  if (route === "/bot-settings" && M === "PATCH") {
    need("manageUsers", "confidential");
    const { error } = await sb.from("bot_settings").update({ ...toRow(b, F.bot), updated_at: nowIso() }).eq("id", true);
    if (error) throw error;
    return { ok: true };
  }

  // ---- Propiedades ----
  if (seg[0] === "properties") {
    need("edit");
    const row = toRow(b, F.property);
    if (b.status !== undefined) row.status = b.status || null;
    if (!can("publish")) for (const k of ["approved_for_marketing", "publish_address"]) delete row[k];
    if (!can("confidential")) delete (b as Row).owners;
    if (seg.length === 1 && M === "POST") {
      const p = await insert(sb, "properties", { ...row, reference: await nextNumber(sb, "properties", "reference", "ML-"), agent_id: row.agent_id ?? u.id, history: [hist("Alta de ficha")] });
      await update(sb, "properties", p.id, {
        media: await storeFiles(sb, b.media, "media", p.id),
        documents: await storeFiles(sb, b.documents, "documents", `propiedades/${p.id}`),
        ...(b.owners !== undefined ? { owners: b.owners } : {}),
      });
      await syncUnits(sb, p.id, b.units);
      return { id: p.id, reference: p.reference };
    }
    const p = await one(sb, "properties", seg[1], "Propiedad");
    if (M === "PATCH") {
      if (b.media !== undefined) row.media = await storeFiles(sb, b.media, "media", p.id);
      if (b.documents !== undefined) row.documents = await storeFiles(sb, b.documents, "documents", `propiedades/${p.id}`);
      if (b.owners !== undefined) row.owners = b.owners;
      row.updated_at = nowIso();
      row.history = [hist(b.archivedAt ? "Archivada" : "Ficha actualizada"), ...((p.history as Row[]) ?? [])].slice(0, 200);
      await update(sb, "properties", p.id, row);
      await syncUnits(sb, p.id, b.units);
      return { id: p.id };
    }
  }

  // ---- Contactos y leads ----
  if (seg[0] === "contacts") {
    need("manageContacts", "edit");
    const activity = (contactId: string, action: string, detail?: string) => sb.from("contact_activity").insert({ contact_id: contactId, action, detail, by_user: u.id, by_name: u.name });
    if (seg[1] === "import") {
      const rows = ((b.rows as LeadRow[]) ?? []).slice(0, 5000);
      const { data: existing } = await sb.from("contacts").select("id, name, phone, phone_key, email, source, qualification, created_at");
      const items = previewImport(rows, (existing ?? []).map((c: Row) => ({ id: c.id, name: c.name, phone: c.phone, email: c.email, source: c.source, phoneKey: c.phone_key ?? undefined, notes: [], createdAt: c.created_at })), Number(b.firstLine ?? 2));
      if (seg[2] === "preview") return items;
      if (seg[2] === "commit" && M === "POST") {
        const batch = `lote-${Date.now().toString(36)}`;
        const cfg = await settingsRow(sb);
        let created = 0, updated = 0;
        for (const it of items) {
          if (it.action === "error") continue;
          const { qualification, ...rest } = leadPatch(it.row);
          let id = it.existingId;
          if (id) {
            const current = (existing ?? []).find((c: Row) => c.id === id);
            await update(sb, "contacts", id, { ...toRow(rest as Body, ["name", "email", "source", "language"]), qualification: { ...(current?.qualification ?? {}), ...qualification }, import_batch: batch });
            await activity(id, "Actualizado por importación", it.changes?.join(", "));
            updated++;
          } else {
            const c = await insert(sb, "contacts", {
              name: rest.name ?? `Lead ${it.row.phone}`, phone: String(it.row.phone ?? ""), phone_key: it.key, email: rest.email ?? "", source: rest.source ?? "WhatsApp",
              language: rest.language, kind: qualification.interest === "Venta" ? "Comprador" : "Inquilino", qualification, import_batch: batch,
              assigned_to: cfg.auto_assign_leads ? await pickAgent(sb, qualification.zone) : null,
            });
            id = c.id as string;
            await activity(id, "Importado desde Excel");
            await sb.from("tasks").insert({ title: `Primera respuesta a ${c.name}`, date: today(), type: "Llamada", priority: qualification.rating === "Alta" ? "Alta" : "Normal", contact_id: id, assigned_to: c.assigned_to });
            created++;
          }
          if (it.row.notes) await sb.from("contact_notes").insert({ contact_id: id, text: it.row.notes, author: u.id, author_name: u.name });
        }
        return { created, updated, errors: items.filter((i) => i.action === "error").length, batch };
      }
    }
    if (seg.length === 1 && M === "POST") {
      const key = phoneKey(b.phone) || null;
      if (key && (await sb.from("contacts").select("id").eq("phone_key", key).maybeSingle()).data) fail(409, "Ya existe un contacto con ese teléfono.");
      const row = toRow(b, F.contact);
      if (!row.assigned_to) row.assigned_to = (await settingsRow(sb)).auto_assign_leads ? ((await pickAgent(sb, (b.qualification as Row)?.zone)) ?? u.id) : u.id;
      const c = await insert(sb, "contacts", { ...row, name: row.name || `Lead ${b.phone ?? b.email ?? ""}`, phone_key: key, consent_at: row.consent ? nowIso() : null });
      await activity(c.id, "Alta de contacto");
      return fromRow(c);
    }
    const c = await one(sb, "contacts", seg[1], "Contacto");
    if (seg[2] === "activity" && M === "POST") {
      await activity(c.id, String(b.action ?? "Nota"), String(b.detail ?? ""));
      await update(sb, "contacts", c.id, { last_followup_at: nowIso() });
      return { ok: true };
    }
    if (seg[2] === "next-action" && M === "POST") {
      await update(sb, "contacts", c.id, { next_action_title: b.title ? String(b.title) : null, next_action_date: b.title && b.date ? String(b.date) : null });
      return { ok: true };
    }
    if (M === "PATCH") {
      const row = toRow(b, F.contact);
      if (b.phone !== undefined) row.phone_key = phoneKey(b.phone) || null;
      if (b.documents !== undefined) row.documents = await storeFiles(sb, b.documents, "documents", `contactos/${c.id}`);
      if (b.consent === true && !c.consent) row.consent_at = nowIso();
      await update(sb, "contacts", c.id, row);
      return { ok: true };
    }
  }

  // ---- Demandas ----
  // ---- Captación: prospectos de propietario ----
  if (seg[0] === "prospects") {
    need("edit", "manageContacts");
    const entry = (action: string, detail?: string) => ({ id: crypto.randomUUID(), at: nowIso(), by: u.name, action, ...(detail ? { detail } : {}) });
    if (seg.length === 1 && M === "POST") {
      if (!String(b.ownerName ?? "").trim() && !String(b.phone ?? "").trim()) fail(400, "Indica al menos el nombre o el teléfono del propietario.");
      const row = toRow(b, F.prospect);
      return fromRow(await insert(sb, "prospects", { ...row, captured_by: row.captured_by ?? u.name, assigned_to: row.assigned_to ?? u.id, history: [entry("Prospecto creado")] }));
    }
    const pr = await one(sb, "prospects", seg[1], "Prospecto");
    if (seg[2] === "visit" && M === "POST") {
      const date = b.date ? String(b.date) : null;
      await insert(sb, "tasks", {
        title: `Valoración ${pr.address || pr.zone} · ${pr.owner_name || pr.phone}`, date, type: "Captación", priority: "Normal", status: "Pendiente", done: false, assigned_to: pr.assigned_to ?? u.id,
      });
      await update(sb, "prospects", pr.id, { stage: "Visita de valoración", next_action: { title: "Visita de valoración", date: date ?? "" }, history: [entry("Visita de valoración programada", date ?? undefined), ...(pr.history ?? [])], updated_at: nowIso() });
      return { ok: true };
    }
    if (seg[2] === "convert" && M === "POST") {
      if (pr.property_id) fail(409, "Este prospecto ya está en la cartera.");
      const key = phoneKey(pr.phone);
      let contactId: string | undefined;
      if (key) contactId = (await sb.from("contacts").select("id").eq("phone_key", key).maybeSingle()).data?.id;
      if (!contactId) {
        const c = await insert(sb, "contacts", {
          name: pr.owner_name || pr.phone, phone: pr.phone, phone_key: key || null, email: pr.email ?? "", source: `Captación · ${pr.source}`, status: "Activo",
          kind: "Propietario", assigned_to: pr.assigned_to, consent: false, tags: ["Propietario"],
        });
        contactId = c.id;
        await sb.from("contact_activity").insert({ contact_id: c.id, action: "Alta desde captación", by_user: u.id, by_name: u.name });
      }
      const { data: agent } = pr.assigned_to ? await sb.from("profiles").select("name").eq("id", pr.assigned_to).maybeSingle() : { data: null };
      const p = await insert(sb, "properties", {
        reference: await nextNumber(sb, "properties", "reference", "ML-"), title: `${pr.typology || "Inmueble"} en ${pr.zone || pr.municipality}`,
        address: pr.address, zone: pr.zone, municipality: pr.municipality, typology: pr.typology, operation: pr.operation, status: "Disponible",
        price: pr.valuation ?? pr.expected_price, price_status: "Pendiente", approved_for_marketing: false, publish_on_web: false,
        details: { capturedBy: pr.captured_by ?? u.name, managedBy: agent?.name ?? u.name }, agent_id: pr.assigned_to ?? u.id, notes: pr.notes ?? "",
        owners: [{ id: crypto.randomUUID(), contactId, name: pr.owner_name || pr.phone, phone: pr.phone, email: pr.email ?? undefined }],
        history: [entry("Alta en cartera", "Encargo firmado desde captación")], source: "manual",
      });
      await update(sb, "prospects", pr.id, {
        stage: "Encargo firmado", property_id: p.id, contact_id: contactId, next_action: null, updated_at: nowIso(),
        history: [entry("Encargo firmado", `Alta en cartera: ${p.reference}`), ...(pr.history ?? [])],
      });
      return { ok: true, propertyId: p.id, reference: p.reference };
    }
    if (M === "PATCH") {
      const row = toRow(b, F.prospect);
      if (row.stage && !PROSPECT_STAGES.includes(row.stage)) fail(400, "Etapa no válida.");
      const history = row.stage && row.stage !== pr.stage ? [entry(`Etapa: ${row.stage}`, row.lost_reason ?? undefined), ...(pr.history ?? [])] : pr.history;
      await update(sb, "prospects", pr.id, { ...row, history, updated_at: nowIso() });
      return { ok: true };
    }
  }

  // ---- Embudo de cruces (propiedad ↔ demanda) ----
  if (seg[0] === "matches" && M === "POST") {
    need("manageDemands", "edit");
    const stage = String(b.stage ?? "");
    if (!MATCH_STAGES.includes(stage)) fail(400, "Etapa del cruce no válida.");
    const p = await one(sb, "properties", String(b.propertyId), "Propiedad");
    const d = await one(sb, "demands", String(b.demandId), "Demanda");
    const note = b.note ? String(b.note) : null;
    const at = nowIso();
    const { data: prev } = await sb.from("match_tracks").select("*").eq("property_id", p.id).eq("demand_id", d.id).maybeSingle();
    const entry = { at, by: u.name, stage, ...(note ? { note } : {}) };
    const patch: Row = { stage, updated_at: at, history: [entry, ...((prev?.history as Row[]) ?? [])], ...(note ? { note } : {}) };
    if (["Enviado", "Interesante", "Descartado"].includes(stage) && d.contact_id)
      await sb.from("contact_activity").insert({ contact_id: d.contact_id, action: `Cruce: ${stage}`, detail: `${p.reference} · ${p.title}${note ? ` · ${note}` : ""}`, by_user: u.id, by_name: u.name });
    if (stage === "Visita" || stage === "Oferta") {
      const { data: open } = await sb.from("deals").select("*").eq("result", "Abierta").eq("contact_id", d.contact_id).eq("property_id", p.id).maybeSingle();
      let deal = open;
      if (!deal) {
        const { data: c } = await sb.from("contacts").select("name, assigned_to").eq("id", d.contact_id).maybeSingle();
        deal = await insert(sb, "deals", {
          title: `${p.title} · ${c?.name ?? "cliente"}`, property_id: p.id, contact_id: d.contact_id, operation: p.operation ?? d.operation,
          stage: "Contacto inicial", result: "Abierta", probability: STAGE_PROBABILITY["Contacto inicial"], amount: p.price, agent_id: c?.assigned_to ?? u.id,
        });
        await sb.from("deal_history").insert({ deal_id: deal.id, action: "Oportunidad creada", detail: "Desde el embudo de cruces", by_user: u.id, by_name: u.name });
      }
      patch.deal_id = deal.id;
      const to = stage === "Visita" ? "Visita agendada" : "Negociación";
      const ORDER = Object.keys(STAGE_PROBABILITY);
      if (ORDER.indexOf(deal.stage) < ORDER.indexOf(to)) {
        await update(sb, "deals", deal.id, { stage: to, probability: Math.max(deal.probability, STAGE_PROBABILITY[to]) });
        await sb.from("deal_history").insert({ deal_id: deal.id, action: `Etapa: ${to}`, detail: "Desde el embudo de cruces", by_user: u.id, by_name: u.name });
      }
      if (stage === "Visita") {
        const { data: st } = await sb.from("automation_settings").select("visit_reminder_hours").maybeSingle();
        const { data: c } = await sb.from("contacts").select("name").eq("id", d.contact_id).maybeSingle();
        const t = await insert(sb, "tasks", {
          title: `Visita ${p.reference} con ${c?.name ?? "cliente"}`, date: b.visitDate ? String(b.visitDate) : null, type: "Visita", priority: "Normal",
          status: "Pendiente", done: false, property_id: p.id, contact_id: d.contact_id, deal_id: deal.id, assigned_to: deal.agent_id ?? u.id,
          reminder_hours: st?.visit_reminder_hours ?? 24, reminder_channel: "WhatsApp",
        });
        patch.task_id = t.id;
      }
    }
    if (prev) {
      await update(sb, "match_tracks", prev.id, patch);
      return fromRow({ ...prev, ...patch });
    }
    return fromRow(await insert(sb, "match_tracks", { property_id: p.id, demand_id: d.id, contact_id: d.contact_id, ...patch }));
  }

  if (seg[0] === "demands") {
    need("manageDemands", "edit");
    if (seg.length === 1 && M === "POST") return fromRow(await insert(sb, "demands", toRow(b, F.demand)));
    if (M === "PATCH") {
      await update(sb, "demands", (await one(sb, "demands", seg[1], "Demanda")).id, toRow(b, F.demand));
      return { ok: true };
    }
  }

  // ---- Tareas y visitas ----
  if (seg[0] === "tasks") {
    need("manageTasks", "edit");
    const row = toRow(b, F.task);
    if (b.reminder !== undefined) {
      const r = b.reminder as Row | null;
      Object.assign(row, { reminder_hours: r?.hoursBefore ?? null, reminder_channel: r?.channel ?? null, reminder_sent_at: r?.sentAt ?? null });
    }
    const advance = async (t: Row, to: "Visita agendada" | "Visita realizada", from: string[], detail: string) => {
      if (t.type !== "Visita" || !t.contact_id || !t.property_id) return;
      const { data: d } = await sb.from("deals").select("id, stage, probability").eq("result", "Abierta").eq("contact_id", t.contact_id).eq("property_id", t.property_id).maybeSingle();
      if (!d || !from.includes(d.stage)) return;
      await update(sb, "deals", d.id, { stage: to, probability: Math.max(d.probability, STAGE_PROBABILITY[to]) });
      await sb.from("deal_history").insert({ deal_id: d.id, action: `Etapa: ${to}`, detail, by_user: u.id, by_name: u.name });
    };
    if (seg.length === 1 && M === "POST") {
      const t = await insert(sb, "tasks", { ...row, assigned_to: row.assigned_to ?? u.id });
      await advance(t, "Visita agendada", ["Contacto inicial"], "Automático al programar la visita");
      return fromRow(t);
    }
    const t = await one(sb, "tasks", seg[1], "Tarea");
    if (seg[2] === "comments" && M === "POST") {
      await sb.from("task_comments").insert({ task_id: t.id, text: String(b.text ?? ""), author: u.id, author_name: u.name });
      return { ok: true };
    }
    if (M === "PATCH") {
      if (b.done === true) row.status = "Completada";
      if (b.done === false && t.status === "Completada") row.status = "Pendiente";
      if (b.status) row.done = b.status === "Completada";
      await update(sb, "tasks", t.id, row);
      if (row.done === true) await advance({ ...t, ...row }, "Visita realizada", ["Contacto inicial", "Visita agendada"], "Automático al completar la visita");
      return { ok: true };
    }
  }

  // ---- Oportunidades ----
  if (seg[0] === "deal-flow") {
    need("edit", "manageTasks");
    const row = { ...toRow(b, F.deal), ...(can("confidential") ? toRow(b, F.dealMoney) : {}) };
    const history = (dealId: string, action: string, detail?: string) => sb.from("deal_history").insert({ deal_id: dealId, action, detail, by_user: u.id, by_name: u.name });
    if (seg.length === 1 && M === "POST") {
      const d = await insert(sb, "deals", { ...row, stage: row.stage ?? "Contacto inicial", probability: row.probability ?? STAGE_PROBABILITY[row.stage ?? "Contacto inicial"], agent_id: row.agent_id ?? u.id });
      await history(d.id, "Oportunidad creada");
      return fromRow(d);
    }
    const d = await one(sb, "deals", seg[1], "Oportunidad");
    if (M === "GET") return fromRow(d);
    if (M === "PATCH") {
      if (row.stage && row.stage !== d.stage) {
        await history(d.id, `Etapa: ${row.stage}`);
        if (b.probability === undefined) row.probability = STAGE_PROBABILITY[row.stage];
      }
      if (row.result && row.result !== d.result) {
        await history(d.id, row.result, row.lost_reason ?? undefined);
        if (row.result === "Ganada") {
          Object.assign(row, { probability: 100, stage: "Cierre" });
          // Al ganar: el inmueble (o la habitación) deja de estar disponible.
          const unitId = row.unit_id ?? d.unit_id;
          if (unitId) await update(sb, "property_units", unitId, { status: "Alquilada" });
          else await update(sb, "properties", d.property_id, { status: (row.operation ?? d.operation) === "Venta" ? "Vendida" : "Alquilada" });
        }
        if (row.result === "Perdida") row.probability = 0;
      }
      await update(sb, "deals", d.id, row);
      return { ok: true };
    }
  }

  // ---- Contratos ----
  if (seg[0] === "contracts") {
    need("edit");
    const row = toRow(b, F.contract);
    if (seg.length === 1 && M === "POST") {
      const c = await insert(sb, "contracts", { ...row, reference: await nextNumber(sb, "contracts", "reference", `CT-${new Date().getFullYear()}-`) });
      return fromRow(c);
    }
    const c = await one(sb, "contracts", seg[1], "Contrato");
    if (seg[2] === "schedule" && M === "POST") {
      need("confidential");
      if (!String(c.type).startsWith("Arrendamiento") || !c.amount) return { created: 0 };
      const { data: have } = await sb.from("rent_payments").select("period").eq("contract_id", c.id);
      const periods = new Set((have ?? []).map((p: Row) => p.period));
      const start = new Date(`${String(c.start_date).slice(0, 7)}-01T12:00:00Z`);
      const end = c.end_date ? new Date(`${c.end_date}T12:00:00Z`) : new Date(Date.UTC(start.getUTCFullYear() + 1, start.getUTCMonth(), 1));
      const add: Row[] = [];
      for (const d = new Date(start); d <= end && add.length < 24; d.setUTCMonth(d.getUTCMonth() + 1)) {
        const period = d.toISOString().slice(0, 7);
        if (!periods.has(period)) add.push({ contract_id: c.id, period, amount: c.amount, due_date: `${period}-${String(c.payment_day ?? 5).padStart(2, "0")}` });
      }
      if (add.length) {
        const { error } = await sb.from("rent_payments").insert(add);
        if (error) throw error;
      }
      return { created: add.length };
    }
    if (seg[2] === "sign" && M === "POST") {
      const signatures = [...((c.signatures as Row[]) ?? [])];
      const s = signatures[Number(b.index)] ?? fail(400, "Firmante no encontrado.");
      s.signedAt = nowIso();
      const done = signatures.every((x) => x.signedAt);
      await update(sb, "contracts", c.id, { signatures, status: done ? "Firmado" : "Pendiente de firma" });
      if (done && c.unit_id && String(c.type).startsWith("Arrendamiento")) await update(sb, "property_units", c.unit_id, { status: "Alquilada" });
      return { ok: true };
    }
    if (M === "PATCH") {
      if (b.documents !== undefined) row.documents = await storeFiles(sb, b.documents, "documents", `contratos/${c.id}`);
      await update(sb, "contracts", c.id, row);
      return { ok: true };
    }
  }

  // ---- Finanzas ----
  if (seg[0] === "payments" && M === "PATCH") {
    need("confidential");
    await update(sb, "rent_payments", (await one(sb, "rent_payments", seg[1], "Pago")).id, toRow(b, F.payment));
    return { ok: true };
  }
  if (seg[0] === "invoices") {
    need("confidential");
    if (seg.length === 1 && M === "POST") return fromRow(await insert(sb, "invoices", { ...toRow(b, F.invoice), number: await nextNumber(sb, "invoices", "number", `MLRE-${new Date().getFullYear()}-`) }));
    if (M === "PATCH") {
      await update(sb, "invoices", (await one(sb, "invoices", seg[1], "Factura")).id, toRow(b, F.invoice));
      return { ok: true };
    }
  }

  // ---- Equipo ----
  if (seg[0] === "users") {
    need("manageUsers", "confidential");
    if (seg.length === 1 && M === "POST") {
      need("manageUsers");
      const email = String(b.email ?? "").trim().toLowerCase();
      if (String(b.password ?? "").length < 10) fail(400, "Indica una contraseña inicial de al menos 10 caracteres.");
      const { data, error } = await sb.auth.admin.createUser({ email, password: String(b.password), email_confirm: true });
      if (error || !data.user) fail(400, error?.message ?? "No se pudo crear el acceso.");
      const profile = await insert(sb, "profiles", { ...toRow(b, F.user), id: data.user!.id, email }).catch(async (e) => {
        await sb.auth.admin.deleteUser(data.user!.id);
        throw e;
      });
      return fromRow(profile);
    }
    const target = await one(sb, "profiles", seg[1], "Usuario");
    if (M === "PATCH") {
      // Dirección ajusta zonas, metas y comisiones; los permisos solo administración.
      if (target.id === u.id && b.active === false) fail(400, "No puedes desactivar tu propio acceso.");
      await update(sb, "profiles", target.id, toRow(b, can("manageUsers") ? F.user.filter((k) => k !== "email") : F.agent));
      return { ok: true };
    }
  }

  // ---- Conversaciones ----
  if (seg[0] === "conversations") {
    need("manageContacts", "edit");
    if (seg[1] === "simulate" && M === "POST") {
      const from = `sim:${String(b.from ?? "").replace(/\s/g, "") || Date.now()}`;
      const conv = await handleInbound(sb, { channel: String(b.channel ?? "whatsapp"), from, name: String(b.name ?? "") || undefined, externalId: `sim-${crypto.randomUUID()}`, kind: "text", text: String(b.text ?? ""), at: nowIso() }, { forceBot: b.runBot === true });
      return { id: conv?.id };
    }
    const conv = await one(sb, "conversations", seg[1], "Chat");
    if (seg[2] === "messages" && M === "POST") {
      const text = String(b.text ?? "").trim() || fail(400, "Escribe un mensaje.");
      // WhatsApp solo permite texto libre durante 24 h desde el último mensaje del cliente.
      if (conv.channel === "whatsapp" && !String(conv.external_user_id).startsWith("sim:") && (!conv.last_inbound_at || Date.now() - Date.parse(conv.last_inbound_at) > 24 * 36e5))
        fail(409, "Han pasado más de 24 h desde el último mensaje del cliente: WhatsApp solo permite enviar una plantilla aprobada.");
      const result = await sendAndStore(sb, conv, text, "agente", u.id);
      await update(sb, "conversations", conv.id, { mode: "humano", unread: 0, assigned_to: conv.assigned_to ?? u.id });
      if (conv.contact_id) await update(sb, "contacts", conv.contact_id, { last_followup_at: nowIso() });
      if (!result.ok) fail(502, result.error ?? "No se pudo enviar.");
      return { ok: true };
    }
    if (M === "PATCH") {
      const row = toRow(b, F.conversation);
      if (b.mode === "bot") row.bot_state = {}; // devolver el chat al bot reinicia su guion
      await update(sb, "conversations", conv.id, row);
      if (b.mode === "humano" && conv.mode !== "humano") await addMessage(sb, { ...conv, unread: -1 }, { direction: "out", author: "sistema", body: `${u.name} toma el control del chat` });
      return { ok: true };
    }
  }

  return fail(404, `Ruta no disponible (${M} ${route}).`);
}

// ---------- entrada ----------
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const path = new URL(req.url).pathname.replace(/^.*?\/core(?=\/|$)/, "") || "/";
  const seg = path.split("/").filter(Boolean);

  // Rutas públicas con su propia protección (firma de Meta, origen, secreto del cron).
  if (path === "/webhooks/meta") return metaWebhook(req);
  if (path === "/web-form") return webForm(req);
  if (path === "/cron/reminders") return reminders(req);

  try {
    const sb = db();
    if (path === "/health") return reply({ ok: true });
    if (path === "/auth/status") {
      const { count } = await sb.from("profiles").select("id", { count: "exact", head: true });
      return reply({ needsSetup: (count ?? 0) === 0 });
    }
    const body: Body = req.method === "GET" ? {} : await req.json().catch(() => ({}));

    // Alta de la primera cuenta de administración: solo funciona mientras no exista ningún perfil.
    if (path === "/auth/bootstrap" && req.method === "POST") {
      const { count } = await sb.from("profiles").select("id", { count: "exact", head: true });
      if ((count ?? 0) > 0) fail(403, "El CRM ya tiene cuentas: pide acceso a administración.");
      const email = String(body.email ?? "").trim().toLowerCase();
      const name = String(body.name ?? "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name) fail(400, "Indica nombre y un email válido.");
      if (String(body.password ?? "").length < 10) fail(400, "La contraseña debe tener al menos 10 caracteres.");
      const { data, error } = await sb.auth.admin.createUser({ email, password: String(body.password), email_confirm: true });
      if (error || !data.user) fail(400, error?.message ?? "No se pudo crear la cuenta.");
      await insert(sb, "profiles", { id: data.user!.id, name, email, username: email.split("@")[0], role: "admin", permissions: ALL_PERMISSIONS });
      return reply({ ok: true });
    }

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: auth } = token ? await sb.auth.getUser(token) : { data: { user: null } };
    if (!auth?.user) fail(401, "La sesión no es válida o ha caducado.");
    const { data: profile } = await sb.from("profiles").select("*").eq("id", auth.user!.id).maybeSingle();
    if (!profile?.active) fail(401, "Tu acceso no está activo. Pide a administración que lo revise.");

    return reply(await api(sb, profile, req.method, seg, body));
  } catch (e) {
    if (e instanceof ApiError) return reply({ error: e.message }, e.status);
    console.error(e);
    const message = (e as { message?: string })?.message ?? "Error interno";
    return reply({ error: `No se ha podido completar la acción: ${message}` }, 500);
  }
});
