import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { useCore } from "../core/context";
import { DEAL_STAGES, PROPERTY_STATUSES } from "../core/domain";
import { money } from "../lib/format";

interface Bar {
  label: string;
  value: number;
  hint?: string;
}

/**
 * Barras horizontales de una sola serie (magnitud por categoría): un solo tono de marca,
 * sin leyenda (el título nombra la serie), valor como etiqueta directa al final y
 * tooltip nativo al pasar por encima. Cada gráfico tiene su tabla equivalente.
 */
function BarList({ title, bars, format = (v: number) => String(v), caption }: { title: string; bars: Bar[]; format?: (v: number) => string; caption?: string }) {
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <section className="panel report-card">
      <div className="row between">
        <h2>{title}</h2>
        <button className="text-link" onClick={() => setTable(!table)} aria-pressed={table}>
          {table ? "Ver gráfico" : "Ver tabla"}
        </button>
      </div>
      {caption && <p className="muted small">{caption}</p>}
      {table ? (
        <table className="data-table">
          <thead>
            <tr>
              <th>Categoría</th>
              <th>Valor</th>
            </tr>
          </thead>
          <tbody>
            {bars.map((b) => (
              <tr key={b.label}>
                <td>{b.label}</td>
                <td>
                  {format(b.value)}
                  {b.hint ? ` · ${b.hint}` : ""}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <ul className="bar-list" role="list">
          {bars.map((b) => (
            <li key={b.label} title={`${b.label}: ${format(b.value)}${b.hint ? ` · ${b.hint}` : ""}`}>
              <span className="bar-label">{b.label}</span>
              <span className="bar-track">
                <span className="bar-fill" style={{ width: `${(b.value / max) * 100}%` }} />
              </span>
              <span className="bar-value">
                {format(b.value)}
                {b.hint && <small className="muted"> {b.hint}</small>}
              </span>
            </li>
          ))}
          {!bars.length && <li className="muted">Sin datos.</li>}
        </ul>
      )}
    </section>
  );
}

export function Reports() {
  const { state, can } = useCore();
  const [range, setRange] = useState<"30" | "90" | "365" | "all">("all");

  const data = useMemo(() => {
    if (!state) return null;
    const since = range === "all" ? 0 : Date.now() - Number(range) * 864e5;
    const inRange = (iso: string) => Date.parse(iso) >= since;
    const props = state.properties.filter((p) => !p.archivedAt);
    const leads = state.contacts.filter((c) => c.kind !== "Propietario" && c.kind !== "Colaborador" && inRange(c.createdAt));
    const deals = state.deals.filter((d) => !d.cancelled && inRange(d.createdAt));
    const agents = state.users.filter((u) => u.role === "agent" || deals.some((d) => d.agentId === u.id));

    const bySource = Object.entries(
      leads.reduce<Record<string, number>>((a, c) => ((a[c.source || "Sin origen"] = (a[c.source || "Sin origen"] ?? 0) + 1), a), {}),
    )
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);

    // Embudo: cuántas oportunidades han llegado al menos a cada etapa (las ganadas cuentan en todas).
    const reached = (i: number) => deals.filter((d) => d.result === "Ganada" || DEAL_STAGES.indexOf(d.stage) >= i).length;
    const funnel: Bar[] = DEAL_STAGES.map((s, i) => {
      const n = reached(i);
      const first = reached(0) || 1;
      return { label: s, value: n, hint: `${Math.round((n / first) * 100)}%` };
    });
    funnel.push({ label: "Ganadas", value: deals.filter((d) => d.result === "Ganada").length, hint: `${Math.round((deals.filter((d) => d.result === "Ganada").length / (reached(0) || 1)) * 100)}%` });

    const won = deals.filter((d) => d.result === "Ganada");
    return {
      leads: leads.length,
      deals: deals.length,
      won: won.length,
      byStatus: PROPERTY_STATUSES.map((s) => ({ label: s, value: props.filter((p) => p.status === s).length })),
      byOperation: ["Alquiler", "Venta", "Alquiler temporal"].map((o) => ({ label: o, value: props.filter((p) => p.operation === o).length })),
      rooms: props.flatMap((p) => p.units ?? []),
      bySource,
      funnel,
      salesByAgent: agents.map((u) => ({
        label: u.name,
        value: won.filter((d) => d.agentId === u.id).length,
        hint: `de ${deals.filter((d) => d.agentId === u.id).length}`,
      })),
      feesByAgent: agents.map((u) => ({ label: u.name, value: won.filter((d) => d.agentId === u.id).reduce((a, d) => a + (d.collectedFee ?? 0), 0) })),
      leadsByAgent: agents.map((u) => ({ label: u.name, value: leads.filter((c) => c.assignedTo === u.id).length })),
      lostReasons: Object.entries(
        deals.filter((d) => d.result === "Perdida").reduce<Record<string, number>>((a, d) => ((a[d.lostReason || "Sin motivo"] = (a[d.lostReason || "Sin motivo"] ?? 0) + 1), a), {}),
      ).map(([label, value]) => ({ label, value })),
    };
  }, [state, range]);

  if (!state || !data) return null;

  const exportCsv = () => {
    const rows = [
      ["Informe", "Categoría", "Valor"],
      ...data.byStatus.map((b) => ["Propiedades por estado", b.label, b.value]),
      ...data.bySource.map((b) => ["Leads por origen", b.label, b.value]),
      ...data.funnel.map((b) => ["Embudo", b.label, b.value]),
      ...data.salesByAgent.map((b) => ["Ventas/alquileres ganados por agente", b.label, b.value]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `informe-ml-core-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const rooms = data.rooms;
  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">REPORTES</span>
          <h1>Reportes y dashboard</h1>
          <p className="muted">Inventario, origen de los leads, conversión del pipeline y rendimiento por agente.</p>
        </div>
        <div className="crm-header-actions">
          <label className="field compact-field">
            <span className="sr-only">Periodo</span>
            <select aria-label="Periodo" value={range} onChange={(e) => setRange(e.target.value as typeof range)}>
              <option value="30">Últimos 30 días</option>
              <option value="90">Últimos 90 días</option>
              <option value="365">Último año</option>
              <option value="all">Todo</option>
            </select>
          </label>
          <button className="btn btn-secondary" onClick={exportCsv}>
            <Download size={16} />
            Exportar CSV
          </button>
        </div>
      </header>

      <div className="overview-strip">
        <div>
          <span className="tiny-label">LEADS DEL PERIODO</span>
          <strong>{data.leads}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">OPORTUNIDADES</span>
          <strong>{data.deals}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">GANADAS</span>
          <strong>{data.won}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">CONVERSIÓN LEAD → CIERRE</span>
          <strong>{data.leads ? Math.round((data.won / data.leads) * 100) : 0}%</strong>
        </div>
        {!!rooms.length && (
          <div className="status-metric">
            <span className="tiny-label">OCUPACIÓN DE HABITACIONES</span>
            <strong>{Math.round((rooms.filter((u) => u.status === "Alquilada").length / rooms.length) * 100)}%</strong>
          </div>
        )}
      </div>

      <div className="report-grid">
        <BarList title="Propiedades por estado" bars={data.byStatus} caption="Inventario activo (sin archivadas)." />
        <BarList title="Leads por origen" bars={data.bySource} />
        <BarList title="Conversión del pipeline" bars={data.funnel} caption="Oportunidades que han alcanzado cada etapa y % sobre el total." />
        <BarList title="Cierres por agente" bars={data.salesByAgent} caption="Ganadas sobre el total de oportunidades del agente." />
        <BarList title="Leads asignados por agente" bars={data.leadsByAgent} />
        {can("confidential") && <BarList title="Honorarios cobrados por agente" bars={data.feesByAgent} format={money} />}
        <BarList title="Propiedades por operación" bars={data.byOperation} />
        {!!data.lostReasons.length && <BarList title="Motivos de pérdida" bars={data.lostReasons} />}
      </div>
    </div>
  );
}
