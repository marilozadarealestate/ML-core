import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { ArrowLeft, Mail, Pencil, Phone, Plus } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { matchPropertyDemand } from "../core/domain";
import type { Demand } from "../core/types";
import { api } from "../lib/api";
import { formatDate, money, shortDate } from "../lib/format";
import { ContactEditor, DemandEditor } from "./Clients";
import { SendTemplateModal } from "../components/SendTemplate";

export function Client360({ id }: { id: string }) {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const [editing, setEditing] = useState(false);
  const [sending, setSending] = useState(false);
  const [demandEditor, setDemandEditor] = useState<Demand | "new" | null>(null);
  const [activity, setActivity] = useState({ action: "Seguimiento", detail: "", nextTitle: "", nextDate: "" });

  if (!state) return null;
  const c = state.contacts.find((x) => x.id === id);
  if (!c)
    return (
      <div className="empty-state">
        <h1>Cliente no encontrado.</h1>
        <Link className="btn btn-primary" href="/clientes">
          Volver a clientes
        </Link>
      </div>
    );

  const demands = state.demands.filter((d) => d.contactId === c.id);
  const tasks = state.tasks.filter((t) => t.contactId === c.id);
  const deals = state.deals.filter((d) => d.contactId === c.id);
  const properties = state.properties.filter((p) => !p.archivedAt);
  const canEdit = can("manageContacts") || can("edit");
  const user = (uid?: string) => state.users.find((u) => u.id === uid)?.name ?? "Sin asignar";

  const register = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run(
      "activity",
      async () => {
        if (activity.detail.trim()) await api(`/contacts/${c.id}/activity`, "POST", { action: activity.action, detail: activity.detail });
        if (activity.nextTitle.trim() && activity.nextDate) {
          await api(`/contacts/${c.id}/next-action`, "POST", { title: activity.nextTitle, date: activity.nextDate });
          await api("/tasks", "POST", { title: activity.nextTitle, date: activity.nextDate, contactId: c.id, assignedTo: c.assignedTo });
        }
      },
      "Actividad registrada.",
    );
    if (ok) setActivity({ action: "Seguimiento", detail: "", nextTitle: "", nextDate: "" });
  };

  return (
    <div className="crm-clients">
      <header className="page-head crm-page-head">
        <div>
          <Link className="text-link" href="/clientes">
            <ArrowLeft size={14} /> Clientes y demandas
          </Link>
          <span className="eyebrow">CLIENTE 360°</span>
          <h1>{c.name}</h1>
          <p className="muted">
            {c.kind} · {c.status} · Responsable: {user(c.assignedTo)}
          </p>
        </div>
        <div className="crm-header-actions">
          {(c.phone || c.email) && (
            <button className="btn btn-secondary" onClick={() => setSending(true)}>
              <Phone size={16} />
              Mensaje con plantilla
            </button>
          )}
          {c.email && (
            <a className="btn btn-secondary" href={`mailto:${c.email}`}>
              <Mail size={16} />
              Email
            </a>
          )}
          {can("edit") && (
            <Link className="btn btn-secondary" href={`/operaciones?nueva=&cliente=${c.id}`}>
              <Plus size={16} />
              Oportunidad
            </Link>
          )}
          {canEdit && (
            <button className="btn btn-primary" onClick={() => setEditing(true)}>
              <Pencil size={16} />
              Editar
            </button>
          )}
        </div>
      </header>

      <section className="panel crm-contact-detail">
        <div className="crm-detail-grid">
          <aside className="crm-client-aside">
            <h3>Ficha</h3>
            <dl className="crm-fact-list">
              <div>
                <dt>Teléfono</dt>
                <dd>{c.phone || "—"}</dd>
              </div>
              <div>
                <dt>Email</dt>
                <dd>{c.email || "—"}</dd>
              </div>
              <div>
                <dt>Idioma</dt>
                <dd>{c.language || "—"}</dd>
              </div>
              <div>
                <dt>Origen</dt>
                <dd>{c.source || "—"}</dd>
              </div>
              <div>
                <dt>Alta</dt>
                <dd>{formatDate(c.createdAt)}</dd>
              </div>
              <div>
                <dt>RGPD</dt>
                <dd>{c.consent ? "Consentimiento registrado" : "Sin consentimiento"}</dd>
              </div>
              <div className="crm-wide-fact">
                <dt>Próxima acción</dt>
                <dd>{c.nextAction ? `${shortDate(c.nextAction.date)} · ${c.nextAction.title}` : "Sin programar"}</dd>
              </div>
              {c.qualification && (
                <>
                  {(
                    [
                      ["Interés", c.qualification.interest],
                      ["Inmueble de interés", c.qualification.propertyOfInterest],
                      ["Clasificación", c.qualification.rating],
                      ["Estado WhatsApp", c.qualification.leadStatus],
                      ["Presupuesto", c.qualification.budget ? `${c.qualification.budget.toLocaleString("es-ES")} €` : undefined],
                      ["Zona", c.qualification.zone],
                      ["Ocupantes", c.qualification.occupants],
                      ["Ingresos / actividad", c.qualification.income],
                      ["Documentación", c.qualification.documentation],
                      ["Mascotas", c.qualification.pets],
                      ["Garantías / aval", c.qualification.guarantees],
                    ] as [string, string | undefined][]
                  )
                    .filter(([, v]) => v)
                    .map(([k, v]) => (
                      <div key={k}>
                        <dt>{k}</dt>
                        <dd>{v}</dd>
                      </div>
                    ))}
                </>
              )}
              {!!c.notes.length && (
                <div className="crm-wide-fact">
                  <dt>Notas</dt>
                  <dd>{c.notes.map((n) => n.text).join(" · ")}</dd>
                </div>
              )}
              {!!c.tags.length && (
                <div className="crm-wide-fact">
                  <dt>Etiquetas</dt>
                  <dd>{c.tags.join(" · ")}</dd>
                </div>
              )}
            </dl>
            <h3>Tareas</h3>
            <ul className="crm-selection-list">
              {tasks.map((t) => (
                <li key={t.id}>
                  {t.done ? "✓ " : ""}
                  {shortDate(t.date)} · {t.title}
                </li>
              ))}
              {!tasks.length && <li className="muted">Sin tareas.</li>}
            </ul>
            {!!deals.length && (
              <>
                <h3>Operaciones</h3>
                <ul className="crm-selection-list">
                  {deals.map((d) => (
                    <li key={d.id}>
                      {d.title} · {d.stage}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </aside>

          <div className="crm-detail-body">
            <div className="row between">
              <h3>Demandas vinculadas</h3>
              {(can("manageDemands") || can("edit")) && (
                <button className="btn btn-secondary" onClick={() => setDemandEditor("new")}>
                  <Plus size={15} />
                  Añadir demanda
                </button>
              )}
            </div>
            <div className="crm-demand-stack">
              {demands.map((d) => {
                const results = properties
                  .map((p) => ({ p, m: matchPropertyDemand(p, d) }))
                  .filter((x) => x.m.decision !== "Descartado")
                  .sort((a, b) => b.m.score - a.m.score);
                return (
                  <article key={d.id} className="crm-demand-card">
                    <div>
                      <strong>
                        {d.operation} · hasta {money(d.budget)}
                      </strong>
                      <span className="badge">{d.active ? "Activa" : "Inactiva"}</span>
                      <button className="text-link" onClick={() => setDemandEditor(d)}>
                        Editar
                      </button>
                    </div>
                    <p>
                      {d.anyZone ? "Cualquier zona" : d.zones.join(", ") || "Zonas sin definir"} ·{" "}
                      {d.anyType ? "Cualquier tipo" : d.requiredTypes.join(", ") || "Tipos sin definir"}
                      {d.minBedrooms ? ` · ${d.minBedrooms}+ hab.` : ""}
                      {d.requiredFeatures.length ? ` · Imprescindible: ${d.requiredFeatures.join(", ")}` : ""}
                    </p>
                    {results.length ? (
                      <ul className="crm-selection-list">
                        {results.map(({ p, m }) => (
                          <li key={p.id}>
                            <Link href={`/propiedades?seleccionar=${p.id}`}>
                              {p.reference} · {p.title}
                            </Link>{" "}
                            · {money(p.price)} · <span className={`badge ${m.decision === "Compatible" ? "status-confirmed" : "status-pending"}`}>{m.decision}</span>
                            {m.missing.length ? <span className="muted"> ({m.missing.join("; ")})</span> : null}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="muted">Ninguna propiedad de la cartera encaja todavía.</p>
                    )}
                  </article>
                );
              })}
              {!demands.length && <p className="muted">Este cliente no tiene demandas registradas.</p>}
            </div>

            <section className="crm-activity-section">
              <h3>Historial y actividad</h3>
              {canEdit && (
                <form className="crm-activity-form" onSubmit={register}>
                  <div className="form-grid">
                    <label className="field">
                      Tipo
                      <select value={activity.action} onChange={(e) => setActivity({ ...activity, action: e.target.value })}>
                        {["Seguimiento", "Llamada", "WhatsApp", "Email", "Visita", "Respuesta recibida"].map((a) => (
                          <option key={a}>{a}</option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Qué ha pasado
                      <input
                        value={activity.detail}
                        maxLength={1000}
                        onChange={(e) => setActivity({ ...activity, detail: e.target.value })}
                        placeholder="Ej. Llamada realizada; pendiente de confirmar visita"
                      />
                    </label>
                    <label className="field">
                      Próxima acción
                      <input value={activity.nextTitle} onChange={(e) => setActivity({ ...activity, nextTitle: e.target.value })} placeholder="Opcional" />
                    </label>
                    <label className="field">
                      Fecha
                      <input type="date" value={activity.nextDate} onChange={(e) => setActivity({ ...activity, nextDate: e.target.value })} />
                    </label>
                  </div>
                  <div className="form-actions">
                    <button className="btn btn-primary" disabled={!!busy || (!activity.detail.trim() && !(activity.nextTitle && activity.nextDate))}>
                      Registrar
                    </button>
                  </div>
                </form>
              )}
              <ol className="crm-history-list">
                {c.history.map((h) => (
                  <li key={h.id}>
                    <time>{formatDate(h.at)}</time>
                    <p>
                      <strong>{h.action}</strong> · {h.detail}
                    </p>
                    <span className="muted">{h.by}</span>
                  </li>
                ))}
                {!c.history.length && <li className="muted">Sin actividad registrada.</li>}
              </ol>
            </section>
          </div>
        </div>
      </section>

      {editing && <ContactEditor contact={c} onClose={() => setEditing(false)} />}
      {sending && (
        <SendTemplateModal
          contact={c}
          onClose={() => setSending(false)}
          onSent={(channel) => void api(`/contacts/${c.id}/activity`, "POST", { action: `Mensaje por ${channel}`, detail: "Enviado con plantilla" }).catch(() => undefined)}
        />
      )}
      {demandEditor && (
        <DemandEditor demand={demandEditor === "new" ? undefined : demandEditor} contactId={c.id} onClose={() => setDemandEditor(null)} />
      )}
    </div>
  );
}
