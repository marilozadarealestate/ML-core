import { useMemo, useState } from "react";
import { Link } from "wouter";
import { Download, FileSpreadsheet, Loader2, MessageCircle, Search, Upload, UserPlus } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { LEAD_SOURCES } from "../core/domain";
import { contactToRow, LEAD_COLUMNS, rowsFromSheet, type LeadImportItem, type LeadRow } from "../core/leads";
import { waLink } from "../core/automations";
import type { Contact } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { normalize } from "../lib/format";
import { ContactEditor } from "./Clients";

const TEMPLATE_URL = "/plantillas/plantilla-leads-ml-core.xlsx";
const isLead = (c: Contact) => c.kind !== "Propietario" && c.kind !== "Colaborador" && c.status !== "Archivado";
const daysSince = (iso?: string) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 864e5) : null);

/** Bandeja de leads: hoy viven en WhatsApp; se cargan con la plantilla Excel y se trabajan aquí. */
export function Leads() {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const [q, setQ] = useState("");
  const [rating, setRating] = useState("all");
  const [source, setSource] = useState("all");
  const [agent, setAgent] = useState("all");
  const [status, setStatus] = useState("open");
  const [importing, setImporting] = useState(false);
  const [creating, setCreating] = useState(false);

  const leads = useMemo(() => {
    const n = normalize(q);
    return (state?.contacts ?? [])
      .filter(isLead)
      .filter(
        (c) =>
          (status === "all" || (status === "open" ? !["Cerrado"].includes(c.status) : c.status === status)) &&
          (rating === "all" || (c.qualification?.rating ?? "Sin clasificar") === rating) &&
          (source === "all" || c.source === source) &&
          (agent === "all" || (agent === "none" ? !c.assignedTo : c.assignedTo === agent)) &&
          (!n || normalize([c.name, c.phone, c.email, c.qualification?.propertyOfInterest ?? "", c.qualification?.zone ?? ""].join(" ")).includes(n)),
      )
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [state, q, rating, source, agent, status]);

  if (!state) return null;
  const canEdit = can("manageContacts") || can("edit");
  const userName = (id?: string) => state.users.find((u) => u.id === id)?.name ?? "Sin asignar";
  const all = state.contacts.filter(isLead);
  const unassigned = all.filter((c) => !c.assignedTo).length;

  const exportExcel = async () => {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const header = LEAD_COLUMNS.map((c) => ({ value: c.header, fontWeight: "bold" as const, backgroundColor: "#13273F", color: "#F6EFE6" }));
    const rows = leads.map((c) => {
      const r = contactToRow(c);
      return LEAD_COLUMNS.map((col) => r[col.key] ?? null);
    });
    await writeXlsxFile([header, ...rows], { sheet: "Leads", columns: LEAD_COLUMNS.map((c) => ({ width: c.width })), stickyRowsCount: 1 }).toFile(
      `leads-ml-core-${new Date().toISOString().slice(0, 10)}.xlsx`,
    );
  };
  const assign = (c: Contact, to: string) => run("assign", () => api(`/contacts/${c.id}`, "PATCH", { assignedTo: to || undefined }), "Lead asignado.");

  return (
    <div className="crm-clients">
      <header className="page-head crm-page-head">
        <div>
          <span className="eyebrow">ATC · LEADS</span>
          <h1>Leads</h1>
          <p className="muted">
            Contactos que llegan por WhatsApp, redes, portales o la web. Se cargan con la plantilla Excel: el único dato obligatorio es el número.
          </p>
        </div>
        <div className="crm-header-actions">
          <a className="btn btn-secondary" href={TEMPLATE_URL} download>
            <FileSpreadsheet size={16} />
            Descargar plantilla
          </a>
          <button className="btn btn-secondary" onClick={exportExcel} disabled={!leads.length}>
            <Download size={16} />
            Exportar a Excel
          </button>
          {canEdit && (
            <>
              <button className="btn btn-secondary" onClick={() => setCreating(true)}>
                <UserPlus size={16} />
                Nuevo lead
              </button>
              <button className="btn btn-primary" onClick={() => setImporting(true)}>
                <Upload size={16} />
                Importar Excel
              </button>
            </>
          )}
        </div>
      </header>

      <div className="overview-strip">
        <div>
          <span className="tiny-label">LEADS ACTIVOS</span>
          <strong>
            {all.filter((c) => c.status !== "Cerrado").length}
            <span>contactos</span>
          </strong>
        </div>
        {(["Alta", "Media", "Baja"] as const).map((r) => (
          <button key={r} className={`status-metric ${rating === r ? "active" : ""}`} onClick={() => setRating(rating === r ? "all" : r)}>
            <span className="tiny-label">CLASIFICACIÓN {r.toUpperCase()}</span>
            <strong>{all.filter((c) => c.qualification?.rating === r).length}</strong>
          </button>
        ))}
        <button className={`status-metric ${agent === "none" ? "active" : ""}`} onClick={() => setAgent(agent === "none" ? "all" : "none")}>
          <span className="tiny-label">SIN ASIGNAR</span>
          <strong>{unassigned}</strong>
        </button>
      </div>

      <section className="panel crm-directory">
        <div className="toolbar">
          <label className="search-field">
            <Search size={16} />
            <span className="sr-only">Buscar</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nombre, número, email, inmueble o zona" />
          </label>
          <label className="field compact-field">
            <span className="sr-only">Estado</span>
            <select aria-label="Estado" value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="open">Abiertos</option>
              <option value="Nuevo">Nuevos</option>
              <option value="Activo">Activos</option>
              <option value="En negociación">En negociación</option>
              <option value="Cerrado">Cerrados</option>
              <option value="all">Todos</option>
            </select>
          </label>
          <label className="field compact-field">
            <span className="sr-only">Origen</span>
            <select aria-label="Origen" value={source} onChange={(e) => setSource(e.target.value)}>
              <option value="all">Todos los orígenes</option>
              {[...new Set([...LEAD_SOURCES, ...all.map((c) => c.source).filter(Boolean)])].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field compact-field">
            <span className="sr-only">Agente</span>
            <select aria-label="Agente" value={agent} onChange={(e) => setAgent(e.target.value)}>
              <option value="all">Todos los agentes</option>
              <option value="none">Sin asignar</option>
              {state.users.filter((u) => u.active).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {leads.length ? (
          <div className="table-wrap">
            <table className="data-table crm-client-table">
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Interés</th>
                  <th>Clasificación</th>
                  <th>Origen</th>
                  <th>Estado WhatsApp</th>
                  <th>Último contacto</th>
                  <th>Agente</th>
                  <th>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {leads.map((c) => {
                  const qf = c.qualification ?? {};
                  const idle = daysSince(c.lastFollowupAt ?? c.history[0]?.at ?? c.createdAt);
                  return (
                    <tr key={c.id}>
                      <td>
                        <Link className="crm-contact-link" href={`/clientes/360/${c.id}`}>
                          <strong>{c.name}</strong>
                          <span className="muted">{c.phone || c.email || "Sin datos"}</span>
                        </Link>
                      </td>
                      <td>
                        {qf.interest ?? "—"}
                        {qf.propertyOfInterest && <small className="muted d-block">{qf.propertyOfInterest}</small>}
                      </td>
                      <td>{qf.rating ? <span className={`badge rating-${qf.rating.toLowerCase()}`}>{qf.rating}</span> : <span className="muted">—</span>}</td>
                      <td>{c.source || "—"}</td>
                      <td>{qf.leadStatus ?? <span className="muted">—</span>}</td>
                      <td className={idle !== null && idle >= state.settings.coldLeadDays ? "cold" : ""}>{idle === null ? "—" : idle === 0 ? "Hoy" : `Hace ${idle} días`}</td>
                      <td>
                        {canEdit ? (
                          <select className="inline-select" aria-label={`Agente de ${c.name}`} value={c.assignedTo ?? ""} disabled={!!busy} onChange={(e) => assign(c, e.target.value)}>
                            <option value="">Sin asignar</option>
                            {state.users.filter((u) => u.active).map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.name}
                              </option>
                            ))}
                          </select>
                        ) : (
                          userName(c.assignedTo)
                        )}
                      </td>
                      <td>
                        {c.phone && (
                          <a className="icon-button" href={waLink(c.phone, `Hola ${c.name.split(" ")[0]}, te escribo de Mari Lozada Real Estate.`)} target="_blank" rel="noreferrer" aria-label={`WhatsApp a ${c.name}`}>
                            <MessageCircle size={16} />
                          </a>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <FileSpreadsheet size={22} />
            <p>No hay leads con estos filtros.</p>
          </div>
        )}
      </section>

      {importing && <LeadImport onClose={() => setImporting(false)} />}
      {creating && <ContactEditor onClose={() => setCreating(false)} />}
    </div>
  );
}

function LeadImport({ onClose }: { onClose: () => void }) {
  const { busy, run } = useAction();
  const [file, setFile] = useState<string>("");
  const [rows, setRows] = useState<LeadRow[]>([]);
  const [firstLine, setFirstLine] = useState(2);
  const [items, setItems] = useState<LeadImportItem[] | null>(null);
  const [warning, setWarning] = useState("");
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [result, setResult] = useState<{ created: number; updated: number; errors: number } | null>(null);

  const read = async (f?: File) => {
    if (!f) return;
    setReading(true);
    setError("");
    setWarning("");
    setItems(null);
    setResult(null);
    try {
      let sheet: unknown[][];
      if (/\.csv$/i.test(f.name)) {
        const text = await f.text();
        const sep = text.split("\n")[0].includes(";") ? ";" : ",";
        sheet = text.split(/\r?\n/).map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, "").trim()));
      } else {
        const { default: readXlsxFile } = await import("read-excel-file/browser");
        const sheets = await readXlsxFile(f);
        const leadsSheet = sheets.find((s) => normalize(s.sheet) === "leads") ?? sheets[0];
        sheet = leadsSheet.data as unknown[][];
      }
      const parsed = rowsFromSheet(sheet);
      if (parsed.unknownHeaders.length) setWarning(`Columnas que no se importan: ${parsed.unknownHeaders.join(", ")}.`);
      if (!parsed.rows.length) setWarning("El archivo no tiene filas con datos: rellena al menos el número de cada contacto.");
      setFile(f.name);
      setRows(parsed.rows);
      setFirstLine(parsed.headerRow + 2);
      setItems(await api<LeadImportItem[]>("/contacts/import/preview", "POST", { rows: parsed.rows, firstLine: parsed.headerRow + 2 }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo leer el archivo.");
    } finally {
      setReading(false);
    }
  };

  const commit = () =>
    run("import", async () => setResult(await api("/contacts/import/commit", "POST", { rows, firstLine })), "Importación completada.");

  const count = (a: LeadImportItem["action"]) => items?.filter((i) => i.action === a).length ?? 0;

  return (
    <Modal eyebrow="IMPORTAR LEADS" title="Cargar plantilla Excel" onClose={onClose} className="crm-modal">
      {!result ? (
        <>
          <ol className="import-steps">
            <li>
              Descarga la <a href={TEMPLATE_URL} download>plantilla</a> (o usa la que ya tenéis: se reconocen las mismas columnas).
            </li>
            <li>Una fila por contacto. Solo el <strong>número</strong> es obligatorio; el resto, lo que el contacto haya respondido.</li>
            <li>Si el número ya existe, el lead se actualiza; si no, se crea con su tarea de primera respuesta y se asigna a un agente por zona.</li>
          </ol>
          <label className="dropzone">
            {reading ? <Loader2 className="spin" /> : <Upload />}
            <strong>{file || "Elige el archivo .xlsx o .csv"}</strong>
            <span className="muted">Se lee en tu navegador; nada se guarda hasta que confirmes.</span>
            <input className="sr-only" type="file" accept=".xlsx,.csv" onChange={(e) => read(e.target.files?.[0])} />
          </label>
          {error && (
            <p className="notice" role="alert">
              {error}
            </p>
          )}
          {warning && <p className="notice">{warning}</p>}
          {items && (
            <>
              <div className="overview-strip">
                <div>
                  <span className="tiny-label">FILAS</span>
                  <strong>{items.length}</strong>
                </div>
                <div className="status-metric">
                  <span className="tiny-label">NUEVOS</span>
                  <strong>{count("crear")}</strong>
                </div>
                <div className="status-metric">
                  <span className="tiny-label">SE ACTUALIZAN</span>
                  <strong>{count("actualizar")}</strong>
                </div>
                <div className="status-metric">
                  <span className="tiny-label">CON ERROR</span>
                  <strong>{count("error")}</strong>
                </div>
              </div>
              <div className="table-wrap import-preview">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Fila</th>
                      <th>Número</th>
                      <th>Nombre</th>
                      <th>Interés</th>
                      <th>Resultado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((i) => (
                      <tr key={i.line} className={i.action === "error" ? "row-error" : ""}>
                        <td>{i.line}</td>
                        <td>{i.row.phone ?? "—"}</td>
                        <td>{i.row.name ?? "—"}</td>
                        <td>{i.row.interest ?? "—"}</td>
                        <td>
                          {i.action === "error" ? (
                            <span className="field-error">{i.error}</span>
                          ) : i.action === "crear" ? (
                            <span className="badge status-confirmed">Nuevo lead</span>
                          ) : (
                            <span className="badge status-pending">Actualiza: {i.changes?.length ? `${i.changes.length} campos` : "sin cambios"}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
          <div className="form-actions">
            <button className="btn btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button className="btn btn-primary" disabled={!items || !!busy || count("crear") + count("actualizar") === 0} onClick={commit}>
              {busy ? <Loader2 size={16} className="spin" /> : <Upload size={16} />}
              Importar {count("crear") + count("actualizar")} leads
            </button>
          </div>
        </>
      ) : (
        <>
          <div className="empty-state">
            <h2>Importación completada</h2>
            <p>
              {result.created} leads nuevos · {result.updated} actualizados{result.errors ? ` · ${result.errors} filas con error no importadas` : ""}.
            </p>
            <p className="muted">Cada lead nuevo tiene su tarea «Primera respuesta» en la agenda de su agente.</p>
          </div>
          <div className="form-actions">
            <button className="btn btn-primary" onClick={onClose}>
              Ver leads
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
