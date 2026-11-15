import { useMemo, useState } from "react";
import { Link } from "wouter";
import { useCore } from "../core/context";
import { allMatches } from "../core/domain";
import type { MatchDecision } from "../core/types";
import { money } from "../lib/format";

const ORDER: MatchDecision[] = ["Compatible", "Parcialmente compatible", "Pendiente de verificar", "Descartado"];

/** Cruce estricto demanda ↔ cartera: mismo motor de decisión que el original. */
export function Matching() {
  const { state } = useCore();
  const [filter, setFilter] = useState<MatchDecision | "all">("Compatible");
  const results = useMemo(() => (state ? allMatches(state.properties, state.demands) : []), [state]);
  if (!state) return null;
  const counts = Object.fromEntries(ORDER.map((d) => [d, results.filter((r) => r.decision === d).length]));
  const shown = results
    .filter((r) => filter === "all" || r.decision === filter)
    .sort((a, b) => ORDER.indexOf(a.decision) - ORDER.indexOf(b.decision));

  return (
    <div className="crm-matching">
      <header className="page-head">
        <div>
          <span className="eyebrow">ML MATCHING · CRUCE ESTRICTO</span>
          <h1>Coincidencias</h1>
          <p className="muted">
            Cada demanda activa contra cada propiedad. Solo cuenta lo confirmado: si falta un dato, queda «pendiente de verificar».
          </p>
        </div>
      </header>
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
    </div>
  );
}
