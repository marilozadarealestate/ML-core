// Importación y exportación de leads (WhatsApp → CRM) con la plantilla Excel.
// Regla: el único campo obligatorio es el número. Si el número ya existe, se actualiza el lead
// (solo se rellenan los campos que vienen en el archivo); si no existe, se crea.
// Sin imports a propósito: este archivo lo usan el CRM (Vite) y el servidor (Deno).
export type LeadRating = "Alta" | "Media" | "Baja";
export type LeadStatus = "Respondido" | "Sin respuesta" | "Formulario enviado" | "Parcial";
export interface LeadQualification {
  interest?: string;
  propertyOfInterest?: string;
  occupants?: string;
  documentation?: string;
  income?: string;
  pets?: string;
  guarantees?: string;
  rating?: LeadRating;
  leadStatus?: LeadStatus;
  contactDate?: string;
  budget?: number | null;
  zone?: string;
}
/** Lo mínimo que este módulo necesita de un contacto del CRM. */
export interface Contact {
  id: string;
  name: string;
  phone: string;
  phoneKey?: string;
  email: string;
  source: string;
  language?: string;
  notes: { text: string }[];
  qualification?: LeadQualification;
  createdAt: string;
}
const normalize = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

/** Columnas de la plantilla, en orden. Las 14 primeras son las del formato que ya usa el equipo. */
export const LEAD_COLUMNS = [
  { key: "phone", header: "Número", required: true, width: 20 },
  { key: "name", header: "Nombre", width: 22 },
  { key: "interest", header: "Interés", width: 12, options: ["Alquiler", "Venta"] },
  { key: "propertyOfInterest", header: "Propiedad de interés", width: 26 },
  { key: "occupants", header: "Ocupantes", width: 20 },
  { key: "documentation", header: "Documentación", width: 18 },
  { key: "income", header: "Ingresos / actividad", width: 26 },
  { key: "pets", header: "Mascotas", width: 10, options: ["Sí", "No"] },
  { key: "guarantees", header: "Garantías / aval", width: 22 },
  { key: "rating", header: "Clasificación", width: 13, options: ["Alta", "Media", "Baja"] },
  { key: "source", header: "Origen", width: 14, options: ["WhatsApp", "Facebook", "Instagram", "Página web", "Idealista", "Fotocasa", "Referido", "Llamada", "Otro"] },
  { key: "leadStatus", header: "Estado", width: 18, options: ["Respondido", "Sin respuesta", "Formulario enviado", "Parcial"] },
  { key: "contactDate", header: "Fecha de contacto", width: 16 },
  { key: "notes", header: "Notas", width: 34 },
  // Extras opcionales añadidos en la versión del CRM
  { key: "email", header: "Email", width: 24 },
  { key: "zone", header: "Zona de interés", width: 18 },
  { key: "budget", header: "Presupuesto máx. (€)", width: 16 },
  { key: "language", header: "Idioma", width: 12 },
] as const;

export type LeadKey = (typeof LEAD_COLUMNS)[number]["key"];
export type LeadRow = Partial<Record<LeadKey, string>>;

/** Alias aceptados en la cabecera (sin tildes ni mayúsculas), para leer también el formato antiguo. */
const ALIASES: Record<string, LeadKey> = {
  numero: "phone", telefono: "phone", movil: "phone", celular: "phone", whatsapp: "phone", "numero de whatsapp": "phone",
  nombre: "name", "nombre completo": "name",
  interes: "interest", operacion: "interest",
  "propiedad de interes": "propertyOfInterest", propiedad: "propertyOfInterest", inmueble: "propertyOfInterest",
  ocupantes: "occupants", documentacion: "documentation",
  "ingresos / actividad": "income", ingresos: "income", actividad: "income",
  mascotas: "pets", "garantias / aval": "guarantees", garantias: "guarantees", aval: "guarantees",
  clasificacion: "rating", prioridad: "rating", origen: "source", fuente: "source",
  estado: "leadStatus", "fecha de contacto": "contactDate", fecha: "contactDate",
  notas: "notes", observaciones: "notes", email: "email", correo: "email",
  "zona de interes": "zone", zona: "zone", "presupuesto max. (eur)": "budget", "presupuesto max. (€)": "budget", presupuesto: "budget",
  idioma: "language",
};

export function headerKey(h: unknown): LeadKey | null {
  const n = normalize(String(h ?? "")).replace(/\s+/g, " ");
  return ALIASES[n] ?? null;
}

/**
 * Normaliza un teléfono a dígitos con prefijo internacional.
 * Sin prefijo se asume España (+34) si tiene 9 dígitos.
 */
export function phoneKey(raw: unknown): string {
  let s = String(raw ?? "").trim();
  if (!s) return "";
  s = s.replace(/^00/, "+");
  const plus = s.startsWith("+");
  const digits = s.replace(/\D/g, "");
  if (!digits) return "";
  if (plus) return digits;
  if (digits.length === 9 && /^[6789]/.test(digits)) return `34${digits}`;
  return digits;
}

export const formatPhone = (key: string) => (key ? `+${key}` : "");

const fix = <T extends string>(v: string | undefined, allowed: readonly T[], map: Record<string, T> = {}): T | undefined => {
  if (!v) return undefined;
  const n = normalize(v);
  return map[n] ?? allowed.find((a) => normalize(a) === n);
};

function toDate(v: unknown): string | undefined {
  if (v instanceof Date && !Number.isNaN(v.valueOf())) return v.toISOString().slice(0, 10);
  const s = String(v ?? "").trim();
  if (!s) return undefined;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? `20${m[3]}` : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return undefined;
}

/** Convierte filas de la hoja (primera fila con «Número» = cabecera) en filas de lead. */
export function rowsFromSheet(sheet: unknown[][]): { rows: LeadRow[]; headerRow: number; unknownHeaders: string[] } {
  const headerRow = sheet.findIndex((r) => r.some((c) => headerKey(c) === "phone"));
  if (headerRow < 0) throw new Error("No encuentro la columna «Número». Usa la plantilla del CRM.");
  const header = sheet[headerRow].map(headerKey);
  const unknownHeaders = sheet[headerRow].filter((h, i) => h && !header[i]).map(String);
  const rows: LeadRow[] = [];
  for (const r of sheet.slice(headerRow + 1)) {
    if (!r.some((c) => c !== null && c !== undefined && String(c).trim() !== "")) continue;
    const row: LeadRow = {};
    header.forEach((k, i) => {
      if (!k) return;
      const v = r[i];
      if (v === null || v === undefined || String(v).trim() === "") return;
      row[k] = k === "contactDate" ? toDate(v) ?? String(v) : String(v).trim();
    });
    rows.push(row);
  }
  return { rows, headerRow, unknownHeaders };
}

export interface LeadImportItem {
  line: number;
  row: LeadRow;
  key: string;
  action: "crear" | "actualizar" | "error";
  error?: string;
  existingId?: string;
  changes?: string[];
}

/** Previsualiza qué pasará con cada fila (sin guardar nada). */
export function previewImport(rows: LeadRow[], contacts: Contact[], firstLine: number): LeadImportItem[] {
  const seen = new Map<string, number>();
  return rows.map((row, i) => {
    const line = firstLine + i;
    const key = phoneKey(row.phone);
    if (!key) return { line, row, key, action: "error", error: "Falta el número" };
    if (key.length < 8) return { line, row, key, action: "error", error: "Número demasiado corto" };
    if (seen.has(key)) return { line, row, key, action: "error", error: `Número repetido (fila ${seen.get(key)})` };
    seen.set(key, line);
    const existing = contacts.find((c) => (c.phoneKey ?? phoneKey(c.phone)) === key);
    if (!existing) return { line, row, key, action: "crear" };
    const changes = (Object.keys(row) as LeadKey[]).filter((k) => k !== "phone");
    return { line, row, key, action: "actualizar", existingId: existing.id, changes };
  });
}

/** Campos de contacto + cualificación a partir de una fila. Solo incluye lo que viene relleno. */
export function leadPatch(row: LeadRow): Partial<Contact> & { qualification: LeadQualification } {
  const q: LeadQualification = {};
  const interest = fix(row.interest, ["Alquiler", "Venta"] as const, { arriendo: "Alquiler", arrendamiento: "Alquiler", renta: "Alquiler", compra: "Venta" });
  if (interest) q.interest = interest;
  if (row.propertyOfInterest) q.propertyOfInterest = row.propertyOfInterest;
  if (row.occupants) q.occupants = row.occupants;
  if (row.documentation) q.documentation = row.documentation;
  if (row.income) q.income = row.income;
  const pets = fix(row.pets, ["Sí", "No"] as const, { si: "Sí" });
  if (pets) q.pets = pets;
  if (row.guarantees) q.guarantees = row.guarantees;
  const rating = fix<LeadRating>(row.rating, ["Alta", "Media", "Baja"]);
  if (rating) q.rating = rating;
  const st = fix<LeadStatus>(row.leadStatus, ["Respondido", "Sin respuesta", "Formulario enviado", "Parcial"]);
  if (st) q.leadStatus = st;
  if (row.contactDate) q.contactDate = row.contactDate;
  if (row.zone) q.zone = row.zone;
  if (row.budget) {
    const n = Number(String(row.budget).replace(/[^\d,.-]/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
    if (Number.isFinite(n) && n > 0) q.budget = n;
  }
  const patch: Partial<Contact> & { qualification: LeadQualification } = { qualification: q };
  if (row.name) patch.name = row.name;
  if (row.email) patch.email = row.email;
  if (row.source) patch.source = row.source;
  if (row.language) patch.language = row.language;
  return patch;
}

/** Fila de exportación para un contacto (mismo formato que la plantilla). */
export function contactToRow(c: Contact): Record<LeadKey, string | number | null> {
  const q = c.qualification ?? {};
  return {
    phone: c.phone || formatPhone(c.phoneKey ?? ""),
    name: c.name,
    interest: q.interest ?? "",
    propertyOfInterest: q.propertyOfInterest ?? "",
    occupants: q.occupants ?? "",
    documentation: q.documentation ?? "",
    income: q.income ?? "",
    pets: q.pets ?? "",
    guarantees: q.guarantees ?? "",
    rating: q.rating ?? "",
    source: c.source ?? "",
    leadStatus: q.leadStatus ?? "",
    contactDate: q.contactDate ?? c.createdAt.slice(0, 10),
    notes: c.notes.map((n) => n.text).join(" | "),
    email: c.email ?? "",
    zone: q.zone ?? "",
    budget: q.budget ?? null,
    language: c.language ?? "",
  };
}
