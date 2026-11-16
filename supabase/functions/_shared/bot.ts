// Cerebro del bot de ML CORE (WhatsApp / Instagram / web).
//
// Es una función pura: recibe el mensaje, el estado de la conversación y los datos del CRM
// (propiedades, huecos de agenda, ajustes) y devuelve qué responder, el nuevo estado y qué
// acciones debe hacer el CRM (guardar lead, agendar visita, pasar a una persona, etiquetar).
// No llama a ninguna API ni base de datos, así que el MISMO archivo se usa en:
//   · el servidor (supabase/functions/meta-webhook) con mensajes reales, y
//   · el simulador del CRM (Conversaciones → Simular), para afinar el guion sin riesgo.
// Regla de oro: el bot nunca inventa datos de un piso; solo usa lo que hay en la ficha.
// Sin imports a propósito (compatible con Deno y con Vite).

export interface BotProperty {
  id: string;
  reference: string;
  title: string;
  zone: string;
  municipality: string;
  address?: string;
  publishAddress?: boolean;
  typology?: string;
  operation: string;
  status: string;
  price: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  area: number | null;
  features: string[];
  description: string;
  availability?: string;
  /** null/undefined = no consta en la ficha (el bot lo dirá así). */
  petsAllowed?: boolean | null;
  furnished?: boolean | null;
  lift?: boolean | null;
  floor?: string;
  requirements?: string;
  units?: { name: string; price: number | null; status: string }[];
}

export interface BotConfig {
  welcomeText: string;
  handoffText: string;
  outOfHoursText: string;
  hours: { days: number[]; from: string; to: string };
  visitMinutes: number;
  /** La renta no debería superar este porcentaje de los ingresos (0.40 = 40 %). */
  maxRentShare: number;
  webUrl: string;
}

export const DEFAULT_BOT_CONFIG: BotConfig = {
  welcomeText:
    "Gracias por escribirnos, te estás comunicando con Mari Lozada Real Estate. Trabajamos con el objetivo de responder en un máximo de 10 minutos, aunque en momentos puntuales puede ser algo más. ¡Estamos manos a la obra para atenderte lo antes posible!",
  handoffText: "Te paso con una persona del equipo para que te atienda personalmente. En breve te escribimos por aquí.",
  outOfHoursText: "Ahora mismo estamos fuera de horario, pero he guardado tu consulta y el equipo te responderá en cuanto abramos.",
  hours: { days: [1, 2, 3, 4, 5], from: "09:30", to: "19:00" },
  visitMinutes: 45,
  maxRentShare: 0.4,
  webUrl: "https://www.marilozada.com/",
};

/** Lo que el bot va recogiendo. Mismos campos que la cualificación del lead en el CRM. */
export interface BotData {
  name?: string;
  interest?: "Alquiler" | "Venta";
  propertyOfInterest?: string;
  occupants?: string;
  documentation?: string;
  income?: string;
  incomeAmount?: number;
  pets?: "Sí" | "No";
  guarantees?: string;
  rating?: "Alta" | "Media" | "Baja";
  budget?: number;
  zone?: string;
  bedrooms?: number;
  moveIn?: string;
}

export type BotStep = "inicio" | "eligiendo" | "cualificando" | "perfilando" | "agendando" | "agendado" | "humano" | "descartado";

export interface BotState {
  step: BotStep;
  greeted: boolean;
  propertyId?: string;
  candidates?: string[];
  offeredSlots?: string[];
  visitAt?: string;
  /** Veces seguidas que el bot no ha entendido o ha tenido que repreguntar. */
  misses: number;
  data: BotData;
}

export const INITIAL_STATE: BotState = { step: "inicio", greeted: false, misses: 0, data: {} };

export type BotAction =
  | { type: "save_lead"; data: BotData; propertyId?: string; reason: string }
  | { type: "schedule_visit"; propertyId: string; at: string }
  | { type: "handoff"; reason: string }
  | { type: "label"; label: string };

export interface BotInput {
  text: string;
  now: Date;
  state?: BotState | null;
  properties: BotProperty[];
  /** Huecos libres de agenda (ISO), calculados por el CRM con suggestSlots(). */
  slots: string[];
  config?: Partial<BotConfig>;
  contactName?: string;
  /** Pistas opcionales de una IA (intención o datos ya extraídos). Si no hay, se usan las reglas. */
  hints?: { data?: Partial<BotData>; propertyId?: string; wantsHuman?: boolean };
}

export interface BotResult {
  replies: string[];
  state: BotState;
  actions: BotAction[];
}

// ----------------------------------------------------------------------------
// Textos (salen de los mensajes que ya usa la agencia)
// ----------------------------------------------------------------------------

export const QUALIFICATION_TEXT = [
  "Coméntame acerca de tu perfil, por favor:",
  "",
  "1️⃣ ¿Quiénes vivirán?: número de adultos/niños y relación entre ellos.",
  "2️⃣ Tipo de documentación: DNI, NIE, pasaporte o visado.",
  "3️⃣ Ingresos: actividad laboral y cantidad demostrable.",
  "4️⃣ Mascotas: ¿tienes? Envíanos una foto si es posible.",
  "5️⃣ Garantías: ¿tienes contrato, eres autónomo o pensionista? Si no, ¿puedes pagar meses por adelantado o aportar avalista/aval bancario?",
  "",
  "⚠️ Este formulario es solo para confirmar compatibilidad con el piso.",
  "",
  "¡Gracias!",
].join("\n");

export const profileText = (webUrl: string) =>
  [
    "Para enviarte opciones ajustadas a tus necesidades, por favor responde estas preguntas:",
    "",
    "• Duración del alquiler (largo/corto plazo):",
    "• Mínimo de habitaciones y baños:",
    "• Tipo de amueblado (completo/parcial/vacío):",
    "• Ubicación preferida (Valencia capital/cercanías):",
    "• Presupuesto máximo mensual:",
    "• Fecha estimada de mudanza:",
    "• Situación laboral y disponibilidad de aval o pago anticipado:",
    "• Número de personas y tipo de documentación:",
    "• ¿Tienen mascotas?",
    "",
    `Gracias por tu colaboración. Puedes ver opciones en nuestra web ${webUrl} Si alguna te interesa, avísame y la revisamos. ¡Estoy aquí para ayudarte! 💪🏻`,
  ].join("\n");

const euro = (n: number | null | undefined) => (typeof n === "number" ? `${n.toLocaleString("es-ES")} €` : "a consultar");
const yesNo = (v: boolean | null | undefined) => (v === true ? "Sí" : v === false ? "No" : "A confirmar");

/** Ficha del piso para enviar por chat (mismo formato que usa la agencia). Solo datos de la ficha. */
export function propertyCard(p: BotProperty): string {
  const rent = p.operation !== "Venta";
  const lines = [
    `✨ ${p.title.toUpperCase()} · Ref. ${p.reference}`,
    "",
    `📍 Ubicación: ${p.publishAddress && p.address ? `${p.address}, ` : ""}${[p.zone, p.municipality].filter(Boolean).join(", ")}`,
    p.typology ? `🏠 Tipo: ${p.typology}` : "",
    p.area ? `📐 Superficie: ${p.area} m²` : "",
    p.bedrooms != null ? `🛏️ Habitaciones: ${p.bedrooms}` : "",
    p.bathrooms != null ? `🚿 Baños: ${p.bathrooms}` : "",
    p.floor ? `🏢 Planta: ${p.floor}` : "",
    p.lift != null ? `🛗 Ascensor: ${yesNo(p.lift)}` : "",
    p.furnished != null ? `🛋️ Amueblado: ${yesNo(p.furnished)}` : "",
    p.features.length ? `✨ Destaca: ${p.features.join(", ")}` : "",
    "",
    p.description,
    "",
    p.availability ? `📅 Disponibilidad: ${p.availability}` : "",
    `💰 Precio: ${euro(p.price)}${rent && p.price ? "/mes" : ""}`,
    p.requirements ? `📋 Requisitos: ${p.requirements}` : "",
    p.petsAllowed != null ? `🐾 Mascotas: ${p.petsAllowed ? "Se admiten" : "No se admiten"}` : "",
  ];
  const rooms = (p.units ?? []).filter((u) => u.status === "Disponible");
  if (rooms.length) lines.push("", "Habitaciones disponibles:", ...rooms.map((u) => `• ${u.name}: ${euro(u.price)}/mes`));
  return lines.filter((l, i, a) => l !== "" || (a[i - 1] !== "" && i > 0)).join("\n").trim();
}

// ----------------------------------------------------------------------------
// Entender el mensaje (reglas; una IA puede añadir pistas en input.hints)
// ----------------------------------------------------------------------------

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const has = (t: string, re: RegExp) => re.test(t);

const RE = {
  human: /\b(agente|persona|humano|asesor|asesora|operador|hablar con|llamadme|llamame|llamenme|que me llamen|una llamada)\b/,
  visit: /\b(visita|visitar|verlo|verla|ver el piso|ver la casa|ver el inmueble|cita|quedar)\b/,
  search: /\b(busco|buscando|buscamos|necesito|quiero alquilar|quiero comprar|me interesa alquilar|opciones|algun piso|que teneis|que tienen)\b/,
  price: /\b(precio|cuanto cuesta|cuanto vale|cuanto es|renta|mensualidad)\b/,
  available: /\b(disponible|sigue libre|esta libre|libre todavia|aun disponible)\b/,
  pets: /\b(mascota|mascotas|perro|perra|gato|gata|animal|animales)\b/,
  where: /\b(donde esta|direccion|ubicacion|que zona|en que zona|por donde)\b/,
  reqs: /\b(requisito|requisitos|condiciones|fianza|que piden|que documentacion|seguro de impago)\b/,
  thanks: /^(muchas )?(gracias|ok|vale|perfecto|genial|de acuerdo|estupendo)[\s.!👍🙏]*$/,
  change: /\b(cancelar|cancela|cambiar|cambio|no puedo|otro dia|otra hora|reprogramar|anular)\b/,
  no: /^(no|ninguno|ninguna|no gracias|ya no)[\s.!]*$/,
};

/** Busca de qué inmueble habla el mensaje: por referencia o por zona/título. */
export function detectProperties(text: string, properties: BotProperty[]): BotProperty[] {
  const t = norm(text);
  const live = properties.filter((p) => p.status === "Disponible" || p.status === "Reservada");
  const byRef = live.filter((p) => {
    const ref = norm(p.reference);
    const digits = ref.replace(/\D/g, "");
    return t.includes(ref) || (digits.length >= 4 && new RegExp(`(^|\\D)${digits}(\\D|$)`).test(t));
  });
  if (byRef.length) return byRef;
  const words = (s: string) => norm(s).split(/[^a-z0-9]+/).filter((w) => w.length > 3 && !["piso", "casa", "para", "calle"].includes(w));
  const scored = live
    .map((p) => {
      const zone = [...words(p.zone), ...words(p.municipality)];
      const title = words(p.title);
      const score = zone.filter((w) => t.includes(w)).length * 2 + title.filter((w) => t.includes(w)).length + (p.typology && t.includes(norm(p.typology)) ? 1 : 0);
      return { p, score, zoneHit: zone.some((w) => t.includes(w)) };
    })
    .filter((x) => x.zoneHit);
  if (!scored.length) return [];
  const top = Math.max(...scored.map((x) => x.score));
  return scored.filter((x) => x.score === top).map((x) => x.p);
}

const NUMBER_WORDS: Record<string, number> = { un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6 };

function amount(text: string): number | undefined {
  const m = text.match(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,6})(?:[.,]\d{1,2})?\s*(?:€|euros?|eur|e\b|al mes|mensual|netos?|brutos?)/i) ?? text.match(/(?:unos|sobre|aprox\w*|gano|ganamos|ingresos? de|cobro|cobramos)\s*(\d{1,3}(?:[.\s]\d{3})+|\d{3,6})/i);
  if (!m) return undefined;
  const n = Number(m[1].replace(/[.\s]/g, ""));
  return Number.isFinite(n) && n >= 300 ? n : undefined;
}

function parsePets(t: string): "Sí" | "No" | undefined {
  if (/\b(sin|no tengo|no tenemos|ninguna|no hay|cero)\s+(mascotas?|animales?|perros?|gatos?)\b/.test(t) || /\bmascotas?\s*[:\-]?\s*(no|ninguna)\b/.test(t)) return "No";
  if (/\b(perro|perra|perrito|gato|gata|gatito|conejo|loro)s?\b/.test(t) || /\b(tengo|tenemos|con)\s+(una?\s+)?mascotas?\b/.test(t) || /\bmascotas?\s*[:\-]?\s*si\b/.test(t)) return "Sí";
  return undefined;
}

/**
 * Extrae la cualificación de una respuesta libre. Entiende respuestas numeradas («1. Dos adultas
 * 2. NIE…») y también frases sueltas. Lo que no reconoce, no lo inventa: queda sin rellenar.
 */
export function parseQualification(text: string): Partial<BotData> {
  const out: Partial<BotData> = {};
  const numbered: Record<number, string> = {};
  // Emojis 1️⃣…5️⃣ y listas en una sola línea («1. Yo sola 2. DNI 3. …») → una respuesta por línea.
  const clean = text.replace(/([1-5])️?⃣/g, "\n$1. ").replace(/(^|\s)([1-5])\s*[.)]\s+(?=\S)/g, "\n$2. ");
  for (const m of clean.matchAll(/(?:^|\n)\s*([1-5])\s*[.):\-]\s*([^\n]+(?:\n(?!\s*[1-5]\s*[.):\-])[^\n]+)*)/g)) numbered[Number(m[1])] = m[2].trim();
  const t = norm(text);

  if (numbered[1]) out.occupants = numbered[1];
  else {
    const m = t.match(/\b(\d+|un|una|uno|dos|tres|cuatro|cinco|seis)\s+(adult\w*|personas?)\b[^.\n]{0,60}/) ?? t.match(/\b(somos|seriamos|viviriamos|viviremos)\s+[^.,\n]{3,60}/) ?? t.match(/\b(pareja|yo sol[oa]|familia)\b[^.,\n]{0,40}/);
    if (m) out.occupants = m[0].trim();
  }
  if (numbered[2]) out.documentation = numbered[2];
  else {
    const docs = ["dni", "nie", "pasaporte", "visado", "tie"].filter((d) => new RegExp(`\\b${d}\\b`).test(t));
    if (docs.length) out.documentation = docs.map((d) => d.toUpperCase()).join(", ");
  }
  const incomeSource = numbered[3] ?? text;
  const amt = amount(incomeSource);
  if (numbered[3]) out.income = numbered[3];
  else if (amt || /\b(trabajo|trabajamos|empleado|empleada|autonomo|autonoma|funcionari\w+|pensionista|estudiante|contrato)\b/.test(t)) {
    const m = text.match(/[^.\n]*(trabaj|emplead|aut[oó]nom|funcionari|pensionista|estudiante|contrato|€|euros)[^.\n]*/i);
    if (m) out.income = m[0].trim();
  }
  if (amt) out.incomeAmount = amt;
  const pets = parsePets(norm(numbered[4] ?? "")) ?? (numbered[4] ? (/^(no|sin|ningun)/.test(norm(numbered[4])) ? "No" : /^(si|tengo|un|una|dos)/.test(norm(numbered[4])) ? "Sí" : undefined) : parsePets(t));
  if (pets) out.pets = pets;
  if (numbered[5]) out.guarantees = numbered[5];
  else {
    const m = text.match(/[^.\n]*(contrato (laboral |de trabajo )?indefinido|indefinid[oa]|aval(ista)?|meses? por adelantado|seguro de impago|n[oó]minas?|pensionista|funcionari)[^.\n]*/i);
    if (m) out.guarantees = m[0].trim();
  }
  return out;
}

/** Extrae lo básico de una búsqueda general (presupuesto, habitaciones, zona, mascotas). */
export function parseProfile(text: string, properties: BotProperty[]): Partial<BotData> {
  const t = norm(text);
  const out: Partial<BotData> = {};
  const budget = t.match(/(?:presupuesto|maximo|hasta|tope)[^\d]{0,25}(\d{1,3}(?:[.\s]\d{3})+|\d{3,7})/) ?? t.match(/(\d{1,3}(?:[.\s]\d{3})+|\d{3,7})\s*(?:€|euros?|eur)/);
  if (budget) out.budget = Number(budget[1].replace(/[.\s]/g, ""));
  const beds = t.match(/(\d+|una|dos|tres|cuatro|cinco)\s*(?:hab\w*|dormitorios?|cuartos?)/);
  if (beds) out.bedrooms = NUMBER_WORDS[beds[1]] ?? Number(beds[1]);
  const zones = [...new Set(properties.flatMap((p) => [p.zone, p.municipality]))].filter((z) => z && t.includes(norm(z).split(/[\/,]/)[0].trim()));
  if (zones.length) out.zone = zones.join(", ");
  if (/\b(comprar|compra|venta|invertir|inversion)\b/.test(t)) out.interest = "Venta";
  else if (/\b(alquil\w+|arrend\w+|rentar)\b/.test(t)) out.interest = "Alquiler";
  const pets = parsePets(t);
  if (pets) out.pets = pets;
  return out;
}

// ----------------------------------------------------------------------------
// Compatibilidad y agenda
// ----------------------------------------------------------------------------

export interface Fit {
  verdict: "compatible" | "revisar" | "incompatible";
  rating: "Alta" | "Media" | "Baja";
  reasons: string[];
  missing: string[];
}

/** ¿Encaja el perfil con el piso? Solo descarta por reglas claras de la ficha (p. ej. mascotas). */
export function evaluateFit(p: BotProperty, d: BotData, cfg: BotConfig): Fit {
  const reasons: string[] = [];
  const missing: string[] = [];
  let verdict: Fit["verdict"] = "compatible";
  if (!d.occupants) missing.push("quiénes vivirán");
  if (!d.documentation) missing.push("tipo de documentación");
  if (!d.income && !d.incomeAmount) missing.push("ingresos");
  if (!d.pets) missing.push("si tienes mascotas");
  if (!d.guarantees) missing.push("garantías (contrato, aval o pago por adelantado)");

  if (d.pets === "Sí" && p.petsAllowed === false) {
    verdict = "incompatible";
    reasons.push("El propietario no admite mascotas");
  }
  if (verdict !== "incompatible" && d.incomeAmount && p.price && p.operation !== "Venta") {
    if (p.price > d.incomeAmount * cfg.maxRentShare) {
      verdict = "revisar";
      reasons.push(`La renta supera el ${Math.round(cfg.maxRentShare * 100)} % de los ingresos indicados`);
    } else reasons.push("Ingresos suficientes para la renta");
  }
  const solid = /indefinid|funcionari|pensionista|aval|adelantado|seguro de impago/i.test(d.guarantees ?? "");
  const rating: Fit["rating"] = verdict === "incompatible" ? "Baja" : verdict === "compatible" && solid && !missing.length ? "Alta" : "Media";
  return { verdict, rating, reasons, missing };
}

function madridParts(d: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", weekday: "short", hour12: false }).formatToParts(d);
  const g = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { y: +g("year"), m: +g("month"), d: +g("day"), h: +g("hour") % 24, min: +g("minute"), dow: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(g("weekday")) };
}

/** Hora de Madrid → instante UTC (funciona igual en el navegador y en el servidor). */
function madridToDate(y: number, m: number, d: number, h: number, min: number): Date {
  const guess = new Date(Date.UTC(y, m - 1, d, h, min));
  const p = madridParts(guess);
  const shown = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min);
  return new Date(guess.getTime() - (shown - guess.getTime()));
}

export function isBusinessHours(now: Date, cfg: BotConfig): boolean {
  const p = madridParts(now);
  const hm = `${String(p.h).padStart(2, "0")}:${String(p.min).padStart(2, "0")}`;
  return cfg.hours.days.includes(p.dow) && hm >= cfg.hours.from && hm <= cfg.hours.to;
}

/**
 * Propone huecos de visita: próximos días laborables, dentro del horario, con 18 h de margen
 * y sin pisar las citas que ya tiene el agente (busy = fechas ISO ocupadas).
 */
export function suggestSlots(busy: string[], config: Partial<BotConfig> | undefined, now: Date, count = 3): string[] {
  const cfg = { ...DEFAULT_BOT_CONFIG, ...config };
  const taken = busy.map((b) => Date.parse(b)).filter(Number.isFinite);
  const out: string[] = [];
  const candidates = ["10:00", "12:00", "17:00", "18:00"].filter((h) => h >= cfg.hours.from && h <= cfg.hours.to);
  for (let i = 1; i <= 14 && out.length < count; i++) {
    const day = madridParts(new Date(now.getTime() + i * 864e5));
    if (!cfg.hours.days.includes(day.dow)) continue;
    // Alterna mañana/tarde para ofrecer variedad.
    const order = out.length % 2 === 0 ? candidates : [...candidates].reverse();
    for (const hm of order) {
      const [h, min] = hm.split(":").map(Number);
      const at = madridToDate(day.y, day.m, day.d, h, min);
      if (at.getTime() - now.getTime() < 18 * 36e5) continue;
      if (taken.some((b) => Math.abs(b - at.getTime()) < cfg.visitMinutes * 6e4)) continue;
      out.push(at.toISOString());
      break;
    }
  }
  return out;
}

export const slotLabel = (iso: string) =>
  new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

function pickSlot(text: string, offered: string[]): string | undefined {
  const t = norm(text);
  const n = t.match(/^\s*(?:la |el |opcion )?([1-9])\b/) ?? t.match(/\b(?:la|el|opcion)\s+([1-9])\b/);
  if (n && offered[Number(n[1]) - 1]) return offered[Number(n[1]) - 1];
  const ord = [/\bprimer[ao]?\b/, /\bsegund[ao]\b/, /\btercer[ao]?\b/].findIndex((r) => r.test(t));
  if (ord >= 0 && offered[ord]) return offered[ord];
  const hits = offered.filter((iso) => {
    const label = norm(slotLabel(iso));
    const weekday = label.split(",")[0];
    const hour = label.match(/(\d{1,2}):(\d{2})/);
    const dayOk = t.includes(weekday);
    const hourOk = hour ? new RegExp(`\\b${Number(hour[1])}(:${hour[2]}|h| h|\\b)`).test(t) : false;
    return dayOk || (hourOk && offered.filter((o) => norm(slotLabel(o)).includes(`${hour![1]}:${hour![2]}`)).length === 1);
  });
  return hits.length === 1 ? hits[0] : undefined;
}

// ----------------------------------------------------------------------------
// Motor de conversación
// ----------------------------------------------------------------------------

export function runBot(input: BotInput): BotResult {
  const cfg: BotConfig = { ...DEFAULT_BOT_CONFIG, ...input.config };
  const state: BotState = { ...INITIAL_STATE, ...(input.state ?? {}), data: { ...(input.state?.data ?? {}) } };
  const replies: string[] = [];
  const actions: BotAction[] = [];
  const text = input.text.trim();
  const t = norm(text);
  const byId = (id?: string) => input.properties.find((p) => p.id === id);
  if (input.contactName && !state.data.name) state.data.name = input.contactName;

  // Una persona ya lleva el chat: el bot no interviene.
  if (state.step === "humano") return { replies, state, actions };

  const handoff = (reason: string, say = cfg.handoffText) => {
    replies.push(isBusinessHours(input.now, cfg) ? say : `${say}\n\n${cfg.outOfHoursText}`);
    actions.push({ type: "handoff", reason });
    state.step = "humano";
  };
  const save = (reason: string) => actions.push({ type: "save_lead", data: { ...state.data }, propertyId: state.propertyId, reason });

  if (!state.greeted) {
    replies.push(cfg.welcomeText);
    state.greeted = true;
  }

  if (input.hints?.wantsHuman || has(t, RE.human)) {
    handoff("El cliente pide hablar con una persona");
    return { replies, state, actions };
  }

  const startQualifying = (p: BotProperty) => {
    state.propertyId = p.id;
    state.data.propertyOfInterest = `${p.reference} · ${p.title}`;
    state.data.interest = p.operation === "Venta" ? "Venta" : "Alquiler";
    state.candidates = undefined;
    replies.push(propertyCard(p));
    if (p.status !== "Disponible") {
      replies.push(`Ahora mismo este inmueble figura como «${p.status}». Te apunto por si vuelve a estar disponible y te cuento otras opciones.`);
      save("Interesado en inmueble no disponible");
      handoff("Pregunta por un inmueble no disponible", "Un compañero te escribirá con alternativas parecidas.");
      return;
    }
    if (p.operation === "Venta") {
      save("Interesado en compra");
      handoff("Interesado en compra: lo atiende un agente", "Para compraventa te atiende directamente una persona del equipo. En breve te escribimos.");
      return;
    }
    replies.push(QUALIFICATION_TEXT);
    state.step = "cualificando";
    state.misses = 0;
  };

  const offerSlots = (p: BotProperty, intro: string) => {
    const slots = input.slots.slice(0, 3);
    if (!slots.length) {
      save("Perfil compatible; sin huecos de agenda");
      handoff("Perfil compatible pero no hay huecos libres en la agenda", `${intro} Un compañero te escribirá para concretar la visita.`);
      return;
    }
    state.offeredSlots = slots;
    state.step = "agendando";
    state.misses = 0;
    replies.push([`${intro} ¿Cuándo te viene bien ver ${p.title}?`, "", ...slots.map((s, i) => `${i + 1}) ${slotLabel(s)}`), "", "Responde con el número, o dime si prefieres otro día."].join("\n"));
  };

  const suggest = () => {
    const d = state.data;
    const list = input.properties
      .filter((p) => p.status === "Disponible")
      .filter((p) => (d.interest === "Venta" ? p.operation === "Venta" : p.operation !== "Venta"))
      .filter((p) => !d.budget || !p.price || p.price <= d.budget)
      .filter((p) => !d.bedrooms || (p.bedrooms ?? 0) >= d.bedrooms)
      .filter((p) => !d.zone || d.zone.split(", ").some((z) => norm(`${p.zone} ${p.municipality}`).includes(norm(z).split(/[\/,]/)[0].trim())))
      .filter((p) => !(d.pets === "Sí" && p.petsAllowed === false))
      .slice(0, 3);
    if (!list.length) {
      save("Búsqueda sin coincidencias en cartera");
      handoff("Búsqueda sin coincidencias: buscar opciones a mano", "Con esos criterios no tengo nada disponible ahora mismo. Un compañero revisará tu búsqueda y te escribirá con opciones.");
      return;
    }
    state.candidates = list.map((p) => p.id);
    state.step = "eligiendo";
    replies.push(["Esto es lo que mejor encaja con lo que buscas:", "", ...list.map((p, i) => `${i + 1}) ${p.title} · ${p.zone} · ${p.bedrooms ?? "?"} hab. · ${euro(p.price)}${p.operation !== "Venta" ? "/mes" : ""} (Ref. ${p.reference})`), "", "Dime el número del que te interese y te envío la ficha completa."].join("\n"));
  };

  // ---- Preguntas sueltas sobre el piso del que ya se está hablando ----
  const current = byId(state.propertyId);
  const answerFaq = (p: BotProperty): boolean => {
    if (has(t, RE.pets) && !parsePets(t)) {
      replies.push(p.petsAllowed == null ? "Lo de las mascotas no consta en la ficha; lo consulto con el propietario y te confirmo." : p.petsAllowed ? "Sí, en este piso se admiten mascotas." : "En este piso el propietario no admite mascotas.");
      return true;
    }
    if (has(t, RE.price)) {
      replies.push(`El precio de ${p.title} es ${euro(p.price)}${p.operation !== "Venta" ? " al mes" : ""}.`);
      return true;
    }
    if (has(t, RE.available)) {
      replies.push(p.status === "Disponible" ? `Sí, sigue disponible${p.availability ? ` (${p.availability.toLowerCase()})` : ""}.` : `Ahora mismo figura como «${p.status}».`);
      return true;
    }
    if (has(t, RE.where)) {
      replies.push(`Está en ${[p.zone, p.municipality].filter(Boolean).join(", ")}.${p.publishAddress && p.address ? ` Dirección: ${p.address}.` : " La dirección exacta te la damos al confirmar la visita."}`);
      return true;
    }
    if (has(t, RE.reqs)) {
      replies.push(p.requirements ? `Requisitos: ${p.requirements}.` : "Los requisitos habituales son solvencia demostrable y documentación en regla. Te confirmo el detalle de este piso.");
      return true;
    }
    return false;
  };

  switch (state.step) {
    case "inicio":
    case "descartado": {
      const hinted = byId(input.hints?.propertyId);
      const found = hinted ? [hinted] : detectProperties(text, input.properties);
      if (found.length === 1) {
        startQualifying(found[0]);
        break;
      }
      if (found.length > 1) {
        state.candidates = found.slice(0, 4).map((p) => p.id);
        state.step = "eligiendo";
        replies.push(["Tenemos varios inmuebles que encajan con lo que dices. ¿Cuál te interesa?", "", ...found.slice(0, 4).map((p, i) => `${i + 1}) ${p.title} · ${p.zone} · ${euro(p.price)}${p.operation !== "Venta" ? "/mes" : ""} (Ref. ${p.reference})`)].join("\n"));
        break;
      }
      Object.assign(state.data, parseProfile(text, input.properties), input.hints?.data ?? {});
      if (state.data.budget || state.data.bedrooms || state.data.zone) {
        suggest();
        break;
      }
      replies.push(profileText(cfg.webUrl));
      state.step = "perfilando";
      break;
    }

    case "eligiendo": {
      const ids = state.candidates ?? [];
      const n = t.match(/\b([1-9])\b/);
      const ord = [/\bprimer[ao]?\b/, /\bsegund[ao]\b/, /\btercer[ao]?\b/, /\bcuart[ao]\b/].findIndex((r) => r.test(t));
      const chosen = (n && byId(ids[Number(n[1]) - 1])) || (ord >= 0 && byId(ids[ord])) || detectProperties(text, input.properties.filter((p) => ids.includes(p.id)))[0] || detectProperties(text, input.properties)[0];
      if (chosen) startQualifying(chosen);
      else if (has(t, RE.no)) handoff("Ninguna de las opciones le encaja", "Sin problema. Un compañero revisará tu búsqueda y te propondrá otras opciones.");
      else if (++state.misses >= 2) handoff("No se identifica el inmueble de interés");
      else replies.push("Perdona, no he identificado cuál. Dime el número de la lista o la referencia del anuncio.");
      break;
    }

    case "perfilando": {
      Object.assign(state.data, parseProfile(text, input.properties), parseQualification(text), input.hints?.data ?? {});
      const found = detectProperties(text, input.properties);
      if (found.length === 1 && has(t, /\b(ref|referencia|el de|la de|me interesa)\b/)) {
        startQualifying(found[0]);
        break;
      }
      save("Perfil de búsqueda recibido");
      suggest();
      break;
    }

    case "cualificando": {
      const p = current;
      if (!p) {
        handoff("Se perdió la referencia del inmueble");
        break;
      }
      const parsed = { ...parseQualification(text), ...(input.hints?.data ?? {}) };
      const gotSomething = Object.keys(parsed).length > 0;
      if (!gotSomething) {
        if (answerFaq(p)) break;
        if (has(t, RE.visit)) {
          replies.push("¡Claro! Antes de agendar necesito confirmar que el piso encaja contigo. ¿Me respondes las 5 preguntas de arriba?");
          break;
        }
        if (++state.misses >= 2) handoff("No responde al formulario de perfil");
        else replies.push("Para confirmar si el piso encaja contigo necesito que me respondas las 5 preguntas de arriba (puedes numerarlas del 1 al 5).");
        break;
      }
      Object.assign(state.data, parsed);
      const fit = evaluateFit(p, state.data, cfg);
      state.data.rating = fit.rating;
      if (fit.verdict === "incompatible") {
        save(`No compatible: ${fit.reasons.join("; ")}`);
        actions.push({ type: "label", label: "No encaja" });
        state.step = "descartado";
        state.propertyId = undefined;
        replies.push(`Gracias por la información. Lamentablemente este piso no encaja con tu perfil: ${fit.reasons.join("; ").toLowerCase()}. Si quieres, dime zona y presupuesto y te busco otras opciones, o míralas en ${cfg.webUrl}`);
        break;
      }
      // Faltan datos clave: se repregunta una sola vez.
      if (fit.missing.length && state.misses < 1) {
        state.misses++;
        replies.push(`¡Gracias! Para terminar me falta saber: ${fit.missing.join(", ")}.`);
        break;
      }
      save(`Cualificado (${fit.rating})${fit.reasons.length ? `: ${fit.reasons.join("; ")}` : ""}`);
      if (fit.verdict === "revisar" || fit.missing.length > 2) {
        handoff(`Perfil a revisar por un agente: ${[...fit.reasons, ...(fit.missing.length ? [`faltan ${fit.missing.join(", ")}`] : [])].join("; ")}`, "¡Gracias por la información! Un compañero revisará tu perfil y las garantías posibles (aval, seguro de impago…) y te escribe enseguida.");
        break;
      }
      actions.push({ type: "label", label: "Lead cualificado" });
      offerSlots(p, "¡Gracias! Tu perfil encaja con el piso. 🙌");
      break;
    }

    case "agendando": {
      const p = current;
      const slot = pickSlot(text, state.offeredSlots ?? []);
      if (p && slot) {
        state.visitAt = slot;
        state.step = "agendado";
        actions.push({ type: "schedule_visit", propertyId: p.id, at: slot });
        actions.push({ type: "label", label: "Visita agendada" });
        replies.push(`¡Hecho! Te confirmo la visita a ${p.title} el ${slotLabel(slot)}. Te enviaremos un recordatorio el día antes${p.publishAddress && p.address ? ` y la dirección es ${p.address}` : " junto con la dirección exacta"}. Si necesitas cambiarla, escríbenos por aquí.`);
        break;
      }
      if (p && answerFaq(p)) break;
      handoff("Propone otro horario para la visita o no elige ninguno de los ofrecidos", "Sin problema, un compañero te escribe para cuadrar otro día y hora.");
      break;
    }

    case "agendado": {
      if (has(t, RE.change)) handoff("Quiere cambiar o cancelar la visita", "De acuerdo, aviso a tu agente para cambiar la visita. En breve te escribimos.");
      else if (has(t, RE.thanks)) replies.push("¡Gracias a ti! Nos vemos en la visita. 😊");
      else if (current && answerFaq(current)) break;
      else handoff("Mensaje tras agendar la visita que el bot no sabe responder");
      break;
    }
  }

  return { replies, state, actions };
}
