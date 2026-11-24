// Datos de demostración de ML CORE.
// Propiedades: la cartera real de Inmovilla (cartera-real.json, 46 fichas) más las de prueba que no
// coinciden con ella. Personas, demandas, tareas y operaciones son ficticias.
// Ninguna persona real aparece aquí: no introducir datos personales de clientes en el modo demo.
import { ROLE_DEFAULT_PERMISSIONS } from "../core/domain";
import type { AutomationSettings, BotSettings, Contact, MatchTrack, Prospect, Contract, Conversation, Deal, Demand, Invoice, Payment, Property, Task, User } from "../core/types";
import { DEFAULT_BOT_CONFIG } from "../../supabase/functions/_shared/bot";
import cartera from "./cartera-real.json";
import carteraMlVlc from "./cartera-ml-vlc.json";
import { DEFAULT_TEMPLATES } from "../core/templates";

/** Contraseña común de los usuarios de demostración (solo modo demo, nunca en producción). */
export const DEMO_PASSWORD = "mlcore-demo";

const iso = (daysFromToday: number, hour?: number) => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromToday);
  if (hour === undefined) return d.toISOString().slice(0, 10);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};
const created = iso(-20, 10);

const month = iso(0).slice(0, 7);
export const seedUsers: User[] = [
  { id: "u-admin", name: "Administración ML", email: "admin@demo.mlcore", username: "admin", role: "admin" },
  { id: "u-dir", name: "Dirección ML", email: "direccion@demo.mlcore", username: "direccion", role: "manager" },
  { id: "u-ana", name: "Ana Comercial", email: "ana@demo.mlcore", username: "ana", role: "agent", phone: "+34 600 100 001", zones: ["Jávea/Xàbia", "El Arenal", "Campanar", "Costa Blanca"], commissionPct: 30, goals: [{ month, fees: 4000, deals: 3 }] },
  { id: "u-luis", name: "Luis Comercial", email: "luis@demo.mlcore", username: "luis", role: "agent", phone: "+34 600 100 002", zones: ["València", "Extramurs", "Algirós", "Alboraya", "La Patacona"], commissionPct: 30, goals: [{ month, fees: 5000, deals: 4 }] },
  { id: "u-atc", name: "Equipo ATC", email: "atc@demo.mlcore", username: "atc", role: "atc" },
].map((u) => ({
  ...u,
  role: u.role as User["role"],
  permissions: [...ROLE_DEFAULT_PERMISSIONS[u.role as User["role"]]],
  active: true,
  createdAt: created,
}));

type Base = {
  id: string; title: string; description: string; address: string; postalCode: string; province: string;
  municipality: string; zone: string; price: number; bedrooms: number; area: number; typology: string;
  bathrooms: number; floor: string; lift: boolean; features: string[]; agentId: string;
  mapPoint?: { lat: number; lng: number };
};

const bases: Base[] = [
  { id: "p-01793", title: "Piso en El Arenal", description: "Piso de 100 m² y 2 dormitorios en El Arenal, a un paseo de la playa.", address: "Avenida De la Llibertat, 42", postalCode: "03730", province: "Alicante", municipality: "Jávea/Xàbia", zone: "El Arenal", price: 1000, bedrooms: 2, area: 100, typology: "Piso", bathrooms: 2, floor: "2ª", lift: true, features: ["Terraza", "Piscina", "Aire acondicionado"], agentId: "u-ana" },
  { id: "p-01786", title: "Ático en Extramurs", description: "Ático de 89 m² y 2 dormitorios en Extramurs, junto al metro de Àngel Guimerà.", address: "Calle D'Àngel Guimerà, 71", postalCode: "46008", province: "Valencia", municipality: "València", zone: "Extramurs", price: 1900, bedrooms: 2, area: 89, typology: "Ático", bathrooms: 2, floor: "Ático", lift: true, features: ["Terraza", "Ascensor", "Aire acondicionado"], agentId: "u-luis" },
  { id: "p-1020", title: "Piso en Algirós", description: "Piso de 3 dormitorios en Algirós, entre la avenida Blasco Ibáñez y las universidades.", address: "Calle Dels Sants Just i Pastor, 155", postalCode: "46022", province: "Valencia", municipality: "València", zone: "Algirós", price: 1300, bedrooms: 3, area: 70, typology: "Piso", bathrooms: 1, floor: "4ª", lift: true, features: ["Ascensor", "Balcón"], agentId: "u-luis" },
  { id: "p-01419", title: "Piso en Campanar", description: "Piso de 85 m² y 2 dormitorios en Campanar, cerca del Jardín del Turia.", address: "Calle De Vicente Tormo Alfonso, 4", postalCode: "46015", province: "Valencia", municipality: "València", zone: "Campanar", price: 1610, bedrooms: 2, area: 85, typology: "Piso", bathrooms: 2, floor: "6ª", lift: true, features: ["Garaje", "Ascensor", "Amueblado"], agentId: "u-ana" },
  { id: "p-1075", title: "Piso en El Arenal", description: "Piso de 80 m² y 2 dormitorios en El Arenal, en una calle tranquila cerca del mar.", address: "Calle Lyon", postalCode: "03730", province: "Alicante", municipality: "Jávea/Xàbia", zone: "El Arenal", price: 950, bedrooms: 2, area: 80, typology: "Piso", bathrooms: 1, floor: "Bajo", lift: false, features: ["Terraza", "Jardín"], agentId: "u-ana" },
  { id: "p-1047", title: "Piso en La Patacona", description: "Piso de 80 m² y 2 dormitorios en La Patacona, a dos calles de la playa.", address: "Avinguda de Blasco Ibáñez, 9", postalCode: "46120", province: "Valencia", municipality: "Alboraya", zone: "La Patacona", price: 1500, bedrooms: 2, area: 80, typology: "Piso", bathrooms: 1, floor: "3ª", lift: true, features: ["Ascensor", "Balcón", "Aire acondicionado"], agentId: "u-luis", mapPoint: { lat: 39.4868, lng: -0.3279 } },
];

const FEATURE_DETAIL: Record<string, string> = {
  Terraza: "terrace", Garaje: "garage", Piscina: "pool", Ascensor: "lift", Amueblado: "furnished", Jardín: "garden",
  Trastero: "storage", "Aire acondicionado": "airConditioning",
};

const simulatedProperties: Property[] = bases.map((b, i) => {
  const details: Property["details"] = {
    province: b.province, postalCode: b.postalCode, floor: b.floor, lift: b.lift,
    energyCertificate: i % 2 ? "En trámite" : "E", rentalDuration: "Larga estancia", deposit: b.price * 2,
    petsAllowed: i % 3 === 0 ? true : i % 3 === 1 ? false : null,
    requirements: "Solvencia demostrable + seguro de impago",
  };
  for (const f of b.features) if (FEATURE_DETAIL[f]) details[FEATURE_DETAIL[f]] = true;
  return {
    id: b.id,
    reference: `ML-${b.id.slice(2)}`,
    title: b.title,
    description: b.description,
    address: b.address,
    zone: b.zone,
    municipality: b.municipality,
    typology: b.typology,
    operation: "Alquiler",
    status: i === 3 ? "Alquilada" : "Disponible",
    price: b.price,
    priceStatus: "Vigente",
    bedrooms: b.bedrooms,
    bathrooms: b.bathrooms,
    area: b.area,
    availability: "Inmediata",
    availabilityStatus: i === 2 ? "Pendiente de confirmar" : "Confirmada",
    availabilityConfirmedAt: iso(-3, 9),
    availabilityPolicyDays: 15,
    approvedForMarketing: i !== 2,
    isOwnConfirmed: true,
    details,
    fieldStatus: {},
    features: b.features,
    rentalMode: b.id === "p-1020" ? "Por habitaciones" : "Completo",
    units:
      b.id === "p-1020"
        ? [
            { id: "un-1020-1", kind: "Habitación", name: "Habitación 1 · exterior", area: 14, price: 480, status: "Alquilada", privateBathroom: true, furnished: true },
            { id: "un-1020-2", kind: "Habitación", name: "Habitación 2", area: 11, price: 420, status: "Disponible", furnished: true },
            { id: "un-1020-3", kind: "Habitación", name: "Habitación 3", area: 10, price: 400, status: "Disponible", furnished: true },
          ]
        : [],
    documents: [
      { id: `doc-${b.id}-ce`, kind: "Certificado energético", name: `CEE ${b.id}.pdf`, url: "", uploadedAt: created, uploadedBy: "Sistema", expiresAt: i === 0 ? iso(40) : iso(2400) },
    ],
    publishOnWeb: i !== 2,
    publishAddress: false,
    owners: [{ id: `o-${b.id}`, contactId: i === 0 ? "c-5" : undefined, name: i === 0 ? "Propietaria Simulada" : "Propietario (simulado)", notes: "Datos de contacto pendientes de autorización." }],
    collaboratorIds: [],
    agentId: b.agentId,
    notes: "",
    media: [],
    history: [{ id: `h-${b.id}`, at: created, by: "Sistema", action: "Alta en cartera", detail: "Importada del lote de inmuebles de prueba." }],
    source: "demo",
    portfolio: "cartera-demo-6",
    mapPoint: b.mapPoint,
    archivedAt: null,
    createdAt: created,
    updatedAt: created,
  } satisfies Property;
});

/**
 * Cartera real exportada de Inmovilla (scripts/importar_inmovilla.py), sin datos personales de
 * propietarios y sin fotos. Si una referencia coincide con una propiedad simulada, manda el dato
 * real y se conservan las habitaciones, documentos, agente y propietario simulados de los que
 * cuelgan las tareas, oportunidades y contratos de la demo.
 */
// Igual que en la base real: las fichas de Inmovilla (sin fotos) no se muestran en la web.
const real = [...(carteraMlVlc as unknown as Property[]), ...(cartera as unknown as Property[]).map((p) => ({ ...p, publishOnWeb: false }))];
export const seedProperties: Property[] = [
  ...real.map((r) => {
    const sim = simulatedProperties.find((s) => s.id === r.id);
    return sim
      ? { ...r, rentalMode: sim.rentalMode, units: sim.units, documents: sim.documents, owners: sim.owners, agentId: sim.agentId }
      : r;
  }),
  ...simulatedProperties.filter((s) => !real.some((r) => r.id === s.id)),
];

const contact = (c: Partial<Contact> & Pick<Contact, "id" | "name">): Contact => {
  const full: Contact = {
    phone: "", email: "", source: "Web", status: "Nuevo", kind: "Inquilino", consent: true, tags: [], notes: [],
    history: [], nextAction: null, createdAt: created, ...c,
  };
  full.phoneKey = full.phone.replace(/\D/g, "");
  return full;
};

export const seedContacts: Contact[] = [
  contact({ id: "c-1", name: "Clara Ejemplo", phone: "+34 600 000 001", email: "clara@ejemplo.test", language: "Español", source: "Web · formulario", status: "Activo", assignedTo: "u-ana", tags: ["Reubicación"], qualification: { interest: "Alquiler", occupants: "2 adultos", documentation: "NIE, contrato laboral", income: "Empleada, 2.800 €/mes", pets: "No", rating: "Alta", leadStatus: "Respondido", zone: "El Arenal", budget: 1100 }, lastFollowupAt: iso(-2, 12), history: [{ id: "ch-1", at: iso(-2, 12), by: "Ana Comercial", action: "Llamada", detail: "Busca 2 dormitorios cerca del mar." }], nextAction: { title: "Enviar selección de El Arenal", date: iso(1) } }),
  contact({ id: "c-2", name: "Tom Sample", phone: "+44 7700 900001", email: "tom@example.test", language: "Inglés", nationality: "Reino Unido", source: "Relocation", status: "Nuevo", assignedTo: "u-luis", tags: ["Relocation", "Familia"], createdAt: iso(-9, 10), qualification: { interest: "Alquiler", occupants: "2 adultos + 2 niños", pets: "Sí", rating: "Media", leadStatus: "Formulario enviado", zone: "Campanar" } }),
  contact({ id: "c-3", name: "Marta Prueba", phone: "+34 600 000 003", email: "marta@ejemplo.test", source: "Idealista", status: "En negociación", kind: "Inquilino", assignedTo: "u-luis", lastFollowupAt: iso(-1, 17), history: [{ id: "ch-3", at: iso(-1, 17), by: "Luis Comercial", action: "Visita", detail: "Le encaja el ático de Extramurs." }] }),
  contact({ id: "c-4", name: "Jan Demo", phone: "+31 6 00000004", email: "jan@example.test", language: "Neerlandés", source: "WhatsApp", status: "Nuevo", kind: "Comprador", tags: ["Inversión"], qualification: { interest: "Venta", rating: "Baja", leadStatus: "Sin respuesta", budget: 350000 } }),
  contact({ id: "c-6", name: "Inquilina Habitación", phone: "+34 600 000 006", source: "Idealista", status: "Cerrado", kind: "Inquilino", assignedTo: "u-luis", lastFollowupAt: iso(-1, 10) }),
  contact({ id: "c-7", name: "Inquilino Campanar", phone: "+34 600 000 007", source: "Página web", status: "Cerrado", kind: "Inquilino", assignedTo: "u-ana", lastFollowupAt: iso(-3, 10) }),
  contact({ id: "c-5", name: "Propietaria Simulada", phone: "+34 600 000 005", source: "Captación", status: "Activo", kind: "Propietario", assignedTo: "u-ana" }),
];

const demand = (d: Partial<Demand> & Pick<Demand, "id" | "contactId">): Demand => ({
  operation: "Alquiler", budget: null, zones: [], anyZone: false, requiredTypes: [], anyType: true, minBedrooms: 0,
  minArea: 0, requiredFeatures: [], preferredFeatures: [], active: true, createdAt: created, ...d,
});

export const seedDemands: Demand[] = [
  demand({ id: "d-1", contactId: "c-1", budget: 1100, zones: ["El Arenal"], minBedrooms: 2, preferredFeatures: ["Terraza"] }),
  demand({ id: "d-2", contactId: "c-2", budget: 1700, anyZone: false, zones: ["Campanar", "Algirós", "La Patacona"], minBedrooms: 2, requiredFeatures: ["Ascensor"], preferredFeatures: ["Garaje"] }),
  demand({ id: "d-3", contactId: "c-3", budget: 2000, zones: ["Extramurs"], requiredTypes: ["Ático"], anyType: false, minBedrooms: 2 }),
  demand({ id: "d-4", contactId: "c-4", operation: "Venta", budget: 350000, anyZone: true, minBedrooms: 3 }),
];

const task = (t: Partial<Task> & Pick<Task, "id" | "title" | "date">): Task => ({
  type: "Seguimiento", priority: "Normal", status: "Pendiente", done: false, comments: [], createdAt: created, ...t,
});

export const seedTasks: Task[] = [
  task({ id: "t-1", title: "Visita ático Extramurs con Marta", date: iso(1, 18), type: "Visita", propertyId: "p-01786", contactId: "c-3", assignedTo: "u-luis", priority: "Alta", reminder: { hoursBefore: 24, channel: "WhatsApp" } }),
  task({ id: "t-7", title: "Visita habitación 2 Algirós", date: iso(2, 12), type: "Visita", propertyId: "p-1020", contactId: "c-2", assignedTo: "u-luis", reminder: { hoursBefore: 24, channel: "WhatsApp" } }),
  task({ id: "t-2", title: "Confirmar disponibilidad del piso de Algirós", date: iso(-1), type: "Llamada", propertyId: "p-1020", assignedTo: "u-luis" }),
  task({ id: "t-3", title: "Enviar selección de El Arenal a Clara", date: iso(1), contactId: "c-1", assignedTo: "u-ana" }),
  task({ id: "t-4", title: "Fotos profesionales piso Campanar", date: iso(3), type: "Documentación", propertyId: "p-01419", assignedTo: "u-ana" }),
  task({ id: "t-5", title: "Primer contacto con Tom (relocation)", date: iso(0), type: "Llamada", contactId: "c-2", assignedTo: "u-luis", priority: "Alta" }),
  task({ id: "t-6", title: "Revisar contrato de arrendamiento Campanar", date: iso(-4), type: "Firma", propertyId: "p-01419", assignedTo: "u-dir", status: "Completada", done: true }),
];

export const seedDeals: Deal[] = [
  { id: "deal-1", title: "Alquiler ático Extramurs", propertyId: "p-01786", contactId: "c-3", operation: "Alquiler", stage: "Negociación", result: "Abierta", probability: 65, amount: 1900, expectedCloseDate: iso(10), agentId: "u-luis", expectedFee: 1900, collectedFee: 0, invoiceExpected: 2299, invoiceCollected: 0, history: [{ id: "dh-1", at: iso(-2, 10), by: "Luis Comercial", action: "Etapa: Negociación" }], createdAt: iso(-6, 10) },
  { id: "deal-2", title: "Alquiler piso Campanar", propertyId: "p-01419", contactId: "c-7", operation: "Alquiler", stage: "Cierre", result: "Ganada", probability: 100, amount: 1610, expectedCloseDate: iso(-5), agentId: "u-ana", expectedFee: 1610, collectedFee: 1610, invoiceExpected: 1948, invoiceCollected: 1948, history: [{ id: "dh-2", at: iso(-5, 10), by: "Ana Comercial", action: "Ganada" }], createdAt: iso(-25, 10) },
  { id: "deal-3", title: "Alquiler El Arenal (Clara)", propertyId: "p-01793", contactId: "c-1", operation: "Alquiler", stage: "Visita agendada", result: "Abierta", probability: 25, amount: 1000, expectedCloseDate: iso(20), agentId: "u-ana", expectedFee: 1000, collectedFee: 0, invoiceExpected: 1210, invoiceCollected: 0, history: [], createdAt: iso(-2, 10) },
  { id: "deal-4", title: "Habitación 1 Algirós", propertyId: "p-1020", unitId: "un-1020-1", contactId: "c-6", operation: "Alquiler", stage: "Cierre", result: "Ganada", probability: 100, amount: 480, expectedCloseDate: iso(-40), agentId: "u-luis", expectedFee: 480, collectedFee: 480, history: [], createdAt: iso(-60, 10), agentPaidAt: iso(-30, 10) },
  { id: "deal-5", title: "Compra inversión (Jan)", propertyId: "p-1075", contactId: "c-4", operation: "Venta", stage: "Contacto inicial", result: "Perdida", lostReason: "Busca compra y el inmueble es de alquiler", probability: 0, amount: null, agentId: "u-ana", expectedFee: null, collectedFee: null, history: [], createdAt: iso(-12, 10) },
];

export const seedContracts: Contract[] = [
  { id: "ct-1", reference: "CT-2026-0001", type: "Arrendamiento de vivienda", status: "Firmado", propertyId: "p-01419", contactId: "c-7", dealId: "deal-2", ownerName: "Propietario (simulado)", counterpartName: "Inquilino Campanar", startDate: iso(-330), endDate: iso(35), amount: 1610, deposit: 1610, paymentDay: 5, autoRenew: true, noticeDays: 30, signatures: [{ party: "Propiedad", name: "Propietario (simulado)", signedAt: iso(-332) }, { party: "Arrendatario", name: "Inquilino Campanar", signedAt: iso(-332) }], createdAt: iso(-335, 10) },
  { id: "ct-2", reference: "CT-2026-0002", type: "Arrendamiento de habitación", status: "Firmado", propertyId: "p-1020", unitId: "un-1020-1", contactId: "c-6", dealId: "deal-4", ownerName: "Propietario (simulado)", counterpartName: "Inquilina Habitación", startDate: iso(-60), endDate: iso(305), amount: 480, deposit: 480, paymentDay: 1, autoRenew: false, noticeDays: 30, signatures: [{ party: "Propiedad", name: "Propietario (simulado)", signedAt: iso(-61) }, { party: "Arrendatario", name: "Inquilina Habitación", signedAt: iso(-61) }], createdAt: iso(-62, 10) },
  { id: "ct-3", reference: "CT-2026-0003", type: "Encargo de alquiler", status: "Pendiente de firma", propertyId: "p-01793", contactId: "c-5", ownerName: "Propietaria Simulada", counterpartName: "Mari Lozada Real Estate", startDate: iso(0), endDate: iso(180), amount: 1000, deposit: 1000, signatures: [{ party: "Propiedad", name: "Propietaria Simulada" }, { party: "Agencia", name: "Mari Lozada Real Estate" }], createdAt: iso(-5, 10) },
];

const ym = (offset: number) => {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};

export const seedPayments: Payment[] = [
  ...[-2, -1, 0].map((o, i) => ({ id: `pay-1-${i}`, contractId: "ct-1", period: ym(o), amount: 1610, dueDate: `${ym(o)}-05`, paidAt: o < 0 ? `${ym(o)}-04` : undefined, paidAmount: o < 0 ? 1610 : undefined, method: o < 0 ? "Transferencia" : undefined })),
  ...[-2, -1, 0].map((o, i) => ({ id: `pay-2-${i}`, contractId: "ct-2", period: ym(o), amount: 480, dueDate: `${ym(o)}-01`, paidAt: o === -2 ? `${ym(o)}-01` : undefined, paidAmount: o === -2 ? 480 : undefined, method: o === -2 ? "Bizum" : undefined })),
];

export const seedInvoices: Invoice[] = [
  { id: "inv-1", number: "MLRE-2026-0001", date: iso(-5), customerName: "Propietario (simulado)", dealId: "deal-2", concept: "Honorarios de intermediación · alquiler piso Campanar", base: 1610, vatPct: 21, status: "Cobrada", paidAt: iso(-3) },
  { id: "inv-2", number: "MLRE-2026-0002", date: iso(-40), customerName: "Propietario (simulado)", dealId: "deal-4", concept: "Honorarios · habitación 1 Algirós", base: 397, vatPct: 21, status: "Emitida" },
];

export const seedSettings: AutomationSettings = {
  coldLeadDays: 7,
  contractNoticeDays: 60,
  visitReminderHours: 24,
  rentGraceDays: 5,
  autoAssignLeads: true,
  documentExpiryDays: 60,
  dismissed: [],
  messageTemplates: DEFAULT_TEMPLATES,
};

export const seedBot: BotSettings = {
  enabled: false,
  autoCreateLeads: false,
  saveLabels: ["Cliente", "Lead cualificado"],
  welcomeText: DEFAULT_BOT_CONFIG.welcomeText,
  handoffText: DEFAULT_BOT_CONFIG.handoffText,
  outOfHoursText: DEFAULT_BOT_CONFIG.outOfHoursText,
  hours: DEFAULT_BOT_CONFIG.hours,
  visitMinutes: DEFAULT_BOT_CONFIG.visitMinutes,
  maxRentShare: DEFAULT_BOT_CONFIG.maxRentShare,
  aiEnabled: false,
  channels: [
    { kind: "whatsapp", name: "WhatsApp Mari Lozada Real Estate", display: "+34 641 21 21 54", active: false },
    { kind: "instagram", name: "Instagram", display: "Sin conectar", active: false },
    { kind: "web", name: "Formularios de marilozada.com", display: "marilozada.com", active: false },
  ],
};

export const seedConversations: Conversation[] = [
  {
    id: "cv-1", channel: "web", externalUserId: "tom@example.test", displayName: "Tom Sample", contactId: "c-2", status: "Pendiente", mode: "humano",
    assignedTo: "u-luis", labels: ["Relocation"], unread: 1, lastMessageAt: iso(-1, 11),
    messages: [{ id: "m-1", direction: "in", author: "contacto", at: iso(-1, 11), body: "[Formulario «relocation»]\nNos mudamos a València en enero, somos 4. Buscamos 3 habitaciones cerca de un colegio internacional." }],
  },
  {
    id: "cv-2", channel: "instagram", externalUserId: "ig-demo-1", displayName: "@sofia.demo", status: "Abierta", mode: "bot", labels: [], unread: 1, lastMessageAt: iso(0, 9),
    messages: [{ id: "m-2", direction: "in", author: "contacto", at: iso(0, 9), body: "Hola! Vi vuestro reel del ático, ¿sigue disponible?" }],
  },
];

/** Seguimiento del embudo de cruces: vacío; todos los cruces empiezan «Pendiente de valorar». */
export const seedMatchTracks: MatchTrack[] = [];

/** Prospectos de captación simulados (personas ficticias). */
export const seedProspects: Prospect[] = [
  { id: "pr-1", ownerName: "Propietario Simulado Ruzafa", phone: "+34 600 200 001", address: "Calle Sueca", zone: "Russafa", municipality: "València", typology: "Piso", operation: "Alquiler", expectedPrice: 1400, source: "Particular en portal", stage: "Nuevo", capturedBy: "Ana Comercial", assignedTo: "u-ana", nextAction: { title: "Primera llamada", date: iso(0) }, notes: "Anuncio de particular en portal; 3 dormitorios.", history: [], createdAt: iso(-1, 9), updatedAt: iso(-1, 9) },
  { id: "pr-2", ownerName: "Propietaria Simulada Benimaclet", phone: "+34 600 200 002", address: "Calle Emilio Baró", zone: "Benimaclet", municipality: "València", typology: "Piso", operation: "Alquiler", expectedPrice: 1100, source: "Cartel", stage: "Contactado", capturedBy: "Luis Comercial", assignedTo: "u-luis", nextAction: { title: "Concretar visita de valoración", date: iso(1) }, notes: "", history: [], createdAt: iso(-6, 9), updatedAt: iso(-3, 9) },
  { id: "pr-3", ownerName: "Propietario Simulado Jávea", phone: "+34 600 200 003", address: "Partida Cap Martí", zone: "Cap Martí", municipality: "Jávea/Xàbia", typology: "Villa", operation: "Venta", expectedPrice: 950000, valuation: 890000, source: "Referido", stage: "Propuesta enviada", capturedBy: "Ana Comercial", assignedTo: "u-ana", nextAction: { title: "Respuesta a la propuesta de encargo", date: iso(3) }, notes: "Pide exclusiva de 6 meses como máximo.", history: [], createdAt: iso(-15, 9), updatedAt: iso(-2, 9) },
];
