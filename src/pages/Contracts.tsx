import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useSearch } from "wouter";
import { FileSignature, FileText, PenLine, Plus, Printer, Search } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { CONTRACT_STATUSES, CONTRACT_TYPES } from "../core/domain";
import { contractText, isRental } from "../core/contracts";
import type { Contract, ContractType } from "../core/types";
import { Modal } from "../components/Modal";
import { DocumentList } from "../components/Documents";
import { api } from "../lib/api";
import { formatDate, money, normalize, shortDate, todayMadrid } from "../lib/format";

const daysTo = (d?: string) => (d ? Math.round((Date.parse(d.slice(0, 10)) - Date.parse(todayMadrid())) / 864e5) : null);

export function Contracts() {
  const { state, can } = useCore();
  const search = useSearch();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [type, setType] = useState("all");
  const [editor, setEditor] = useState<Contract | { dealId?: string } | null>(null);
  const [viewing, setViewing] = useState<Contract | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(search);
    if (p.get("nuevo") !== null) setEditor({ dealId: p.get("nuevo") || undefined });
    const v = p.get("ver");
    if (v && state) setViewing(state.contracts.find((c) => c.id === v) ?? null);
  }, [search, state]);

  useEffect(() => {
    if (viewing && state) setViewing(state.contracts.find((c) => c.id === viewing.id) ?? null);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const n = normalize(q);
    return (state?.contracts ?? []).filter(
      (c) =>
        (status === "all" || c.status === status) &&
        (type === "all" || c.type === type) &&
        (!n || normalize([c.reference, c.counterpartName, c.ownerName, state?.properties.find((p) => p.id === c.propertyId)?.title ?? ""].join(" ")).includes(n)),
    );
  }, [state, q, status, type]);

  if (!state) return null;
  const active = state.contracts.filter((c) => c.status === "Firmado");
  const expiring = active.filter((c) => {
    const d = daysTo(c.endDate);
    return d !== null && d <= state.settings.contractNoticeDays;
  });

  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">CONTRATOS Y DOCUMENTOS</span>
          <h1>Contratos</h1>
          <p className="muted">Arrendamientos, compraventas, arras y encargos. Firmas, vencimientos y renovaciones.</p>
        </div>
        {can("edit") && (
          <button className="btn btn-primary" onClick={() => setEditor({})}>
            <Plus size={16} />
            Nuevo contrato
          </button>
        )}
      </header>

      <div className="overview-strip">
        <div>
          <span className="tiny-label">VIGENTES</span>
          <strong>
            {active.length}
            <span>firmados</span>
          </strong>
        </div>
        <button className={`status-metric ${status === "Pendiente de firma" ? "active" : ""}`} onClick={() => setStatus(status === "Pendiente de firma" ? "all" : "Pendiente de firma")}>
          <span className="tiny-label">PENDIENTES DE FIRMA</span>
          <strong>{state.contracts.filter((c) => c.status === "Pendiente de firma").length}</strong>
        </button>
        <div className="status-metric">
          <span className="tiny-label">VENCEN EN {state.settings.contractNoticeDays} DÍAS</span>
          <strong>{expiring.length}</strong>
        </div>
        <div className="status-metric">
          <span className="tiny-label">RENTA MENSUAL GESTIONADA</span>
          <strong>{money(active.filter((c) => isRental(c.type)).reduce((a, c) => a + (c.amount ?? 0), 0))}</strong>
        </div>
      </div>

      <section className="panel">
        <div className="toolbar">
          <label className="search-field">
            <Search size={16} />
            <span className="sr-only">Buscar</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Referencia, inquilino, propietario o inmueble" />
          </label>
          <label className="field compact-field">
            <span className="sr-only">Estado</span>
            <select aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="all">Todos los estados</option>
              {CONTRACT_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field compact-field">
            <span className="sr-only">Tipo</span>
            <select aria-label="Tipo" value={type} onChange={(e) => setType(e.target.value)}>
              <option value="all">Todos los tipos</option>
              {CONTRACT_TYPES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Contrato</th>
                <th>Inmueble</th>
                <th>Contraparte</th>
                <th>Importe</th>
                <th>Vigencia</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              {list.map((c) => {
                const p = state.properties.find((x) => x.id === c.propertyId);
                const unit = p?.units?.find((u) => u.id === c.unitId);
                const left = daysTo(c.endDate);
                return (
                  <tr key={c.id}>
                    <td>
                      <button className="text-link" onClick={() => setViewing(c)}>
                        <strong>{c.reference}</strong>
                      </button>
                      <small className="muted d-block">{c.type}</small>
                    </td>
                    <td>
                      {p ? `${p.reference} · ${p.title}` : "—"}
                      {unit && <small className="muted d-block">{unit.name}</small>}
                    </td>
                    <td>{c.counterpartName}</td>
                    <td>
                      {money(c.amount)}
                      {isRental(c.type) ? "/mes" : ""}
                    </td>
                    <td>
                      {shortDate(c.startDate)} → {shortDate(c.endDate)}
                      {c.status === "Firmado" && left !== null && left <= state.settings.contractNoticeDays && (
                        <small className={`d-block ${left <= 30 ? "field-error" : "muted"}`}>{left < 0 ? `Vencido hace ${-left} días` : `Vence en ${left} días`}</small>
                      )}
                    </td>
                    <td>
                      <span className={`badge ${c.status === "Firmado" ? "status-confirmed" : c.status === "Pendiente de firma" || c.status === "Borrador" ? "status-pending" : ""}`}>{c.status}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!list.length && <p className="empty-state">No hay contratos con estos filtros.</p>}
        </div>
      </section>

      {viewing && (
        <ContractView
          c={viewing}
          onClose={() => setViewing(null)}
          onEdit={() => {
            setEditor(viewing);
            setViewing(null);
          }}
        />
      )}
      {editor && <ContractEditor contract={"id" in editor ? (editor as Contract) : undefined} dealId={"id" in editor ? undefined : editor.dealId} onClose={() => setEditor(null)} />}
    </div>
  );
}

function ContractView({ c, onClose, onEdit }: { c: Contract; onClose: () => void; onEdit: () => void }) {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const p = state?.properties.find((x) => x.id === c.propertyId);
  const text = contractText(c, p);
  const payments = state?.payments.filter((x) => x.contractId === c.id) ?? [];

  const print = () => {
    const w = window.open("", "_blank", "width=820,height=1000");
    if (!w) return;
    w.document.write(
      `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${c.reference}</title><style>body{font-family:Georgia,serif;max-width:720px;margin:48px auto;color:#13273f;line-height:1.6;font-size:13px}pre{white-space:pre-wrap;font-family:inherit}header{display:flex;justify-content:space-between;border-bottom:1px solid #13273f33;padding-bottom:12px;margin-bottom:24px;font-family:Arial,sans-serif;font-size:10px;letter-spacing:1.5px}footer{margin-top:40px;font-family:Arial,sans-serif;font-size:9px;color:#13273f99}</style></head><body><header><span>MARI LOZADA REAL ESTATE</span><span>${c.reference}</span></header><pre>${text.replace(/</g, "&lt;")}</pre><footer>Borrador generado por ML CORE. Revisar por asesor legal antes de firmar.</footer></body></html>`,
    );
    w.document.close();
    w.focus();
    w.print();
  };
  const sign = (index: number) => run("sign", () => api(`/contracts/${c.id}/sign`, "POST", { index }), "Firma registrada.");
  const schedule = () =>
    run(
      "schedule",
      async () => {
        const r = await api<{ created: number }>(`/contracts/${c.id}/schedule`, "POST", {});
        if (!r.created) throw new Error("Las cuotas de este contrato ya estaban generadas.");
      },
      "Cuotas de alquiler generadas en Finanzas.",
    );
  const setStatus = (status: Contract["status"]) => run("status", () => api(`/contracts/${c.id}`, "PATCH", { status }), `Contrato ${status.toLowerCase()}.`);

  return (
    <Modal eyebrow={`${c.type.toUpperCase()} · ${c.status.toUpperCase()}`} title={c.reference} onClose={onClose}>
      <div className="contract-layout">
        <pre className="contract-text">{text}</pre>
        <aside className="stack">
          <section className="panel compact-panel">
            <span className="eyebrow">FIRMAS</span>
            {c.signatures.map((s, i) => (
              <div key={i} className="signature-row">
                <div>
                  <strong>{s.name}</strong>
                  <small className="muted d-block">{s.party}</small>
                </div>
                {s.signedAt ? (
                  <span className="badge status-confirmed">Firmado {shortDate(s.signedAt)}</span>
                ) : can("edit") ? (
                  <button className="btn btn-secondary btn-small" disabled={!!busy} onClick={() => sign(i)}>
                    <PenLine size={14} />
                    Registrar firma
                  </button>
                ) : (
                  <span className="badge status-pending">Pendiente</span>
                )}
              </div>
            ))}
            <p className="muted small">La firma electrónica con validez legal (Signaturit, DocuSign…) se conecta en la fase de servidor.</p>
          </section>
          <section className="panel compact-panel">
            <span className="eyebrow">DATOS</span>
            <dl className="details-list">
              <div>
                <dt className="muted">Inicio</dt>
                <dd>{formatDate(c.startDate)}</dd>
              </div>
              <div>
                <dt className="muted">Fin</dt>
                <dd>{formatDate(c.endDate)}</dd>
              </div>
              <div>
                <dt className="muted">Importe</dt>
                <dd>{money(c.amount)}</dd>
              </div>
              <div>
                <dt className="muted">{isRental(c.type) ? "Fianza" : c.type.startsWith("Encargo") ? "Honorarios" : "Arras / señal"}</dt>
                <dd>{money(c.deposit ?? null)}</dd>
              </div>
              {isRental(c.type) && (
                <div>
                  <dt className="muted">Renovación</dt>
                  <dd>{c.autoRenew ? `Prórroga automática · preaviso ${c.noticeDays ?? 30} días` : "Sin prórroga automática"}</dd>
                </div>
              )}
            </dl>
            {isRental(c.type) && can("confidential") && (
              <p className="muted small">
                {payments.length} cuotas generadas · {payments.filter((x) => x.paidAt).length} cobradas
              </p>
            )}
          </section>
          <section className="panel compact-panel">
            <span className="eyebrow">DOCUMENTOS DEL CONTRATO</span>
            <DocumentList
              docs={c.documents ?? []}
              canEdit={can("edit")}
              onChange={(documents) => run("docs", () => api(`/contracts/${c.id}`, "PATCH", { documents }), "Documentos guardados.")}
            />
          </section>
        </aside>
      </div>
      <footer className="form-actions">
        <button className="btn btn-secondary" onClick={print}>
          <Printer size={16} />
          Imprimir / PDF
        </button>
        {can("edit") && c.status === "Borrador" && (
          <button className="btn btn-secondary" onClick={() => setStatus("Pendiente de firma")} disabled={!!busy}>
            <FileSignature size={16} />
            Enviar a firma
          </button>
        )}
        {can("edit") && c.status === "Firmado" && (
          <button className="btn btn-secondary" onClick={() => setStatus("Finalizado")} disabled={!!busy}>
            Finalizar
          </button>
        )}
        {can("confidential") && isRental(c.type) && c.status === "Firmado" && (
          <button className="btn btn-secondary" onClick={schedule} disabled={!!busy}>
            Generar cuotas de alquiler
          </button>
        )}
        {can("edit") && (
          <button className="btn btn-primary" onClick={onEdit}>
            Editar
          </button>
        )}
      </footer>
    </Modal>
  );
}

function ContractEditor({ contract, dealId, onClose }: { contract?: Contract; dealId?: string; onClose: () => void }) {
  const { state } = useCore();
  const { busy, run } = useAction();
  const deal = state?.deals.find((d) => d.id === (contract?.dealId ?? dealId));
  const dealContact = state?.contacts.find((c) => c.id === deal?.contactId);
  const dealProperty = state?.properties.find((p) => p.id === deal?.propertyId);
  const today = todayMadrid();
  const inAYear = `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`;
  const [c, setC] = useState({
    type: (contract?.type ?? (deal?.operation === "Venta" ? "Contrato de arras" : deal?.unitId ? "Arrendamiento de habitación" : "Arrendamiento de vivienda")) as ContractType,
    status: contract?.status ?? "Borrador",
    propertyId: contract?.propertyId ?? deal?.propertyId ?? "",
    unitId: contract?.unitId ?? deal?.unitId ?? "",
    contactId: contract?.contactId ?? deal?.contactId ?? "",
    dealId: contract?.dealId ?? dealId ?? "",
    ownerName: contract?.ownerName ?? dealProperty?.owners[0]?.name ?? "",
    counterpartName: contract?.counterpartName ?? dealContact?.name ?? "",
    counterpartId: contract?.counterpartId ?? "",
    startDate: contract?.startDate ?? today,
    endDate: contract?.endDate ?? inAYear,
    amount: contract?.amount ?? deal?.amount ?? null,
    deposit: contract?.deposit ?? deal?.amount ?? null,
    paymentDay: contract?.paymentDay ?? 5,
    autoRenew: contract?.autoRenew ?? true,
    noticeDays: contract?.noticeDays ?? 30,
    clauses: contract?.clauses ?? "",
  });
  const set = <K extends keyof typeof c>(k: K, v: (typeof c)[K]) => setC((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === "" ? null : Number(v));
  const p = state?.properties.find((x) => x.id === c.propertyId);
  const rental = isRental(c.type);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const signatures =
      contract?.signatures ??
      [
        { party: "Propiedad", name: c.ownerName },
        { party: rental ? "Arrendatario" : c.type.startsWith("Encargo") ? "Agencia" : "Comprador", name: c.counterpartName },
      ];
    const body = { ...c, unitId: c.unitId || undefined, contactId: c.contactId || undefined, dealId: c.dealId || undefined, signatures };
    const ok = await run("contract", () => (contract ? api(`/contracts/${contract.id}`, "PATCH", body) : api("/contracts", "POST", body)), contract ? "Contrato guardado." : "Borrador de contrato creado.");
    if (ok) onClose();
  };

  return (
    <Modal eyebrow="CONTRATO" title={contract ? contract.reference : "Nuevo contrato"} onClose={onClose}>
      <form onSubmit={submit}>
        <p className="notice">
          <FileText size={16} />
          Se genera un borrador con cláusulas estándar (LAU / Código Civil). Debe revisarlo el asesor legal antes de firmar.
        </p>
        <div className="form-grid">
          <label className="field">
            Tipo de contrato
            <select value={c.type} onChange={(e) => set("type", e.target.value as ContractType)}>
              {CONTRACT_TYPES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Estado
            <select value={c.status} onChange={(e) => set("status", e.target.value as Contract["status"])}>
              {CONTRACT_STATUSES.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Inmueble
            <select value={c.propertyId} onChange={(e) => set("propertyId", e.target.value)} required>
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
              <select value={c.unitId} onChange={(e) => set("unitId", e.target.value)}>
                <option value="">Inmueble completo</option>
                {p.units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} · {money(u.price)}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="field">
            Propietario/a
            <input value={c.ownerName} onChange={(e) => set("ownerName", e.target.value)} required />
          </label>
          <label className="field">
            Cliente del CRM
            <select
              value={c.contactId}
              onChange={(e) => {
                const ct = state?.contacts.find((x) => x.id === e.target.value);
                setC((x) => ({ ...x, contactId: e.target.value, counterpartName: ct?.name ?? x.counterpartName }));
              }}
            >
              <option value="">—</option>
              {state?.contacts.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {rental ? "Arrendatario/a" : c.type.startsWith("Encargo") ? "Agencia" : "Comprador/a"}
            <input value={c.counterpartName} onChange={(e) => set("counterpartName", e.target.value)} required />
          </label>
          <label className="field">
            DNI / NIE / pasaporte
            <input value={c.counterpartId} onChange={(e) => set("counterpartId", e.target.value)} />
          </label>
          <label className="field">
            Fecha de inicio
            <input type="date" value={c.startDate} onChange={(e) => set("startDate", e.target.value)} required />
          </label>
          <label className="field">
            {rental ? "Fecha de fin" : c.type.startsWith("Encargo") ? "Fin del encargo" : "Fecha límite de escritura"}
            <input type="date" value={c.endDate} onChange={(e) => set("endDate", e.target.value)} />
          </label>
          <label className="field">
            {rental ? "Renta mensual (€)" : "Precio (€)"}
            <input type="number" min={0} value={c.amount ?? ""} onChange={(e) => set("amount", num(e.target.value))} />
          </label>
          <label className="field">
            {rental ? "Fianza (€)" : c.type.startsWith("Encargo") ? "Honorarios (€)" : "Arras / señal (€)"}
            <input type="number" min={0} value={c.deposit ?? ""} onChange={(e) => set("deposit", num(e.target.value))} />
          </label>
          {rental && (
            <>
              <label className="field">
                Día de pago
                <input type="number" min={1} max={28} value={c.paymentDay} onChange={(e) => set("paymentDay", Number(e.target.value))} />
              </label>
              <label className="field">
                Preaviso (días)
                <input type="number" min={0} value={c.noticeDays} onChange={(e) => set("noticeDays", Number(e.target.value))} />
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={c.autoRenew} onChange={(e) => set("autoRenew", e.target.checked)} />
                Prórroga automática
              </label>
            </>
          )}
          <label className="field crm-field-span">
            Cláusulas adicionales
            <textarea rows={4} value={c.clauses} onChange={(e) => set("clauses", e.target.value)} placeholder="Gastos incluidos, mascotas, inventario de muebles…" />
          </label>
        </div>
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy}>
            {contract ? "Guardar" : "Crear borrador"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
