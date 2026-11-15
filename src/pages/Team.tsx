import { useState, type FormEvent } from "react";
import { Target } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { ROLE_LABEL } from "../core/domain";
import type { User } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { initials, money, todayMadrid } from "../lib/format";

/** Equipo comercial: zonas, metas mensuales, comisiones y desempeño individual. */
export function Team() {
  const { state, can, session } = useCore();
  const [editing, setEditing] = useState<User | null>(null);
  const [month, setMonth] = useState(() => todayMadrid().slice(0, 7));
  if (!state) return null;
  const confidential = can("confidential");
  const agents = state.users.filter((u) => u.active && (u.role === "agent" || u.role === "manager"));
  const inMonth = (iso?: string) => !!iso && iso.slice(0, 7) === month;

  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">EQUIPO COMERCIAL</span>
          <h1>Agentes</h1>
          <p className="muted">Zonas que atiende cada agente (para asignar leads y propiedades), metas del mes, comisión y desempeño.</p>
        </div>
        <label className="field compact-field">
          <span className="sr-only">Mes</span>
          <input type="month" aria-label="Mes" value={month} onChange={(e) => setMonth(e.target.value)} />
        </label>
      </header>

      <div className="agent-grid">
        {agents.map((u) => {
          const leads = state.contacts.filter((c) => c.assignedTo === u.id && c.kind !== "Propietario");
          const deals = state.deals.filter((d) => d.agentId === u.id && !d.cancelled);
          const wonMonth = deals.filter((d) => d.result === "Ganada" && inMonth(d.history.find((h) => h.action === "Ganada")?.at ?? d.expectedCloseDate));
          const closed = deals.filter((d) => d.result !== "Abierta");
          const fees = wonMonth.reduce((a, d) => a + (d.collectedFee ?? 0), 0);
          const goal = u.goals?.find((g) => g.month === month);
          const visits = state.tasks.filter((t) => t.assignedTo === u.id && t.type === "Visita" && t.done && inMonth(t.date)).length;
          const overdue = state.tasks.filter((t) => t.assignedTo === u.id && !t.done && t.date.slice(0, 10) < todayMadrid()).length;
          const properties = state.properties.filter((p) => p.agentId === u.id && !p.archivedAt).length;
          const canEdit = confidential && (u.role === "agent" || can("manageUsers"));
          return (
            <article key={u.id} className="panel agent-card">
              <header className="row">
                <span className="avatar">{initials(u.name)}</span>
                <div>
                  <h2>{u.name}</h2>
                  <span className="muted">
                    {ROLE_LABEL[u.role]}
                    {u.id === session?.user.id ? " · tú" : ""}
                  </span>
                </div>
              </header>
              <p className="muted small">Zonas: {u.zones?.length ? u.zones.join(", ") : "sin zonas (recibe leads por reparto equitativo)"}</p>
              <dl className="agent-stats">
                <div>
                  <dt>Leads</dt>
                  <dd>{leads.length}</dd>
                </div>
                <div>
                  <dt>Propiedades</dt>
                  <dd>{properties}</dd>
                </div>
                <div>
                  <dt>En curso</dt>
                  <dd>{deals.filter((d) => d.result === "Abierta").length}</dd>
                </div>
                <div>
                  <dt>Tasa de cierre</dt>
                  <dd>{closed.length ? Math.round((deals.filter((d) => d.result === "Ganada").length / closed.length) * 100) : 0}%</dd>
                </div>
                <div>
                  <dt>Visitas del mes</dt>
                  <dd>{visits}</dd>
                </div>
                <div>
                  <dt>Tareas vencidas</dt>
                  <dd className={overdue ? "field-error" : ""}>{overdue}</dd>
                </div>
              </dl>
              {confidential && (
                <div className="goal">
                  <span className="tiny-label">
                    <Target size={12} /> META DEL MES
                  </span>
                  {goal ? (
                    <>
                      <Progress label="Honorarios" value={fees} target={goal.fees} format={money} />
                      <Progress label="Cierres" value={wonMonth.length} target={goal.deals} />
                    </>
                  ) : (
                    <p className="muted small">Sin meta para {month}.</p>
                  )}
                  <p className="muted small">
                    Comisión: {u.commissionPct ?? 0}% de lo cobrado · {money(fees * ((u.commissionPct ?? 0) / 100))} este mes
                  </p>
                </div>
              )}
              {canEdit && (
                <button className="btn btn-secondary btn-small" onClick={() => setEditing(u)}>
                  Zonas, metas y comisión
                </button>
              )}
            </article>
          );
        })}
      </div>
      {editing && <AgentEditor user={editing} month={month} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Progress({ label, value, target, format = String }: { label: string; value: number; target: number; format?: (n: number) => string }) {
  const pct = target ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div className="progress" title={`${label}: ${format(value)} de ${format(target)}`}>
      <div className="row between">
        <span>{label}</span>
        <span>
          {format(value)} / {format(target)} · {pct}%
        </span>
      </div>
      <span className="bar-track">
        <span className="bar-fill" style={{ width: `${pct}%` }} />
      </span>
    </div>
  );
}

function AgentEditor({ user, month, onClose }: { user: User; month: string; onClose: () => void }) {
  const { busy, run } = useAction();
  const goal = user.goals?.find((g) => g.month === month);
  const [f, setF] = useState({
    zones: user.zones?.join(", ") ?? "",
    commissionPct: user.commissionPct ?? 30,
    phone: user.phone ?? "",
    fees: goal?.fees ?? 0,
    deals: goal?.deals ?? 0,
  });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const goals = [...(user.goals ?? []).filter((g) => g.month !== month), ...(f.fees || f.deals ? [{ month, fees: f.fees, deals: f.deals }] : [])];
    const ok = await run(
      "agent",
      () =>
        api(`/users/${user.id}`, "PATCH", {
          zones: f.zones.split(",").map((z) => z.trim()).filter(Boolean),
          commissionPct: f.commissionPct,
          phone: f.phone,
          goals,
        }),
      "Agente actualizado.",
    );
    if (ok) onClose();
  };
  return (
    <Modal eyebrow="AGENTE" title={user.name} onClose={onClose} wide={false}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field crm-field-span">
            Zonas que atiende (separadas por coma)
            <input value={f.zones} onChange={(e) => setF({ ...f, zones: e.target.value })} placeholder="València, Campanar, Jávea/Xàbia" />
          </label>
          <label className="field">
            Teléfono
            <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </label>
          <label className="field">
            Comisión (% de honorarios cobrados)
            <input type="number" min={0} max={100} value={f.commissionPct} onChange={(e) => setF({ ...f, commissionPct: Number(e.target.value) })} />
          </label>
          <label className="field">
            Meta {month} · honorarios (€)
            <input type="number" min={0} value={f.fees} onChange={(e) => setF({ ...f, fees: Number(e.target.value) })} />
          </label>
          <label className="field">
            Meta {month} · cierres
            <input type="number" min={0} value={f.deals} onChange={(e) => setF({ ...f, deals: Number(e.target.value) })} />
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy}>
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}
