// Cliente mínimo de las APIs oficiales de Meta: WhatsApp Cloud API e Instagram Messaging.
// Secretos (Supabase → Edge Functions → Secrets):
//   META_APP_SECRET        firma de los webhooks
//   META_VERIFY_TOKEN      texto que eliges al registrar el webhook
//   WHATSAPP_TOKEN         token permanente del usuario del sistema
//   WHATSAPP_PHONE_ID      id del número +34 641 21 21 54 en Cloud API
//   INSTAGRAM_TOKEN        token de la cuenta profesional de Instagram
//   INSTAGRAM_ACCOUNT_ID   id de esa cuenta

const GRAPH = `https://graph.facebook.com/${Deno.env.get("META_GRAPH_VERSION") ?? "v23.0"}`;

/** Comprueba la cabecera X-Hub-Signature-256 con el secreto de la app (HMAC SHA-256). */
export async function verifySignature(rawBody: string, header: string | null): Promise<boolean> {
  const secret = Deno.env.get("META_APP_SECRET");
  if (!secret || !header?.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(rawBody)));
  const expected = [...mac].map((b) => b.toString(16).padStart(2, "0")).join("");
  const given = header.slice(7);
  if (given.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ given.charCodeAt(i);
  return diff === 0;
}

export interface SendResult {
  ok: boolean;
  externalId?: string;
  error?: string;
}

async function post(url: string, token: string | undefined, body: unknown): Promise<SendResult> {
  if (!token) return { ok: false, error: "Falta el token de Meta: el canal no está configurado." };
  const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, error: json?.error?.message ?? `Meta respondió ${res.status}` };
  return { ok: true, externalId: json?.messages?.[0]?.id ?? json?.message_id };
}

/** Texto libre por WhatsApp. Solo válido dentro de las 24 h siguientes al último mensaje del cliente. */
export function sendWhatsAppText(to: string, text: string): Promise<SendResult> {
  return post(`${GRAPH}/${Deno.env.get("WHATSAPP_PHONE_ID")}/messages`, Deno.env.get("WHATSAPP_TOKEN"), {
    messaging_product: "whatsapp",
    to: to.replace(/\D/g, ""),
    type: "text",
    text: { body: text.slice(0, 4096), preview_url: true },
  });
}

/** Plantilla aprobada por Meta: única forma de escribir fuera de la ventana de 24 h (recordatorios, seguimientos). */
export function sendWhatsAppTemplate(to: string, name: string, params: string[], language = "es"): Promise<SendResult> {
  return post(`${GRAPH}/${Deno.env.get("WHATSAPP_PHONE_ID")}/messages`, Deno.env.get("WHATSAPP_TOKEN"), {
    messaging_product: "whatsapp",
    to: to.replace(/\D/g, ""),
    type: "template",
    template: { name, language: { code: language }, components: [{ type: "body", parameters: params.map((text) => ({ type: "text", text })) }] },
  });
}

export function sendInstagramText(recipientId: string, text: string): Promise<SendResult> {
  return post(`${GRAPH}/${Deno.env.get("INSTAGRAM_ACCOUNT_ID")}/messages`, Deno.env.get("INSTAGRAM_TOKEN"), {
    recipient: { id: recipientId },
    message: { text: text.slice(0, 1000) },
  });
}

/** Mensajes entrantes normalizados a partir del cuerpo del webhook (WhatsApp o Instagram). */
export interface Inbound {
  channel: "whatsapp" | "instagram";
  from: string;
  name?: string;
  externalId: string;
  kind: string;
  text: string;
  at: string;
}
export interface StatusUpdate {
  externalId: string;
  status: "sent" | "delivered" | "read" | "failed";
  error?: string;
}

// deno-lint-ignore no-explicit-any
export function parseWebhook(body: any): { inbound: Inbound[]; statuses: StatusUpdate[] } {
  const inbound: Inbound[] = [];
  const statuses: StatusUpdate[] = [];
  for (const entry of body?.entry ?? []) {
    if (body.object === "whatsapp_business_account") {
      for (const change of entry.changes ?? []) {
        const v = change.value ?? {};
        for (const m of v.messages ?? []) {
          const text = m.text?.body ?? m.button?.text ?? m.interactive?.button_reply?.title ?? m.interactive?.list_reply?.title ?? m[m.type]?.caption ?? "";
          inbound.push({
            channel: "whatsapp",
            from: m.from,
            name: v.contacts?.find((c: { wa_id: string }) => c.wa_id === m.from)?.profile?.name,
            externalId: m.id,
            kind: m.type ?? "text",
            text: text || (m.type && m.type !== "text" ? `[${m.type}]` : ""),
            at: new Date(Number(m.timestamp) * 1000).toISOString(),
          });
        }
        for (const s of v.statuses ?? []) statuses.push({ externalId: s.id, status: s.status, error: s.errors?.[0]?.title });
      }
    } else if (body.object === "instagram") {
      for (const m of entry.messaging ?? []) {
        if (!m.message || m.message.is_echo) continue;
        inbound.push({
          channel: "instagram",
          from: m.sender.id,
          externalId: m.message.mid,
          kind: m.message.attachments ? "attachment" : "text",
          text: m.message.text ?? "[adjunto]",
          at: new Date(m.timestamp).toISOString(),
        });
      }
    }
  }
  return { inbound, statuses };
}
