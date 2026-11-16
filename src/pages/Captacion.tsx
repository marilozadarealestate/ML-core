import { useMemo, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { CalendarPlus, ChevronLeft, ChevronRight, FileSignature, MessageCircle, Phone, Plus, Search } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { OPERATIONS, PROSPECT_SOURCES, PROSPECT_STAGES, TYPOLOGIES } from "../core/domain";
import { waLink } from "../core/automations";
import type { Prospect, ProspectStage } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { formatDate, money, normalize } from "../lib/format";

const OPEN: ProspectStage[] = PROSPECT_STAGES.filter((s) => s !== "Descartado");

/** Centro de captación: propietarios que aún no han firmado el encargo, hasta su alta en cartera. */
export function Captacion() {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const [q, setQ] = useState("");
  const [showLost, setShowLost] = useState(false);
  const [editor, setEditor] = useState<Prospect | "new" | null>(null);
  const list = useMemo(() => {
    const n = normalize(q);
    return (state?.prospects ?? []).filter((p) => !n || normalize([p.ownerName, p.phone, p.address, p.zone, p.municipality].join(" ")).includes(n));
  }, [state, q]);
  if (!state) return null;
  const edit = can("edit") || can("manageContacts");
  const userName = (id?: string) => state.users.find((u) => u.id === id)?.name ?? "Sin asignar";
  const stages = showLost ? PROSPECT_STAGES : OPEN;
  const move = (p: Prospect, dir: -1 | 1) => {
    const next = OPEN[OPEN.indexOf(p.stage) + dir];
    if (!next) return;
    if (next === "Encargo firmado") return setEditor(p);
    void run(`move-${p.id}`, () => api(`/prospects/${p.id}`, "PATCH", { stage: next }), `Etapa: ${next}.`);
  };
  const open = list.filter((p) => p.stage !== "Encargo firmado" && p.stage !== "Descartado");
  const signed = (state.prospects ?? []).filter((p) => p.stage === "Encargo firmado").length;
  const total = (state.prospects ?? []).length;

  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">CAPTACIÓN</span>
          <h1>Centro de captación</h1>
          <p className="muted">Propietarios que todavía no han firmado el encargo. Al firmar, pasan a la cartera como propiedad y como contacto propietario.</p>
        </div>
        {edit && (
          <button className="btn btn-primary" onClick={() => setEditor("new")}>
            <Plus size={16} /> Nuevo prospecto
          </button>
        )}
      </header>
      <div className="overview-strip">
        <div className="status-metric">
          <span className="tiny-label">EN CURSO</span>
          <strong>{open.length}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">ENCARGOS FIRMADOS</span>
          <strong>{signed}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">CONVERSIÓN</span>
          <strong>{total ? Math.round((signed / total) * 100) : 0}%</strong>
        </div>
      </div>
      <section className="panel toolbar">
        <label className="search-field">
          <Search aria-hidden="true" />
          <span className="sr-only">Buscar prospectos</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Propietario, teléfono, calle o zona" />
        </label>
        <label className="checkbox-row">
          <input type="checkbox" checked={showLost} onChange={(e) => setShowLost(e.target.checked)} /> Ver descartados
        </label>
      </section>
      <section className="kanban" aria-label="Embudo de captación">
        {stages.map((stage) => {
          const items = list.filter((p) => p.stage === stage);
          return (
            <div key={stage} className="kanban-column">
              <header>
                <span className="tiny-label">{stage.toUpperCase()}</span>
                <strong>{items.length}</strong>
              </header>
              {items.map((p) => (
                <article key={p.id} className="deal-card">
                  <button className="deal-card-open" onClick={() => setEditor(p)}>
                    <strong>{p.ownerName || p.phone}</strong>
                    <span className="muted">{[p.address, p.zone, p.municipality].filter(Boolean).join(", ") || "Dirección pendiente"}</span>
                    <span className="muted">
                      {[p.typology, p.operation].filter(Boolean).join(" · ")}
                      {p.expectedPrice ? ` · pide ${money(p.expectedPrice)}` : ""}
                    </span>
                    <span className="muted">
                      {p.source} · {userName(p.assignedTo)}
                    </span>
                    {p.nextAction?.date && (
                      <span className="deal-meta">
                        <span className="badge status-pending">{p.nextAction.title}</span>
                        <span className="muted">{formatDate(p.nextAction.date)}</span>
                      </span>
                    )}
                    {p.propertyId && <span className="badge status-confirmed">En cartera</span>}
                  </button>
                  {edit && OPEN.includes(p.stage) && p.stage !== "Encargo firmado" && (
                    <div className="row">
                      <button className="icon-button" aria-label="Etapa anterior" disabled={p.stage === "Nuevo" || busy === `move-${p.id}`} onClick={() => move(p, -1)}>
                        <ChevronLeft size={15} />
                      </button>
                      <button className="icon-button" aria-label="Etapa siguiente" disabled={busy === `move-${p.id}`} onClick={() => move(p, 1)}>
                        <ChevronRight size={15} />
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>
          );
        })}
      </section>
      {editor && <ProspectEditor prospect={editor === "new" ? undefined : editor} onClose={() => setEditor(null)} />}
    </div>
  );
}

function ProspectEditor({ prospect, onClose }: { prospect?: Prospect; onClose: () => void }) {
  const { state, can, session } = useCore();
  const { busy, run } = useAction();
  const [p, setP] = useState({
    ownerName: prospect?.ownerName ?? "",
    phone: prospect?.phone ?? "",
    email: prospect?.email ?? "",
    address: prospect?.address ?? "",
    zone: prospect?.zone ?? "",
    municipality: prospect?.municipality ?? "",
    typology: prospect?.typology ?? "Piso",
    operation: prospect?.operation ?? "Alquiler",
    expectedPrice: prospect?.expectedPrice ?? null,
    valuation: prospect?.valuation ?? null,
    source: prospect?.source ?? PROSPECT_SOURCES[0],
    assignedTo: prospect?.assignedTo ?? session?.user.id ?? "",
    capturedBy: prospect?.capturedBy ?? session?.user.name ?? "",
    nextAction: prospect?.nextAction ?? null,
    notes: prospect?.notes ?? "",
  });
  const [visitDate, setVisitDate] = useState("");
  const edit = can("edit") || can("manageContacts");
  const set = <K extends keyof typeof p>(k: K, v: (typeof p)[K]) => setP((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v.trim() === "" ? null : Number(v));
  const agents = state?.users.filter((u) => u.active && (u.role === "agent" || u.role === "manager" || u.role === "admin")) ?? [];
  const live = prospect ? state?.prospects.find((x) => x.id === prospect.id) ?? prospect : undefined;
  const property = live?.propertyId ? state?.properties.find((x) => x.id === live.propertyId) : undefined;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run("save", () => (prospect ? api(`/prospects/${prospect.id}`, "PATCH", p) : api("/prospects", "POST", p)), prospect ? "Prospecto guardado." : "Prospecto creado.");
    if (ok) onClose();
  };

  return (
    <Modal eyebrow={`CAPTACIÓN${live ? ` · ${live.stage.toUpperCase()}` : ""}`} title={prospect ? p.ownerName || p.phone : "Nuevo prospecto"} onClose={onClose}>
      <form onSubmit={save}>
        <div className="form-grid">
          <label className="field">
            Propietario
            <input value={p.ownerName} onChange={(e) => set("ownerName", e.target.value)} />
          </label>
          <label className="field">
            Teléfono
            <input value={p.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+34 …" />
          </label>
          <label className="field">
            Email
            <input type="email" value={p.email} onChange={(e) => set("email", e.target.value)} />
          </label>
          <label className="field">
            Origen
            <select value={p.source} onChange={(e) => set("source", e.target.value)}>
              {PROSPECT_SOURCES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Dirección
            <input value={p.address} onChange={(e) => set("address", e.target.value)} />
          </label>
          <label className="field">
            Zona
            <input value={p.zone} onChange={(e) => set("zone", e.target.value)} />
          </label>
          <label className="field">
            Municipio
            <input value={p.municipality} onChange={(e) => set("municipality", e.target.value)} />
          </label>
          <label className="field">
            Tipo de inmueble
            <select value={p.typology} onChange={(e) => set("typology", e.target.value)}>
              {TYPOLOGIES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Operación
            <select value={p.operation} onChange={(e) => set("operation", e.target.value as typeof p.operation)}>
              {OPERATIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Precio que pide (€)
            <input inputMode="decimal" value={p.expectedPrice ?? ""} onChange={(e) => set("expectedPrice", num(e.target.value))} />
          </label>
          <label className="field">
            Nuestra valoración (€)
            <input inputMode="decimal" value={p.valuation ?? ""} onChange={(e) => set("valuation", num(e.target.value))} />
          </label>
          <label className="field">
            Comercial
            <select value={p.assignedTo} onChange={(e) => set("assignedTo", e.target.value)}>
              <option value="">Sin asignar</option>
              {agents.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Captado por
            <input value={p.capturedBy} onChange={(e) => set("capturedBy", e.target.value)} />
          </label>
          <label className="field">
            Próxima acción
            <input value={p.nextAction?.title ?? ""} onChange={(e) => set("nextAction", { title: e.target.value, date: p.nextAction?.date ?? "" })} placeholder="Llamar, enviar propuesta…" />
          </label>
          <label className="field">
            Fecha
            <input type="date" value={(p.nextAction?.date ?? "").slice(0, 10)} onChange={(e) => set("nextAction", { title: p.nextAction?.title || "Seguimiento", date: e.target.value })} />
          </label>
          <label className="field crm-field-span">
            Notas
            <textarea rows={3} value={p.notes} onChange={(e) => set("notes", e.target.value)} />
          </label>
        </div>

        {live && (
          <section className="panel compact-panel">
            <div className="row prospect-actions">
              {p.phone && (
                <>
                  <a className="btn btn-secondary btn-small" href={`tel:${p.phone.replace(/\s/g, "")}`}>
                    <Phone size={14} /> Llamar
                  </a>
                  <a className="btn btn-secondary btn-small" target="_blank" rel="noreferrer" href={waLink(p.phone, `Hola ${p.ownerName.split(" ")[0] || ""}, soy ${session?.user.name ?? ""} de Mari Lozada Real Estate.`)}>
                    <MessageCircle size={14} /> WhatsApp
                  </a>
                </>
              )}
              {edit && !live.propertyId && live.stage !== "Descartado" && (
                <>
                  <input type="datetime-local" aria-label="Fecha de la visita de valoración" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} />
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={!visitDate || !!busy}
                    onClick={() => run("visit", () => api(`/prospects/${live.id}/visit`, "POST", { date: new Date(visitDate).toISOString() }), "Visita de valoración en la agenda.")}
                  >
                    <CalendarPlus size={14} /> Programar valoración
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-small"
                    disabled={!!busy}
                    onClick={async () => {
                      await api(`/prospects/${live.id}`, "PATCH", p);
                      const ok = await run("convert", () => api(`/prospects/${live.id}/convert`, "POST"), "Encargo firmado: propiedad y propietario dados de alta.");
                      if (ok) onClose();
                    }}
                    title="Crea la propiedad (borrador) y el contacto propietario"
                  >
                    <FileSignature size={14} /> Encargo firmado
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-small"
                    disabled={!!busy}
                    onClick={() => {
                      const why = prompt("Motivo del descarte") ?? "";
                      void run("lost", () => api(`/prospects/${live.id}`, "PATCH", { stage: "Descartado", lostReason: why }), "Prospecto descartado.").then((ok) => ok && onClose());
                    }}
                  >
                    Descartar
                  </button>
                </>
              )}
              {live.stage === "Descartado" && edit && (
                <button type="button" className="btn btn-secondary btn-small" onClick={() => run("reopen", () => api(`/prospects/${live.id}`, "PATCH", { stage: "Contactado" }), "Prospecto reabierto.")}>
                  Reabrir
                </button>
              )}
              {property && (
                <Link className="text-link" href={`/propiedades?seleccionar=${property.id}`}>
                  Ver {property.reference} en la cartera
                </Link>
              )}
            </div>
            {live.lostReason && <p className="muted">Motivo del descarte: {live.lostReason}</p>}
            <span className="tiny-label">SEGUIMIENTO</span>
            <ul className="crm-selection-list">
              {live.history.map((h) => (
                <li key={h.id}>
                  {formatDate(h.at)} · {h.by} · {h.action}
                  {h.detail ? ` · ${h.detail}` : ""}
                </li>
              ))}
              {!live.history.length && <li className="muted">Sin movimientos todavía.</li>}
            </ul>
          </section>
        )}

        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cerrar
          </button>
          {edit && (
            <button className="btn btn-primary" disabled={!!busy}>
              Guardar
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
