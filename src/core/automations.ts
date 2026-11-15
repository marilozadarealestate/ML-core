// Motor de alertas y automatizaciones. Se calcula a partir del estado: no guarda nada salvo
// las alertas descartadas. En la fase 2 el mismo cálculo corre en el servidor (cron) y envía
// los avisos por WhatsApp/email (p. ej. con un flujo de n8n).
import { availabilityReview } from "./domain";
import type { CoreState, Task } from "./types";
import { isDateOnly, todayMadrid } from "../lib/format";

export type AlertKind =
  | "contrato-vence"
  | "contrato-firma"
  | "lead-frio"
  | "lead-sin-asignar"
  | "visita-recordatorio"
  | "renta-impagada"
  | "documento-caduca"
  | "disponibilidad-caducada"
  | "tarea-vencida"
  | "oportunidad-parada";

export interface Alert {
  id: string; // estable, para poder descartarla
  kind: AlertKind;
  severity: "alta" | "media" | "baja";
  title: string;
  detail: string;
  href: string;
  date?: string;
  /** Mensaje listo para enviar por WhatsApp al cliente, si aplica. */
  whatsapp?: { phone: string; text: string };
  taskId?: string;
}

export const ALERT_LABEL: Record<AlertKind, string> = {
  "contrato-vence": "Vencimiento de contrato",
  "contrato-firma": "Contrato pendiente de firma",
  "lead-frio": "Lead frío",
  "lead-sin-asignar": "Lead sin asignar",
  "visita-recordatorio": "Recordatorio de visita",
  "renta-impagada": "Renta impagada",
  "documento-caduca": "Documento por caducar",
  "disponibilidad-caducada": "Disponibilidad sin revalidar",
  "tarea-vencida": "Tarea vencida",
  "oportunidad-parada": "Oportunidad parada",
};

const DAY = 864e5;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(a.slice(0, 10)) - Date.parse(b.slice(0, 10))) / DAY);
const firstName = (n: string) => n.split(" ")[0];
const taskTime = (t: Task) => (isDateOnly(t.date) ? Date.parse(`${t.date}T09:00:00`) : Date.parse(t.date));

export function computeAlerts(s: CoreState, now = new Date()): Alert[] {
  const cfg = s.settings;
  const today = todayMadrid(now);
  const out: Alert[] = [];
  const contact = (id?: string) => s.contacts.find((c) => c.id === id);
  const property = (id?: string) => s.properties.find((p) => p.id === id);

  // 1. Contratos que vencen (renovaciones de alquiler)
  for (const c of s.contracts) {
    if (c.status === "Firmado" && c.endDate) {
      const left = daysBetween(c.endDate, today);
      if (left <= cfg.contractNoticeDays && left >= -30)
        out.push({
          id: `contrato-vence:${c.id}:${c.endDate}`,
          kind: "contrato-vence",
          severity: left <= 30 ? "alta" : "media",
          title: left < 0 ? `Contrato ${c.reference} vencido hace ${-left} días` : `Contrato ${c.reference} vence en ${left} días`,
          detail: `${c.type} · ${c.counterpartName} · ${property(c.propertyId)?.title ?? ""}. ${c.autoRenew ? "Prórroga automática: confirma si el inquilino continúa." : "Prepara renovación o salida."}`,
          href: `/contratos?ver=${c.id}`,
          date: c.endDate,
          whatsapp: contact(c.contactId)?.phone
            ? { phone: contact(c.contactId)!.phone, text: `Hola ${firstName(c.counterpartName)}, te escribimos de Mari Lozada Real Estate: tu contrato de ${property(c.propertyId)?.title ?? "alquiler"} finaliza el ${c.endDate}. ¿Quieres renovarlo? Te ayudamos con lo que necesites.` }
            : undefined,
        });
    }
    if (c.status === "Pendiente de firma" && daysBetween(today, c.createdAt) >= 3)
      out.push({
        id: `contrato-firma:${c.id}`,
        kind: "contrato-firma",
        severity: "media",
        title: `${c.reference} lleva ${daysBetween(today, c.createdAt)} días sin firmar`,
        detail: `${c.type} con ${c.counterpartName}.`,
        href: `/contratos?ver=${c.id}`,
      });
  }

  // 2. Leads fríos y sin asignar
  for (const c of s.contacts) {
    if (c.status === "Cerrado" || c.status === "Archivado" || c.kind === "Propietario" || c.kind === "Colaborador") continue;
    const last = c.lastFollowupAt ?? c.history[0]?.at ?? c.createdAt;
    const idle = daysBetween(today, last);
    if (idle >= cfg.coldLeadDays)
      out.push({
        id: `lead-frio:${c.id}:${last.slice(0, 10)}`,
        kind: "lead-frio",
        severity: idle >= cfg.coldLeadDays * 2 ? "alta" : "media",
        title: `${c.name}: ${idle} días sin contacto`,
        detail: `${c.qualification?.rating ? `Clasificación ${c.qualification.rating} · ` : ""}Origen ${c.source || "—"}. Retoma el seguimiento antes de que se enfríe.`,
        href: `/clientes/360/${c.id}`,
        date: last,
        whatsapp: c.phone ? { phone: c.phone, text: `Hola ${firstName(c.name)}, soy de Mari Lozada Real Estate. ¿Sigues buscando vivienda? Tenemos novedades que pueden encajarte.` } : undefined,
      });
    if (!c.assignedTo)
      out.push({ id: `lead-sin-asignar:${c.id}`, kind: "lead-sin-asignar", severity: "alta", title: `${c.name} no tiene agente asignado`, detail: "Asígnalo para que alguien responda.", href: "/leads" });
  }

  // 3. Recordatorios de visita y tareas vencidas
  for (const t of s.tasks) {
    if (t.done) continue;
    const at = taskTime(t);
    const hours = (at - now.getTime()) / 36e5;
    if (t.type === "Visita" && hours > 0 && hours <= (t.reminder?.hoursBefore ?? cfg.visitReminderHours) && !t.reminder?.sentAt) {
      const c = contact(t.contactId);
      const p = property(t.propertyId);
      const when = new Date(at).toLocaleString("es-ES", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
      out.push({
        id: `visita-recordatorio:${t.id}`,
        kind: "visita-recordatorio",
        severity: "media",
        title: `Visita ${when}`,
        detail: `${t.title}${c ? ` · ${c.name}` : ""}. Envía el recordatorio al cliente.`,
        href: "/agenda",
        date: t.date,
        taskId: t.id,
        whatsapp: c?.phone
          ? { phone: c.phone, text: `Hola ${firstName(c.name)}, te recordamos la visita ${p ? `a ${p.title} (${p.zone})` : ""} el ${when}. Si necesitas cambiarla, escríbenos. Mari Lozada Real Estate` }
          : undefined,
      });
    }
    if (at < now.getTime() - (isDateOnly(t.date) ? DAY : 0))
      out.push({ id: `tarea-vencida:${t.id}`, kind: "tarea-vencida", severity: "media", title: `Tarea vencida: ${t.title}`, detail: `Prevista el ${t.date.slice(0, 10)}.`, href: "/agenda", date: t.date });
  }

  // 4. Rentas impagadas (mora)
  for (const p of s.payments) {
    if (p.paidAt) continue;
    const late = daysBetween(today, p.dueDate);
    if (late > cfg.rentGraceDays) {
      const ct = s.contracts.find((c) => c.id === p.contractId);
      const c = contact(ct?.contactId);
      out.push({
        id: `renta-impagada:${p.id}`,
        kind: "renta-impagada",
        severity: late > 30 ? "alta" : "media",
        title: `Renta ${p.period} impagada · ${late} días`,
        detail: `${ct?.counterpartName ?? ""} · ${property(ct?.propertyId)?.title ?? ""} · ${p.amount} €`,
        href: "/finanzas",
        date: p.dueDate,
        whatsapp: c?.phone ? { phone: c.phone, text: `Hola ${firstName(c.name)}, no nos consta el pago de la renta de ${p.period} (${p.amount} €). ¿Puedes revisarlo? Gracias. Mari Lozada Real Estate` } : undefined,
      });
    }
  }

  // 5. Documentos que caducan y disponibilidad sin revalidar
  for (const p of s.properties.filter((x) => !x.archivedAt)) {
    for (const d of p.documents ?? [])
      if (d.expiresAt && daysBetween(d.expiresAt, today) <= cfg.documentExpiryDays)
        out.push({ id: `documento-caduca:${d.id}:${d.expiresAt}`, kind: "documento-caduca", severity: "baja", title: `${d.kind} de ${p.reference} caduca el ${d.expiresAt}`, detail: p.title, href: `/propiedades?seleccionar=${p.id}`, date: d.expiresAt });
    if (p.status === "Disponible" && availabilityReview(p).needsReview)
      out.push({ id: `disponibilidad-caducada:${p.id}:${p.availabilityConfirmedAt ?? ""}`, kind: "disponibilidad-caducada", severity: "baja", title: `${p.reference}: disponibilidad sin revalidar`, detail: "Llama al propietario y confirma antes de ofrecerla.", href: `/propiedades?seleccionar=${p.id}` });
  }

  // 6. Oportunidades paradas (sin cambios en 14 días)
  for (const d of s.deals) {
    if (d.result !== "Abierta" || d.cancelled) continue;
    const last = d.history[0]?.at ?? d.createdAt;
    const idle = daysBetween(today, last);
    if (idle >= 14)
      out.push({ id: `oportunidad-parada:${d.id}:${last.slice(0, 10)}`, kind: "oportunidad-parada", severity: "baja", title: `${d.title}: ${idle} días en «${d.stage}»`, detail: "Decide el siguiente paso o márcala como perdida.", href: "/operaciones" });
  }

  const dismissed = new Set(cfg.dismissed);
  const rank = { alta: 0, media: 1, baja: 2 };
  return out.filter((a) => !dismissed.has(a.id)).sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export const waLink = (phone: string, text: string) => `https://wa.me/${phone.replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
