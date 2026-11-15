// ML CORE AI: en el original llama a la IA de Manus (POST /api/core/ai).
// En la reconstrucción prepara borradores con plantillas a partir de la ficha guardada.
// Fase 2: conectar a un modelo (p. ej. Claude) desde el servidor, nunca desde el navegador.
import { useEffect, useState } from "react";
import { Copy, Loader2, ShieldCheck, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { useCore } from "../core/context";
import { fieldsFor, fieldValue, propertyQuality } from "../core/domain";
import type { Contact, Property } from "../core/types";
import { money } from "../lib/format";

export type AssistantTask = "general" | "anuncio" | "seguimiento" | "revision";

const TASKS: { id: AssistantTask; label: string }[] = [
  { id: "anuncio", label: "Borrador de anuncio" },
  { id: "seguimiento", label: "Mensaje de seguimiento" },
  { id: "revision", label: "Revisar ficha" },
];

function draft(task: AssistantTask, p?: Property, c?: Contact, confidential = false) {
  if (!p) return "Elige una propiedad guardada para preparar el borrador.";
  const facts = [
    p.typology,
    p.area ? `${p.area} m²` : null,
    p.bedrooms ? `${p.bedrooms} dormitorios` : null,
    p.bathrooms ? `${p.bathrooms} baños` : null,
  ].filter(Boolean);
  const extras = p.features.length ? p.features.join(", ").toLowerCase() : "";
  if (task === "anuncio" || task === "general")
    return [
      `${p.title.toUpperCase()}`,
      "",
      `${p.description}`,
      "",
      `${facts.join(" · ")}${extras ? `\nIncluye: ${extras}.` : ""}`,
      `Ubicación: ${p.zone}, ${p.municipality}.`,
      `${p.operation}: ${money(p.price)}${p.operation === "Alquiler" ? "/mes" : ""}.`,
      "",
      `Referencia ${p.reference} · Mari Lozada Real Estate`,
      "",
      "— Borrador: revisar datos y autorización de publicación antes de usarlo.",
    ].join("\n");
  if (task === "seguimiento")
    return [
      `Hola${c ? ` ${c.name.split(" ")[0]}` : ""}:`,
      "",
      `Te escribo por ${p.title.toLowerCase()} (${p.zone}). ${p.description}`,
      `Sigue disponible por ${money(p.price)}${p.operation === "Alquiler" ? "/mes" : ""}. ¿Te viene bien que organicemos una visita esta semana?`,
      "",
      "Un saludo,",
      "Mari Lozada Real Estate",
      "",
      "— Borrador: no se envía automáticamente.",
    ].join("\n");
  const q = propertyQuality(p, confidential);
  const empty = fieldsFor(p.typology, confidential).filter((f) => fieldValue(p, f.key) == null).map((f) => f.label);
  return [
    `Revisión de ${p.reference} · ${p.title}`,
    `Ficha completada al ${q.completion} %.`,
    q.criticalMissing.length ? `Obligatorios pendientes: ${q.criticalMissing.join(", ")}.` : "Todos los campos obligatorios están rellenos.",
    q.hasPhotos ? "Tiene fotografías." : "Faltan fotografías.",
    p.availabilityStatus !== "Confirmada" ? "La disponibilidad no está confirmada." : "Disponibilidad confirmada.",
    !p.approvedForMarketing ? "Sin autorización de comercialización registrada." : "Autorizada para comercializar.",
    empty.length ? `Campos opcionales vacíos: ${empty.slice(0, 8).join(", ")}${empty.length > 8 ? "…" : ""}.` : "",
  ].filter(Boolean).join("\n");
}

export function Assistant({ open, task, onClose }: { open: boolean; task: AssistantTask; onClose: () => void }) {
  const { state, can } = useCore();
  const [current, setCurrent] = useState<AssistantTask>(task);
  const [propertyId, setPropertyId] = useState("");
  const [contactId, setContactId] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState("");

  useEffect(() => {
    if (open) {
      setCurrent(task === "general" ? "anuncio" : task);
      setAnswer("");
    }
  }, [open, task]);

  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [open, onClose]);

  if (!open || !state) return null;
  const properties = state.properties.filter((p) => !p.archivedAt);
  const p = properties.find((x) => x.id === propertyId);
  const c = state.contacts.find((x) => x.id === contactId);

  const prepare = () => {
    setBusy(true);
    setTimeout(() => {
      setAnswer(draft(current, p, c, can("confidential")));
      setBusy(false);
    }, 350);
  };

  return (
    <div className="ai-overlay">
      <div className="ai-scrim" onClick={onClose} />
      <aside className="ai-drawer" role="dialog" aria-modal="true" aria-label="ML CORE AI">
        <header>
          <div className="row">
            <Sparkles size={20} />
            <div>
              <h2>ML CORE AI</h2>
              <span className="tiny-label">DATOS GUARDADOS · REVISIÓN HUMANA</span>
            </div>
          </div>
          <button className="icon-button" onClick={onClose} aria-label="Cerrar asistente">
            <X size={20} />
          </button>
        </header>
        <div className="ai-record-selectors">
          <label className="field">
            Propiedad guardada
            <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)}>
              <option value="">Elige una ficha…</option>
              {properties.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.reference} · {x.title}
                </option>
              ))}
            </select>
          </label>
          {current === "seguimiento" && (
            <label className="field">
              Cliente
              <select value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">Sin cliente concreto</option>
                {state.contacts.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <div className="ai-quick-actions">
            {TASKS.map((t) => (
              <button key={t.id} className={current === t.id ? "active" : ""} onClick={() => setCurrent(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
        </div>
        <div className="ai-conversation">
          {!answer && !busy && (
            <>
              <span className="eyebrow">TU SIGUIENTE PASO</span>
              <h3>
                Consulta, confirma,
                <br />
                <em>decide.</em>
              </h3>
              <p className="muted">
                Anuncios y seguimientos son borradores privados. En esta versión se generan con plantillas a partir de
                la ficha; la conexión con un modelo de IA llegará con el servidor.
              </p>
            </>
          )}
          {busy && (
            <div className="ai-thinking" role="status">
              <Loader2 className="spin" size={20} />
              <span>Consultando la ficha y preparando tu borrador…</span>
            </div>
          )}
          {answer && !busy && (
            <div className="ai-response">
              <span className="badge">BORRADOR · REVISIÓN HUMANA</span>
              <pre className="ai-draft">{answer}</pre>
              <button
                className="btn btn-secondary"
                onClick={() => navigator.clipboard.writeText(answer).then(() => toast.success("Borrador copiado."))}
              >
                <Copy size={15} />
                Copiar borrador
              </button>
            </div>
          )}
        </div>
        <div className="ai-input">
          <button className="btn btn-primary" disabled={busy || !propertyId} onClick={prepare}>
            {busy ? <Loader2 size={17} className="spin" /> : <Sparkles size={17} />}
            Preparar borrador
          </button>
        </div>
        <footer>
          <ShieldCheck size={13} />
          No publica, modifica fichas ni envía mensajes.
        </footer>
      </aside>
    </div>
  );
}
