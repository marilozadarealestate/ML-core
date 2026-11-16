import { useState } from "react";
import { Link } from "wouter";
import { SlidersHorizontal } from "lucide-react";
import { useCore } from "../core/context";
import type { CoreState } from "../core/types";
import { money } from "../lib/format";

type Period = "month" | "30d" | "year";
const PERIOD_LABEL: Record<Period, string> = { month: "Este mes", "30d": "Últimos 30 días", year: "Este año" };

interface Kpi {
  id: string;
  label: string;
  href: string;
  confidential?: boolean;
  value: (s: CoreState, inPeriod: (iso?: string | null) => boolean) => string | number;
  hint?: string;
}

const today = () => new Date().toISOString().slice(0, 10);

/** Indicadores disponibles (como el panel configurable de Inmovilla). */
const KPIS: Kpi[] = [
  { id: "altas", label: "Altas de propiedades", href: "/propiedades", value: (s, inP) => s.properties.filter((p) => inP(p.createdAt)).length },
  { id: "bajas", label: "Bajas (archivadas)", href: "/propiedades", value: (s, inP) => s.properties.filter((p) => inP(p.archivedAt)).length },
  {
    id: "cierres",
    label: "Operaciones cerradas",
    href: "/operaciones",
    value: (s, inP) => s.deals.filter((d) => d.result === "Ganada" && inP(d.closeDate ?? d.history.find((h) => h.action === "Ganada")?.at ?? d.createdAt)).length,
  },
  { id: "negociacion", label: "Demandas en negociación", href: "/operaciones", value: (s) => s.deals.filter((d) => d.result === "Abierta" && d.stage === "Negociación").length, hint: "ahora" },
  {
    id: "honorarios",
    label: "Honorarios cobrados",
    href: "/finanzas",
    confidential: true,
    value: (s, inP) => money(s.deals.filter((d) => d.result === "Ganada" && inP(d.closeDate ?? d.createdAt)).reduce((a, d) => a + (d.collectedFee ?? 0), 0)),
  },
  {
    id: "previstos",
    label: "Honorarios en curso",
    href: "/operaciones",
    confidential: true,
    value: (s) => money(s.deals.filter((d) => d.result === "Abierta").reduce((a, d) => a + (d.expectedFee ?? 0) * (d.probability / 100), 0)),
    hint: "ponderados por probabilidad",
  },
  { id: "visitas", label: "Visitas", href: "/agenda", value: (s, inP) => s.tasks.filter((t) => t.type === "Visita" && inP(t.date)).length },
  {
    id: "llamar",
    label: "Contactos pendientes de llamar",
    href: "/clientes",
    value: (s) => s.contacts.filter((c) => (c.nextAction?.date && c.nextAction.date.slice(0, 10) <= today()) || (!c.lastFollowupAt && !c.history.length)).length,
    hint: "ahora",
  },
  { id: "leads", label: "Leads nuevos", href: "/leads", value: (s, inP) => s.contacts.filter((c) => inP(c.createdAt)).length },
  {
    id: "cruces",
    label: "Cruces enviados",
    href: "/clientes/coincidencias",
    value: (s, inP) => (s.matchTracks ?? []).filter((t) => t.history.some((h) => h.stage === "Enviado" && inP(h.at))).length,
  },
  {
    id: "captacion",
    label: "Captaciones en curso",
    href: "/propiedades/captacion",
    value: (s) => (s.prospects ?? []).filter((p) => p.stage !== "Encargo firmado" && p.stage !== "Descartado").length,
    hint: "ahora",
  },
  {
    id: "encargos",
    label: "Encargos firmados",
    href: "/propiedades/captacion",
    value: (s, inP) => (s.prospects ?? []).filter((p) => p.history.some((h) => h.action === "Encargo firmado" && inP(h.at))).length,
  },
  {
    id: "sinconfirmar",
    label: "Disponibilidad sin confirmar",
    href: "/propiedades",
    value: (s) => s.properties.filter((p) => !p.archivedAt && p.status === "Disponible" && p.availabilityStatus !== "Confirmada").length,
    hint: "ahora",
  },
];

const DEFAULT = ["altas", "cierres", "negociacion", "visitas", "llamar", "cruces"];

const read = (key: string): { ids: string[]; period: Period } => {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {
    /* sin almacenamiento */
  }
  return { ids: DEFAULT, period: "month" };
};

/** Panel de indicadores: cada persona elige qué ver y el periodo (se recuerda en su navegador). */
export function KpiPanel() {
  const { state, can, session } = useCore();
  const key = `mlcore-kpis-${session?.user.id ?? "anon"}`;
  const [cfg, setCfg] = useState(() => read(key));
  const [editing, setEditing] = useState(false);
  if (!state) return null;
  const save = (next: typeof cfg) => {
    setCfg(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* sin almacenamiento */
    }
  };
  const now = new Date();
  const from =
    cfg.period === "month" ? new Date(now.getFullYear(), now.getMonth(), 1) : cfg.period === "year" ? new Date(now.getFullYear(), 0, 1) : new Date(Date.now() - 30 * 86_400_000);
  // El mes y el año incluyen lo ya programado (p. ej. visitas de la semana que viene).
  const to = cfg.period === "month" ? new Date(now.getFullYear(), now.getMonth() + 1, 1) : cfg.period === "year" ? new Date(now.getFullYear() + 1, 0, 1) : now;
  const inPeriod = (iso?: string | null) => !!iso && new Date(iso) >= from && new Date(iso) < to;
  const available = KPIS.filter((k) => !k.confidential || can("confidential"));
  const shown = available.filter((k) => cfg.ids.includes(k.id));

  return (
    <section className="panel kpi-panel" aria-label="Indicadores">
      <div className="section-title">
        <h2>Indicadores</h2>
        <div className="row kpi-controls">
          <select aria-label="Periodo" value={cfg.period} onChange={(e) => save({ ...cfg, period: e.target.value as Period })}>
            {(Object.keys(PERIOD_LABEL) as Period[]).map((p) => (
              <option key={p} value={p}>
                {PERIOD_LABEL[p]}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-secondary btn-small" aria-expanded={editing} onClick={() => setEditing((v) => !v)}>
            <SlidersHorizontal size={14} /> {editing ? "Listo" : "Personalizar"}
          </button>
        </div>
      </div>
      {editing && (
        <fieldset className="kpi-picker">
          <legend className="sr-only">Indicadores visibles</legend>
          {available.map((k) => (
            <label key={k.id} className="checkbox-row">
              <input
                type="checkbox"
                checked={cfg.ids.includes(k.id)}
                onChange={() => save({ ...cfg, ids: cfg.ids.includes(k.id) ? cfg.ids.filter((x) => x !== k.id) : [...cfg.ids, k.id] })}
              />
              {k.label}
            </label>
          ))}
        </fieldset>
      )}
      <div className="kpi-grid">
        {shown.map((k) => (
          <Link key={k.id} href={k.href} className="kpi-tile">
            <span className="tiny-label">{k.label.toUpperCase()}</span>
            <strong>{k.value(state, inPeriod)}</strong>
            <small className="muted">{k.hint ?? PERIOD_LABEL[cfg.period].toLowerCase()}</small>
          </Link>
        ))}
        {!shown.length && <p className="muted">Elige qué indicadores ver con «Personalizar».</p>}
      </div>
    </section>
  );
}
