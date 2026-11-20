// Servidor simulado de ML CORE: implementa en el navegador la misma API REST que tendrá el
// servidor real (/api/core/*), con persistencia en localStorage. Aplica los mismos permisos
// que aplicará el servidor. En la fase 2 se sustituye por Supabase sin tocar las pantallas.
import { DEAL_STAGES, goodMatches, MATCH_STAGES, PROSPECT_STAGES, STAGE_PROBABILITY } from "../core/domain";
import { leadPatch, phoneKey, previewImport, type LeadRow } from "../core/leads";
import { nextContractReference, nextInvoiceNumber, rentSchedule } from "../core/contracts";
import { toCatalogue } from "../core/catalogue";
import type { Contact, CoreState, Deal, MatchStage, Permission, Property, Prospect, Session, User } from "../core/types";
import { messagingRoutes } from "./messaging";
import {
  DEMO_PASSWORD,
  seedBot,
  seedConversations,
  seedContacts,
  seedContracts,
  seedDeals,
  seedDemands,
  seedInvoices,
  seedPayments,
  seedProperties,
  seedMatchTracks,
  seedProspects,
  seedSettings,
  seedTasks,
  seedUsers,
} from "./seed";

const DB_KEY = "mlcore-demo-db-v5";
const SESSION_KEY = "mlcore-demo-session";

type Db = Omit<CoreState, "database"> & { revision: number };

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

function fresh(): Db {
  return structuredClone({
    properties: seedProperties,
    contacts: seedContacts,
    demands: seedDemands,
    tasks: seedTasks,
    deals: seedDeals,
    users: seedUsers,
    contracts: seedContracts,
    payments: seedPayments,
    invoices: seedInvoices,
    settings: seedSettings,
    conversations: seedConversations,
    bot: seedBot,
    matchTracks: seedMatchTracks,
    prospects: seedProspects,
    revision: 1,
  });
}

function load(): Db {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return { ...fresh(), ...(JSON.parse(raw) as Db) };
  } catch {
    /* almacenamiento no disponible: base nueva en memoria */
  }
  return fresh();
}

let db = load();

function save() {
  db.revision++;
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    throw new ApiError(507, "El almacenamiento de este navegador está lleno (modo demo). Quita algunas fotos o documentos, o reinicia la demo.");
  }
}

export function resetDemoDatabase() {
  db = fresh();
  save();
}

function currentUser(): User | null {
  try {
    const id = sessionStorage.getItem(SESSION_KEY);
    return db.users.find((u) => u.id === id && u.active) ?? null;
  } catch {
    return null;
  }
}

const uid = (p: string) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const now = () => new Date().toISOString();

function requireUser(): User {
  const u = currentUser();
  if (!u) throw new ApiError(401, "La sesión no es válida o ha caducado.");
  return u;
}

function requirePerm(u: User, ...perms: Permission[]) {
  if (!perms.some((p) => u.permissions.includes(p))) throw new ApiError(403, "No tienes permiso para realizar esta acción.");
}

function find<T extends { id: string }>(list: T[], id: string, what: string): T {
  const item = list.find((x) => x.id === id);
  if (!item) throw new ApiError(404, `${what} no encontrado.`);
  return item;
}

/** Agente para un lead nuevo: el que atiende su zona; si no, el que menos leads abiertos tiene. */
function pickAgent(zone?: string): string | undefined {
  const agents = db.users.filter((u) => u.active && u.role === "agent");
  if (!agents.length) return undefined;
  const z = zone?.toLowerCase();
  const byZone = z && agents.find((a) => a.zones?.some((x) => z.includes(x.toLowerCase()) || x.toLowerCase().includes(z)));
  if (byZone) return byZone.id;
  const open = (id: string) => db.contacts.filter((c) => c.assignedTo === id && !["Cerrado", "Archivado"].includes(c.status)).length;
  return [...agents].sort((a, b) => open(a.id) - open(b.id))[0].id;
}

function stateFor(u: User): CoreState {
  const confidential = u.permissions.includes("confidential");
  return {
    properties: confidential
      ? db.properties
      : db.properties.map((p) => ({ ...p, owners: p.owners.map((o) => ({ ...o, phone: undefined, email: undefined })) })),
    contacts: db.contacts,
    demands: db.demands,
    tasks: db.tasks,
    deals: confidential
      ? db.deals
      : db.deals.map((d) => ({ ...d, expectedFee: null, collectedFee: null, invoiceExpected: null, invoiceCollected: null })),
    users: db.users.map((x) => (confidential || x.id === u.id ? { ...x } : { ...x, goals: undefined, commissionPct: undefined })),
    contracts: db.contracts,
    payments: confidential ? db.payments : [],
    invoices: confidential ? db.invoices : [],
    settings: db.settings,
    conversations: db.conversations,
    bot: db.bot,
    matchTracks: db.matchTracks ?? [],
    prospects: db.prospects ?? [],
    database: { connected: true, mode: "demo", revision: db.revision },
  };
}

type Body = Record<string, unknown>;

/** Despacha una petición a la API simulada. Misma firma que la API real. */
export async function demoRequest<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  await new Promise((r) => setTimeout(r, 100)); // latencia simulada
  const [route] = path.split("?");
  const seg = route.split("/").filter(Boolean);
  const b = (body ?? {}) as Body;
  const M = method.toUpperCase();
  const ok = <R,>(v: R) => v as unknown as T;

  // ---- Sesión ----
  if (route === "/auth/login" && M === "POST") {
    const login = String(b.username ?? "").trim().toLowerCase();
    const user = db.users.find((u) => u.active && (u.username === login || u.email.toLowerCase() === login));
    if (!user || b.password !== DEMO_PASSWORD) throw new ApiError(401, "Usuario o contraseña incorrectos.");
    sessionStorage.setItem(SESSION_KEY, user.id);
    return ok({ user });
  }
  if (route === "/auth/logout" && M === "POST") {
    sessionStorage.removeItem(SESSION_KEY);
    return ok(undefined);
  }
  // Catálogo público para la web (sin sesión, igual que la vista public_catalogue).
  if (route === "/catalogue") return ok(toCatalogue(db.properties));
  if (route === "/auth/me") return ok({ user: requireUser() } satisfies Session);

  const u = requireUser();
  const log = (action: string, detail?: string) => ({ id: uid("h"), at: now(), by: u.name, action, detail });

  if (route === "/state") return ok(stateFor(u));

  if (route === "/control-summary") {
    const done = db.tasks.filter((t) => t.done);
    return ok({
      activeProspects: (db.prospects ?? []).filter((p) => p.stage !== "Encargo firmado" && p.stage !== "Descartado").length,
      captured: db.properties.length,
      conversion: db.deals.length ? Math.round((db.deals.filter((d) => d.result === "Ganada").length / db.deals.length) * 100) : 0,
      productivity: db.users
        .filter((x) => x.role === "agent")
        .map((x) => ({
          name: x.name,
          completed: done.filter((t) => t.assignedTo === x.id).length,
          overdue: db.tasks.filter((t) => !t.done && t.assignedTo === x.id && t.date < new Date().toISOString().slice(0, 10)).length,
          operations: db.deals.filter((d) => d.agentId === x.id).length,
        })),
    });
  }

  if (route === "/matching/strict") return ok(goodMatches(db.properties, db.demands));

  // ---- Ajustes de automatizaciones y alertas ----
  if (route === "/settings" && M === "PATCH") {
    requirePerm(u, "manageUsers", "confidential");
    Object.assign(db.settings, b);
    save();
    return ok(db.settings);
  }
  if (route === "/alerts/dismiss" && M === "POST") {
    db.settings.dismissed = [...new Set([...db.settings.dismissed, ...((b.ids as string[]) ?? [])])].slice(-500);
    save();
    return ok(db.settings);
  }

  // ---- Mensajería: conversaciones, bot y simulador ----
  if (seg[0] === "conversations" || seg[0] === "bot-settings") {
    if (seg[0] === "bot-settings") requirePerm(u, "manageUsers", "confidential");
    else requirePerm(u, "manageContacts", "edit");
    const result = messagingRoutes({ db, user: u, uid, pickAgent }, seg, M, b);
    if (result !== undefined) {
      save();
      return ok(result);
    }
  }

  // ---- Propiedades ----
  if (seg[0] === "properties") {
    if (seg.length === 1 && M === "POST") {
      requirePerm(u, "edit");
      const p = {
        id: uid("p"), reference: `ML-${String(db.properties.length + 1).padStart(4, "0")}`, owners: [], collaboratorIds: [],
        media: [], documents: [], units: [], rentalMode: "Completo", history: [], features: [], details: {}, fieldStatus: {}, notes: "",
        source: "manual", availabilityStatus: "Pendiente de confirmar", approvedForMarketing: false, archivedAt: null,
        createdAt: now(), updatedAt: now(), agentId: u.id, ...b,
      } as unknown as CoreState["properties"][number];
      p.history = [log("Alta de ficha")];
      db.properties.unshift(p);
      save();
      return ok(p);
    }
    const p = find(db.properties, seg[1], "Propiedad");
    if (M === "GET") return ok(p);
    if (M === "PATCH") {
      requirePerm(u, "edit");
      const before = JSON.stringify({ ...p, history: [], updatedAt: "" });
      Object.assign(p, b);
      if (JSON.stringify({ ...p, history: [], updatedAt: "" }) !== before) {
        p.updatedAt = now();
        p.history = [log(b.archivedAt ? "Archivada" : "Ficha actualizada"), ...p.history];
      }
      save();
      return ok(p);
    }
  }

  // ---- Contactos y leads ----
  if (seg[0] === "contacts") {
    if (seg[1] === "import") {
      requirePerm(u, "manageContacts", "edit");
      const rows = (b.rows as LeadRow[]) ?? [];
      const items = previewImport(rows, db.contacts, Number(b.firstLine ?? 2));
      if (seg[2] === "preview") return ok(items);
      if (seg[2] === "commit" && M === "POST") {
        const batch = uid("lote");
        let created = 0;
        let updated = 0;
        for (const it of items) {
          if (it.action === "error") continue;
          const patch = leadPatch(it.row);
          const note = it.row.notes ? [{ id: uid("n"), text: it.row.notes, author: u.name, createdAt: now() }] : [];
          if (it.action === "actualizar") {
            const c = find(db.contacts, it.existingId!, "Contacto");
            const { qualification, ...rest } = patch;
            Object.assign(c, rest, { qualification: { ...c.qualification, ...qualification }, importBatch: batch });
            c.notes = [...note, ...c.notes];
            c.history = [log("Actualizado por importación", it.changes?.join(", ")), ...c.history];
            updated++;
          } else {
            const c: Contact = {
              id: uid("c"), name: patch.name ?? `Lead ${it.row.phone}`, phone: String(it.row.phone ?? ""), phoneKey: it.key,
              email: patch.email ?? "", source: patch.source ?? "WhatsApp", status: "Nuevo",
              kind: patch.qualification.interest === "Venta" ? "Comprador" : "Inquilino", consent: false, tags: [],
              notes: note, history: [log("Importado desde Excel")], nextAction: null, language: patch.language,
              qualification: patch.qualification, importBatch: batch,
              assignedTo: db.settings.autoAssignLeads ? pickAgent(patch.qualification.zone) : undefined, createdAt: now(),
            };
            db.contacts.unshift(c);
            db.tasks.unshift({
              id: uid("t"), title: `Primera respuesta a ${c.name}`, date: new Date().toISOString().slice(0, 10), type: "Llamada",
              priority: c.qualification?.rating === "Alta" ? "Alta" : "Normal", status: "Pendiente", done: false, comments: [],
              contactId: c.id, assignedTo: c.assignedTo, createdAt: now(),
            });
            created++;
          }
        }
        save();
        return ok({ created, updated, errors: items.filter((i) => i.action === "error").length, batch });
      }
    }
    if (seg.length === 1 && M === "POST") {
      requirePerm(u, "manageContacts", "edit");
      const key = phoneKey(b.phone);
      if (key && db.contacts.some((c) => (c.phoneKey ?? phoneKey(c.phone)) === key))
        throw new ApiError(409, "Ya existe un contacto con ese teléfono.");
      const c = {
        id: uid("c"), phone: "", email: "", source: "Manual", status: "Nuevo", kind: "Inquilino", consent: false,
        tags: [], notes: [], history: [log("Alta de contacto")], nextAction: null, createdAt: now(), ...b, phoneKey: key,
      } as unknown as Contact;
      if (!c.assignedTo) c.assignedTo = db.settings.autoAssignLeads ? pickAgent(c.qualification?.zone) : u.id;
      db.contacts.unshift(c);
      save();
      return ok(c);
    }
    const c = find(db.contacts, seg[1], "Contacto");
    requirePerm(u, "manageContacts", "edit");
    if (seg[2] === "activity" && M === "POST") {
      c.history = [log(String(b.action ?? "Nota"), String(b.detail ?? "")), ...c.history];
      c.lastFollowupAt = now();
      save();
      return ok(c);
    }
    if (seg[2] === "next-action" && M === "POST") {
      c.nextAction = b.title ? { title: String(b.title), date: String(b.date ?? "") } : null;
      save();
      return ok(c);
    }
    if (M === "PATCH") {
      Object.assign(c, b);
      if (b.phone !== undefined) c.phoneKey = phoneKey(b.phone);
      save();
      return ok(c);
    }
  }

  // ---- Demandas ----
  // ---- Captación: prospectos de propietario ----
  if (seg[0] === "prospects") {
    requirePerm(u, "edit", "manageContacts");
    db.prospects ??= [];
    if (seg.length === 1 && M === "POST") {
      if (!String(b.ownerName ?? "").trim() && !String(b.phone ?? "").trim()) throw new ApiError(400, "Indica al menos el nombre o el teléfono del propietario.");
      const pr = {
        id: uid("pr"), ownerName: "", phone: "", address: "", zone: "", municipality: "", source: "Otro", stage: "Nuevo", notes: "",
        capturedBy: u.name, assignedTo: u.id, nextAction: null, ...b, history: [log("Prospecto creado")], createdAt: now(), updatedAt: now(),
      } as Prospect;
      db.prospects.unshift(pr);
      save();
      return ok(pr);
    }
    const pr = find(db.prospects, seg[1], "Prospecto");
    // Visita de valoración: tarea de captación en la agenda.
    if (seg[2] === "visit" && M === "POST") {
      const task = {
        id: uid("t"), title: `Valoración ${pr.address || pr.zone} · ${pr.ownerName || pr.phone}`, date: String(b.date ?? ""), type: "Captación",
        priority: "Normal", status: "Pendiente", done: false, comments: [], assignedTo: pr.assignedTo ?? u.id, createdAt: now(),
      } as unknown as CoreState["tasks"][number];
      db.tasks.unshift(task);
      pr.stage = "Visita de valoración";
      pr.nextAction = { title: "Visita de valoración", date: String(b.date ?? "") };
      pr.history = [log("Visita de valoración programada", String(b.date ?? "")), ...pr.history];
      pr.updatedAt = now();
      save();
      return ok(pr);
    }
    // Encargo firmado: el propietario pasa a contacto y el inmueble a la cartera (borrador).
    if (seg[2] === "convert" && M === "POST") {
      if (pr.propertyId) throw new ApiError(409, "Este prospecto ya está en la cartera.");
      const phoneKeyValue = phoneKey(pr.phone);
      let contact = phoneKeyValue ? db.contacts.find((c) => c.phoneKey === phoneKeyValue) : undefined;
      if (!contact) {
        contact = {
          id: uid("c"), name: pr.ownerName || pr.phone, phone: pr.phone, phoneKey: phoneKeyValue || undefined, email: pr.email ?? "", source: `Captación · ${pr.source}`,
          status: "Activo", kind: "Propietario", assignedTo: pr.assignedTo, consent: false, tags: ["Propietario"], notes: [], history: [log("Alta desde captación")], createdAt: now(),
        } as Contact;
        db.contacts.unshift(contact);
      }
      const n = db.properties.length + 1;
      const prop = {
        id: uid("p"), reference: `ML-C${String(n).padStart(4, "0")}`, title: `${pr.typology || "Inmueble"} en ${pr.zone || pr.municipality}`, description: "",
        address: pr.address, zone: pr.zone, municipality: pr.municipality, typology: pr.typology, operation: pr.operation ?? "", status: "Disponible",
        price: pr.valuation ?? pr.expectedPrice ?? null, priceStatus: "Pendiente", bedrooms: null, bathrooms: null, area: null, availability: "",
        availabilityStatus: "Pendiente de confirmar", availabilityPolicyDays: 15, approvedForMarketing: false, isOwnConfirmed: true,
        details: { capturedBy: pr.capturedBy ?? u.name, managedBy: db.users.find((x) => x.id === pr.assignedTo)?.name ?? u.name },
        fieldStatus: {}, features: [], rentalMode: "Completo", units: [], documents: [], publishOnWeb: false, publishAddress: false,
        owners: [{ id: uid("o"), contactId: contact.id, name: contact.name, phone: pr.phone, email: pr.email }], collaboratorIds: [],
        agentId: pr.assignedTo, notes: pr.notes, media: [], history: [log("Alta en cartera", "Encargo firmado desde captación")], source: "manual",
        archivedAt: null, createdAt: now(), updatedAt: now(),
      } as unknown as Property;
      db.properties.unshift(prop);
      Object.assign(pr, { stage: "Encargo firmado", propertyId: prop.id, contactId: contact.id, nextAction: null, updatedAt: now() });
      pr.history = [log("Encargo firmado", `Alta en cartera: ${prop.reference}`), ...pr.history];
      save();
      return ok(pr);
    }
    if (M === "PATCH") {
      if (b.stage && !PROSPECT_STAGES.includes(b.stage as Prospect["stage"])) throw new ApiError(400, "Etapa no válida.");
      if (b.stage && b.stage !== pr.stage) pr.history = [log(`Etapa: ${String(b.stage)}`, b.lostReason ? String(b.lostReason) : undefined), ...pr.history];
      delete b.history;
      delete b.propertyId;
      Object.assign(pr, b, { updatedAt: now() });
      save();
      return ok(pr);
    }
  }

  // ---- Embudo de cruces (propiedad ↔ demanda) ----
  if (seg[0] === "matches" && M === "POST") {
    requirePerm(u, "manageDemands", "edit");
    const stage = String(b.stage ?? "") as MatchStage;
    if (!MATCH_STAGES.includes(stage)) throw new ApiError(400, "Etapa del cruce no válida.");
    const p = find(db.properties, String(b.propertyId), "Propiedad");
    const d = find(db.demands, String(b.demandId), "Demanda");
    const contact = db.contacts.find((c) => c.id === d.contactId);
    const note = b.note ? String(b.note) : undefined;
    db.matchTracks ??= [];
    let t = db.matchTracks.find((x) => x.propertyId === p.id && x.demandId === d.id);
    if (!t) {
      t = { id: uid("mt"), propertyId: p.id, demandId: d.id, contactId: d.contactId, stage, history: [], createdAt: now(), updatedAt: now() };
      db.matchTracks.unshift(t);
    }
    t.stage = stage;
    if (note) t.note = note;
    t.updatedAt = now();
    t.history.unshift({ at: now(), by: u.name, stage, note });
    if (contact && ["Enviado", "Interesante", "Descartado"].includes(stage))
      contact.history = [log(`Cruce: ${stage}`, `${p.reference} · ${p.title}${note ? ` · ${note}` : ""}`), ...contact.history];
    // Visita u oferta: el cruce pasa al pipeline (oportunidad) y, si es visita, a la agenda.
    if (stage === "Visita" || stage === "Oferta") {
      let deal = db.deals.find((x) => x.result === "Abierta" && x.contactId === d.contactId && x.propertyId === p.id);
      if (!deal) {
        deal = {
          id: uid("deal"), title: `${p.title} · ${contact?.name ?? "cliente"}`, propertyId: p.id, contactId: d.contactId,
          operation: (p.operation || d.operation) as Deal["operation"], stage: "Contacto inicial", result: "Abierta",
          probability: STAGE_PROBABILITY["Contacto inicial"], amount: p.price, agentId: contact?.assignedTo ?? u.id,
          expectedFee: null, collectedFee: null, history: [log("Oportunidad creada", "Desde el embudo de cruces")], createdAt: now(),
        } as Deal;
        db.deals.unshift(deal);
      }
      t.dealId = deal.id;
      const to = stage === "Visita" ? "Visita agendada" : "Negociación";
      if (DEAL_STAGES.indexOf(deal.stage) < DEAL_STAGES.indexOf(to)) {
        deal.stage = to;
        deal.probability = Math.max(deal.probability, STAGE_PROBABILITY[to]);
        deal.history = [log(`Etapa: ${to}`, "Desde el embudo de cruces"), ...deal.history];
      }
      if (stage === "Visita") {
        const task = {
          id: uid("t"), title: `Visita ${p.reference} con ${contact?.name ?? "cliente"}`, date: String(b.visitDate || ""), type: "Visita",
          priority: "Normal", status: "Pendiente", done: false, comments: [], propertyId: p.id, contactId: d.contactId, dealId: deal.id,
          assignedTo: deal.agentId ?? u.id, reminder: { hoursBefore: db.settings.visitReminderHours ?? 24, channel: "WhatsApp" }, createdAt: now(),
        } as unknown as CoreState["tasks"][number];
        db.tasks.unshift(task);
        t.taskId = task.id;
      }
    }
    save();
    return ok(t);
  }

  if (seg[0] === "demands") {
    requirePerm(u, "manageDemands", "edit");
    if (seg.length === 1 && M === "POST") {
      const d = {
        id: uid("d"), operation: "Alquiler", budget: null, zones: [], anyZone: false, requiredTypes: [], anyType: true,
        minBedrooms: 0, minArea: 0, requiredFeatures: [], preferredFeatures: [], active: true, createdAt: now(), ...b,
      } as unknown as CoreState["demands"][number];
      db.demands.unshift(d);
      save();
      return ok(d);
    }
    const d = find(db.demands, seg[1], "Demanda");
    if (M === "PATCH") {
      Object.assign(d, b);
      save();
      return ok(d);
    }
  }

  // ---- Tareas y visitas ----
  if (seg[0] === "tasks") {
    requirePerm(u, "manageTasks", "edit");
    if (seg.length === 1 && M === "POST") {
      const t = {
        id: uid("t"), type: "Seguimiento", priority: "Normal", status: "Pendiente", done: false, comments: [],
        assignedTo: u.id, createdAt: now(), ...b,
      } as unknown as CoreState["tasks"][number];
      db.tasks.unshift(t);
      // Visita nueva con cliente y propiedad → la oportunidad pasa a «Visita agendada».
      if (t.type === "Visita") {
        const d = db.deals.find((x) => x.result === "Abierta" && x.contactId === t.contactId && x.propertyId === t.propertyId);
        if (d && d.stage === "Contacto inicial") {
          d.stage = "Visita agendada";
          d.probability = Math.max(d.probability, STAGE_PROBABILITY["Visita agendada"]);
          d.history = [log("Etapa: Visita agendada", "Automático al programar la visita"), ...d.history];
        }
      }
      save();
      return ok(t);
    }
    const t = find(db.tasks, seg[1], "Tarea");
    if (seg[2] === "comments" && M === "POST") {
      t.comments.push({ id: uid("n"), text: String(b.text ?? ""), author: u.name, createdAt: now() });
      save();
      return ok(t);
    }
    if (M === "PATCH") {
      Object.assign(t, b);
      if (b.done === true) t.status = "Completada";
      if (b.done === false && t.status === "Completada") t.status = "Pendiente";
      if (b.status) t.done = b.status === "Completada";
      // Visita completada → la oportunidad asociada pasa a «Visita realizada».
      if (t.done && t.type === "Visita") {
        const d = db.deals.find(
          (x) => x.result === "Abierta" && (x.id === t.dealId || (x.contactId === t.contactId && x.propertyId === t.propertyId)),
        );
        if (d && (d.stage === "Contacto inicial" || d.stage === "Visita agendada")) {
          d.stage = "Visita realizada";
          d.probability = Math.max(d.probability, STAGE_PROBABILITY["Visita realizada"]);
          d.history = [log("Etapa: Visita realizada", "Automático al completar la visita"), ...d.history];
        }
      }
      save();
      return ok(t);
    }
  }

  // ---- Oportunidades (pipeline) ----
  if (seg[0] === "deal-flow") {
    requirePerm(u, "edit", "manageTasks");
    if (seg.length === 1 && M === "POST") {
      const d = {
        id: uid("deal"), stage: "Contacto inicial", result: "Abierta", probability: STAGE_PROBABILITY["Contacto inicial"],
        expectedFee: null, collectedFee: null, history: [log("Oportunidad creada")], agentId: u.id, createdAt: now(), ...b,
      } as unknown as Deal;
      db.deals.unshift(d);
      save();
      return ok(d);
    }
    const d = find(db.deals, seg[1], "Oportunidad");
    if (M === "GET") return ok(d);
    if (M === "PATCH") {
      if (b.stage && b.stage !== d.stage) {
        d.history = [log(`Etapa: ${String(b.stage)}`), ...d.history];
        if (b.probability === undefined) b.probability = STAGE_PROBABILITY[b.stage as Deal["stage"]];
      }
      if (b.result && b.result !== d.result) {
        d.history = [log(String(b.result), b.lostReason ? String(b.lostReason) : undefined), ...d.history];
        if (b.result === "Ganada") {
          b.probability = 100;
          b.stage = "Cierre";
          // Al ganar: el inmueble (o la habitación) deja de estar disponible.
          const p = db.properties.find((x) => x.id === d.propertyId);
          if (p) {
            const unit = p.units?.find((x) => x.id === (b.unitId ?? d.unitId));
            if (unit) unit.status = "Alquilada";
            else p.status = (b.operation ?? d.operation) === "Venta" ? "Vendida" : "Alquilada";
          }
        }
        if (b.result === "Perdida") b.probability = 0;
      }
      if (!u.permissions.includes("confidential"))
        for (const k of ["expectedFee", "collectedFee", "invoiceExpected", "invoiceCollected", "agentPaidAt"]) delete b[k];
      Object.assign(d, b);
      save();
      return ok(d);
    }
  }

  // ---- Contratos ----
  if (seg[0] === "contracts") {
    requirePerm(u, "edit");
    if (seg.length === 1 && M === "POST") {
      const c = {
        id: uid("ct"), reference: nextContractReference(db.contracts), status: "Borrador", signatures: [], documents: [],
        createdAt: now(), ...b,
      } as unknown as CoreState["contracts"][number];
      db.contracts.unshift(c);
      save();
      return ok(c);
    }
    const c = find(db.contracts, seg[1], "Contrato");
    if (seg[2] === "schedule" && M === "POST") {
      requirePerm(u, "confidential");
      const add = rentSchedule(c, db.payments).map((p) => ({ ...p, id: uid("pay") }));
      db.payments.push(...add);
      save();
      return ok({ created: add.length });
    }
    if (seg[2] === "sign" && M === "POST") {
      const s = c.signatures[Number(b.index)];
      if (!s) throw new ApiError(400, "Firmante no encontrado.");
      s.signedAt = now();
      if (c.signatures.every((x) => x.signedAt)) {
        c.status = "Firmado";
        const p = db.properties.find((x) => x.id === c.propertyId);
        const unit = p?.units?.find((x) => x.id === c.unitId);
        if (unit && c.type.startsWith("Arrendamiento")) unit.status = "Alquilada";
      } else c.status = "Pendiente de firma";
      save();
      return ok(c);
    }
    if (M === "PATCH") {
      Object.assign(c, b);
      save();
      return ok(c);
    }
  }

  // ---- Finanzas ----
  if (seg[0] === "payments") {
    requirePerm(u, "confidential");
    const p = find(db.payments, seg[1], "Pago");
    if (M === "PATCH") {
      Object.assign(p, b);
      save();
      return ok(p);
    }
  }
  if (seg[0] === "invoices") {
    requirePerm(u, "confidential");
    if (seg.length === 1 && M === "POST") {
      const inv = {
        id: uid("inv"), number: nextInvoiceNumber(db.invoices.map((i) => i.number)), date: new Date().toISOString().slice(0, 10),
        vatPct: 21, status: "Emitida", ...b,
      } as unknown as CoreState["invoices"][number];
      db.invoices.unshift(inv);
      save();
      return ok(inv);
    }
    const inv = find(db.invoices, seg[1], "Factura");
    if (M === "PATCH") {
      Object.assign(inv, b);
      save();
      return ok(inv);
    }
  }

  // ---- Equipo ----
  if (seg[0] === "users") {
    requirePerm(u, "manageUsers", "confidential");
    if (seg.length === 1 && M === "POST") {
      requirePerm(u, "manageUsers");
      const nu = { id: uid("u"), active: true, createdAt: now(), permissions: [], ...b } as unknown as User;
      if (db.users.some((x) => x.username === nu.username)) throw new ApiError(409, "Ese usuario ya existe.");
      db.users.push(nu);
      save();
      return ok(nu);
    }
    const target = find(db.users, seg[1], "Usuario");
    if (M === "PATCH") {
      // Dirección ajusta zonas, metas y comisiones; los permisos solo administración.
      if (!u.permissions.includes("manageUsers")) for (const k of ["permissions", "role", "active", "username", "email"]) delete b[k];
      if (target.id === u.id && b.active === false) throw new ApiError(400, "No puedes desactivar tu propio acceso.");
      Object.assign(target, b);
      save();
      return ok(target);
    }
  }

  throw new ApiError(501, `Esta función aún no está disponible (${M} ${route}).`);
}
