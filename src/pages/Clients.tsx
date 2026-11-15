import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { Pencil, Plus, Search, Users } from "lucide-react";
import { toast } from "sonner";
import { useAction, useCore } from "../core/context";
import { CONTACT_KINDS, CONTACT_STATUSES, FEATURES, LEAD_SOURCES, OPERATIONS, TYPOLOGIES } from "../core/domain";
import type { Contact, Demand, LeadQualification } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { money, normalize, shortDate } from "../lib/format";

const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);

export function Clients() {
  const { state, can } = useCore();
  const search = useSearch();
  const [, navigate] = useLocation();
  const [tab, setTab] = useState<"clients" | "demands">("clients");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [contactEditor, setContactEditor] = useState<Contact | "new" | null>(null);
  const [demandEditor, setDemandEditor] = useState<Demand | "new" | null>(null);

  useEffect(() => {
    const p = new URLSearchParams(search);
    if (p.get("crear") === "cliente") setContactEditor("new");
    if (p.get("crear") === "demanda") {
      setTab("demands");
      setDemandEditor("new");
    }
  }, [search]);

  const contacts = useMemo(() => {
    const n = normalize(q);
    return (state?.contacts ?? []).filter(
      (c) =>
        (status === "all" || c.status === status) &&
        (!n || normalize([c.name, c.email, c.phone, c.source, c.tags.join(" ")].join(" ")).includes(n)),
    );
  }, [state, q, status]);

  const demands = useMemo(() => {
    const n = normalize(q);
    return (state?.demands ?? []).filter((d) => {
      const c = state?.contacts.find((x) => x.id === d.contactId);
      return !n || normalize([c?.name ?? "", d.zones.join(" "), d.operation, d.requiredTypes.join(" ")].join(" ")).includes(n);
    });
  }, [state, q]);

  if (!state) return <div className="crm-clients panel"><p className="muted">Cargando ML CORE…</p></div>;
  const userName = (id?: string) => state.users.find((u) => u.id === id)?.name ?? "Sin asignar";
  const canContacts = can("manageContacts") || can("edit");
  const canDemands = can("manageDemands") || can("edit");

  return (
    <div className="crm-clients">
      <header className="page-head crm-page-head">
        <div>
          <span className="eyebrow">CRM · CLIENTES</span>
          <h1>Clientes y demandas</h1>
          <p className="muted">Contactos, búsquedas activas y seguimiento. Cada demanda se cruza con la cartera.</p>
        </div>
        <div className="crm-header-actions">
          <Link className="btn btn-secondary" href="/clientes/coincidencias">
            Ver coincidencias
          </Link>
          {canDemands && (
            <button className="btn btn-secondary" onClick={() => setDemandEditor("new")}>
              <Plus size={16} />
              Nueva demanda
            </button>
          )}
          {canContacts && (
            <button className="btn btn-primary" onClick={() => setContactEditor("new")}>
              <Plus size={16} />
              Nuevo cliente
            </button>
          )}
        </div>
      </header>

      <section className="panel crm-directory">
        <div className="tabs" role="tablist" aria-label="Vistas de clientes y demandas">
          <button className={`tab ${tab === "clients" ? "active" : ""}`} role="tab" aria-selected={tab === "clients"} type="button" onClick={() => setTab("clients")}>
            Clientes <span>{state.contacts.length}</span>
          </button>
          <button className={`tab ${tab === "demands" ? "active" : ""}`} role="tab" aria-selected={tab === "demands"} type="button" onClick={() => setTab("demands")}>
            Demandas <span>{state.demands.filter((d) => d.active).length}</span>
          </button>
        </div>
        <div className="toolbar">
          <label className="search-field">
            <Search size={16} />
            <span className="sr-only">Buscar</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "clients" ? "Nombre, email, teléfono u origen" : "Cliente, zona u operación"} />
          </label>
          {tab === "clients" && (
            <label className="field compact-field">
              <span className="sr-only">Estado comercial</span>
              <select aria-label="Estado comercial" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="all">Todos los estados</option>
                {CONTACT_STATUSES.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
          )}
        </div>

        {tab === "clients" ? (
          contacts.length ? (
            <div className="table-wrap">
              <table className="data-table crm-client-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Tipo</th>
                    <th>Estado</th>
                    <th>Origen</th>
                    <th>Responsable</th>
                    <th>Próxima acción</th>
                    <th>
                      <span className="sr-only">Acciones</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {contacts.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <Link className="crm-contact-link" href={`/clientes/360/${c.id}`}>
                          <strong>{c.name}</strong>
                          <span className="muted">{c.email || c.phone || "Sin datos de contacto"}</span>
                        </Link>
                      </td>
                      <td>{c.kind}</td>
                      <td>
                        <span className="badge">{c.status}</span>
                      </td>
                      <td>{c.source}</td>
                      <td>{userName(c.assignedTo)}</td>
                      <td>{c.nextAction ? `${shortDate(c.nextAction.date)} · ${c.nextAction.title}` : <span className="muted">Sin programar</span>}</td>
                      <td>
                        {canContacts && (
                          <button className="icon-button" aria-label={`Editar ${c.name}`} onClick={() => setContactEditor(c)}>
                            <Pencil size={15} />
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <Users size={22} />
              <p>No hay clientes que coincidan con la búsqueda.</p>
            </div>
          )
        ) : demands.length ? (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Cliente</th>
                  <th>Operación</th>
                  <th>Presupuesto</th>
                  <th>Zonas</th>
                  <th>Tipos</th>
                  <th>Mínimos</th>
                  <th>Estado</th>
                  <th>
                    <span className="sr-only">Acciones</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {demands.map((d) => {
                  const c = state.contacts.find((x) => x.id === d.contactId);
                  return (
                    <tr key={d.id}>
                      <td>
                        <button className="text-link" type="button" onClick={() => c && navigate(`/clientes/360/${c.id}`)}>
                          {c?.name ?? "Cliente no disponible"}
                        </button>
                      </td>
                      <td>{d.operation}</td>
                      <td>{money(d.budget)}</td>
                      <td>{d.anyZone ? "Cualquiera" : d.zones.join(", ") || "Sin definir"}</td>
                      <td>{d.anyType ? "Cualquiera" : d.requiredTypes.join(", ") || "Sin definir"}</td>
                      <td>
                        {[d.minBedrooms ? `${d.minBedrooms} hab.` : "", d.minArea ? `${d.minArea} m²` : "", ...d.requiredFeatures].filter(Boolean).join(" · ") || "—"}
                      </td>
                      <td>
                        <span className="badge">{d.active ? "Activa" : "Inactiva"}</span>
                      </td>
                      <td>
                        {canDemands && (
                          <button className="icon-button" aria-label="Editar demanda" onClick={() => setDemandEditor(d)}>
                            <Pencil size={15} />
                          </button>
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
            <Users size={22} />
            <p>No hay demandas que coincidan con la búsqueda.</p>
          </div>
        )}
      </section>

      {contactEditor && <ContactEditor contact={contactEditor === "new" ? undefined : contactEditor} onClose={() => setContactEditor(null)} />}
      {demandEditor && <DemandEditor demand={demandEditor === "new" ? undefined : demandEditor} onClose={() => setDemandEditor(null)} />}
    </div>
  );
}

export function ContactEditor({ contact, onClose }: { contact?: Contact; onClose: () => void }) {
  const { state, session } = useCore();
  const { busy, run } = useAction();
  const [c, setC] = useState({
    name: contact?.name ?? "",
    kind: contact?.kind ?? "Inquilino",
    email: contact?.email ?? "",
    phone: contact?.phone ?? "",
    language: contact?.language ?? "Español",
    nationality: contact?.nationality ?? "",
    status: contact?.status ?? "Nuevo",
    assignedTo: contact?.assignedTo ?? session?.user.id ?? "",
    source: contact?.source ?? "",
    tags: contact?.tags.join(", ") ?? "",
    consent: contact?.consent ?? false,
  });
  const [q, setQ] = useState<LeadQualification>(() => ({ ...(contact?.qualification ?? {}) }));
  const setQf = (k: keyof LeadQualification, v: string) => setQ((x) => ({ ...x, [k]: k === "budget" ? (v === "" ? null : Number(v)) : v || undefined }));
  const set = (k: keyof typeof c, v: string | boolean) => setC((x) => ({ ...x, [k]: v }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!c.phone.trim() && !c.email.trim()) {
      toast.error("Indica al menos un teléfono o un email.");
      return;
    }
    const body = { ...c, name: c.name.trim() || `Lead ${c.phone || c.email}`, tags: list(c.tags), qualification: q };
    const ok = await run(
      "contact",
      async () => {
        if (contact) return api(`/contacts/${contact.id}`, "PATCH", body);
        const created = await api<Contact>("/contacts", "POST", body);
        // Igual que el original: al crear un lead se prepara la tarea de primera respuesta.
        await api("/tasks", "POST", {
          title: `Primera respuesta a ${created.name}`,
          date: new Date().toISOString().slice(0, 10),
          type: "Llamada",
          priority: "Alta",
          contactId: created.id,
          assignedTo: created.assignedTo,
        });
        return created;
      },
      contact ? "Cliente actualizado." : "Cliente creado con su tarea de primera respuesta.",
    );
    if (ok) onClose();
  };

  return (
    <Modal eyebrow="CLIENTE" title={contact ? contact.name : "Nuevo cliente"} onClose={onClose} wide={false} className="crm-modal">
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field">
            Nombre
            <input value={c.name} onChange={(e) => set("name", e.target.value)} placeholder="Opcional si hay teléfono" />
          </label>
          <label className="field">
            Tipo
            <select value={c.kind} onChange={(e) => set("kind", e.target.value)}>
              {CONTACT_KINDS.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Email (opcional)
            <input type="email" value={c.email} onChange={(e) => set("email", e.target.value)} />
          </label>
          <label className="field">
            Teléfono / WhatsApp
            <input value={c.phone} onChange={(e) => set("phone", e.target.value)} />
          </label>
          <label className="field">
            Idioma
            <select value={c.language} onChange={(e) => set("language", e.target.value)}>
              {["Español", "Inglés", "Francés", "Alemán", "Neerlandés", "Italiano"].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Nacionalidad
            <input value={c.nationality} onChange={(e) => set("nationality", e.target.value)} />
          </label>
          <label className="field">
            Estado comercial
            <select value={c.status} onChange={(e) => set("status", e.target.value)}>
              {CONTACT_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Responsable
            <select value={c.assignedTo} onChange={(e) => set("assignedTo", e.target.value)}>
              {state?.users.filter((u) => u.active).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Origen del lead
            <input list="lead-sources" value={c.source} onChange={(e) => set("source", e.target.value)} placeholder="WhatsApp, Facebook, referido…" />
            <datalist id="lead-sources">
              {LEAD_SOURCES.map((s) => (
                <option key={s} value={s} />
              ))}
            </datalist>
          </label>
          <label className="field">
            Etiquetas (separadas por coma)
            <input value={c.tags} onChange={(e) => set("tags", e.target.value)} placeholder="Relocation, inversión" />
          </label>
          <fieldset className="crm-field-span qualification">
            <legend>Cualificación (opcional)</legend>
            <div className="form-grid">
              <label className="field">
                Interés
                <select value={q.interest ?? ""} onChange={(e) => setQf("interest", e.target.value)}>
                  <option value="">—</option>
                  <option>Alquiler</option>
                  <option>Venta</option>
                </select>
              </label>
              <label className="field">
                Clasificación
                <select value={q.rating ?? ""} onChange={(e) => setQf("rating", e.target.value)}>
                  <option value="">—</option>
                  <option>Alta</option>
                  <option>Media</option>
                  <option>Baja</option>
                </select>
              </label>
              <label className="field">
                Presupuesto máx. (€)
                <input type="number" min={0} value={q.budget ?? ""} onChange={(e) => setQf("budget", e.target.value)} />
              </label>
              <label className="field">
                Zona de interés
                <input value={q.zone ?? ""} onChange={(e) => setQf("zone", e.target.value)} />
              </label>
              <label className="field">
                Inmueble de interés
                <input value={q.propertyOfInterest ?? ""} onChange={(e) => setQf("propertyOfInterest", e.target.value)} />
              </label>
              <label className="field">
                Estado en WhatsApp
                <select value={q.leadStatus ?? ""} onChange={(e) => setQf("leadStatus", e.target.value)}>
                  <option value="">—</option>
                  <option>Respondido</option>
                  <option>Sin respuesta</option>
                  <option>Formulario enviado</option>
                  <option>Parcial</option>
                </select>
              </label>
              <label className="field">
                Ocupantes
                <input value={q.occupants ?? ""} onChange={(e) => setQf("occupants", e.target.value)} />
              </label>
              <label className="field">
                Ingresos / actividad
                <input value={q.income ?? ""} onChange={(e) => setQf("income", e.target.value)} />
              </label>
              <label className="field">
                Documentación
                <input value={q.documentation ?? ""} onChange={(e) => setQf("documentation", e.target.value)} />
              </label>
              <label className="field">
                Mascotas
                <select value={q.pets ?? ""} onChange={(e) => setQf("pets", e.target.value)}>
                  <option value="">—</option>
                  <option>Sí</option>
                  <option>No</option>
                </select>
              </label>
              <label className="field crm-field-span">
                Garantías / aval
                <input value={q.guarantees ?? ""} onChange={(e) => setQf("guarantees", e.target.value)} />
              </label>
            </div>
          </fieldset>
          <label className="checkbox-row crm-field-span">
            <input type="checkbox" checked={c.consent} onChange={(e) => set("consent", e.target.checked)} />
            Consentimiento RGPD registrado para comunicaciones comerciales
          </label>
        </div>
        <div className="form-actions">
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy}>
            {contact ? "Guardar cliente" : "Crear cliente"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function DemandEditor({ demand, contactId, onClose }: { demand?: Demand; contactId?: string; onClose: () => void }) {
  const { state } = useCore();
  const { busy, run } = useAction();
  const [d, setD] = useState({
    contactId: demand?.contactId ?? contactId ?? "",
    operation: demand?.operation ?? "Alquiler",
    budget: demand?.budget ?? 0,
    zones: demand?.zones.join(", ") ?? "",
    anyZone: demand?.anyZone ?? false,
    requiredTypes: demand?.requiredTypes ?? [],
    anyType: demand?.anyType ?? false,
    minBedrooms: demand?.minBedrooms ?? 0,
    minArea: demand?.minArea ?? 0,
    requiredFeatures: demand?.requiredFeatures ?? [],
    preferredFeatures: demand?.preferredFeatures ?? [],
    moveInDate: demand?.moveInDate ?? "",
    notes: demand?.notes ?? "",
    active: demand?.active ?? true,
  });
  const set = <K extends keyof typeof d>(k: K, v: (typeof d)[K]) => setD((x) => ({ ...x, [k]: v }));
  const toggle = (k: "requiredTypes" | "requiredFeatures" | "preferredFeatures", v: string) =>
    set(k, d[k].includes(v) ? d[k].filter((x) => x !== v) : [...d[k], v]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const body = { ...d, zones: list(d.zones) };
    const ok = await run("demand", () => (demand ? api(`/demands/${demand.id}`, "PATCH", body) : api("/demands", "POST", body)), demand ? "Demanda guardada." : "Demanda creada.");
    if (ok) onClose();
  };

  return (
    <Modal eyebrow="DEMANDA" title={demand ? "Editar demanda" : "Nueva demanda"} onClose={onClose} className="crm-modal">
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field">
            Cliente
            <select value={d.contactId} onChange={(e) => set("contactId", e.target.value)} required>
              <option value="">Selecciona un cliente</option>
              {state?.contacts.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            Operación
            <select value={d.operation} onChange={(e) => set("operation", e.target.value as Demand["operation"])}>
              {OPERATIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="field">
            Presupuesto máximo (€)
            <input type="number" min={1} value={d.budget || ""} onChange={(e) => set("budget", Number(e.target.value))} required />
          </label>
          <label className="field">
            Fecha de entrada deseada
            <input type="date" value={d.moveInDate} onChange={(e) => set("moveInDate", e.target.value)} />
          </label>
          <label className="field">
            Zonas (separadas por coma)
            <input value={d.zones} onChange={(e) => set("zones", e.target.value)} placeholder="El Arenal, Campanar" disabled={d.anyZone} />
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={d.anyZone} onChange={(e) => set("anyZone", e.target.checked)} />
            Acepta expresamente cualquier zona
          </label>
          <label className="field">
            Habitaciones mínimas
            <input type="number" min={0} value={d.minBedrooms || ""} onChange={(e) => set("minBedrooms", Number(e.target.value))} />
          </label>
          <label className="field">
            Superficie mínima (m²)
            <input type="number" min={0} value={d.minArea || ""} onChange={(e) => set("minArea", Number(e.target.value))} />
          </label>
          <fieldset className="crm-field-span">
            <legend>Tipos admitidos (obligatorio definir o aceptar cualquiera)</legend>
            <label className="checkbox-row">
              <input type="checkbox" checked={d.anyType} onChange={(e) => set("anyType", e.target.checked)} />
              Acepta cualquier tipo de inmueble
            </label>
            {!d.anyType &&
              TYPOLOGIES.map((t) => (
                <label key={t} className="checkbox-row">
                  <input type="checkbox" checked={d.requiredTypes.includes(t)} onChange={() => toggle("requiredTypes", t)} />
                  {t}
                </label>
              ))}
          </fieldset>
          <fieldset className="crm-field-span">
            <legend>Requisitos IMPRESCINDIBLES</legend>
            {FEATURES.map((f) => (
              <label key={f} className="checkbox-row">
                <input type="checkbox" checked={d.requiredFeatures.includes(f)} onChange={() => toggle("requiredFeatures", f)} />
                {f}
              </label>
            ))}
          </fieldset>
          <fieldset className="crm-field-span">
            <legend>Preferencias negociables</legend>
            {FEATURES.map((f) => (
              <label key={f} className="checkbox-row">
                <input type="checkbox" checked={d.preferredFeatures.includes(f)} onChange={() => toggle("preferredFeatures", f)} />
                {f}
              </label>
            ))}
          </fieldset>
          <label className="field crm-field-span">
            Notas
            <textarea rows={3} value={d.notes} onChange={(e) => set("notes", e.target.value)} />
          </label>
          <label className="checkbox-row">
            <input type="checkbox" checked={d.active} onChange={(e) => set("active", e.target.checked)} />
            Demanda activa
          </label>
        </div>
        <div className="form-actions">
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy}>
            {demand ? "Guardar demanda" : "Crear demanda"}
          </button>
        </div>
      </form>
    </Modal>
  );
}
