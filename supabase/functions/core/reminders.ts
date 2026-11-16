// Recordatorios automáticos de visita. Se ejecuta cada 15 min con pg_cron (ver docs/MENSAJERIA.md).
// Usa la plantilla aprobada «recordatorio_visita» porque suele caer fuera de la ventana de 24 h.
// verify_jwt = false; se protege con la cabecera x-cron-secret (CRON_SECRET).
import { db, json, loadSettings } from "../_shared/crm.ts";
import { slotLabel } from "../_shared/bot.ts";
import { sendWhatsAppTemplate } from "../_shared/meta.ts";

export async function reminders(req: Request): Promise<Response> {
  const secret = Deno.env.get("CRON_SECRET");
  if (!secret || req.headers.get("x-cron-secret") !== secret) return new Response("Forbidden", { status: 403 });
  const sb = db();
  const settings = await loadSettings(sb);
  if (!settings.enabled) return json({ skipped: "El bot está apagado." });

  const now = Date.now();
  const { data: visits } = await sb
    .from("tasks")
    .select("id, date, reminder_hours, contacts(name, phone), properties(title)")
    .eq("type", "Visita")
    .eq("done", false)
    .eq("reminder_channel", "WhatsApp")
    .is("reminder_sent_at", null)
    .gte("date", new Date(now).toISOString())
    .lte("date", new Date(now + 72 * 36e5).toISOString());

  let sent = 0;
  // deno-lint-ignore no-explicit-any
  for (const v of (visits ?? []) as any[]) {
    const hoursLeft = (Date.parse(v.date) - now) / 36e5;
    if (hoursLeft > (v.reminder_hours ?? 24) || !v.contacts?.phone) continue;
    const r = await sendWhatsAppTemplate(v.contacts.phone, "recordatorio_visita", [String(v.contacts.name).split(" ")[0], v.properties?.title ?? "tu visita", slotLabel(v.date)]);
    if (r.ok) {
      await sb.from("tasks").update({ reminder_sent_at: new Date().toISOString() }).eq("id", v.id);
      sent++;
    } else console.error(`Recordatorio ${v.id}: ${r.error}`);
  }
  return json({ sent });
}
