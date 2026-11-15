import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useSearch } from "wouter";
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock, List, MessageCircle, Plus, Trophy, XCircle } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { DEAL_STAGES, OPERATIONS, STAGE_PROBABILITY, TASK_TYPES } from "../core/domain";
import { waLink } from "../core/automations";
import type { Deal, Task } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { formatDate, isOverdue, money, shortDate, sortKey, todayMadrid } from "../lib/format";

// ======================================================================
// Oportunidades: pipeline contacto inicial → visita → negociación → cierre
// ======================================================================

export function Operations() {
  const { state, can, session } = useCore();
  const { run } = useAction();
  const search = useSearch();
  const [editor, setEditor] = useState<Deal | { propertyId: string; contactId?: string } | null>(null);
  const [view, setView] = useState<"Abierta" | "Ganada" | "Perdida">("Abierta");
  const [agent, setAgent] = useState("all");

  useEffect(() => {
    const p = new URLSearchParams(search);
    if (p.get("nueva") !== null) setEditor({ propertyId: p.get("nueva") ?? "", contactId: p.get("cliente") ?? undefined });
  }, [search]);

  if (!state) return null;
  const confidential = can("confidential");
  const deals = state.deals.filter((d) => !d.cancelled && (agent === "all" || d.agentId === agent));
  const open = deals.filter((d) => d.result === "Abierta");
  const property = (id: string) => state.properties.find((p) => p.id === id);
  const user = (id?: string) => state.users.find((u) => u.id === id)?.name ?? "Sin asignar";
  const weighted = open.reduce((a, d) => a + ((d.amount ?? 0) * d.probability) / 100, 0);
  const won = deals.filter((d) => d.result === "Ganada");
  const lost = deals.filter((d) => d.result === "Perdida");
  const closed = won.length + lost.length;

  const move = (d: Deal, dir: 1 | -1) => {
    const i = DEAL_STAGES.indexOf(d.stage) + dir;
    if (i < 0 || i >= DEAL_STAGES.length) return;
    run("stage", () => api(`/deal-flow/${d.id}`, "PATCH", { stage: DEAL_STAGES[i] }), `Oportunidad en «${DEAL_STAGES[i]}».`);
  };

  return (
    <div className="crm-operations">
      <header className="page-head">
        <div>
          <span className="eyebrow">ML DEAL FLOW · PIPELINE</span>
          <h1>Oportunidades</h1>
          <p className="muted">Cada oportunidad une propiedad, cliente y agente. Avanza por etapas hasta el cierre.</p>
        </div>
        <div className="crm-header-actions">
          <Link className="btn btn-secondary" href="/agenda">
            <CalendarDays size={16} />
            Agenda
          </Link>
          {can("edit") && (
            <button className="btn btn-primary" onClick={() => setEditor({ propertyId: "" })}>
              <Plus size={16} />
              Nueva oportunidad
            </button>
          )}
        </div>
      </header>

      <div className="overview-strip">
        <div>
          <span className="tiny-label">EN CURSO</span>
          <strong>
            {open.length}
            <span>oportunidades</span>
          </strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">VALOR PONDERADO</span>
          <strong>{money(weighted)}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">GANADAS</span>
          <strong>{won.length}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">PERDIDAS</span>
          <strong>{lost.length}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">TASA DE CIERRE</span>
          <strong>{closed ? Math.round((won.length / closed) * 100) : 0}%</strong>
        </div>
      </div>

      <div className="toolbar panel">
        <div className="tabs" role="tablist">
          {(["Abierta", "Ganada", "Perdida"] as const).map((r) => (
            <button key={r} className={`tab ${view === r ? "active" : ""}`} onClick={() => setView(r)}>
              {r === "Abierta" ? "En curso" : r === "Ganada" ? "Ganadas" : "Perdidas"}
            </button>
          ))}
        </div>
        <label className="field compact-field">
          <span className="sr-only">Agente</span>
          <select aria-label="Agente" value={agent} onChange={(e) => setAgent(e.target.value)}>
            <option value="all">Todos los agentes</option>
            {state.users.filter((u) => u.role === "agent" || u.role === "manager").map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {view === "Abierta" ? (
        <section className="kanban" aria-label="Embudo de oportunidades">
          {DEAL_STAGES.map((stage) => {
            const items = open.filter((d) => d.stage === stage);
            return (
              <div key={stage} className="kanban-column">
                <header>
                  <span className="tiny-label">{stage.toUpperCase()}</span>
                  <strong>{items.length}</strong>
                </header>
                <p className="kanban-sum muted">{money(items.reduce((a, d) => a + (d.amount ?? 0), 0))}</p>
                {items.map((d) => {
                  const p = property(d.propertyId);
                  const c = state.contacts.find((x) => x.id === d.contactId);
                  const unit = p?.units?.find((u) => u.id === d.unitId);
                  return (
                    <article key={d.id} className="deal-card">
                      <button className="deal-card-open" onClick={() => setEditor(d)}>
                        <strong>{d.title}</strong>
                        <span className="muted">
                          {p ? `${p.reference} · ${p.zone}` : "Propiedad no disponible"}
                          {unit ? ` · ${unit.name}` : ""}
                        </span>
                        {c && <span className="muted">Cliente: {c.name}</span>}
                        <span className="muted">{user(d.agentId)}</span>
                        <span className="deal-meta">
                          <span className="badge">{d.probability}%</span>
                          {d.amount ? <span>{money(d.amount)}</span> : null}
                          {d.expectedCloseDate && <span className="muted">· cierre {shortDate(d.expectedCloseDate)}</span>}
                        </span>
                      </button>
                      {can("edit") && (
                        <div className="row">
                          <button className="icon-button" aria-label="Etapa anterior" disabled={stage === DEAL_STAGES[0]} onClick={() => move(d, -1)}>
                            <ChevronLeft size={15} />
                          </button>
                          <button className="icon-button" aria-label="Etapa siguiente" disabled={stage === "Cierre"} onClick={() => move(d, 1)}>
                            <ChevronRight size={15} />
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            );
          })}
        </section>
      ) : (
        <section className="panel">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Oportunidad</th>
                  <th>Cliente</th>
                  <th>Agente</th>
                  <th>Importe</th>
                  {confidential && <th>Honorarios cobrados / previstos</th>}
                  <th>{view === "Perdida" ? "Motivo" : "Fecha"}</th>
                </tr>
              </thead>
              <tbody>
                {(view === "Ganada" ? won : lost).map((d) => (
                  <tr key={d.id}>
                    <td>
                      <button className="text-link" onClick={() => setEditor(d)}>
                        {d.title}
                      </button>
                    </td>
                    <td>{state.contacts.find((x) => x.id === d.contactId)?.name ?? "—"}</td>
                    <td>{user(d.agentId)}</td>
                    <td>{money(d.amount ?? null)}</td>
                    {confidential && (
                      <td>
                        {money(d.collectedFee)} / {money(d.expectedFee)}
                      </td>
                    )}
                    <td className="muted">{view === "Perdida" ? d.lostReason || "—" : shortDate(d.expectedCloseDate)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!(view === "Ganada" ? won : lost).length && <p className="empty-state">Sin oportunidades en esta vista.</p>}
          </div>
        </section>
      )}

      {editor && (
        <DealEditor
          deal={"id" in editor ? editor : undefined}
          propertyId={"id" in editor ? undefined : editor.propertyId}
          contactId={"id" in editor ? undefined : editor.contactId}
          defaultAgent={session?.user.id}
          onClose={() => setEditor(null)}
        />
      )}
    </div>
  );
}

function DealEditor({
  deal,
  propertyId,
  contactId,
  defaultAgent,
  onClose,
}: {
  deal?: Deal;
  propertyId?: string;
  contactId?: string;
  defaultAgent?: string;
  onClose: () => void;
}) {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const prop = state?.properties.find((p) => p.id === (deal?.propertyId ?? propertyId));
  const [d, setD] = useState({
    title: deal?.title ?? (prop ? `${prop.operation} ${prop.title}` : ""),
    propertyId: deal?.propertyId ?? propertyId ?? "",
    unitId: deal?.unitId ?? "",
    contactId: deal?.contactId ?? contactId ?? "",
    operation: (deal?.operation ?? (prop?.operation || "Alquiler")) as string,
    stage: deal?.stage ?? ("Contacto inicial" as Deal["stage"]),
    probability: deal?.probability ?? STAGE_PROBABILITY["Contacto inicial"],
    amount: (deal?.amount ?? prop?.price ?? null) as number | null,
    expectedCloseDate: deal?.expectedCloseDate ?? "",
    agentId: deal?.agentId ?? prop?.agentId ?? defaultAgent ?? "",
    expectedFee: (deal?.expectedFee ?? null) as number | null,
    collectedFee: (deal?.collectedFee ?? null) as number | null,
    notes: deal?.notes ?? "",
  });
  const [lostReason, setLostReason] = useState(deal?.lostReason ?? "");
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === "" ? null : Number(v));
  const p = state?.properties.find((x) => x.id === d.propertyId);

  const body = () => {
    const out: Record<string, unknown> = { ...d, unitId: d.unitId || undefined, contactId: d.contactId || undefined };
    if (!can("confidential")) {
      delete out.expectedFee;
      delete out.collectedFee;
    }
    return out;
  };
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run("deal", () => (deal ? api(`/deal-flow/${deal.id}`, "PATCH", body()) : api("/deal-flow", "POST", body())), deal ? "Oportunidad guardada." : "Oportunidad creada.");
    if (ok) onClose();
  };
  const close = (result: "Ganada" | "Perdida") =>
    run(
      "result",
      () => api(`/deal-flow/${deal!.id}`, "PATCH", { ...body(), result, lostReason: result === "Perdida" ? lostReason : undefined }),
      result === "Ganada" ? "Oportunidad ganada." : "Oportunidad marcada como perdida.",
    ).then((ok) => ok && onClose());
  const reopen = () =>
    run("reopen", () => api(`/deal-flow/${deal!.id}`, "PATCH", { result: "Abierta", stage: "Negociación" }), "Oportunidad reabierta.").then((ok) => ok && onClose());

  return (
    <Modal eyebrow="OPORTUNIDAD" title={deal ? deal.title : "Nueva oportunidad"} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field crm-field-span">
            Título
            <input value={d.title} onChange={(e) => set("title", e.target.value)} required />
          </label>
          <label className="field">
            Propiedad
            <select value={d.propertyId} onChange={(e) => set("propertyId", e.target.value)} required>
              <option value="">Elige…</option>
              {state?.properties.filter((x) => !x.archivedAt).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.reference} · {x.title}
                </option>
              ))}
            </select>
          </label>
          {!!p?.units?.length && (
            <label className="field">
              Habitación / unidad
              <select value={d.unitId} onChange={(e) => set("unitId", e.target.value)}>
                <option value="">Inmueble completo</option>
                {p.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {money(u.price)} · {u.status}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            Cliente
            <select value={d.contactId} onChange={(e) => set("contactId", e.target.value)}>
              <option value="">Sin cliente</option>
              {state?.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Agente responsable
            <select value={d.agentId} onChange={(e) => set("agentId", e.target.value)}>
              {state?.users.filter((u) => u.active).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Operación
            <select value={d.operation} onChange={(e) => set("operation", e.target.value)}>
              {OPERATIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Etapa
            <select
              value={d.stage}
              onChange={(e) => setD((x) => ({ ...x, stage: e.target.value as Deal["stage"], probability: STAGE_PROBABILITY[e.target.value as Deal["stage"]] }))}
            >
              {DEAL_STAGES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Probabilidad de cierre: {d.probability}%
            <input type="range" min={0} max={100} step={5} value={d.probability} onChange={(e) => set("probability", Number(e.target.value))} />
          </label>
          <label className="field">
            Fecha estimada de cierre
            <input type="date" value={d.expectedCloseDate} onChange={(e) => set("expectedCloseDate", e.target.value)} />
          </label>
          <label className="field">
            Importe (€) · {d.operation === "Venta" ? "precio" : "renta mensual"}
            <input type="number" min={0} value={d.amount ?? ""} onChange={(e) => set("amount", num(e.target.value))} />
          </label>
          {can("confidential") && (
            <>
              <label className="field">
                Honorarios previstos (€)
                <input type="number" min={0} value={d.expectedFee ?? ""} onChange={(e) => set("expectedFee", num(e.target.value))} />
              </label>
              <label className="field">
                Honorarios cobrados (€)
                <input type="number" min={0} value={d.collectedFee ?? ""} onChange={(e) => set("collectedFee", num(e.target.value))} />
              </label>
            </>
          )}
          <label className="field crm-field-span">
            Notas
            <textarea rows={3} value={d.notes} onChange={(e) => set("notes", e.target.value)} />
          </label>
          {deal && deal.result === "Abierta" && (
            <label className="field crm-field-span">
              Motivo si se pierde
              <input value={lostReason} onChange={(e) => setLostReason(e.target.value)} placeholder="Precio, eligió otro inmueble, no cualifica…" />
            </label>
          )}
        </div>
        {deal && !!deal.history.length && (
          <ul className="property-history">
            {deal.history.map((h) => (
              <li key={h.id}>
                {h.action}
                {h.detail ? ` · ${h.detail}` : ""} <span className="muted">· {h.by} · {formatDate(h.at)}</span>
              </li>
            ))}
          </ul>
        )}
        <div className="form-actions">
          {deal && deal.result === "Abierta" && can("edit") && (
            <>
              <button type="button" className="btn btn-secondary" disabled={!!busy} onClick={() => close("Perdida")}>
                <XCircle size={16} />
                Perdida
              </button>
              <button type="button" className="btn btn-secondary" disabled={!!busy} onClick={() => close("Ganada")}>
                <Trophy size={16} />
                Ganada
              </button>
            </>
          )}
          {deal && deal.result !== "Abierta" && can("edit") && (
            <button type="button" className="btn btn-secondary" disabled={!!busy} onClick={reopen}>
              Reabrir
            </button>
          )}
          {deal?.result === "Ganada" && (
            <Link className="btn btn-secondary" href={`/contratos?nuevo=${deal.id}`}>
              Generar contrato
            </Link>
          )}
          <button className="btn btn-primary" disabled={!!busy || !can("edit")}>
            {deal ? "Guardar" : "Crear oportunidad"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// ======================================================================
// Agenda: calendario semanal por agente, visitas y recordatorios
// ======================================================================

const startOfWeek = (d: Date) => {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
};
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const timeOf = (t: Task) => (t.date.length > 10 ? new Date(t.date).toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" }) : "");
const dayOf = (t: Task) => (t.date.length > 10 ? ymd(new Date(t.date)) : t.date.slice(0, 10));

function toLocalInput(iso: string) {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
}

export function Agenda() {
  const { state, can, session } = useCore();
  const { busy, run } = useAction();
  const search = useSearch();
  const [mode, setMode] = useState<"semana" | "lista">("semana");
  const [agent, setAgent] = useState<string>(() => (session?.user.role === "agent" ? session.user.id : "all"));
  const [week, setWeek] = useState(() => startOfWeek(new Date()));
  const [show, setShow] = useState<"open" | "done">("open");
  const [editor, setEditor] = useState<Task | "new" | null>(null);
  const [newDate, setNewDate] = useState<string | undefined>();

  useEffect(() => {
    if (new URLSearchParams(search).get("crear") === "1") setEditor("new");
  }, [search]);

  const tasks = useMemo(
    () => (state?.tasks ?? []).filter((t) => agent === "all" || t.assignedTo === agent).sort((a, b) => sortKey(a.date) - sortKey(b.date)),
    [state, agent],
  );
  if (!state) return null;
  const canTasks = can("manageTasks") || can("edit");
  const today = todayMadrid();
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(week);
    d.setDate(d.getDate() + i);
    return d;
  });
  const done = (t: Task) => run("done", () => api(`/tasks/${t.id}`, "PATCH", { done: !t.done }), t.done ? "Tarea reabierta." : "Tarea completada.");
  const userName = (id?: string) => state.users.find((u) => u.id === id)?.name ?? "Sin asignar";
  const list = tasks.filter((t) => (show === "open" ? !t.done : t.done));
  const groups = [
    { label: "Vencidas", items: list.filter((t) => isOverdue(t)) },
    { label: "Hoy", items: list.filter((t) => !isOverdue(t) && dayOf(t) === today) },
    { label: "Próximas", items: list.filter((t) => !isOverdue(t) && dayOf(t) > today) },
    { label: "Completadas", items: show === "done" ? list : [] },
  ];

  return (
    <div className="crm-operations">
      <header className="page-head">
        <div>
          <span className="eyebrow">SMART AGENDA</span>
          <h1>Agenda y visitas</h1>
          <p className="muted">Calendario por agente. Las visitas llevan recordatorio al cliente por WhatsApp, email o SMS.</p>
        </div>
        {canTasks && (
          <button className="btn btn-primary" onClick={() => setEditor("new")}>
            <Plus size={16} />
            Programar visita o tarea
          </button>
        )}
      </header>

      <div className="toolbar panel">
        <div className="tabs" role="tablist">
          <button className={`tab ${mode === "semana" ? "active" : ""}`} onClick={() => setMode("semana")}>
            <CalendarDays size={14} /> Semana
          </button>
          <button className={`tab ${mode === "lista" ? "active" : ""}`} onClick={() => setMode("lista")}>
            <List size={14} /> Lista
          </button>
        </div>
        <label className="field compact-field">
          <span className="sr-only">Agente</span>
          <select aria-label="Agente" value={agent} onChange={(e) => setAgent(e.target.value)}>
            <option value="all">Todo el equipo</option>
            {state.users.filter((u) => u.active).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
        {mode === "semana" ? (
          <div className="row">
            <button className="icon-button" aria-label="Semana anterior" onClick={() => setWeek((w) => new Date(w.getTime() - 7 * 864e5))}>
              <ChevronLeft size={18} />
            </button>
            <button className="btn btn-secondary btn-small" onClick={() => setWeek(startOfWeek(new Date()))}>
              Hoy
            </button>
            <button className="icon-button" aria-label="Semana siguiente" onClick={() => setWeek((w) => new Date(w.getTime() + 7 * 864e5))}>
              <ChevronRight size={18} />
            </button>
            <span className="muted">
              {days[0].toLocaleDateString("es-ES", { day: "numeric", month: "short" })} –{" "}
              {days[6].toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" })}
            </span>
          </div>
        ) : (
          <div className="tabs" role="tablist">
            <button className={`tab ${show === "open" ? "active" : ""}`} onClick={() => setShow("open")}>
              Pendientes
            </button>
            <button className={`tab ${show === "done" ? "active" : ""}`} onClick={() => setShow("done")}>
              Completadas
            </button>
          </div>
        )}
      </div>

      {mode === "semana" ? (
        <section className="week-grid" aria-label="Calendario semanal">
          {days.map((d) => {
            const key = ymd(d);
            const items = tasks.filter((t) => dayOf(t) === key);
            return (
              <div key={key} className={`week-day ${key === today ? "today" : ""}`}>
                <header>
                  <span className="tiny-label">{d.toLocaleDateString("es-ES", { weekday: "short" }).toUpperCase()}</span>
                  <strong>{d.getDate()}</strong>
                  {canTasks && (
                    <button
                      className="icon-button"
                      aria-label={`Añadir el ${key}`}
                      onClick={() => {
                        setNewDate(key);
                        setEditor("new");
                      }}
                    >
                      <Plus size={14} />
                    </button>
                  )}
                </header>
                {items.map((t) => (
                  <button
                    key={t.id}
                    className={`week-item ${t.type === "Visita" ? "visit" : ""} ${t.done ? "done" : ""} ${isOverdue(t) ? "late" : ""}`}
                    onClick={() => setEditor(t)}
                  >
                    <span className="tiny-label">
                      {timeOf(t) || "Día"} · {t.type}
                    </span>
                    <span>{t.title}</span>
                    {agent === "all" && <small className="muted">{userName(t.assignedTo)}</small>}
                  </button>
                ))}
              </div>
            );
          })}
        </section>
      ) : (
        <>
          {groups.map(
            (g) =>
              !!g.items.length && (
                <section key={g.label} className="panel agenda-panel">
                  <h2>
                    {g.label} <span className="muted">({g.items.length})</span>
                  </h2>
                  <div className="task-list">
                    {g.items.map((t) => {
                      const p = state.properties.find((x) => x.id === t.propertyId);
                      const c = state.contacts.find((x) => x.id === t.contactId);
                      return (
                        <div className="task-row" key={t.id}>
                          <button className="task-check" disabled={!canTasks || !!busy} onClick={() => done(t)} aria-label={t.done ? `Reabrir ${t.title}` : `Completar ${t.title}`}>
                            <Check size={14} />
                          </button>
                          <button className="task-open" onClick={() => setEditor(t)}>
                            <p>{t.title}</p>
                            <span className="muted">
                              <Clock size={12} /> {formatDate(t.date)} · {t.type} · {t.priority}
                              {p ? ` · ${p.reference}` : ""}
                              {c ? ` · ${c.name}` : ""}
                              {agent === "all" ? ` · ${userName(t.assignedTo)}` : ""}
                            </span>
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ),
          )}
          {!list.length && (
            <div className="panel empty-state">
              <Check />
              {show === "open" ? "No hay tareas pendientes." : "Aún no hay tareas completadas."}
            </div>
          )}
        </>
      )}
      {editor && (
        <TaskEditor
          task={editor === "new" ? undefined : editor}
          date={newDate}
          onClose={() => {
            setEditor(null);
            setNewDate(undefined);
          }}
        />
      )}
    </div>
  );
}

function TaskEditor({ task, date, onClose }: { task?: Task; date?: string; onClose: () => void }) {
  const { state, session } = useCore();
  const { busy, run } = useAction();
  const [t, setT] = useState({
    title: task?.title ?? "",
    date: task ? (task.date.length > 10 ? toLocalInput(task.date) : task.date) : `${date ?? todayMadrid()}T10:00`,
    type: task?.type ?? "Visita",
    priority: task?.priority ?? "Normal",
    propertyId: task?.propertyId ?? "",
    contactId: task?.contactId ?? "",
    assignedTo: task?.assignedTo ?? session?.user.id ?? "",
  });
  const [reminder, setReminder] = useState<NonNullable<Task["reminder"]>>(task?.reminder ?? { hoursBefore: 24, channel: "WhatsApp" });
  const [comment, setComment] = useState("");
  const set = (k: keyof typeof t, v: string) => setT((x) => ({ ...x, [k]: v }));
  const c = state?.contacts.find((x) => x.id === t.contactId);
  const p = state?.properties.find((x) => x.id === t.propertyId);

  const payload = () => ({
    ...t,
    date: t.date.length > 10 ? new Date(t.date).toISOString() : t.date,
    propertyId: t.propertyId || undefined,
    contactId: t.contactId || undefined,
    reminder: t.type === "Visita" ? reminder : undefined,
  });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(
      "task",
      () => (task ? api(`/tasks/${task.id}`, "PATCH", payload()) : api("/tasks", "POST", payload())),
      task ? "Guardado." : t.type === "Visita" ? "Visita programada." : "Tarea creada.",
    );
    if (ok) onClose();
  };
  const reminderText = () => {
    const when = new Date(t.date).toLocaleString("es-ES", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
    return `Hola ${c?.name.split(" ")[0] ?? ""}, te recordamos la visita${p ? ` a ${p.title} (${p.zone})` : ""} el ${when}. Si necesitas cambiarla, escríbenos. Mari Lozada Real Estate`;
  };
  const sendReminder = () => {
    if (!c) return;
    const text = reminderText();
    if (reminder.channel === "Email" && c.email) window.open(`mailto:${c.email}?subject=${encodeURIComponent("Recordatorio de visita")}&body=${encodeURIComponent(text)}`);
    else if (reminder.channel === "SMS" && c.phone) window.open(`sms:${c.phone.replace(/\s/g, "")}?body=${encodeURIComponent(text)}`);
    else if (c.phone) window.open(waLink(c.phone, text), "_blank", "noopener");
    if (task) run("sent", () => api(`/tasks/${task.id}`, "PATCH", { reminder: { ...reminder, sentAt: new Date().toISOString() } }), "Recordatorio marcado como enviado.");
  };
  const addComment = () => run("comment", () => api(`/tasks/${task!.id}/comments`, "POST", { text: comment }), "Comentario añadido.").then((ok) => ok && setComment(""));

  return (
    <Modal eyebrow="SMART AGENDA" title={task ? "Editar" : "Programar visita o tarea"} onClose={onClose} wide={false}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field crm-field-span">
            Qué hay que hacer
            <input value={t.title} onChange={(e) => set("title", e.target.value)} required placeholder={t.type === "Visita" ? "Visita piso El Arenal con Clara" : ""} />
          </label>
          <label className="field">
            Tipo
            <select value={t.type} onChange={(e) => set("type", e.target.value)}>
              {TASK_TYPES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Fecha y hora
            <input type={t.date.length > 10 ? "datetime-local" : "date"} value={t.date} onChange={(e) => set("date", e.target.value)} required />
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={t.date.length <= 10} onChange={(e) => set("date", e.target.checked ? t.date.slice(0, 10) : `${t.date.slice(0, 10)}T10:00`)} />
            Todo el día (sin hora)
          </label>
          <label className="field">
            Prioridad
            <select value={t.priority} onChange={(e) => set("priority", e.target.value)}>
              {["Alta", "Normal", "Baja"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Propiedad
            <select value={t.propertyId} onChange={(e) => set("propertyId", e.target.value)}>
              <option value="">Ninguna</option>
              {state?.properties.filter((x) => !x.archivedAt).map((x) => (
                <option key={x.id} value={x.id}>
                  {x.reference} · {x.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Cliente
            <select value={t.contactId} onChange={(e) => set("contactId", e.target.value)}>
              <option value="">Ninguno</option>
              {state?.contacts.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Agente
            <select value={t.assignedTo} onChange={(e) => set("assignedTo", e.target.value)}>
              {state?.users.filter((u) => u.active).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {t.type === "Visita" && (
          <section className="panel compact-panel">
            <span className="eyebrow">RECORDATORIO AL CLIENTE</span>
            <div className="form-grid">
              <label className="field">
                Avisar
                <select value={reminder.hoursBefore} onChange={(e) => setReminder({ ...reminder, hoursBefore: Number(e.target.value) })}>
                  {[2, 4, 24, 48].map((h) => (
                    <option key={h} value={h}>
                      {h < 24 ? `${h} horas antes` : `${h / 24} día${h > 24 ? "s" : ""} antes`}
                    </option>
                  ))}
                </select>
              </label>
              <label className="field">
                Canal
                <select value={reminder.channel} onChange={(e) => setReminder({ ...reminder, channel: e.target.value as "WhatsApp" | "Email" | "SMS" })}>
                  <option>WhatsApp</option>
                  <option>Email</option>
                  <option>SMS</option>
                </select>
              </label>
            </div>
            <p className="muted">
              {task?.reminder?.sentAt
                ? `Recordatorio enviado el ${formatDate(task.reminder.sentAt)}.`
                : "Aparece en Alertas a la hora indicada. El envío 100 % automático llega con el servidor (WhatsApp Business / n8n)."}
            </p>
            {c && (
              <button type="button" className="btn btn-secondary" onClick={sendReminder}>
                <MessageCircle size={16} />
                Enviar recordatorio ahora
              </button>
            )}
          </section>
        )}
        {task && (
          <section className="crm-activity-section">
            <h3>Comentarios</h3>
            <ul className="property-history">
              {task.comments.map((x) => (
                <li key={x.id}>
                  {x.text} <span className="muted">· {x.author} · {formatDate(x.createdAt)}</span>
                </li>
              ))}
            </ul>
            <div className="row">
              <input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Añadir comentario" aria-label="Comentario" />
              <button type="button" className="btn btn-secondary" disabled={!comment.trim() || !!busy} onClick={addComment}>
                Comentar
              </button>
            </div>
          </section>
        )}
        <div className="form-actions">
          {task && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!!busy}
              onClick={() => run("done", () => api(`/tasks/${task.id}`, "PATCH", { done: !task.done }), task.done ? "Reabierta." : "Completada.").then((ok) => ok && onClose())}
            >
              <Check size={16} />
              {task.done ? "Reabrir" : "Marcar como hecha"}
            </button>
          )}
          <button className="btn btn-primary" disabled={!!busy}>
            {task ? "Guardar" : "Programar"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
