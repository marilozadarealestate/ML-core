// Webhook único de Meta: recibe los mensajes de WhatsApp (Cloud API) e Instagram.
// URL que se registra en Meta: https://<proyecto>.supabase.co/functions/v1/core/webhooks/meta
// Se despliega con verify_jwt = false: Meta no envía JWT; la autenticidad se comprueba
// con la firma X-Hub-Signature-256 (META_APP_SECRET).
import { db, handleInbound, json } from "../_shared/crm.ts";
import { parseWebhook, verifySignature } from "../_shared/meta.ts";

export async function metaWebhook(req: Request): Promise<Response> {
  const url = new URL(req.url);

  // 1) Verificación inicial del webhook (Meta hace un GET con el token que tú eliges).
  if (req.method === "GET") {
    const expected = Deno.env.get("META_VERIFY_TOKEN");
    const ok = url.searchParams.get("hub.mode") === "subscribe" && !!expected && url.searchParams.get("hub.verify_token") === expected;
    return ok ? new Response(url.searchParams.get("hub.challenge") ?? "", { status: 200 }) : new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // 2) Mensajes y estados de entrega.
  const raw = await req.text();
  if (!(await verifySignature(raw, req.headers.get("x-hub-signature-256")))) return new Response("Invalid signature", { status: 401 });

  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad request", { status: 400 });
  }
  const sb = db();
  const { data: event } = await sb.from("webhook_events").insert({ source: "meta", payload: body, signature_ok: true }).select("id").single();

  try {
    const { inbound, statuses } = parseWebhook(body);
    for (const s of statuses) await sb.from("messages").update({ status: s.status, error: s.error ?? null }).eq("external_id", s.externalId);
    for (const m of inbound) await handleInbound(sb, m);
    if (event) await sb.from("webhook_events").update({ processed_at: new Date().toISOString() }).eq("id", event.id);
  } catch (e) {
    console.error(e);
    if (event) await sb.from("webhook_events").update({ error: String(e) }).eq("id", event.id);
  }
  // Siempre 200: si no, Meta reintenta durante horas. Los fallos quedan en webhook_events.
  return json({ received: true });
}
