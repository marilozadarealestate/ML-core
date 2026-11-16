import { useMemo, useState } from "react";
import { Check, Copy, Download, Mail, Newspaper } from "lucide-react";
import { toast } from "sonner";
import { useAction, useCore } from "../core/context";
import { OPERATIONS } from "../core/domain";
import type { Contact, Property } from "../core/types";
import { api } from "../lib/api";
import { money, normalize } from "../lib/format";

const AGENCY = { name: "Mari Lozada Real Estate", phone: "+34 641 21 21 54", web: "https://marilozada.com" };
/** Etiqueta que excluye a un contacto de los envíos (baja voluntaria). */
export const UNSUBSCRIBED_TAG = "Baja newsletter";

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

/** HTML del correo con estilos en línea (lo que aceptan los gestores de correo). */
function emailHtml(subject: string, intro: string, props: Property[]) {
  const cards = props
    .map((p) => {
      const cover = p.media.find((m) => m.cover && !m.restricted && m.url.startsWith("http")) ?? p.media.find((m) => !m.restricted && m.url.startsWith("http"));
      const price = p.price !== null ? `${money(p.price)}${p.operation !== "Venta" ? "/mes" : ""}` : "Precio a consultar";
      const facts = [p.typology, p.area ? `${p.area} m²` : "", p.bedrooms ? `${p.bedrooms} dorm.` : "", p.bathrooms ? `${p.bathrooms} ${p.bathrooms === 1 ? "baño" : "baños"}` : ""].filter(Boolean).join(" · ");
      return `<tr><td style="padding:0 0 24px">
  ${cover ? `<img src="${esc(cover.url)}" alt="" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0">` : ""}
  <p style="margin:12px 0 4px;font:11px/1.4 Arial,sans-serif;letter-spacing:2px;color:#13273f99;text-transform:uppercase">${esc([p.operation, p.zone, p.municipality].filter(Boolean).join(" · "))}</p>
  <p style="margin:0;font:22px/1.25 Georgia,serif;color:#13273f">${esc(p.title)}</p>
  <p style="margin:6px 0 0;font:14px/1.5 Arial,sans-serif;color:#13273f"><strong>${esc(price)}</strong>${facts ? ` · ${esc(facts)}` : ""} · Ref. ${esc(p.reference)}</p>
</td></tr>`;
    })
    .join("\n");
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(subject)}</title></head>
<body style="margin:0;background:#f6efe6">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6efe6"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fffaf4">
<tr><td style="background:#13273f;padding:22px 20px;text-align:center;font:20px Georgia,serif;letter-spacing:4px;color:#f6efe6">MARI LOZADA<br><span style="font:10px Arial,sans-serif;letter-spacing:3px">REAL ESTATE</span></td></tr>
<tr><td style="padding:24px 20px 8px;font:15px/1.6 Arial,sans-serif;color:#13273f">${esc(intro).replace(/\n/g, "<br>")}</td></tr>
<tr><td style="padding:16px 20px 0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${cards}</table></td></tr>
<tr><td style="padding:8px 20px 24px;font:14px/1.6 Arial,sans-serif;color:#13273f">¿Te interesa alguna? Responde a este correo o escríbenos por WhatsApp al ${AGENCY.phone}.</td></tr>
<tr><td style="border-top:1px solid #13273f22;padding:16px 20px;font:11px/1.5 Arial,sans-serif;color:#13273f99">${AGENCY.name} · <a href="${AGENCY.web}" style="color:#13273f">marilozada.com</a><br>Recibes este correo porque nos diste tu consentimiento. Si no quieres recibir más, responde con la palabra BAJA.</td></tr>
</table></td></tr></table></body></html>`;
}

/** Newsletter de propiedades a clientes con consentimiento (RGPD). */
export function Newsletter() {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [operation, setOperation] = useState("all");
  const [onlyDemand, setOnlyDemand] = useState(true);
  const [subject, setSubject] = useState("Novedades de Mari Lozada Real Estate");
  const [intro, setIntro] = useState("Hola,\nTe compartimos las últimas propiedades que hemos incorporado a nuestra cartera.");

  const available = useMemo(() => (state?.properties ?? []).filter((p) => !p.archivedAt && (p.status === "Disponible" || p.status === "Reservada")), [state]);
  const props = available.filter((p) => picked.has(p.id));
  const recipients: Contact[] = useMemo(() => {
    if (!state) return [];
    return state.contacts.filter((c) => {
      if (!c.consent || !c.email || c.tags.includes(UNSUBSCRIBED_TAG)) return false;
      const demands = state.demands.filter((d) => d.active && d.contactId === c.id);
      if (operation !== "all" && !demands.some((d) => d.operation === operation)) return false;
      if (onlyDemand && props.length) {
        // Solo quien tenga una demanda activa compatible por operación y zona con alguna propiedad elegida.
        return demands.some((d) =>
          props.some(
            (p) =>
              (!p.operation || d.operation === p.operation) &&
              (d.anyZone || !d.zones.length || d.zones.some((z) => normalize([p.zone, p.municipality].join(" ")).includes(normalize(z)))),
          ),
        );
      }
      return true;
    });
  }, [state, operation, onlyDemand, props]);
  if (!state) return null;
  const withoutConsent = state.contacts.filter((c) => c.email && !c.consent).length;
  const html = emailHtml(subject, intro, props);
  const recent = available.filter((p) => Date.now() - new Date(p.createdAt).getTime() < 30 * 86_400_000);

  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">CAMPAÑAS · NEWSLETTER</span>
          <h1>Newsletter de propiedades</h1>
          <p className="muted">
            Elige propiedades, revisa a quién va y descarga el correo listo para tu gestor de email. Solo se incluyen contactos con consentimiento
            registrado y sin baja ({withoutConsent} con email quedan fuera por no tener consentimiento).
          </p>
        </div>
      </header>

      <div className="newsletter-grid">
        <section className="panel">
          <div className="section-title">
            <h2>1 · Propiedades ({props.length})</h2>
            <div className="row">
              <button type="button" className="text-link" onClick={() => setPicked(new Set(recent.map((p) => p.id)))}>
                Novedades de 30 días ({recent.length})
              </button>
              <button type="button" className="text-link" onClick={() => setPicked(new Set())}>
                Ninguna
              </button>
            </div>
          </div>
          <div className="newsletter-props">
            {available.map((p) => (
              <label key={p.id} className="checkbox-row">
                <input
                  type="checkbox"
                  checked={picked.has(p.id)}
                  onChange={() =>
                    setPicked((x) => {
                      const n = new Set(x);
                      if (n.has(p.id)) n.delete(p.id);
                      else n.add(p.id);
                      return n;
                    })
                  }
                />
                <span>
                  <strong>{p.reference}</strong> · {p.title} · {p.price !== null ? money(p.price) : "—"}
                  {!p.media.some((m) => !m.restricted && m.url.startsWith("http")) && <span className="badge">sin foto pública</span>}
                </span>
              </label>
            ))}
          </div>
        </section>

        <section className="panel">
          <h2>2 · Destinatarios ({recipients.length})</h2>
          <div className="form-grid">
            <label className="field">
              Buscan
              <select value={operation} onChange={(e) => setOperation(e.target.value)}>
                <option value="all">Cualquier operación</option>
                {OPERATIONS.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </select>
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={onlyDemand} onChange={(e) => setOnlyDemand(e.target.checked)} />
              Solo quien tenga una demanda compatible con alguna propiedad elegida
            </label>
          </div>
          <ul className="crm-selection-list newsletter-recipients">
            {recipients.slice(0, 50).map((c) => (
              <li key={c.id}>
                {c.name} · {c.email}
              </li>
            ))}
            {recipients.length > 50 && <li className="muted">y {recipients.length - 50} más…</li>}
            {!recipients.length && <li className="muted">Nadie cumple los criterios.</li>}
          </ul>
          <p className="muted small">Para dar de baja a alguien, ponle la etiqueta «{UNSUBSCRIBED_TAG}» en su ficha.</p>
        </section>

        <section className="panel newsletter-compose">
          <h2>3 · Mensaje</h2>
          <label className="field">
            Asunto
            <input value={subject} onChange={(e) => setSubject(e.target.value)} />
          </label>
          <label className="field">
            Introducción
            <textarea rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} />
          </label>
          {/* Vista previa: el cuerpo del correo (HTML propio, con los textos escapados). */}
          <div className="newsletter-preview" aria-label="Vista previa del correo" dangerouslySetInnerHTML={{ __html: html.slice(html.indexOf("<body"), html.lastIndexOf("</body>")).replace(/^<body[^>]*>/, "") }} />
          <div className="form-actions">
            <button type="button" className="btn btn-secondary" disabled={!props.length} onClick={() => void navigator.clipboard?.writeText(html).then(() => toast.success("HTML copiado."))}>
              <Copy size={16} /> Copiar HTML
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!props.length}
              onClick={() => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
                a.download = `newsletter-${new Date().toISOString().slice(0, 10)}.html`;
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              <Download size={16} /> Descargar .html
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!recipients.length}
              onClick={() => void navigator.clipboard?.writeText(recipients.map((c) => c.email).join(", ")).then(() => toast.success("Emails copiados: pégalos en CCO."))}
            >
              <Mail size={16} /> Copiar emails (CCO)
            </button>
            {(can("manageContacts") || can("edit")) && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!recipients.length || !props.length || !!busy}
                title="Anota el envío en el historial de cada destinatario"
                onClick={() =>
                  confirm(`¿Anotar la newsletter como enviada a ${recipients.length} contactos?`) &&
                  run(
                    "nl",
                    async () => {
                      for (const c of recipients)
                        await api(`/contacts/${c.id}/activity`, "POST", { action: "Newsletter enviada", detail: `${subject} · ${props.map((p) => p.reference).join(", ")}` });
                    },
                    "Envío anotado en el historial de los destinatarios.",
                  )
                }
              >
                <Check size={16} /> Marcar como enviada
              </button>
            )}
          </div>
          <p className="muted small">
            <Newspaper size={12} /> El envío se hace desde vuestro gestor de correo. Cuando conectemos un servicio de email al servidor, se podrá enviar desde
            aquí con enlace de baja automático.
          </p>
        </section>
      </div>
    </div>
  );
}
