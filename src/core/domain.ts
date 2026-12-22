// Reglas de negocio de ML CORE: roles, campos de ficha, calidad y cruces.
// Portadas de la lógica del CRM original (Dashboard, CadastreAddress, Matching).
import type {
  ProspectStage,
  MatchStage,
  MatchTrack,
  Demand,
  MatchResult,
  Permission,
  Property,
  Role,
} from "./types";

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Administración",
  manager: "Dirección",
  agent: "Comercial",
  assistant: "Asistente",
  atc: "ATC · Atención a clientes",
};

export const PERMISSION_LABEL: Record<Permission, string> = {
  publish: "Gestionar catálogo",
  confidential: "Ver información confidencial",
  manageUsers: "Gestionar equipo",
  export: "Preparar selecciones y fichas",
  edit: "Editar fichas",
  validateOwnCatalogue: "Validar comercialización propia y activación automática",
  manageContacts: "Gestionar clientes asignados",
  manageDemands: "Gestionar demandas asignadas",
  manageTasks: "Gestionar tareas y visitas asignadas",
};

export const ROLE_DEFAULT_PERMISSIONS: Record<Role, Permission[]> = {
  admin: Object.keys(PERMISSION_LABEL) as Permission[],
  manager: ["publish", "confidential", "export", "edit", "validateOwnCatalogue", "manageContacts", "manageDemands", "manageTasks"],
  agent: ["export", "edit", "manageContacts", "manageDemands", "manageTasks"],
  assistant: ["edit", "manageTasks"],
  atc: ["manageContacts", "manageDemands", "manageTasks"],
};

export const TYPOLOGIES = [
  "Piso", "Ático", "Apartamento", "Casa", "Chalet", "Villa", "Adosado", "Estudio", "Habitación", "Local", "Oficina", "Terreno", "Obra nueva",
];
const RESIDENTIAL = ["Piso", "Ático", "Apartamento", "Casa", "Chalet", "Villa", "Adosado", "Estudio", "Habitación", "Obra nueva"];
const IN_BUILDING = ["Piso", "Ático", "Apartamento", "Estudio", "Habitación", "Local", "Obra nueva"];

export const OPERATIONS = ["Alquiler", "Venta", "Alquiler temporal"] as const;
export const PROPERTY_STATUSES = ["Disponible", "Reservada", "Alquilada", "Vendida", "Retirada"] as const;
/** Embudo de oportunidades: contacto inicial → visita agendada → visita realizada → negociación → cierre. */
export const DEAL_STAGES = ["Contacto inicial", "Visita agendada", "Visita realizada", "Negociación", "Cierre"] as const;
/** Probabilidad de cierre por defecto al entrar en cada etapa (se puede ajustar a mano). */
export const STAGE_PROBABILITY: Record<(typeof DEAL_STAGES)[number], number> = {
  "Contacto inicial": 10,
  "Visita agendada": 25,
  "Visita realizada": 40,
  Negociación: 65,
  Cierre: 90,
};
export const LEAD_SOURCES = [
  "WhatsApp", "Facebook", "Instagram", "Página web", "Idealista", "Fotocasa", "Referido", "Llamada", "Oficina", "Relocation", "Otro",
];
export const DOCUMENT_KINDS = [
  "Escritura", "Nota simple", "Certificado energético", "Cédula de habitabilidad", "Recibo IBI", "Contrato",
  "Identificación", "Justificante de ingresos", "Otro",
] as const;
export const CONTRACT_TYPES = [
  "Arrendamiento de vivienda", "Arrendamiento de temporada", "Arrendamiento de habitación", "Compraventa",
  "Contrato de arras", "Encargo de venta", "Encargo de alquiler",
] as const;
export const CONTRACT_STATUSES = ["Borrador", "Pendiente de firma", "Firmado", "Finalizado", "Rescindido"] as const;
export const TASK_TYPES = ["Seguimiento", "Visita", "Llamada", "Documentación", "Captación", "Firma"] as const;
export const CONTACT_STATUSES = ["Nuevo", "Activo", "En negociación", "Cerrado", "Archivado"] as const;
export const CONTACT_KINDS = ["Comprador", "Inquilino", "Propietario", "Inversor", "Colaborador"] as const;
export const FEATURES = [
  "Terraza", "Garaje", "Piscina", "Ascensor", "Accesibilidad", "Amueblado", "Jardín", "Balcón", "Trastero", "Aire acondicionado",
];

export type FieldKind = "text" | "number" | "boolean";
export interface FieldDef {
  key: string;
  label: string;
  section: string;
  kind: FieldKind;
  required?: boolean;
  internal?: boolean;
  only?: string[];
}

/** Campos de la ficha completa, agrupados por sección (igual que el original). */
export const PROPERTY_FIELDS: FieldDef[] = [
  { key: "typology", label: "Tipo de inmueble", section: "Identificación", kind: "text", required: true },
  { key: "address", label: "Dirección", section: "Identificación", kind: "text", required: true },
  { key: "zone", label: "Zona", section: "Identificación", kind: "text", required: true },
  { key: "province", label: "Provincia", section: "Localización", kind: "text" },
  { key: "postalCode", label: "Código postal", section: "Localización", kind: "text" },
  { key: "floor", label: "Planta", section: "Edificio", kind: "text", required: true, only: IN_BUILDING },
  { key: "door", label: "Puerta", section: "Edificio", kind: "text", only: IN_BUILDING },
  { key: "lift", label: "Ascensor", section: "Edificio", kind: "boolean", required: true, only: IN_BUILDING },
  { key: "accessibility", label: "Accesibilidad", section: "Edificio", kind: "boolean", only: IN_BUILDING },
  { key: "constructionYear", label: "Año de construcción", section: "Edificio", kind: "number" },
  { key: "area", label: "Superficie construida", section: "Superficies", kind: "number", required: true },
  { key: "cadastralArea", label: "Superficie aportada por Catastro (m²)", section: "Superficies", kind: "number" },
  { key: "areaSource", label: "Origen y tipo de superficie", section: "Superficies", kind: "text" },
  { key: "usefulArea", label: "Superficie útil", section: "Superficies", kind: "number" },
  { key: "plotArea", label: "Superficie de parcela", section: "Superficies", kind: "number", only: ["Terreno", "Casa", "Chalet", "Villa", "Adosado"] },
  { key: "terraceArea", label: "Superficie de terraza", section: "Superficies", kind: "number" },
  { key: "bedrooms", label: "Dormitorios", section: "Distribución", kind: "number", required: true, only: RESIDENTIAL },
  { key: "bathrooms", label: "Baños", section: "Distribución", kind: "number", required: true, only: RESIDENTIAL },
  { key: "toilets", label: "Aseos", section: "Distribución", kind: "number" },
  { key: "livingRoom", label: "Salón", section: "Distribución", kind: "text", only: RESIDENTIAL },
  { key: "kitchen", label: "Cocina", section: "Distribución", kind: "text", only: RESIDENTIAL },
  { key: "gallery", label: "Galería", section: "Distribución", kind: "boolean", only: RESIDENTIAL },
  { key: "balconies", label: "Balcones", section: "Distribución", kind: "number", only: RESIDENTIAL },
  { key: "furnished", label: "Amueblado", section: "Equipamiento", kind: "boolean", only: RESIDENTIAL },
  { key: "appliances", label: "Electrodomésticos", section: "Equipamiento", kind: "text", only: RESIDENTIAL },
  { key: "airConditioning", label: "Aire acondicionado", section: "Equipamiento", kind: "boolean" },
  { key: "heating", label: "Calefacción", section: "Equipamiento", kind: "text" },
  { key: "orientation", label: "Orientación", section: "Equipamiento", kind: "text" },
  { key: "exterior", label: "Exterior o interior", section: "Equipamiento", kind: "text" },
  { key: "views", label: "Vistas", section: "Equipamiento", kind: "text" },
  { key: "terrace", label: "Terraza", section: "Extras", kind: "boolean" },
  { key: "garage", label: "Garaje", section: "Extras", kind: "boolean" },
  { key: "storage", label: "Trastero", section: "Extras", kind: "boolean" },
  { key: "parkingSpaces", label: "Plazas de garaje", section: "Extras", kind: "number" },
  { key: "cadastralReference", label: "Referencia catastral", section: "Localización", kind: "text" },
  { key: "pool", label: "Piscina", section: "Extras", kind: "boolean", only: RESIDENTIAL },
  { key: "garden", label: "Jardín", section: "Extras", kind: "boolean" },
  { key: "commonAreas", label: "Zonas comunes", section: "Extras", kind: "text" },
  { key: "security", label: "Seguridad", section: "Extras", kind: "text" },
  { key: "condition", label: "Conservación", section: "Estado", kind: "text" },
  { key: "renovations", label: "Reformas", section: "Estado", kind: "text" },
  { key: "energyCertificate", label: "Certificado energético", section: "Estado", kind: "text", required: true, only: RESIDENTIAL },
  { key: "price", label: "Precio", section: "Comercialización", kind: "number", required: true },
  { key: "includedExpenses", label: "Gastos incluidos", section: "Comercialización", kind: "text" },
  { key: "deposit", label: "Fianza", section: "Comercialización", kind: "number" },
  { key: "conditions", label: "Condiciones comerciales", section: "Comercialización", kind: "text" },
  { key: "requirements", label: "Requisitos para el inquilino", section: "Comercialización", kind: "text" },
  { key: "petsAllowed", label: "Admite mascotas", section: "Comercialización", kind: "boolean" },
  { key: "rentalDuration", label: "Duración del alquiler", section: "Comercialización", kind: "text" },
  { key: "capturedBy", label: "Captado por", section: "Gestión", kind: "text" },
  { key: "managedBy", label: "Gestionado por", section: "Gestión", kind: "text" },
  { key: "ownerNotes", label: "Propietario o agencia de origen", section: "Gestión interna", kind: "text", internal: true },
  { key: "fees", label: "Honorarios acordados", section: "Gestión interna", kind: "number", internal: true },
  { key: "authorizationEvidence", label: "Evidencia de autorización", section: "Gestión interna", kind: "text", internal: true },
  { key: "photosFolder", label: "Carpeta de fotos (Drive)", section: "Gestión interna", kind: "text", internal: true },
  { key: "photosExpected", label: "Fotos en la ficha de origen", section: "Gestión interna", kind: "number", internal: true },
  { key: "inmovillaCode", label: "Código Inmovilla", section: "Gestión interna", kind: "text", internal: true },
];

/** Campos que se guardan en la raíz de la propiedad (no en details). */
const TOP_LEVEL = new Set(["typology", "address", "zone", "area", "bedrooms", "bathrooms", "price"]);

export function fieldValue(p: Property, key: string): unknown {
  return TOP_LEVEL.has(key) ? (p as unknown as Record<string, unknown>)[key] : p.details?.[key];
}

export function fieldsFor(typology?: string, confidential = false): FieldDef[] {
  return PROPERTY_FIELDS.filter(
    (f) => (!f.only || !typology || f.only.includes(typology)) && (confidential || !f.internal),
  );
}

const filled = (v: unknown) => v !== null && v !== undefined && !(typeof v === "string" && v.trim() === "");

/** Calidad de ficha: qué campos obligatorios faltan y porcentaje completado. */
export function propertyQuality(p: Property, confidential = false) {
  const fields = fieldsFor(p.typology, confidential);
  const required = fields.filter((f) => f.required);
  const criticalMissing = required.filter((f) => !filled(fieldValue(p, f.key))).map((f) => f.label);
  const done = fields.filter((f) => filled(fieldValue(p, f.key))).length;
  const unconfirmed = required
    .filter((f) => filled(fieldValue(p, f.key)) && p.source !== "demo" && p.fieldStatus?.[f.key] !== "Confirmado")
    .map((f) => f.label);
  return {
    criticalMissing,
    unconfirmed,
    completion: fields.length ? Math.round((done / fields.length) * 100) : 0,
    hasPhotos: p.media.some((m) => m.type.startsWith("image/")),
  };
}

/** Caducidad de la confirmación de disponibilidad. */
export function availabilityReview(p: Property, now = Date.now()) {
  const days = typeof p.availabilityPolicyDays === "number" && p.availabilityPolicyDays > 0 ? p.availabilityPolicyDays : null;
  const confirmed = p.availabilityStatus === "Confirmada";
  const at = p.availabilityConfirmedAt ? Date.parse(p.availabilityConfirmedAt) : NaN;
  const expiresAt = days && confirmed && Number.isFinite(at) ? new Date(at + days * 864e5).toISOString() : undefined;
  const expired = !!(expiresAt && Date.parse(expiresAt) <= now);
  return { expiresAt, expired, needsReview: expired || !!(days && confirmed && !Number.isFinite(at)) };
}

// ---------- Cruces propiedad ↔ demanda (motor estricto del original) ----------

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const FEATURE_KEY: Record<string, string> = {
  terraza: "terrace", garaje: "garage", piscina: "pool", ascensor: "lift", accesibilidad: "accessibility",
  amueblado: "furnished", jardin: "garden", balcon: "balcony", trastero: "storage", aireacondicionado: "airConditioning",
};

function verified(p: Property, key: string, v: unknown) {
  return v != null && v !== "" && (p.source === "demo" || p.fieldStatus?.[key] === "Confirmado");
}

function hasFeature(p: Property, feature: string): boolean | null {
  const n = norm(feature);
  const fact = Object.entries(p.featureFacts ?? {}).find(([k]) => norm(k) === n);
  if (fact) return fact[1];
  const key = FEATURE_KEY[n.replace(/\s/g, "")];
  if (key && verified(p, key, p.details?.[key])) return p.details?.[key] === true;
  if (p.features.some((f) => norm(f) === n)) return p.source === "demo" ? true : null;
  return null;
}

export function matchPropertyDemand(p: Property, d: Demand): MatchResult {
  const ok: string[] = [], fail: string[] = [], missing: string[] = [], prefs: string[] = [];
  const av = availabilityReview(p);

  if (p.status !== "Disponible") fail.push(`Disponibilidad comercial: ${p.status || "sin estado"}`);
  else if (p.availabilityStatus !== "Confirmada") missing.push("Disponibilidad no confirmada");
  else if (av.needsReview) missing.push(av.expired ? "Confirmación de disponibilidad caducada" : "Fecha de confirmación pendiente");
  else ok.push("Disponibilidad confirmada y vigente");

  if (p.operation !== d.operation) fail.push("Operación distinta de la demanda");
  else ok.push("Operación compatible");

  if (!d.budget || d.budget <= 0) missing.push("Presupuesto máximo de la demanda sin definir");
  else if (!verified(p, "price", p.price) || /históric|histor|no vigente|discrepan|pendiente/i.test(p.priceStatus ?? ""))
    missing.push("Precio actual no verificado");
  else if ((p.price ?? 0) > d.budget) fail.push("Supera el presupuesto máximo");
  else ok.push("Dentro del presupuesto máximo");

  if (!d.anyZone && !d.zones.length) missing.push("Zonas de la demanda sin definir");
  else if (!d.anyZone) {
    if (!verified(p, "zone", p.zone)) missing.push("Zona del inmueble no verificada");
    else if (d.zones.some((z) => [p.zone, p.municipality ?? ""].some((v) => norm(v) === norm(z)))) ok.push("Zona aceptada");
    else fail.push("Zona no aceptada");
  }

  if (!d.anyType && !d.requiredTypes?.length) missing.push("Tipos de inmueble admitidos sin definir");
  else if (!d.anyType) {
    if (!verified(p, "typology", p.typology)) missing.push("Tipología no verificada");
    else if (d.requiredTypes.includes(p.typology ?? "")) ok.push("Tipología admitida");
    else fail.push("Tipología no admitida");
  }

  for (const [key, value, min, label] of [
    ["bedrooms", p.bedrooms, d.minBedrooms, "Habitaciones"],
    ["area", p.area, d.minArea, "Superficie"],
  ] as const) {
    if (!(min > 0)) continue;
    if (!verified(p, key, value)) missing.push(`${label} sin verificar`);
    else if ((value ?? 0) < min) fail.push(`${label} inferiores al mínimo`);
    else ok.push(`${label} suficientes`);
  }

  for (const f of d.requiredFeatures) {
    const has = hasFeature(p, f);
    if (has === null) missing.push(`${f}: sin confirmar`);
    else if (has) ok.push(`${f}: confirmado`);
    else fail.push(`${f}: no cumple requisito obligatorio`);
  }

  let unmetPrefs = 0;
  for (const f of d.preferredFeatures ?? []) {
    const has = hasFeature(p, f);
    prefs.push(`${f}: ${has === true ? "cumple" : has === false ? "no cumple" : "sin confirmar"}`);
    if (has !== true) unmetPrefs++;
  }

  const decision = fail.length
    ? "Descartado"
    : missing.length
      ? "Pendiente de verificar"
      : unmetPrefs
        ? "Parcialmente compatible"
        : "Compatible";

  return {
    propertyId: p.id,
    demandId: d.id,
    contactId: d.contactId,
    decision,
    reasons: [...ok, ...fail, ...missing],
    missing,
    failures: fail,
    preferences: prefs,
    score: decision === "Compatible" ? 100 : decision === "Parcialmente compatible" ? 80 : 0,
  };
}

export function allMatches(properties: Property[], demands: Demand[]) {
  return demands
    .filter((d) => d.active)
    .flatMap((d) => properties.filter((p) => !p.archivedAt).map((p) => matchPropertyDemand(p, d)));
}

export const MATCH_STAGES: MatchStage[] = ["Pendiente de valorar", "No enviado", "Enviado", "Descartado", "Interesante", "Visita", "Oferta"];

export interface FunnelRow {
  key: string;
  propertyId: string;
  demandId: string;
  contactId: string;
  stage: MatchStage;
  match?: MatchResult;
  track?: MatchTrack;
}

/**
 * Embudo de cruces: cada pareja no descartada (compatible, parcial o pendiente de verificar) de una demanda activa con una
 * propiedad disponible, más las que ya se han trabajado aunque la propiedad haya dejado de encajar.
 * Sin seguimiento, el cruce está «Pendiente de valorar».
 */
export function matchFunnel(properties: Property[], demands: Demand[], tracks: MatchTrack[] = []): FunnelRow[] {
  const open = properties.filter((p) => !p.archivedAt && (p.status === "Disponible" || p.status === "Reservada" || p.status === ""));
  const byKey = new Map(tracks.map((t) => [`${t.demandId}|${t.propertyId}`, t]));
  const rows = new Map<string, FunnelRow>();
  for (const m of allMatches(open, demands).filter((x) => x.decision !== "Descartado")) {
    const key = `${m.demandId}|${m.propertyId}`;
    const track = byKey.get(key);
    rows.set(key, { key, propertyId: m.propertyId, demandId: m.demandId, contactId: m.contactId, stage: track?.stage ?? "Pendiente de valorar", match: m, track });
  }
  for (const t of tracks) {
    const key = `${t.demandId}|${t.propertyId}`;
    if (!rows.has(key) && properties.some((p) => p.id === t.propertyId))
      rows.set(key, { key, propertyId: t.propertyId, demandId: t.demandId, contactId: t.contactId, stage: t.stage, track: t });
  }
  return [...rows.values()];
}

export function goodMatches(properties: Property[], demands: Demand[]) {
  return allMatches(properties, demands).filter(
    (m) => m.decision === "Compatible" || m.decision === "Parcialmente compatible",
  );
}

// ---------- Captación (prospectos de propietario) ----------
export const PROSPECT_STAGES: ProspectStage[] = ["Nuevo", "Contactado", "Visita de valoración", "Propuesta enviada", "Encargo firmado", "Descartado"];
export const PROSPECT_SOURCES = ["Particular en portal", "Cartel", "Referido", "Puerta fría", "Web", "Redes sociales", "Antiguo cliente", "Otro"];

// ---------- Visibilidad en la web pública (marilozada.com) ----------
/** Estados comerciales que la web muestra. Mismo criterio que la vista `public_catalogue` de Supabase. */
export const WEB_STATUSES = ["Disponible", "Reservada"];

/** ¿Se ve esta propiedad en marilozada.com? Y si no, por qué. */
export function webVisibility(p: Property): { visible: boolean; reason?: string } {
  if (p.archivedAt) return { visible: false, reason: "Está archivada" };
  if (isOffMarket(p)) return { visible: false, reason: "OFF MARKET | Cartera privada: nunca se publica en la web" };
  if (!p.approvedForMarketing) return { visible: false, reason: "Sin autorización de difusión" };
  if (p.publishOnWeb === false) return { visible: false, reason: "Desactivada en la web" };
  if (!WEB_STATUSES.includes(p.status)) return { visible: false, reason: `Estado «${p.status || "sin estado"}»: la web solo muestra Disponible o Reservada` };
  return { visible: true };
}

// ---------- OFF MARKET | Cartera privada ----------
/** Inmueble de colaborador o particular que no se publica: solo cruces y enlaces privados. */
export const isOffMarket = (p: Pick<Property, "details">) => p.details?.market === "Off market";
export const OFF_MARKET_SOURCES = ["Colaborador", "Particular"];
/** Qué permite la autorización del propietario registrada en la ficha. */
export function offMarketAuth(p: Pick<Property, "details">) {
  const d = p.details ?? {};
  return { date: d.authDate ? String(d.authDate) : "", share: d.authShare === true, photos: d.authPhotos === true, address: d.authAddress === true };
}
