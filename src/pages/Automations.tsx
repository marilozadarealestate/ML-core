import { useState } from "react";
import { Link } from "wouter";
import { BellRing, Check, MessageCircle, Settings2, X } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { TemplatesManager } from "../components/SendTemplate";
import { ALERT_LABEL, computeAlerts, waLink, type Alert, type AlertKind } from "../core/automations";
import { api } from "../lib/api";
import { shortDate } from "../lib/format";

export function useAlerts() {
  const { state } = useCore();
  return state ? computeAlerts(state) : [];
}

/** Alertas y automatizaciones: vencimientos, leads fríos, recordatorios de visita, mora… */
export function Automations() {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const alerts = useAlerts();
  const [kind, setKind] = useState<AlertKind | "all">("all");
  const [cfg, setCfg] = useState(() => state?.settings);
  if (!state || !cfg) return null;

  const shown = alerts.filter((a) => kind === "all" || a.kind === kind);
  const kinds = [...new Set(alerts.map((a) => a.kind))];
  const dismiss = (ids: string[]) => run("dismiss", () => api("/alerts/dismiss", "POST", { ids }), ids.length > 1 ? "Alertas descartadas." : "Alerta descartada.");
  const toTask = (a: Alert) =>
    run(
      "task",
      async () => {
        await api("/tasks", "POST", { title: a.title, date: new Date().toISOString().slice(0, 10), type: "Seguimiento", priority: a.severity === "alta" ? "Alta" : "Normal" });
        await api("/alerts/dismiss", "POST", { ids: [a.id] });
      },
      "Tarea creada en la agenda.",
    );
  const sendWa = (a: Alert) => {
    if (!a.whatsapp) return;
    window.open(waLink(a.whatsapp.phone, a.whatsapp.text), "_blank", "noopener");
    if (a.taskId)
      run("sent", () => api(`/tasks/${a.taskId}`, "PATCH", { reminder: { ...(state.tasks.find((t) => t.id === a.taskId)?.reminder ?? { hoursBefore: 24, channel: "WhatsApp" }), sentAt: new Date().toISOString() } }), "Recordatorio enviado.");
  };
  const saveCfg = () => run("cfg", () => api("/settings", "PATCH", cfg), "Reglas guardadas.");

  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">NOTIFICACIONES Y AUTOMATIZACIONES</span>
          <h1>Alertas</h1>
          <p className="muted">El CRM vigila contratos, leads, visitas, cobros y documentos, y te dice qué hacer hoy.</p>
        </div>
        {!!shown.length && (
          <button className="btn btn-secondary" disabled={!!busy} onClick={() => dismiss(shown.map((a) => a.id))}>
            <Check size={16} />
            Descartar las {shown.length} visibles
          </button>
        )}
      </header>

      <div className="tabs" role="tablist">
        <button className={`tab ${kind === "all" ? "active" : ""}`} onClick={() => setKind("all")}>
          Todas <span>{alerts.length}</span>
        </button>
        {kinds.map((k) => (
          <button key={k} className={`tab ${kind === k ? "active" : ""}`} onClick={() => setKind(k)}>
            {ALERT_LABEL[k]} <span>{alerts.filter((a) => a.kind === k).length}</span>
          </button>
        ))}
      </div>

      <section className="alert-list">
        {shown.map((a) => (
          <article key={a.id} className={`alert-card sev-${a.severity}`}>
            <div>
              <span className="tiny-label">
                {ALERT_LABEL[a.kind].toUpperCase()} · PRIORIDAD {a.severity.toUpperCase()}
                {a.date ? ` · ${shortDate(a.date)}` : ""}
              </span>
              <h3>{a.title}</h3>
              <p className="muted">{a.detail}</p>
            </div>
            <div className="alert-actions">
              {a.whatsapp && (
                <button className="btn btn-secondary btn-small" onClick={() => sendWa(a)}>
                  <MessageCircle size={14} />
                  WhatsApp
                </button>
              )}
              <Link className="btn btn-secondary btn-small" href={a.href}>
                Abrir
              </Link>
              {(can("manageTasks") || can("edit")) && a.kind !== "tarea-vencida" && (
                <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => toTask(a)}>
                  Crear tarea
                </button>
              )}
              <button className="icon-button" aria-label="Descartar alerta" disabled={!!busy} onClick={() => dismiss([a.id])}>
                <X size={15} />
              </button>
            </div>
          </article>
        ))}
        {!shown.length && (
          <div className="panel empty-state">
            <BellRing />
            Todo al día. No hay alertas pendientes.
          </div>
        )}
      </section>

      {(can("manageUsers") || can("confidential")) && (
        <section className="panel">
          <h2>
            <Settings2 size={18} /> Reglas
          </h2>
          <div className="form-grid">
            <label className="field">
              Lead frío tras (días sin contacto)
              <input type="number" min={1} value={cfg.coldLeadDays} onChange={(e) => setCfg({ ...cfg, coldLeadDays: Number(e.target.value) })} />
            </label>
            <label className="field">
              Avisar vencimiento de contrato con (días)
              <input type="number" min={1} value={cfg.contractNoticeDays} onChange={(e) => setCfg({ ...cfg, contractNoticeDays: Number(e.target.value) })} />
            </label>
            <label className="field">
              Recordatorio de visita por defecto (horas antes)
              <input type="number" min={1} value={cfg.visitReminderHours} onChange={(e) => setCfg({ ...cfg, visitReminderHours: Number(e.target.value) })} />
            </label>
            <label className="field">
              Margen antes de marcar renta en mora (días)
              <input type="number" min={0} value={cfg.rentGraceDays} onChange={(e) => setCfg({ ...cfg, rentGraceDays: Number(e.target.value) })} />
            </label>
            <label className="field">
              Avisar documentos que caducan en (días)
              <input type="number" min={1} value={cfg.documentExpiryDays} onChange={(e) => setCfg({ ...cfg, documentExpiryDays: Number(e.target.value) })} />
            </label>
            <label className="checkbox-row">
              <input type="checkbox" checked={cfg.autoAssignLeads} onChange={(e) => setCfg({ ...cfg, autoAssignLeads: e.target.checked })} />
              Asignar leads nuevos automáticamente (por zona del agente o al que menos carga tenga)
            </label>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" disabled={!!busy} onClick={saveCfg}>
              Guardar reglas
            </button>
          </div>
          <p className="muted small">
            Hoy las alertas se calculan al abrir el CRM y los mensajes se envían con un clic (WhatsApp/email). Con el servidor, un proceso programado
            las revisará cada hora y enviará los avisos solo (WhatsApp Business API o un flujo de n8n).
          </p>
        </section>
      )}
      {(can("manageUsers") || can("confidential")) && <TemplatesManager />}
    </div>
  );
}
