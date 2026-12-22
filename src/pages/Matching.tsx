import { useMemo, useState, type FormEvent } from "react";
import { Link } from "wouter";
import { CalendarPlus, Handshake, MessageCircle, RotateCcw, Send, ThumbsUp, X } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { allMatches, isOffMarket, MATCH_STAGES, matchFunnel, type FunnelRow } from "../core/domain";
import { createPrivateLink } from "../components/PrivateLinks";
import { toast } from "sonner";
import { SendTemplateModal } from "../components/SendTemplate";
import type { MatchDecision, MatchStage, Property } from "../core/types";
import { Modal } from "../components/Modal";
import { api, errorMessage } from "../lib/api";
import { formatDate, money } from "../lib/format";

const ORDER: MatchDecision[] = ["Compatible", "Parcialmente compatible", "Pendiente de verificar", "Descartado"];

/** Etiquetas en plural para el embudo (como Inmovilla). */
const FUNNEL_LABEL: Record<MatchStage, string> = {
  "Pendiente de valorar": "Pendientes de valorar",
  "No enviado": "No enviados",
  Enviado: "Enviados",
  Descartado: "Descartados",
  Interesante: "Interesantes",
  Visita: "Visitas",
  Oferta: "Ofertas",
};

const STAGE_BADGE: Partial<Record<MatchStage, string>> = {
  Interesante: "status-confirmed",
  Visita: "status-confirmed",
  Oferta: "status-confirmed",
  "Pendiente de valorar": "status-pending",
};

/** Cruces: embudo de trabajo propiedad ↔ demanda y, aparte, el análisis estricto completo. */
export function Matching() {
  const [tab, setTab] = useState<"funnel" | "strict">("funnel");
  return (
    <div className="crm-matching">
      <header className="page-head">
        <div>
          <span className="eyebrow">ML MATCHING · CRUCES</span>
          <h1>Cruces</h1>
          <p className="muted">
            Cada demanda activa contra cada propiedad disponible. Valora el cruce, envíalo al cliente y sigue el resultado hasta la visita y la oferta.
          </p>
        </div>
      </header>
      <div className="row matching-tabs" role="tablist">
        <button role="tab" aria-selected={tab === "funnel"} className={`btn ${tab === "funnel" ? "btn-primary" : "btn-secondary"}`} onClick={() => setTab("funnel")}>
          Embudo de cruces
        </button>
        <button role="tab" aria-selected={tab === "strict"} className={`btn ${tab === "strict" ? "btn-primary" : "btn-secondary"}`} onClick={() => setTab("strict")}>
          Análisis estricto
        </button>
      </div>
      {tab === "funnel" ? <Funnel /> : <Strict />}
    </div>
  );
}

function Funnel() {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const [filter, setFilter] = useState<MatchStage | "all">("Pendiente de valorar");
  const [visit, setVisit] = useState<FunnelRow | null>(null);
  const [sending, setSending] = useState<FunnelRow | null>(null);
  const [privateUrl, setPrivateUrl] = useState("");
  const rows = useMemo(() => (state ? matchFunnel(state.properties, state.demands, state.matchTracks) : []), [state]);
  if (!state) return null;
  const edit = can("manageDemands") || can("edit");
  const count = (s: MatchStage) => rows.filter((r) => r.stage === s).length;
  const shown = rows
    .filter((r) => filter === "all" || r.stage === filter)
    .sort((a, b) => (b.track?.updatedAt ?? "").localeCompare(a.track?.updatedAt ?? "") || (b.match?.score ?? 0) - (a.match?.score ?? 0));

  const move = (r: FunnelRow, stage: MatchStage, extra: Record<string, unknown> = {}) =>
    run(`${r.key}-${stage}`, () => api("/matches", "POST", { propertyId: r.propertyId, demandId: r.demandId, stage, ...extra }), `Cruce: ${stage}.`);

  /** OFF MARKET: antes de enviar se crea un enlace privado para este cliente y se añade al mensaje. */
  const send = async (r: FunnelRow, p: Property) => {
    setPrivateUrl("");
    if (isOffMarket(p)) {
      if (p.details?.authShare !== true) {
        toast.error("Este inmueble OFF MARKET no tiene autorización del propietario para compartirlo con clientes. Regístrala en la ficha.");
        return;
      }
      try {
        const l = await createPrivateLink({ propertyId: p.id, contactId: r.contactId, demandId: r.demandId, days: 15 });
        setPrivateUrl(l.url);
      } catch (e) {
        toast.error(errorMessage(e));
        return;
      }
    }
    setSending(r);
  };

  return (
    <>
      <div className="overview-strip match-funnel" aria-label="Embudo de cruces">
        <button className={`status-metric ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
          <span className="tiny-label">TOTAL</span>
          <strong>{rows.length}</strong>
        </button>
        {MATCH_STAGES.map((s) => (
          <button key={s} className={`status-metric ${filter === s ? "active" : ""}`} onClick={() => setFilter(s)}>
            <span className="tiny-label">{FUNNEL_LABEL[s].toUpperCase()}</span>
            <strong>{count(s)}</strong>
          </button>
        ))}
      </div>
      <section className="panel">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Propiedad</th>
                <th>Precio</th>
                <th>Encaje</th>
                <th>Etapa</th>
                <th>Acciones</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => {
                const c = state.contacts.find((x) => x.id === r.contactId);
                const p = state.properties.find((x) => x.id === r.propertyId)!;
                const m = r.match;
                const k = (s: MatchStage) => busy === `${r.key}-${s}`;
                return (
                  <tr key={r.key}>
                    <td>
                      <Link href={`/clientes/360/${r.contactId}`}>{c?.name ?? "—"}</Link>
                    </td>
                    <td>
                      <Link href={`/propiedades?seleccionar=${p.id}`}>
                        {p.reference} · {p.title}
                      </Link>
                      {isOffMarket(p) && <span className="badge badge-off-market">OFF MARKET</span>}
                      <br />
                      <span className="muted">{[p.zone, p.municipality].filter(Boolean).join(", ")}</span>
                    </td>
                    <td>{money(p.price)}</td>
                    <td>
                      {m ? (
                        <>
                          <span className={`badge ${m.decision === "Compatible" ? "status-confirmed" : "status-pending"}`}>{m.decision}</span>
                          <br />
                          <span className="muted">{[...m.missing, ...m.preferences].slice(0, 3).join(" · ") || "Cumple todo"}</span>
                        </>
                      ) : (
                        <span className="muted">Ya no encaja o no está disponible</span>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${STAGE_BADGE[r.stage] ?? ""}`}>{r.stage}</span>
                      {r.track && (
                        <>
                          <br />
                          <span className="muted">
                            {formatDate(r.track.updatedAt)} · {r.track.history[0]?.by}
                          </span>
                        </>
                      )}
                    </td>
                    <td>
                      {edit ? (
                        <div className="match-actions">
                          {(r.stage === "Pendiente de valorar" || r.stage === "No enviado") && (
                            <button className="btn btn-primary btn-small" disabled={!!busy} onClick={() => send(r, p)} title="Abre WhatsApp con el mensaje y marca el cruce como enviado">
                              <Send size={14} /> {k("Enviado") ? "…" : "Enviar"}
                            </button>
                          )}
                          {r.stage === "Pendiente de valorar" && (
                            <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => move(r, "No enviado")} title="Valorado: encaja, pero aún no se envía">
                              <MessageCircle size={14} /> No enviar aún
                            </button>
                          )}
                          {r.stage === "Enviado" && (
                            <button className="btn btn-primary btn-small" disabled={!!busy} onClick={() => move(r, "Interesante")}>
                              <ThumbsUp size={14} /> Le interesa
                            </button>
                          )}
                          {(r.stage === "Interesante" || r.stage === "Enviado") && (
                            <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => setVisit(r)}>
                              <CalendarPlus size={14} /> Agendar visita
                            </button>
                          )}
                          {(r.stage === "Interesante" || r.stage === "Visita") && (
                            <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => move(r, "Oferta")} title="Abre o mueve la oportunidad a «Negociación»">
                              <Handshake size={14} /> Oferta
                            </button>
                          )}
                          {r.stage === "Oferta" && (
                            <Link className="text-link" href="/operaciones">
                              Ver en oportunidades
                            </Link>
                          )}
                          {r.stage === "Descartado" ? (
                            <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => move(r, "Pendiente de valorar", { note: "Reabierto" })}>
                              <RotateCcw size={14} /> Reabrir
                            </button>
                          ) : (
                            r.stage !== "Oferta" && (
                              <button
                                className="btn btn-secondary btn-small"
                                disabled={!!busy}
                                onClick={() => {
                                  const why = prompt("Motivo del descarte (opcional)") ?? undefined;
                                  void move(r, "Descartado", why ? { note: why } : {});
                                }}
                              >
                                <X size={14} /> Descartar
                              </button>
                            )
                          )}
                        </div>
                      ) : (
                        <span className="muted">Solo lectura</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && <p className="empty-state">No hay cruces en esta etapa.</p>}
        </div>
      </section>
      {visit && <VisitModal row={visit} onClose={() => setVisit(null)} />}
      {sending && (
        <SendTemplateModal
          contact={state.contacts.find((x) => x.id === sending.contactId)}
          property={state.properties.find((x) => x.id === sending.propertyId)}
          defaultTemplate="tpl-propuesta"
          appendText={privateUrl ? `Ficha privada (solo para ti, caduca en 15 días): ${privateUrl}` : undefined}
          onClose={() => setSending(null)}
          onSent={(channel) => void move(sending, "Enviado", { note: `Enviado por ${channel}${privateUrl ? " con enlace privado" : ""}` })}
        />
      )}
    </>
  );
}

function VisitModal({ row, onClose }: { row: FunnelRow; onClose: () => void }) {
  const { state } = useCore();
  const { busy, run } = useAction();
  const tomorrow = new Date(Date.now() + 86_400_000);
  tomorrow.setHours(10, 0, 0, 0);
  const local = new Date(tomorrow.getTime() - tomorrow.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const [date, setDate] = useState(local);
  const p = state?.properties.find((x) => x.id === row.propertyId);
  const c = state?.contacts.find((x) => x.id === row.contactId);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(
      "visit",
      () => api("/matches", "POST", { propertyId: row.propertyId, demandId: row.demandId, stage: "Visita", visitDate: new Date(date).toISOString() }),
      "Visita agendada: está en la agenda y en oportunidades.",
    );
    if (ok) onClose();
  };
  return (
    <Modal eyebrow="CRUCES · VISITA" title={`${p?.reference ?? ""} con ${c?.name ?? "cliente"}`} onClose={onClose} wide={false}>
      <form onSubmit={submit}>
        <label className="field">
          Fecha y hora
          <input type="datetime-local" required value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <p className="notice">Se crea la visita en la agenda (con recordatorio) y la oportunidad pasa a «Visita agendada».</p>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy}>
            Agendar
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Cruce estricto demanda ↔ cartera: mismo motor de decisión que el original. */
function Strict() {
  const { state } = useCore();
  const [filter, setFilter] = useState<MatchDecision | "all">("Compatible");
  const results = useMemo(() => (state ? allMatches(state.properties, state.demands) : []), [state]);
  if (!state) return null;
  const counts = Object.fromEntries(ORDER.map((d) => [d, results.filter((r) => r.decision === d).length]));
  const shown = results
    .filter((r) => filter === "all" || r.decision === filter)
    .sort((a, b) => ORDER.indexOf(a.decision) - ORDER.indexOf(b.decision));

  return (
    <>
      <p className="muted">Solo cuenta lo confirmado: si falta un dato, el cruce queda «pendiente de verificar».</p>
      <div className="overview-strip">
        {ORDER.map((d) => (
          <button key={d} className={`status-metric ${filter === d ? "active" : ""}`} onClick={() => setFilter(d)}>
            <span className="tiny-label">{d.toUpperCase()}</span>
            <strong>{counts[d]}</strong>
          </button>
        ))}
        <button className={`status-metric ${filter === "all" ? "active" : ""}`} onClick={() => setFilter("all")}>
          <span className="tiny-label">TODOS</span>
          <strong>{results.length}</strong>
        </button>
      </div>
      <section className="panel">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Propiedad</th>
                <th>Precio</th>
                <th>Decisión</th>
                <th>Motivos</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((m) => {
                const c = state.contacts.find((x) => x.id === m.contactId);
                const p = state.properties.find((x) => x.id === m.propertyId)!;
                return (
                  <tr key={`${m.demandId}-${m.propertyId}`}>
                    <td>
                      <Link href={`/clientes/360/${m.contactId}`}>{c?.name ?? "—"}</Link>
                    </td>
                    <td>
                      <Link href={`/propiedades?seleccionar=${p.id}`}>
                        {p.reference} · {p.title}
                      </Link>
                    </td>
                    <td>{money(p.price)}</td>
                    <td>
                      <span className={`badge ${m.decision === "Compatible" ? "status-confirmed" : m.decision === "Descartado" ? "" : "status-pending"}`}>{m.decision}</span>
                    </td>
                    <td className="muted">{[...m.failures, ...m.missing, ...m.preferences].join(" · ") || "Cumple todos los requisitos"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!shown.length && <p className="empty-state">No hay cruces en esta categoría.</p>}
        </div>
      </section>
    </>
  );
}
