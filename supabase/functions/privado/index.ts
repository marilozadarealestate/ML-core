// ML CORE · OFF MARKET | Cartera privada: enlaces privados por cliente.
//   GET  /privado/view/:token          → ficha recortada para el cliente (PÚBLICA: la protege el token)
//   GET  /privado/links?propertyId=…   → enlaces de un inmueble (CRM, con sesión)
//   POST /privado/links                → crea un enlace { propertyId, contactId?, demandId?, days?, note? } (CRM)
//   POST /privado/links/:id/revoke     → anula un enlace (CRM)
// Solo se comparten inmuebles OFF MARKET con autorización del propietario para compartir con clientes.
// La ficha nunca incluye datos del propietario ni del colaborador; fotos y dirección solo si la autorización lo permite.
// Se despliega con verify_jwt = false porque /view es pública; las rutas del CRM validan aquí la sesión.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

// deno-lint-ignore no-explicit-any
type Row = Record<string, any>;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const reply = (data: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...CORS, ...extra } });

class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}
const fail = (status: number, message: string): never => {
  throw new ApiError(status, message);
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{40,64}$/;
const SITE = Deno.env.get("PUBLIC_SITE_URL") ?? "https://marilozada.com";
const GONE = "Este enlace ya no está disponible. Pide a Mari Lozada Real Estate uno nuevo.";

const db = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

/** 32 bytes aleatorios en base64url: imposible de adivinar. */
function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const isOffMarket = (p: Row) => p.details?.market === "Off market";
const canShare = (p: Row) => isOffMarket(p) && p.details?.authShare === true && !p.archived_at;

const linkOut = (l: Row) => ({
  id: l.id,
  url: `${SITE}/privado/${l.token}`,
  propertyId: l.property_id,
  contactId: l.contact_id,
  demandId: l.demand_id,
  note: l.note,
  createdBy: l.created_by_name,
  createdAt: l.created_at,
  expiresAt: l.expires_at,
  revokedAt: l.revoked_at,
  views: l.views,
  firstViewedAt: l.first_viewed_at,
  lastViewedAt: l.last_viewed_at,
});

/** Lo único que ve el cliente. Sin propietarios, colaborador, notas internas ni documentos. */
function publicSheet(p: Row, l: Row) {
  const d = p.details ?? {};
  const photos = d.authPhotos === true
    ? ((p.media ?? []) as Row[])
        .filter((m) => String(m.type ?? "").startsWith("image/") && !m.restricted)
        .sort((a, b) => Number(!!b.cover) - Number(!!a.cover))
        .map((m) => ({ id: m.id, url: m.url }))
    : [];
  return {
    reference: p.reference,
    title: p.title,
    description: p.description,
    typology: p.typology,
    operation: p.operation,
    status: p.status,
    price: p.price,
    area: p.area,
    bedrooms: p.bedrooms,
    bathrooms: p.bathrooms,
    zone: p.zone,
    municipality: p.municipality,
    province: d.province ?? null,
    features: p.features ?? [],
    availability: p.availability,
    media: photos,
    photosAuthorized: d.authPhotos === true,
    address: d.authAddress === true ? p.address || null : null,
    mapPoint: d.authAddress === true ? p.map_point ?? null : null,
    expiresAt: l.expires_at,
  };
}

async function view(sb: SupabaseClient, token: string) {
  if (!TOKEN.test(token)) fail(404, GONE);
  const { data: l } = await sb.from("share_links").select("*").eq("token", token).maybeSingle();
  if (!l || l.revoked_at || Date.parse(l.expires_at) < Date.now()) fail(410, GONE);
  const { data: p } = await sb.from("properties").select("*").eq("id", l!.property_id).maybeSingle();
  // Si la autorización se retiró o el inmueble dejó de estar disponible, el enlace deja de funcionar.
  if (!p || !canShare(p) || !["Disponible", "Reservada"].includes(p.status)) fail(410, GONE);
  const at = new Date().toISOString();
  await sb.from("share_links").update({ views: (l!.views ?? 0) + 1, last_viewed_at: at, first_viewed_at: l!.first_viewed_at ?? at }).eq("id", l!.id);
  if (!l!.first_viewed_at && l!.contact_id)
    await sb.from("contact_activity").insert({ contact_id: l!.contact_id, action: "Abrió el enlace privado", detail: `${p!.reference} · ${p!.title}`, by_name: "Sistema" });
  return publicSheet(p!, l!);
}

async function crm(sb: SupabaseClient, req: Request, seg: string[]) {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = token ? await sb.auth.getUser(token) : { data: { user: null } };
  if (!auth?.user) fail(401, "La sesión no es válida o ha caducado.");
  const { data: u } = await sb.from("profiles").select("*").eq("id", auth.user!.id).maybeSingle();
  if (!u?.active) fail(401, "Tu acceso no está activo. Pide a administración que lo revise.");
  if (!["edit", "manageDemands"].some((x) => (u!.permissions ?? []).includes(x))) fail(403, "No tienes permiso para gestionar enlaces privados.");

  const M = req.method;
  if (seg[1] === undefined && M === "GET") {
    const propertyId = new URL(req.url).searchParams.get("propertyId") ?? "";
    if (!UUID.test(propertyId)) fail(400, "Falta el inmueble.");
    const { data, error } = await sb.from("share_links").select("*").eq("property_id", propertyId).order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map(linkOut);
  }

  if (seg[1] === undefined && M === "POST") {
    const b: Row = await req.json().catch(() => ({}));
    const propertyId = String(b.propertyId ?? "");
    if (!UUID.test(propertyId)) fail(400, "Falta el inmueble.");
    const { data: p } = await sb.from("properties").select("*").eq("id", propertyId).maybeSingle();
    if (!p) fail(404, "Propiedad no encontrada.");
    if (!isOffMarket(p)) fail(409, "Los enlaces privados son solo para inmuebles OFF MARKET | Cartera privada.");
    if (p!.details?.authShare !== true) fail(409, "Falta la autorización del propietario para compartir este inmueble con clientes. Regístrala en «Editar ficha».");
    if (p!.archived_at) fail(409, "El inmueble está archivado.");
    const contactId = b.contactId && UUID.test(String(b.contactId)) ? String(b.contactId) : null;
    const demandId = b.demandId && UUID.test(String(b.demandId)) ? String(b.demandId) : null;
    const days = Math.min(90, Math.max(1, Math.round(Number(b.days) || 15)));
    const { data: l, error } = await sb.from("share_links").insert({
      token: newToken(), property_id: p!.id, contact_id: contactId, demand_id: demandId, note: b.note ? String(b.note).slice(0, 500) : null,
      created_by: u!.id, created_by_name: u!.name, expires_at: new Date(Date.now() + days * 864e5).toISOString(),
    }).select("*").single();
    if (error) throw error;
    if (contactId)
      await sb.from("contact_activity").insert({ contact_id: contactId, action: "Enlace privado creado", detail: `${p!.reference} · ${p!.title} · caduca en ${days} días`, by_user: u!.id, by_name: u!.name });
    return linkOut(l);
  }

  if (UUID.test(seg[1] ?? "") && seg[2] === "revoke" && M === "POST") {
    const { data: l, error } = await sb.from("share_links").update({ revoked_at: new Date().toISOString() }).eq("id", seg[1]).is("revoked_at", null).select("*").maybeSingle();
    if (error) throw error;
    if (!l) fail(404, "Enlace no encontrado o ya anulado.");
    return linkOut(l);
  }

  return fail(404, "Ruta no disponible.");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const path = new URL(req.url).pathname.replace(/^.*?\/privado(?=\/|$)/, "") || "/";
  const seg = path.split("/").filter(Boolean);
  try {
    const sb = db();
    if (seg[0] === "view" && seg[1] && req.method === "GET")
      return reply(await view(sb, seg[1]), 200, { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" });
    if (seg[0] === "links") return reply(await crm(sb, req, seg));
    return reply({ error: "Ruta no disponible." }, 404);
  } catch (e) {
    if (e instanceof ApiError) return reply({ error: e.message }, e.status);
    console.error(e);
    return reply({ error: "No se ha podido completar la acción." }, 500);
  }
});
