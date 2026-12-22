import { useMemo, useState } from "react";
import { Copy, Mail, MessageCircle, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { useAction, useCore } from "../core/context";
import { waLink } from "../core/automations";
import { DEFAULT_TEMPLATES, renderTemplate, TEMPLATE_VARIABLES } from "../core/templates";
import type { Contact, MessageTemplate, Property } from "../core/types";
import { Modal } from "./Modal";
import { api } from "../lib/api";

export function useTemplates(): MessageTemplate[] {
  const { state } = useCore();
  return state?.settings.messageTemplates?.length ? state.settings.messageTemplates : DEFAULT_TEMPLATES;
}

/**
 * Enviar un mensaje con plantilla: elige plantilla (y cliente o propiedad si faltan), revisa el texto
 * y ábrelo en WhatsApp o en el email, o cópialo. `onSent` se llama al abrir WhatsApp o el email.
 */
export function SendTemplateModal({
  contact,
  property,
  defaultTemplate,
  onClose,
  onSent,
  appendText,
}: {
  contact?: Contact;
  property?: Property;
  defaultTemplate?: string;
  onClose: () => void;
  onSent?: (channel: "WhatsApp" | "Email") => void;
  /** Texto que se añade al final del mensaje (p. ej. el enlace privado de un inmueble OFF MARKET). */
  appendText?: string;
}) {
  const { state, session } = useCore();
  const templates = useTemplates();
  const [tplId, setTplId] = useState(defaultTemplate ?? (contact?.kind === "Propietario" ? "tpl-propietario" : templates[0]?.id));
  const [contactId, setContactId] = useState(contact?.id ?? "");
  const [propertyId, setPropertyId] = useState(property?.id ?? "");
  const [date, setDate] = useState("");
  const c = contact ?? state?.contacts.find((x) => x.id === contactId);
  const p = property ?? state?.properties.find((x) => x.id === propertyId);
  const tpl = templates.find((t) => t.id === tplId) ?? templates[0];
  const rendered = useMemo(
    () => [tpl ? renderTemplate(tpl.text, { contact: c, property: p, user: session?.user, date: date || undefined }) : "", appendText ?? ""].filter(Boolean).join("\n\n"),
    [tpl, c, p, session, date, appendText],
  );
  const [edited, setEdited] = useState<string | null>(null);
  const text = edited ?? rendered;
  const needsDate = tpl?.text.includes("{fecha}");
  const contacts = useMemo(() => [...(state?.contacts ?? [])].sort((a, b) => a.name.localeCompare(b.name, "es")), [state]);
  const props = useMemo(() => (state?.properties ?? []).filter((x) => !x.archivedAt), [state]);

  return (
    <Modal eyebrow="ENVIAR MENSAJE" title={c ? `A ${c.name}` : "Elegir destinatario"} onClose={onClose} wide={false}>
      <div className="form-grid">
        {!contact && (
          <label className="field crm-field-span">
            Cliente
            <select value={contactId} onChange={(e) => (setContactId(e.target.value), setEdited(null))}>
              <option value="">Elige un cliente…</option>
              {contacts.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name} {x.phone ? `· ${x.phone}` : ""}
                </option>
              ))}
            </select>
          </label>
        )}
        {!property && (
          <label className="field crm-field-span">
            Propiedad (opcional)
            <select value={propertyId} onChange={(e) => (setPropertyId(e.target.value), setEdited(null))}>
              <option value="">Sin propiedad</option>
              {props.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.reference} · {x.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="field crm-field-span">
          Plantilla
          <select value={tpl?.id} onChange={(e) => (setTplId(e.target.value), setEdited(null))}>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.category} · {t.name}
              </option>
            ))}
          </select>
        </label>
        {needsDate && (
          <label className="field crm-field-span">
            Fecha para {"{fecha}"}
            <input value={date} onChange={(e) => (setDate(e.target.value), setEdited(null))} placeholder="martes 18 a las 17:00" />
          </label>
        )}
        <label className="field crm-field-span">
          Mensaje
          <textarea rows={6} value={text} onChange={(e) => setEdited(e.target.value)} />
        </label>
      </div>
      <div className="form-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => toast.success("Mensaje copiado."));
          }}
        >
          <Copy size={16} /> Copiar
        </button>
        {c?.email && (
          <a
            className="btn btn-secondary"
            href={`mailto:${c.email}?subject=${encodeURIComponent(p ? `${p.title} · ${p.reference}` : "Mari Lozada Real Estate")}&body=${encodeURIComponent(text)}`}
            onClick={() => (onSent?.("Email"), onClose())}
          >
            <Mail size={16} /> Email
          </a>
        )}
        <button
          type="button"
          className="btn btn-primary"
          disabled={!c?.phone}
          title={c?.phone ? undefined : "El cliente no tiene teléfono"}
          onClick={() => {
            window.open(waLink(c!.phone, text), "_blank", "noopener");
            onSent?.("WhatsApp");
            onClose();
          }}
        >
          <MessageCircle size={16} /> WhatsApp
        </button>
      </div>
    </Modal>
  );
}

/** Gestión de plantillas (dirección y administración). */
export function TemplatesManager() {
  const { state } = useCore();
  const { busy, run } = useAction();
  const [list, setList] = useState<MessageTemplate[]>(() => structuredClone(state?.settings.messageTemplates?.length ? state.settings.messageTemplates : DEFAULT_TEMPLATES));
  const set = (i: number, patch: Partial<MessageTemplate>) => setList((x) => x.map((t, j) => (j === i ? { ...t, ...patch } : t)));
  return (
    <section className="panel">
      <h2>
        <MessageCircle size={18} /> Plantillas de mensajes
      </h2>
      <p className="muted">
        Se usan al enviar una propiedad, confirmar visitas o escribir a propietarios. Variables:{" "}
        {TEMPLATE_VARIABLES.map(([v, l]) => (
          <span key={v} className="badge" title={l}>
            {v}
          </span>
        ))}
      </p>
      <div className="templates-list">
        {list.map((t, i) => (
          <div key={t.id} className="panel compact-panel template-item">
            <div className="row">
              <input aria-label="Nombre de la plantilla" value={t.name} onChange={(e) => set(i, { name: e.target.value })} />
              <select aria-label="Para" value={t.category} onChange={(e) => set(i, { category: e.target.value as MessageTemplate["category"] })}>
                <option>Cliente</option>
                <option>Propietario</option>
                <option>General</option>
              </select>
              <button type="button" className="icon-button" aria-label={`Borrar «${t.name}»`} onClick={() => setList((x) => x.filter((_, j) => j !== i))}>
                <Trash2 size={15} />
              </button>
            </div>
            <textarea aria-label={`Texto de «${t.name}»`} rows={3} value={t.text} onChange={(e) => set(i, { text: e.target.value })} />
          </div>
        ))}
      </div>
      <div className="form-actions">
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => setList((x) => [...x, { id: `tpl-${crypto.randomUUID().slice(0, 8)}`, name: "Nueva plantilla", category: "Cliente", text: "Hola {nombre}, " }])}
        >
          <Plus size={16} /> Añadir plantilla
        </button>
        <button
          type="button"
          className="btn btn-primary"
          disabled={!!busy}
          onClick={() => run("tpl", () => api("/settings", "PATCH", { messageTemplates: list.filter((t) => t.name.trim() && t.text.trim()) }), "Plantillas guardadas.")}
        >
          Guardar plantillas
        </button>
      </div>
    </section>
  );
}
