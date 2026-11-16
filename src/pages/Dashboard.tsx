import { KpiPanel } from "../components/KpiPanel";
import { useEffect, useState } from "react";
import { Link } from "wouter";
import {
  ArrowRight,
  ArrowUpRight,
  CalendarCheck,
  CalendarPlus,
  Check,
  CircleAlert,
  Clock,
  Database,
  Euro,
  Handshake,
  Plus,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Users,
} from "lucide-react";
import { useAction, useCore } from "../core/context";
import { goodMatches, propertyQuality } from "../core/domain";
import type { Property } from "../core/types";
import type { AssistantTask } from "../components/Assistant";
import { PropertyImage } from "../components/PropertyImage";
import { api, DATA_MODE } from "../lib/api";
import { isOverdue, money, shortDate, sortKey } from "../lib/format";

interface ControlSummary {
  activeProspects: number;
  captured: number;
  conversion: number;
  productivity: { name: string; completed: number; overdue: number; operations: number }[];
}

export function Dashboard({ openAI }: { openAI: (t?: AssistantTask) => void }) {
  const { state, can } = useCore();
  const { run } = useAction();
  const [summary, setSummary] = useState<ControlSummary | null>(null);

  useEffect(() => {
    let alive = true;
    if (state)
      api<ControlSummary>("/control-summary")
        .then((s) => alive && setSummary(s))
        .catch(() => {});
    return () => {
      alive = false;
    };
  }, [state?.database.revision]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return null;
  const confidential = can("confidential");
  const archived = new Set(state.properties.filter((p) => p.archivedAt).map((p) => p.id));
  const properties = state.properties.filter((p) => !p.archivedAt);
  const tasks = state.tasks.filter((t) => !t.propertyId || !archived.has(t.propertyId));
  const deals = state.deals.filter((d) => !archived.has(d.propertyId));
  const matches = goodMatches(properties, state.demands);
  const open = tasks.filter((t) => !t.done).sort((a, b) => sortKey(a.date) - sortKey(b.date));
  const overdue = open.filter(isOverdue);
  const visits = open.filter((t) => t.type === "Visita");
  const pending = properties
    .map((p) => ({ property: p, quality: propertyQuality(p, confidential) }))
    .filter((x) => x.quality.criticalMissing.length > 0);
  const noFollowup = state.contacts.filter((c) => !c.lastFollowupAt && !c.history.length);
  const sum = (k: "expectedFee" | "collectedFee" | "invoiceExpected" | "invoiceCollected") =>
    deals.reduce((acc, d) => acc + (typeof d[k] === "number" ? (d[k] as number) : 0), 0);

  const complete = (id: string) =>
    run("task", () => api(`/tasks/${id}`, "PATCH", { done: true }), "Seguimiento guardado como completado.");

  const featured = properties.filter((p) => p.status === "Disponible").slice(0, 3);

  return (
    <div className="dashboard operational-dashboard">
      <header className="page-head compact-head">
        <div>
          <span className="eyebrow">VISIÓN GENERAL</span>
          <h1>Bienvenida a ML CORE.</h1>
          <Link className="text-link" href="/operaciones/guardian">
            Ver ML Sales Guardian y riesgos comerciales
          </Link>
          <p className="muted">Lo importante, a un paso.</p>
        </div>
        <span className="database-status">
          <Database size={14} />
          {DATA_MODE === "demo" ? "Base simulada conectada" : "Base de datos conectada"}
        </span>
      </header>

      {(can("edit") || can("manageContacts") || can("manageTasks")) && (
        <nav className="quick-actions" aria-label="Acciones rápidas">
          {can("edit") && (
            <Link href="/propiedades?crear=1" className="btn btn-primary">
              <Plus size={16} />
              Nueva propiedad
            </Link>
          )}
          {(can("edit") || can("manageContacts")) && (
            <Link href="/clientes?crear=cliente" className="btn btn-secondary">
              <UserPlus size={16} />
              Nuevo cliente
            </Link>
          )}
          {(can("edit") || can("manageDemands")) && (
            <Link href="/clientes?crear=demanda" className="btn btn-secondary">
              <Users size={16} />
              Nueva demanda
            </Link>
          )}
          {(can("edit") || can("manageTasks")) && (
            <Link href="/operaciones/agenda?crear=1" className="btn btn-secondary">
              <CalendarPlus size={16} />
              Nueva tarea
            </Link>
          )}
        </nav>
      )}

      <KpiPanel />

      <div className="overview-strip">
        <div>
          <span className="tiny-label">REGISTROS EN LA BASE</span>
          <strong>
            {properties.length}
            <span>propiedades</span>
          </strong>
        </div>
        {(["Disponible", "Reservada", "Alquilada", "Retirada"] as const).map((s) => (
          <div className="status-metric" key={s}>
            <span className="tiny-label">{s.toUpperCase()}S</span>
            <strong>{properties.filter((p) => p.status === s).length}</strong>
          </div>
        ))}
      </div>

      <div className="metric-grid">
        <Link href="/clientes" className="metric-card">
          <div>
            <span className="tiny-label">CLIENTES / LEADS</span>
            <Users size={18} />
          </div>
          <strong>
            {state.contacts.length}
            <small>{state.demands.filter((d) => d.active).length} demandas activas</small>
          </strong>
          <span className="muted">
            Datos guardados <ArrowRight size={14} />
          </span>
        </Link>
        <Link href="/operaciones/agenda" className="metric-card">
          <div>
            <span className="tiny-label">VISITAS PENDIENTES</span>
            <CalendarCheck size={18} />
          </div>
          <strong>
            {visits.length}
            <small>{open.length} tareas abiertas</small>
          </strong>
          <span className="muted">
            Agenda actualizada <ArrowRight size={14} />
          </span>
        </Link>
        <Link href="/operaciones" className="metric-card">
          <div>
            <span className="tiny-label">OPORTUNIDADES ACTIVAS</span>
            <Handshake size={18} />
          </div>
          <strong>
            {deals.filter((d) => d.result === "Abierta" && !d.cancelled).length}
            <small>{deals.filter((d) => d.result === "Ganada").length} ganadas</small>
          </strong>
          <span className="muted">
            Etapas guardadas <ArrowRight size={14} />
          </span>
        </Link>
        <Link href={confidential ? "/negocio" : "/"} className="metric-card">
          <div>
            <span className="tiny-label">HONORARIOS PREVISTOS</span>
            <Euro size={18} />
          </div>
          <strong className="money-value">{confidential ? money(sum("expectedFee")) : "Privado"}</strong>
          <span className="muted">
            {confidential ? `${money(sum("collectedFee"))} cobrados` : "Información restringida"}
            <ArrowRight size={14} />
          </span>
        </Link>
      </div>

      <section className="overview-strip" aria-label="Panel de dirección">
        <div>
          <span className="tiny-label">CLIENTES</span>
          <strong>{state.contacts.length}</strong>
        </div>
        <div>
          <span className="tiny-label">DEMANDAS</span>
          <strong>{state.demands.length}</strong>
        </div>
        <div>
          <span className="tiny-label">TAREAS</span>
          <strong>{tasks.length}</strong>
        </div>
        <div>
          <span className="tiny-label">VISITAS REGISTRADAS</span>
          <strong>{tasks.filter((t) => t.type === "Visita").length}</strong>
        </div>
        <div>
          <span className="tiny-label">OPERACIONES</span>
          <strong>{deals.length}</strong>
        </div>
        <div>
          <span className="tiny-label">FACTURACIÓN PREVISTA</span>
          <strong>{confidential ? money(sum("invoiceExpected")) : "Privado"}</strong>
          <small>{confidential ? `${money(sum("invoiceCollected"))} cobrados` : "Importes restringidos"}</small>
        </div>
      </section>

      {summary && (
        <section className="panel">
          <div className="row between">
            <h2>Captación y productividad</h2>
            <Link href="/propiedades/captacion">Centro de captación</Link>
          </div>
          <p>
            {summary.activeProspects} captaciones abiertas · {summary.captured} captadas · {summary.conversion}%
            operaciones cerradas / registradas
          </p>
          {summary.productivity.map((p) => (
            <p key={p.name}>
              <strong>{p.name}</strong> · {p.completed} tareas completadas · {p.overdue} vencidas · {p.operations}{" "}
              operaciones
            </p>
          ))}
        </section>
      )}

      <section className="priority-strip" aria-label="Prioridades de trabajo">
        <Link href="/operaciones/agenda">
          <Clock size={17} />
          <strong>{overdue.length}</strong>
          <span>Tareas vencidas</span>
        </Link>
        <Link href="/propiedades?calidad=pendientes">
          <CircleAlert size={17} />
          <strong>{pending.length}</strong>
          <span>Fichas por completar</span>
        </Link>
        <Link href="/clientes">
          <Users size={17} />
          <strong>{noFollowup.length}</strong>
          <span>Sin seguimiento registrado</span>
        </Link>
      </section>

      <div className="dashboard-columns">
        <section className="panel agenda-panel">
          <div className="section-title">
            <div>
              <span className="eyebrow">PRIMERO, LO IMPORTANTE</span>
              <h2>Tareas y seguimiento.</h2>
            </div>
            <Link href="/operaciones/agenda" className="text-link">
              Agenda <ArrowUpRight size={15} />
            </Link>
          </div>
          <div className="task-list">
            {open.slice(0, 5).map((t) => (
              <div className="task-row" key={t.id}>
                <button
                  disabled={!(can("edit") || can("manageTasks"))}
                  onClick={() => complete(t.id)}
                  className="task-check"
                  aria-label={`Completar ${t.title}`}
                >
                  <Check size={14} />
                </button>
                <div>
                  <p>{t.title}</p>
                  <span className="muted">
                    <Clock size={12} /> {shortDate(t.date)} · {t.type}
                    {isOverdue(t) ? " · Vencida" : ""}
                  </span>
                </div>
                <Link
                  href={t.propertyId ? `/propiedades?seleccionar=${t.propertyId}` : "/operaciones/agenda"}
                  className="icon-button"
                  aria-label="Abrir elemento relacionado"
                >
                  <ArrowRight size={16} />
                </Link>
              </div>
            ))}
            {!open.length && (
              <div className="empty-state">
                <Check />
                No hay tareas pendientes.
              </div>
            )}
          </div>
        </section>

        <section className="intelligence-card">
          <div className="row">
            <span className="ai-emblem">
              <Sparkles size={20} />
            </span>
            <span className="eyebrow">ML CORE AI</span>
            <span className="ai-live">REVISIÓN HUMANA</span>
          </div>
          <h2>
            Datos claros.
            <br />
            <em>Decisiones mejores.</em>
          </h2>
          <p>Consulta una ficha guardada y prepara un borrador. Nada se publica ni se envía sin tu revisión.</p>
          <div className="ai-quick-actions">
            <button onClick={() => openAI("anuncio")}>
              Preparar anuncio <ArrowUpRight size={15} />
            </button>
            <Link href="/clientes/coincidencias" className="ai-action-link">
              Cruzar demandas<span>{matches.length}</span>
              <ArrowUpRight size={15} />
            </Link>
            <button onClick={() => openAI("seguimiento")}>
              Preparar seguimiento <ArrowUpRight size={15} />
            </button>
          </div>
          <button className="btn ai-start" onClick={() => openAI("revision")}>
            Consultar una propiedad <ArrowRight size={16} />
          </button>
        </section>
      </div>

      <div className="followup-quality-columns">
        <section className="panel">
          <div className="section-title">
            <h2>Fichas pendientes.</h2>
            <Link href="/propiedades?calidad=pendientes" className="text-link">
              Ver todas <ArrowUpRight size={15} />
            </Link>
          </div>
          {pending.slice(0, 4).map(({ property: p, quality: q }) => (
            <Link key={p.id} href={`/propiedades?seleccionar=${p.id}`} className="quality-property-row">
              <div>
                <strong>{p.reference}</strong>
                <span>{p.title}</span>
                <small>
                  {q.criticalMissing.slice(0, 3).join(" · ")}
                  {q.criticalMissing.length > 3 ? "…" : ""}
                </small>
              </div>
              <span className="quality-fraction">
                {q.completion}%<ArrowRight size={14} />
              </span>
            </Link>
          ))}
          {!pending.length && <p className="muted">No hay datos críticos pendientes.</p>}
        </section>
        <section className="panel">
          <div className="section-title">
            <h2>Clientes en foco.</h2>
            <Users size={19} />
          </div>
          {noFollowup.slice(0, 4).map((c) => (
            <Link key={c.id} href={`/clientes/360/${c.id}`} className="quality-property-row">
              <div>
                <strong>{c.name}</strong>
                <small>Sin seguimiento registrado · {c.kind}</small>
              </div>
              <ArrowRight size={17} />
            </Link>
          ))}
          {!noFollowup.length && <p className="muted">Todos tienen seguimiento registrado.</p>}
        </section>
      </div>

      <section className="portfolio-section">
        <div className="section-title">
          <div>
            <span className="eyebrow">CARTERA GUARDADA</span>
            <h2>Propiedades disponibles.</h2>
          </div>
          <Link href="/propiedades" className="text-link">
            Ver todas <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="featured-properties">
          {featured.map((p) => (
            <FeaturedProperty key={p.id} p={p} />
          ))}
        </div>
      </section>

      <footer className="workspace-footer">
        <span>
          <ShieldCheck size={13} />
          {DATA_MODE === "demo" ? "Demo · Base simulada" : "Producción"}
        </span>
        <span>Datos privados · No es facturación fiscal</span>
        <span>By Mari Lozada Real Estate</span>
      </footer>
    </div>
  );
}

function FeaturedProperty({ p }: { p: Property }) {
  return (
    <Link className="featured-property" href={`/propiedades?seleccionar=${p.id}`}>
      <div className="featured-image">
        <PropertyImage property={p} />
        <span className="image-label">
          {p.source === "demo" ? "DEMO" : p.approvedForMarketing ? "AUTORIZADA" : "BORRADOR PRIVADO"} · {p.operation}
        </span>
        <span className="image-arrow">
          <ArrowUpRight size={18} />
        </span>
      </div>
      <div className="featured-info">
        <span className="tiny-label">
          {p.municipality || p.zone} · {p.reference}
        </span>
        <h3>{p.title}</h3>
        <div>
          <p>
            {p.price === null ? "Precio pendiente" : money(p.price)}
            {p.price !== null && p.operation === "Alquiler" && <small> / mes</small>}
          </p>
          <span className="muted">{p.priceStatus || "Precio sin verificar"}</span>
        </div>
      </div>
    </Link>
  );
}

