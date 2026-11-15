import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { Check, MessageCircle, Plus, Printer } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { waLink } from "../core/automations";
import type { Invoice } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { money, shortDate, todayMadrid } from "../lib/format";

type Tab = "rentas" | "comisiones" | "facturas";

/** Gestión financiera básica: rentas y mora, comisiones a cobrar/pagar y facturación. */
export function Finance() {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const [tab, setTab] = useState<Tab>("rentas");
  const [period, setPeriod] = useState(() => todayMadrid().slice(0, 7));
  const [invoiceEditor, setInvoiceEditor] = useState<Partial<Invoice> | null>(null);

  if (!state) return null;
  if (!can("confidential"))
    return (
      <div className="empty-state">
        <h1>Información restringida.</h1>
        <p className="muted">Las finanzas solo son visibles para dirección y administración.</p>
      </div>
    );

  const today = todayMadrid();
  const contract = (id: string) => state.contracts.find((c) => c.id === id);
  const property = (id?: string) => state.properties.find((p) => p.id === id);
  const late = state.payments.filter((p) => !p.paidAt && Math.round((Date.parse(today) - Date.parse(p.dueDate)) / 864e5) > state.settings.rentGraceDays);
  const monthPayments = state.payments.filter((p) => p.period === period);
  const periods = [...new Set(state.payments.map((p) => p.period))].sort().reverse();

  const won = state.deals.filter((d) => d.result === "Ganada");
  const agentsShare = (agentId?: string) => (state.users.find((u) => u.id === agentId)?.commissionPct ?? 0) / 100;
  const toCollect = won.reduce((a, d) => a + Math.max(0, (d.expectedFee ?? 0) - (d.collectedFee ?? 0)), 0);
  const toPay = won.filter((d) => !d.agentPaidAt).reduce((a, d) => a + (d.collectedFee ?? 0) * agentsShare(d.agentId), 0);
  const invoiced = state.invoices.filter((i) => i.status !== "Anulada");

  const markPaid = (id: string, amount: number) =>
    run("pay", () => api(`/payments/${id}`, "PATCH", { paidAt: new Date().toISOString(), paidAmount: amount, method: "Transferencia" }), "Cobro registrado.");
  const undoPaid = (id: string) => run("unpay", () => api(`/payments/${id}`, "PATCH", { paidAt: null, paidAmount: null }), "Cobro anulado.");
  const payAgent = (id: string) => run("agent", () => api(`/deal-flow/${id}`, "PATCH", { agentPaidAt: new Date().toISOString() }), "Comisión del agente marcada como pagada.");

  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">NEGOCIO · FINANZAS</span>
          <h1>Finanzas</h1>
          <p className="muted">Rentas cobradas y en mora, comisiones por cobrar y por pagar, y facturas de honorarios.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setInvoiceEditor({})}>
          <Plus size={16} />
          Nueva factura
        </button>
      </header>

      <div className="overview-strip">
        <div>
          <span className="tiny-label">RENTAS EN MORA</span>
          <strong>
            {money(late.reduce((a, p) => a + p.amount, 0))}
            <span>{late.length} cuotas</span>
          </strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">HONORARIOS POR COBRAR</span>
          <strong>{money(toCollect)}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">COMISIONES POR PAGAR A AGENTES</span>
          <strong>{money(toPay)}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">FACTURADO (BASE)</span>
          <strong>{money(invoiced.reduce((a, i) => a + i.base, 0))}</strong>
        </div>
      </div>

      <div className="tabs" role="tablist">
        {(
          [
            ["rentas", "Rentas y mora"],
            ["comisiones", "Comisiones"],
            ["facturas", "Facturas"],
          ] as [Tab, string][]
        ).map(([id, label]) => (
          <button key={id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === "rentas" && (
        <>
          {!!late.length && (
            <section className="panel">
              <h2>En mora</h2>
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Inquilino</th>
                      <th>Inmueble</th>
                      <th>Mes</th>
                      <th>Importe</th>
                      <th>Venció</th>
                      <th />
                    </tr>
                  </thead>
                  <tbody>
                    {late.map((p) => {
                      const c = contract(p.contractId);
                      const phone = state.contacts.find((x) => x.id === c?.contactId)?.phone;
                      return (
                        <tr key={p.id}>
                          <td>{c?.counterpartName}</td>
                          <td>{property(c?.propertyId)?.title}</td>
                          <td>{p.period}</td>
                          <td>{money(p.amount)}</td>
                          <td className="field-error">{shortDate(p.dueDate)}</td>
                          <td className="row">
                            {phone && (
                              <a className="icon-button" target="_blank" rel="noreferrer" aria-label="Recordar por WhatsApp" href={waLink(phone, `Hola, no nos consta el pago de la renta de ${p.period} (${money(p.amount)}). ¿Puedes revisarlo? Gracias. Mari Lozada Real Estate`)}>
                                <MessageCircle size={16} />
                              </a>
                            )}
                            <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => markPaid(p.id, p.amount)}>
                              <Check size={14} />
                              Cobrada
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <section className="panel">
            <div className="row between">
              <h2>Rentas del mes</h2>
              <label className="field compact-field">
                <span className="sr-only">Mes</span>
                <select aria-label="Mes" value={period} onChange={(e) => setPeriod(e.target.value)}>
                  {[...new Set([today.slice(0, 7), ...periods])].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Contrato</th>
                    <th>Inquilino</th>
                    <th>Importe</th>
                    <th>Vence</th>
                    <th>Estado</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {monthPayments.map((p) => {
                    const c = contract(p.contractId);
                    const overdue = !p.paidAt && p.dueDate < today;
                    return (
                      <tr key={p.id}>
                        <td>
                          <Link href={`/contratos?ver=${c?.id}`}>{c?.reference}</Link>
                          <small className="muted d-block">{property(c?.propertyId)?.title}</small>
                        </td>
                        <td>{c?.counterpartName}</td>
                        <td>{money(p.amount)}</td>
                        <td>{shortDate(p.dueDate)}</td>
                        <td>
                          {p.paidAt ? (
                            <span className="badge status-confirmed">Cobrada {shortDate(p.paidAt)}</span>
                          ) : overdue ? (
                            <span className="badge status-pending">Vencida</span>
                          ) : (
                            <span className="badge">Pendiente</span>
                          )}
                        </td>
                        <td>
                          {p.paidAt ? (
                            <button className="text-link" disabled={!!busy} onClick={() => undoPaid(p.id)}>
                              Deshacer
                            </button>
                          ) : (
                            <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => markPaid(p.id, p.amount)}>
                              <Check size={14} />
                              Registrar cobro
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              {!monthPayments.length && (
                <p className="empty-state">Sin cuotas este mes. Se generan desde cada contrato de alquiler firmado («Generar cuotas»).</p>
              )}
            </div>
          </section>
        </>
      )}

      {tab === "comisiones" && (
        <section className="panel">
          <h2>Operaciones ganadas</h2>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Operación</th>
                  <th>Agente</th>
                  <th>Honorarios previstos</th>
                  <th>Cobrados</th>
                  <th>Comisión del agente</th>
                  <th>Pago al agente</th>
                </tr>
              </thead>
              <tbody>
                {won.map((d) => {
                  const agent = state.users.find((u) => u.id === d.agentId);
                  const share = (d.collectedFee ?? 0) * agentsShare(d.agentId);
                  return (
                    <tr key={d.id}>
                      <td>{d.title}</td>
                      <td>{agent?.name ?? "—"}</td>
                      <td>{money(d.expectedFee)}</td>
                      <td>
                        {money(d.collectedFee)}
                        {(d.collectedFee ?? 0) < (d.expectedFee ?? 0) && <small className="field-error d-block">Pendiente {money((d.expectedFee ?? 0) - (d.collectedFee ?? 0))}</small>}
                      </td>
                      <td>
                        {money(share)} <small className="muted">({agent?.commissionPct ?? 0}%)</small>
                      </td>
                      <td>
                        {d.agentPaidAt ? (
                          <span className="badge status-confirmed">Pagada {shortDate(d.agentPaidAt)}</span>
                        ) : (
                          <button className="btn btn-secondary btn-small" disabled={!!busy || !share} onClick={() => payAgent(d.id)}>
                            Marcar pagada
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="muted small">El % de cada agente se configura en Equipo. Comisiones con colaboradores externos: módulo de alianzas (fase 2).</p>
        </section>
      )}

      {tab === "facturas" && (
        <section className="panel">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Número</th>
                  <th>Fecha</th>
                  <th>Cliente</th>
                  <th>Concepto</th>
                  <th>Base</th>
                  <th>Total (IVA {21}%)</th>
                  <th>Estado</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {state.invoices.map((i) => (
                  <tr key={i.id}>
                    <td>
                      <strong>{i.number}</strong>
                    </td>
                    <td>{shortDate(i.date)}</td>
                    <td>{i.customerName}</td>
                    <td className="muted">{i.concept}</td>
                    <td>{money(i.base)}</td>
                    <td>{money(i.base * (1 + i.vatPct / 100))}</td>
                    <td>
                      <span className={`badge ${i.status === "Cobrada" ? "status-confirmed" : i.status === "Emitida" ? "status-pending" : ""}`}>{i.status}</span>
                    </td>
                    <td className="row">
                      <button className="icon-button" aria-label={`Imprimir ${i.number}`} onClick={() => printInvoice(i)}>
                        <Printer size={15} />
                      </button>
                      {i.status === "Emitida" && (
                        <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => run("inv", () => api(`/invoices/${i.id}`, "PATCH", { status: "Cobrada", paidAt: today }), "Factura cobrada.")}>
                          Cobrada
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="muted small">Numeración correlativa MLRE-AAAA-NNNN. Para cumplir Verifactu, la emisión oficial se hará desde el programa de facturación o el servidor (fase 2).</p>
        </section>
      )}
      {invoiceEditor && <InvoiceEditor draft={invoiceEditor} onClose={() => setInvoiceEditor(null)} />}
    </div>
  );
}

function printInvoice(i: Invoice) {
  const w = window.open("", "_blank", "width=820,height=1000");
  if (!w) return;
  const vat = (i.base * i.vatPct) / 100;
  w.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${i.number}</title><style>body{font-family:Arial,sans-serif;color:#13273f;max-width:720px;margin:48px auto;font-size:13px}h1{font-family:Georgia,serif;font-weight:400}table{width:100%;border-collapse:collapse;margin-top:24px}td,th{border-bottom:1px solid #13273f22;padding:10px;text-align:left}td:last-child,th:last-child{text-align:right}.tot{font-size:16px;font-weight:bold}</style></head><body>
  <p style="letter-spacing:2px;font-size:10px">MARI LOZADA REAL ESTATE</p><h1>Factura ${i.number}</h1>
  <p>Fecha: ${i.date}<br>Cliente: ${i.customerName}${i.customerTaxId ? ` · NIF ${i.customerTaxId}` : ""}</p>
  <table><tr><th>Concepto</th><th>Importe</th></tr><tr><td>${i.concept}</td><td>${money(i.base)}</td></tr>
  <tr><td>IVA ${i.vatPct}%</td><td>${money(vat)}</td></tr><tr class="tot"><td>Total</td><td>${money(i.base + vat)}</td></tr></table>
  <p style="margin-top:40px;font-size:10px;color:#13273f99">Documento generado por ML CORE. Datos fiscales del emisor pendientes de configurar.</p></body></html>`);
  w.document.close();
  w.print();
}

function InvoiceEditor({ draft, onClose }: { draft: Partial<Invoice>; onClose: () => void }) {
  const { state } = useCore();
  const { busy, run } = useAction();
  const [i, setI] = useState({
    customerName: draft.customerName ?? "",
    customerTaxId: draft.customerTaxId ?? "",
    dealId: draft.dealId ?? "",
    concept: draft.concept ?? "Honorarios de intermediación inmobiliaria",
    base: draft.base ?? 0,
    vatPct: draft.vatPct ?? 21,
    date: draft.date ?? todayMadrid(),
  });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run("invoice", () => api("/invoices", "POST", { ...i, dealId: i.dealId || undefined }), "Factura emitida.");
    if (ok) onClose();
  };
  return (
    <Modal eyebrow="FACTURA" title="Nueva factura" onClose={onClose} wide={false}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field crm-field-span">
            Operación (opcional)
            <select
              value={i.dealId}
              onChange={(e) => {
                const d = state?.deals.find((x) => x.id === e.target.value);
                setI((x) => ({ ...x, dealId: e.target.value, base: d?.expectedFee ?? x.base, concept: d ? `Honorarios · ${d.title}` : x.concept }));
              }}
            >
              <option value="">—</option>
              {state?.deals.filter((d) => d.result === "Ganada").map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Cliente
            <input value={i.customerName} onChange={(e) => setI({ ...i, customerName: e.target.value })} required />
          </label>
          <label className="field">
            NIF / NIE
            <input value={i.customerTaxId} onChange={(e) => setI({ ...i, customerTaxId: e.target.value })} />
          </label>
          <label className="field crm-field-span">
            Concepto
            <input value={i.concept} onChange={(e) => setI({ ...i, concept: e.target.value })} required />
          </label>
          <label className="field">
            Base imponible (€)
            <input type="number" min={0} step="0.01" value={i.base} onChange={(e) => setI({ ...i, base: Number(e.target.value) })} required />
          </label>
          <label className="field">
            IVA (%)
            <input type="number" min={0} value={i.vatPct} onChange={(e) => setI({ ...i, vatPct: Number(e.target.value) })} />
          </label>
          <label className="field">
            Fecha
            <input type="date" value={i.date} onChange={(e) => setI({ ...i, date: e.target.value })} />
          </label>
        </div>
        <p className="muted">Total: {money(i.base * (1 + i.vatPct / 100))}</p>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy}>
            Emitir factura
          </button>
        </div>
      </form>
    </Modal>
  );
}
