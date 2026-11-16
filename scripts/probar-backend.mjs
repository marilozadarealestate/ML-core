// Prueba de extremo a extremo del backend real. OJO: solo sobre una base VACÍA (crea la primera cuenta
// y datos de prueba, y hay que borrarlos después). Uso: node scripts/probar-backend.mjs
import fs from "node:fs";
import crypto from "node:crypto";
const URL_ = "https://sskkhexbmlwvmgeqjzhm.supabase.co";
const KEY = "sb_publishable_hHw4DRIJ2aJ9pFye5O9e0Q_bC-ob4IE";
const B = `${URL_}/functions/v1/core`;
const credFile = new URL("./e2e-cred.json", import.meta.url);
let cred;
let token = "";
const call = async (path, method = "GET", body) => {
  const r = await fetch(B + path, { method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = r.status === 204 ? undefined : await r.json().catch(() => ({}));
  return { status: r.status, j };
};
let fails = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "✅" : "❌"} ${name}${extra ? ` — ${extra}` : ""}`); if (!cond) fails++; };
const must = async (name, path, method, body) => { const r = await call(path, method, body); ok(name, r.status < 300, r.status >= 300 ? `${r.status} ${JSON.stringify(r.j)}` : ""); return r.j; };

if (fs.existsSync(credFile)) cred = JSON.parse(fs.readFileSync(credFile, "utf8"));
else {
  cred = { email: `prueba-${crypto.randomBytes(4).toString("hex")}@mlcore.test`, password: crypto.randomBytes(18).toString("base64url") };
  const r = await call("/auth/bootstrap", "POST", { ...cred, name: "Prueba Temporal" });
  ok("alta de la primera cuenta", r.status === 200, JSON.stringify(r.j));
  fs.writeFileSync(credFile, JSON.stringify(cred));
}
ok("segunda alta inicial bloqueada", (await call("/auth/bootstrap", "POST", { email: "x@y.zz", password: "1234567890ab", name: "X" })).status === 403);
const login = await (await fetch(`${URL_}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify(cred) })).json();
token = login.access_token ?? "";
ok("inicio de sesión", !!token, login.error_description ?? login.msg ?? "");
const me = await must("perfil", "/auth/me");
ok("perfil admin con permisos", me?.user?.role === "admin" && me.user.permissions.length === 9);
const uid = me.user.id;

const png = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const p = await must("crear propiedad", "/properties", "POST", {
  title: "Piso de prueba en Ruzafa", operation: "Alquiler", status: "Disponible", typology: "Piso", zone: "Ruzafa", municipality: "València", address: "Calle Prueba 1",
  price: 900, bedrooms: 2, bathrooms: 1, area: 80, description: "Luminoso y reformado.", availability: "Inmediata", availabilityStatus: "Confirmada", approvedForMarketing: true,
  details: { petsAllowed: false, requirements: "Solvencia demostrable", floor: "2ª", lift: true }, features: ["Ascensor"], rentalMode: "Por habitaciones",
  units: [{ id: "un-x", kind: "Habitación", name: "Habitación 1", price: 400, area: 12, status: "Disponible" }, { id: "un-y", kind: "Habitación", name: "Habitación 2", price: 380, area: 10, status: "Disponible" }],
  media: [{ id: "m1", url: png, type: "image/png", name: "foto 1.png", cover: true }],
  documents: [{ id: "d1", kind: "Nota simple", name: "nota.png", url: png, uploadedAt: new Date().toISOString(), uploadedBy: "Prueba" }],
  owners: [{ id: "o1", name: "Propietario Prueba", phone: "+34 600 000 000" }],
});
await must("editar propiedad", `/properties/${p.id}`, "PATCH", { price: 950, priceStatus: "Vigente" });
const c = await must("crear contacto", "/contacts", "POST", { name: "Lead Prueba", phone: "600 123 456", email: "", source: "WhatsApp", qualification: { rating: "Alta", interest: "Alquiler" }, tags: ["prueba"], consent: true });
ok("teléfono duplicado rechazado", (await call("/contacts", "POST", { name: "Otro", phone: "+34 600123456" })).status === 409);
await must("actividad del contacto", `/contacts/${c.id}/activity`, "POST", { action: "Llamada", detail: "Primera llamada" });
await must("próxima acción", `/contacts/${c.id}/next-action`, "POST", { title: "Enviar opciones", date: "2026-12-01" });
await must("crear demanda", "/demands", "POST", { contactId: c.id, operation: "Alquiler", budget: 1000, zones: ["Ruzafa"], anyZone: false, requiredTypes: [], anyType: true, minBedrooms: 2, minArea: 0, requiredFeatures: [], preferredFeatures: [], moveInDate: "", active: true });
const deal = await must("crear oportunidad", "/deal-flow", "POST", { title: "Alquiler piso Ruzafa", propertyId: p.id, contactId: c.id, operation: "Alquiler", stage: "Contacto inicial", probability: 10, amount: 950, expectedFee: 950, unitId: "", expectedCloseDate: "" });
const visit = await must("programar visita", "/tasks", "POST", { title: "Visita Ruzafa", date: new Date(Date.now() + 864e5).toISOString(), type: "Visita", priority: "Alta", propertyId: p.id, contactId: c.id, assignedTo: uid, reminder: { hoursBefore: 24, channel: "WhatsApp" } });
await must("comentar tarea", `/tasks/${visit.id}/comments`, "POST", { text: "Llevar llaves" });
await must("completar visita", `/tasks/${visit.id}`, "PATCH", { done: true });
await must("ganar oportunidad", `/deal-flow/${deal.id}`, "PATCH", { result: "Ganada", collectedFee: 950 });
const ct = await must("crear contrato", "/contracts", "POST", { type: "Arrendamiento de vivienda", status: "Pendiente de firma", propertyId: p.id, contactId: c.id, dealId: deal.id, unitId: "", ownerName: "Propietario Prueba", counterpartName: "Lead Prueba", counterpartId: "", startDate: "2026-12-01", endDate: "2027-05-31", amount: 950, deposit: 950, paymentDay: 5, autoRenew: true, noticeDays: 30, clauses: "", signatures: [{ party: "Propiedad", name: "Propietario Prueba" }, { party: "Arrendatario", name: "Lead Prueba" }] });
await must("firma 1", `/contracts/${ct.id}/sign`, "POST", { index: 0 });
await must("firma 2", `/contracts/${ct.id}/sign`, "POST", { index: 1 });
const sch = await must("generar cuotas", `/contracts/${ct.id}/schedule`, "POST", {});
ok("6 cuotas de alquiler", sch?.created === 6, `creadas ${sch?.created}`);
const inv = await must("emitir factura", "/invoices", "POST", { customerName: "Propietario Prueba", customerTaxId: "", dealId: deal.id, concept: "Honorarios", base: 950, vatPct: 21, date: "2026-11-16" });
ok("numeración de factura", /^MLRE-2026-0001$/.test(inv?.number ?? ""), inv?.number);
const prev = await must("vista previa de importación", "/contacts/import/preview", "POST", { rows: [{ phone: "+34 600 123 456", name: "Lead Prueba", rating: "Media" }, { phone: "+44 7700 900123", name: "Nuevo Importado", interest: "Arriendo", notes: "Quiere visita" }, { name: "Sin número" }], firstLine: 4 });
ok("previa: actualizar/crear/error", prev?.map((i) => i.action).join(",") === "actualizar,crear,error", prev?.map((i) => i.action).join(","));
const imp = await must("importar leads", "/contacts/import/commit", "POST", { rows: prev.map((i) => i.row), firstLine: 4 });
ok("importación 1 creado, 1 actualizado, 1 error", imp?.created === 1 && imp.updated === 1 && imp.errors === 1, JSON.stringify(imp));

// Mensajería con el simulador (no sale nada a Meta)
const say = (text) => call("/conversations/simulate", "POST", { channel: "whatsapp", from: "+34 611 222 333", name: "Cliente Simulado", text, runBot: true });
const p2 = await must("crear segunda propiedad", "/properties", "POST", { title: "Ático de prueba en Benimaclet", operation: "Alquiler", status: "Disponible", typology: "Ático", zone: "Benimaclet", municipality: "València", address: "Calle Secreta 9", price: 1000, bedrooms: 2, bathrooms: 1, area: 70, description: "Con terraza.", availabilityStatus: "Confirmada", approvedForMarketing: true, details: { petsAllowed: false }, features: ["Terraza"], rentalMode: "Completo", units: [], media: [], documents: [], owners: [] });
const s1 = await say("Hola, me interesa el ático de Benimaclet");
ok("simulador: primer mensaje", s1.status === 200 && !!s1.j?.id, JSON.stringify(s1.j));
await say("1. Dos adultos\n2. DNI\n3. Trabajo estable, 3000€ al mes\n4. Sin mascotas\n5. Contrato indefinido");
await say("la 1");
const cvId = s1.j.id;
await must("respuesta del agente", `/conversations/${cvId}/messages`, "POST", { text: "Perfecto, nos vemos allí." });
const s2 = await call("/conversations/simulate", "POST", { channel: "instagram", from: "ig-prueba", name: "@prueba", text: "", runBot: false });
await must("etiqueta que guarda cliente", `/conversations/${s2.j.id}`, "PATCH", { labels: ["Cliente"] });
await must("ajustes del bot", "/bot-settings", "PATCH", { visitMinutes: 45, enabled: false });
await must("reglas de alertas", "/settings", "PATCH", { coldLeadDays: 7 });
await must("descartar alerta", "/alerts/dismiss", "POST", { ids: ["prueba:1"] });
const agent = await must("crear agente", "/users", "POST", { name: "Agente Prueba", email: `agente-${crypto.randomBytes(3).toString("hex")}@mlcore.test`, username: "agente.prueba", role: "agent", permissions: ["edit", "manageContacts", "manageTasks"], active: true, password: crypto.randomBytes(18).toString("base64url") });
await must("zonas y metas del agente", `/users/${agent.id}`, "PATCH", { zones: ["Ruzafa"], commissionPct: 30, goals: [{ month: "2026-11", fees: 3000, deals: 2 }] });
await must("resumen de control", "/control-summary");

const st = await must("cargar estado completo", "/state");
const sp = st.properties.find((x) => x.id === p.id);
const sc = st.contacts.find((x) => x.id === c.id);
const sd = st.deals.find((x) => x.id === deal.id);
const cv = st.conversations.find((x) => x.id === cvId);
const botLead = st.contacts.find((x) => x.id === cv?.contactId);
ok("propiedad: referencia, precio, alquilada", sp?.reference === "ML-0001" && sp.price === 950 && sp.status === "Alquilada", `${sp?.reference} ${sp?.price} ${sp?.status}`);
ok("propiedad: 2 habitaciones", sp?.units.length === 2);
ok("foto pública subida", /^https:\/\/.*\/storage\/v1\/object\/public\/media\//.test(sp?.media[0]?.url ?? ""), sp?.media[0]?.url?.slice(0, 60));
ok("documento con enlace firmado", /\/storage\/v1\/object\/sign\/documents\//.test(sp?.documents[0]?.url ?? ""), sp?.documents[0]?.url?.slice(0, 60));
ok("foto accesible", (await fetch(sp.media[0].url)).status === 200);
ok("documento accesible con la firma", (await fetch(sp.documents[0].url.startsWith("http") ? sp.documents[0].url : URL_ + "/storage/v1" + sp.documents[0].url)).status === 200);
ok("historial de propiedad", sp?.history.length === 2);
ok("contacto: clave de teléfono, actividad, próxima acción", sc?.phoneKey === "34600123456" && sc.history.length >= 3 && sc.nextAction?.title === "Enviar opciones" && sc.qualification.rating === "Media", `${sc?.phoneKey} ${sc?.history.length} ${sc?.qualification?.rating}`);
ok("oportunidad ganada con historial", sd?.result === "Ganada" && sd.stage === "Cierre" && sd.probability === 100 && sd.history.some((h) => h.action === "Etapa: Visita realizada"), JSON.stringify(sd?.history.map((h) => h.action)));
ok("contrato firmado", st.contracts.find((x) => x.id === ct.id)?.status === "Firmado");
ok("cuotas y factura visibles", st.payments.length === 6 && st.invoices.length === 1);
ok("tarea con recordatorio y comentario", st.tasks.find((x) => x.id === visit.id)?.reminder?.channel === "WhatsApp" && st.tasks.find((x) => x.id === visit.id)?.comments.length === 1);
ok("lead importado con nota y tarea", st.contacts.some((x) => x.name === "Nuevo Importado" && x.notes.length === 1 && x.qualification.interest === "Alquiler"));
ok("bot: chat con ficha, visita y modo persona", cv?.messages.some((m) => m.author === "bot" && m.body.includes("ÁTICO DE PRUEBA")) && cv.labels.includes("Visita agendada") && cv.mode === "humano", `${cv?.labels} ${cv?.mode} ${cv?.messages.length} mensajes`);
ok("bot: lead creado y cualificado", botLead?.qualification?.rating === "Alta" && botLead.qualification.pets === "No", JSON.stringify(botLead?.qualification));
ok("bot: visita y oportunidad creadas", st.tasks.some((t) => t.type === "Visita" && t.contactId === botLead?.id) && st.deals.some((d) => d.contactId === botLead?.id && d.stage === "Visita agendada"));
ok("etiqueta → cliente", !!st.conversations.find((x) => x.id === s2.j.id)?.contactId);
ok("agente con zonas y metas", st.users.find((x) => x.id === agent.id)?.zones?.[0] === "Ruzafa" && st.users.find((x) => x.id === agent.id)?.goals?.length === 1);
ok("ajustes y alertas descartadas", st.settings.coldLeadDays === 7 && st.settings.dismissed.includes("prueba:1") && st.bot.channels.length === 3);
const pub = await (await fetch(`${URL_}/rest/v1/public_catalogue_units?select=title,price`, { headers: { apikey: KEY } })).json();
ok("catálogo público (anónimo) no muestra el piso ya alquilado", Array.isArray(pub) && pub.length === 0, JSON.stringify(pub).slice(0, 120));
const priv = await fetch(`${URL_}/rest/v1/contacts?select=name`, { headers: { apikey: KEY } });
ok("los contactos no son legibles sin sesión", priv.status >= 400 || (await priv.json()).length === 0, String(priv.status));
const cat = await (await fetch(`${URL_}/rest/v1/public_catalogue?select=reference,title,address,price`, { headers: { apikey: KEY } })).json();
ok("catálogo público: solo el ático disponible y sin dirección", Array.isArray(cat) && cat.length === 1 && cat[0].title.startsWith("Ático") && cat[0].address === null, JSON.stringify(cat).slice(0, 160));
void p2;
console.log(fails ? `\n${fails} comprobaciones fallan.` : "\nTodas las comprobaciones pasan.");
