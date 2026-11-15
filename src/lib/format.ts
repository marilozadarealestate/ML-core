export const money = (n: number | null | undefined) =>
  typeof n === "number" && Number.isFinite(n)
    ? new Intl.NumberFormat("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0, useGrouping: "always" } as Intl.NumberFormatOptions).format(n)
    : "—";

export const isDateOnly = (s?: string) => !!(s && /^\d{4}-\d{2}-\d{2}$/.test(s));

/** Hoy en Madrid como YYYY-MM-DD. */
export function todayMadrid(d = new Date()) {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Madrid", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function formatDate(s?: string) {
  if (!s) return "Sin fecha";
  if (isDateOnly(s)) {
    const [y, m, d] = s.split("-").map(Number);
    return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "Europe/Madrid" }).format(new Date(Date.UTC(y, m - 1, d, 12)));
  }
  const t = new Date(s);
  return Number.isNaN(t.valueOf()) ? s : new Intl.DateTimeFormat("es-ES", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Madrid" }).format(t);
}

export function shortDate(s?: string) {
  if (!s) return "—";
  const t = isDateOnly(s) ? new Date(`${s}T12:00:00Z`) : new Date(s);
  return Number.isNaN(t.valueOf()) ? s : t.toLocaleDateString("es-ES", { day: "numeric", month: "short" });
}

export function isOverdue(t: { done: boolean; date: string }) {
  if (t.done) return false;
  if (isDateOnly(t.date)) return t.date < todayMadrid();
  const v = new Date(t.date).valueOf();
  return !Number.isNaN(v) && v < Date.now();
}

export function sortKey(date: string) {
  if (isDateOnly(date)) return Date.parse(`${date}T12:00:00Z`);
  const v = new Date(date).valueOf();
  return Number.isNaN(v) ? Number.MAX_SAFE_INTEGER : v;
}

export const initials = (name?: string) =>
  name?.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "ML";

export const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
