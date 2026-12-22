import { useState, type FormEvent } from "react";
import { ChevronLeft, ChevronRight, EyeOff, ImagePlus, Loader2, Plus, Star, Trash2 } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { fieldsFor, FEATURES, isOffMarket, OFF_MARKET_SOURCES, OPERATIONS, PROPERTY_STATUSES, TYPOLOGIES } from "../core/domain";
import type { Media, Owner, Property, Unit } from "../core/types";
import { DocumentList } from "../components/Documents";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";

type Draft = Omit<Property, "id" | "reference" | "history" | "createdAt" | "updatedAt" | "source">;

const TOP = new Set(["typology", "address", "zone", "area", "bedrooms", "bathrooms", "price"]);

function toDraft(p?: Property): Draft {
  return {
    title: p?.title ?? "",
    description: p?.description ?? "",
    address: p?.address ?? "",
    zone: p?.zone ?? "",
    municipality: p?.municipality ?? "",
    typology: p?.typology ?? "",
    operation: p?.operation ?? "",
    status: p?.status ?? "Disponible",
    price: p?.price ?? null,
    priceStatus: p?.priceStatus ?? "",
    bedrooms: p?.bedrooms ?? null,
    bathrooms: p?.bathrooms ?? null,
    area: p?.area ?? null,
    availability: p?.availability ?? "",
    availabilityStatus: p?.availabilityStatus ?? "Pendiente de confirmar",
    availabilityConfirmedAt: p?.availabilityConfirmedAt,
    availabilityPolicyDays: p?.availabilityPolicyDays ?? 15,
    approvedForMarketing: p?.approvedForMarketing ?? false,
    isOwnConfirmed: p?.isOwnConfirmed,
    details: { ...(p?.details ?? {}) },
    fieldStatus: { ...(p?.fieldStatus ?? {}) },
    features: [...(p?.features ?? [])],
    owners: (p?.owners ?? []).map((o) => ({ ...o })),
    collaboratorIds: [...(p?.collaboratorIds ?? [])],
    agentId: p?.agentId,
    notes: p?.notes ?? "",
    media: [...(p?.media ?? [])],
    rentalMode: p?.rentalMode ?? "Completo",
    units: (p?.units ?? []).map((u) => ({ ...u })),
    documents: [...(p?.documents ?? [])],
    publishOnWeb: p?.publishOnWeb ?? true,
    publishAddress: p?.publishAddress ?? false,
    portfolio: p?.portfolio,
    externalUrl: p?.externalUrl ?? "",
    mapPoint: p?.mapPoint,
    archivedAt: p?.archivedAt ?? null,
  };
}

/** Reduce la imagen a 1600 px y JPEG para no saturar el almacenamiento. */
async function compress(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/jpeg", 0.78);
}

const TABS = ["Datos principales", "Ficha completa", "Habitaciones / unidades", "Fotos", "Documentos", "Propietarios"] as const;

export function PropertyForm({ property, onClose }: { property?: Property; onClose: () => void }) {
  const { can, state } = useCore();
  const { busy, run } = useAction();
  const [d, setD] = useState<Draft>(() => toDraft(property));
  const [tab, setTab] = useState<(typeof TABS)[number]>("Datos principales");
  const [error, setError] = useState("");
  const [uploading, setUploading] = useState(false);
  const confidential = can("confidential");
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setD((x) => ({ ...x, [k]: v }));
  const num = (v: string) => (v === "" ? null : Number(v));

  const getField = (key: string) => (TOP.has(key) ? (d as unknown as Record<string, unknown>)[key] : d.details[key]);
  const setField = (key: string, v: string | number | boolean | null) => {
    if (TOP.has(key)) setD((x) => ({ ...x, [key]: v }));
    else setD((x) => ({ ...x, details: { ...x.details, [key]: v } }));
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!d.title.trim() || !d.operation) {
      setError("Indica al menos el título y la operación.");
      setTab("Datos principales");
      return;
    }
    setError("");
    const ok = await run(
      "save",
      () => (property ? api(`/properties/${property.id}`, "PATCH", d) : api("/properties", "POST", d)),
      property ? "Ficha guardada." : "Propiedad creada.",
    );
    if (ok) onClose();
  };

  const addFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const added: Media[] = [];
      for (const f of Array.from(files).filter((f) => f.type.startsWith("image/")).slice(0, 20))
        added.push({ id: `m-${crypto.randomUUID()}`, url: await compress(f), type: "image/jpeg", name: f.name });
      setD((x) => ({ ...x, media: [...x.media, ...added].map((m, i) => ({ ...m, cover: x.media.some((y) => y.cover) ? m.cover : i === 0 })) }));
    } finally {
      setUploading(false);
    }
  };

  const offMarket = isOffMarket(d);
  const fields = fieldsFor(d.typology, confidential).filter((f) => !["typology", "address", "zone", "price", "area", "bedrooms", "bathrooms"].includes(f.key));
  const sections = [...new Set(fields.map((f) => f.section))];
  const tabs = TABS.filter((t) => t !== "Propietarios" || confidential);

  return (
    <Modal eyebrow={property ? `EDITAR · ${property.reference}` : "NUEVA PROPIEDAD"} title={d.title || "Ficha sin título"} onClose={onClose} className="property-form">
      <form onSubmit={submit}>
        <div className="tabs" role="tablist">
          {tabs.map((t) => (
            <button key={t} type="button" role="tab" aria-selected={tab === t} className={`tab ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
              {t}
            </button>
          ))}
        </div>
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}
        <div className="property-form-content">
          {tab === "Datos principales" && (
            <div className="property-section form-grid">
              <label className="field property-wide-control">
                Título
                <input value={d.title} onChange={(e) => set("title", e.target.value)} required maxLength={120} />
              </label>
              <label className="field">
                Operación
                <select value={d.operation} onChange={(e) => set("operation", e.target.value as Draft["operation"])} required>
                  <option value="">Elige…</option>
                  {OPERATIONS.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Tipo de inmueble
                <select value={d.typology} onChange={(e) => set("typology", e.target.value)}>
                  <option value="">Elige…</option>
                  {TYPOLOGIES.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Estado comercial
                <select value={d.status} onChange={(e) => set("status", e.target.value as Draft["status"])}>
                  {PROPERTY_STATUSES.map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              </label>
              <label className="field">
                Precio (€)
                <input type="number" min={0} value={d.price ?? ""} onChange={(e) => set("price", num(e.target.value))} />
              </label>
              <label className="field">
                Estado del precio
                <input value={d.priceStatus ?? ""} onChange={(e) => set("priceStatus", e.target.value)} placeholder="Vigente, histórico, pendiente…" />
              </label>
              <label className="field property-wide-control">
                Dirección
                <input value={d.address} onChange={(e) => set("address", e.target.value)} />
              </label>
              <label className="field">
                Zona
                <input value={d.zone} onChange={(e) => set("zone", e.target.value)} />
              </label>
              <label className="field">
                Municipio
                <input value={d.municipality} onChange={(e) => set("municipality", e.target.value)} />
              </label>
              <label className="field">
                Superficie (m²)
                <input type="number" min={0} value={d.area ?? ""} onChange={(e) => set("area", num(e.target.value))} />
              </label>
              <label className="field">
                Dormitorios
                <input type="number" min={0} value={d.bedrooms ?? ""} onChange={(e) => set("bedrooms", num(e.target.value))} />
              </label>
              <label className="field">
                Baños
                <input type="number" min={0} value={d.bathrooms ?? ""} onChange={(e) => set("bathrooms", num(e.target.value))} />
              </label>
              <label className="field property-wide-control">
                Descripción
                <textarea rows={4} value={d.description} onChange={(e) => set("description", e.target.value)} />
              </label>
              <fieldset className="field property-wide-control">
                <legend>Características</legend>
                <div className="checkbox-grid">
                  {FEATURES.map((f) => (
                    <label key={f} className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={d.features.includes(f)}
                        onChange={(e) => set("features", e.target.checked ? [...d.features, f] : d.features.filter((x) => x !== f))}
                      />
                      {f}
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="panel compact-panel property-wide-control property-availability">
                <span className="eyebrow">CARTERA</span>
                <div className="form-grid">
                  <label className="field">
                    Categoría
                    <select value={offMarket ? "Off market" : ""} onChange={(e) => setField("market", e.target.value || null)}>
                      <option value="">Pública (puede salir en la web)</option>
                      <option value="Off market">OFF MARKET | Cartera privada</option>
                    </select>
                  </label>
                  {offMarket && (
                    <>
                      <label className="field">
                        Origen
                        <select value={String(d.details.offMarketSource ?? "")} onChange={(e) => setField("offMarketSource", e.target.value || null)}>
                          <option value="">Elige…</option>
                          {OFF_MARKET_SOURCES.map((o) => (
                            <option key={o}>{o}</option>
                          ))}
                        </select>
                      </label>
                      {d.details.offMarketSource === "Colaborador" && (
                        <>
                          <label className="field">
                            Colaborador o agencia
                            <input value={String(d.details.collaboratorName ?? "")} onChange={(e) => setField("collaboratorName", e.target.value)} />
                          </label>
                          <label className="field">
                            Contacto del colaborador
                            <input value={String(d.details.collaboratorContact ?? "")} onChange={(e) => setField("collaboratorContact", e.target.value)} placeholder="Teléfono o email" />
                          </label>
                          <label className="field property-wide-control">
                            Condiciones pactadas
                            <input value={String(d.details.collaboratorTerms ?? "")} onChange={(e) => setField("collaboratorTerms", e.target.value)} placeholder="Comisión compartida, exclusividad…" />
                          </label>
                        </>
                      )}
                      <label className="field property-wide-control">
                        URL original del anuncio
                        <input type="url" value={d.externalUrl ?? ""} onChange={(e) => set("externalUrl", e.target.value)} placeholder="https://…" />
                      </label>
                    </>
                  )}
                </div>
                {offMarket && (
                  <fieldset className="field off-market-auth">
                    <legend>Autorización del propietario</legend>
                    <label className="field">
                      Fecha de la autorización
                      <input type="date" value={String(d.details.authDate ?? "")} onChange={(e) => setField("authDate", e.target.value || null)} />
                    </label>
                    <label className="checkbox-row">
                      <input type="checkbox" checked={d.details.authShare === true} onChange={(e) => setField("authShare", e.target.checked)} />
                      Permite compartir la ficha con clientes interesados (enlaces privados)
                    </label>
                    <label className="checkbox-row">
                      <input type="checkbox" checked={d.details.authPhotos === true} onChange={(e) => setField("authPhotos", e.target.checked)} />
                      Permite enseñar las fotos
                    </label>
                    <label className="checkbox-row">
                      <input type="checkbox" checked={d.details.authAddress === true} onChange={(e) => setField("authAddress", e.target.checked)} />
                      Permite dar la dirección exacta
                    </label>
                    <label className="field">
                      Notas de la autorización
                      <input value={String(d.details.authNotes ?? "")} onChange={(e) => setField("authNotes", e.target.value)} placeholder="Condiciones, quién la dio, por qué canal…" />
                    </label>
                    <p className="property-permission-copy">Adjunta el documento firmado en la pestaña «Documentos». Sin «compartir con clientes» no se pueden crear enlaces privados.</p>
                  </fieldset>
                )}
              </div>
              <div className="panel compact-panel property-wide-control property-availability">
                <span className="eyebrow">DISPONIBILIDAD Y DIFUSIÓN</span>
                <div className="form-grid">
                  <label className="field">
                    Verificación
                    <select value={d.availabilityStatus} onChange={(e) => set("availabilityStatus", e.target.value as Draft["availabilityStatus"])}>
                      <option>Confirmada</option>
                      <option>Pendiente de confirmar</option>
                      <option>No disponible</option>
                    </select>
                  </label>
                  <label className="field">
                    Disponible desde
                    <input value={d.availability} onChange={(e) => set("availability", e.target.value)} placeholder="Inmediata, 1 de marzo…" />
                  </label>
                  <label className="field">
                    Revalidar cada (días)
                    <input type="number" min={1} value={d.availabilityPolicyDays ?? ""} onChange={(e) => set("availabilityPolicyDays", num(e.target.value))} />
                  </label>
                </div>
                <label className="checkbox-row">
                  <input type="checkbox" checked={d.approvedForMarketing} disabled={!can("publish")} onChange={(e) => set("approvedForMarketing", e.target.checked)} />
                  Autorización de comercialización registrada
                </label>
                {!can("publish") && <p className="property-permission-copy">Solo dirección puede marcar la autorización de difusión.</p>}
                <label className="checkbox-row">
                  <input type="checkbox" checked={!offMarket && d.publishOnWeb !== false} disabled={offMarket} onChange={(e) => set("publishOnWeb", e.target.checked)} />
                  Mostrar en la web pública (marilozada.com) cuando esté autorizada
                </label>
                {offMarket && <p className="property-permission-copy">OFF MARKET: este inmueble nunca se publica en la web.</p>}
                <label className="checkbox-row">
                  <input type="checkbox" checked={!!d.publishAddress} disabled={!can("publish")} onChange={(e) => set("publishAddress", e.target.checked)} />
                  Publicar la dirección exacta y el mapa (solo con permiso del propietario)
                </label>
              </div>
              <label className="field property-wide-control">
                Notas internas
                <textarea rows={3} value={d.notes} onChange={(e) => set("notes", e.target.value)} />
              </label>
              <label className="field">
                Comercial responsable
                <select value={d.agentId ?? ""} onChange={(e) => set("agentId", e.target.value || undefined)}>
                  <option value="">Sin asignar</option>
                  {state?.users.filter((u) => u.active).map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {tab === "Ficha completa" &&
            sections.map((s) => (
              <section key={s} className="property-section">
                <span className="tiny-label">{s.toUpperCase()}</span>
                <div className="form-grid">
                  {fields
                    .filter((f) => f.section === s)
                    .map((f) => {
                      const v = getField(f.key);
                      return (
                        <label key={f.key} className="field">
                          {f.label}
                          {f.required && " *"}
                          {f.kind === "boolean" ? (
                            <select value={v === true ? "si" : v === false ? "no" : ""} onChange={(e) => setField(f.key, e.target.value === "" ? null : e.target.value === "si")}>
                              <option value="">Sin dato</option>
                              <option value="si">Sí</option>
                              <option value="no">No</option>
                            </select>
                          ) : (
                            <input
                              type={f.kind === "number" ? "number" : "text"}
                              value={v === null || v === undefined ? "" : String(v)}
                              onChange={(e) => setField(f.key, f.kind === "number" ? num(e.target.value) : e.target.value)}
                            />
                          )}
                          <span className="field-status">
                            <select
                              aria-label={`Estado de ${f.label}`}
                              value={d.fieldStatus[f.key] ?? ""}
                              onChange={(e) => setD((x) => ({ ...x, fieldStatus: { ...x.fieldStatus, [f.key]: e.target.value as "Confirmado" } }))}
                            >
                              <option value="">Sin verificar</option>
                              <option>Confirmado</option>
                              <option>Pendiente</option>
                              <option>No aplica</option>
                            </select>
                          </span>
                        </label>
                      );
                    })}
                </div>
              </section>
            ))}

          {tab === "Habitaciones / unidades" && <UnitsEditor d={d} set={set} />}

          {tab === "Documentos" && (
            <section className="property-section">
              <p className="property-permission-copy">Escritura, nota simple, certificado energético, cédula de habitabilidad, IBI… Indica la caducidad para recibir el aviso.</p>
              <DocumentList docs={d.documents ?? []} canEdit={can("edit")} onChange={(documents) => set("documents", documents)} />
            </section>
          )}

          {tab === "Fotos" && (
            <section className="property-section">
              <div className="property-media-head">
                <span className="eyebrow">FOTOS</span>
                <h3>Fotos de la propiedad ({d.media.filter((m) => m.type.startsWith("image/")).length}{Number(d.details?.photosExpected) ? ` de ${d.details.photosExpected} en la ficha de origen` : ""})</h3>
                <p className="property-media-note">
                  Se reducen a 1600 px. En el modo demo se guardan en este navegador; con servidor irán al almacenamiento privado.
                </p>
              </div>
              <label
                className="dropzone"
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  void addFiles(e.dataTransfer.files);
                }}
              >
                {uploading ? <Loader2 className="spin" /> : <ImagePlus />}
                <strong>Arrastra o elige imágenes</strong>
                <span className="muted">JPG, PNG o WebP · hasta 20 por vez</span>
                <input className="sr-only" type="file" accept="image/*" multiple onChange={(e) => addFiles(e.target.files)} />
              </label>
              <div className="media-grid">
                {d.media.map((m, i) => (
                  <figure key={m.id} className="media-item">
                    {m.type.startsWith("video/") ? <video src={m.url} poster={m.poster} muted playsInline preload="metadata" /> : <img src={m.url} alt={m.name} />}
                    {m.cover && <span className="cover-marker">PORTADA</span>}
                    {m.restricted && <span className="cover-marker internal-marker">SOLO INTERNA</span>}
                    <div className="row">
                      <button type="button" className="icon-button" aria-label="Mover a la izquierda" disabled={i === 0} onClick={() => set("media", swap(d.media, i, i - 1))}>
                        <ChevronLeft size={15} />
                      </button>
                      <button type="button" className="icon-button" aria-label="Mover a la derecha" disabled={i === d.media.length - 1} onClick={() => set("media", swap(d.media, i, i + 1))}>
                        <ChevronRight size={15} />
                      </button>
                      <button type="button" className="icon-button" aria-label="Usar como portada" onClick={() => set("media", d.media.map((x) => ({ ...x, cover: x.id === m.id })))}>
                        <Star size={15} />
                      </button>
                      <button
                        type="button"
                        className={`icon-button ${m.restricted ? "active" : ""}`}
                        aria-label={m.restricted ? "Mostrar también en la web" : "Solo uso interno (no se publica)"}
                        title={m.restricted ? "Mostrar también en la web" : "Solo uso interno (no se publica)"}
                        onClick={() => set("media", d.media.map((x) => (x.id === m.id ? { ...x, restricted: !x.restricted } : x)))}
                      >
                        <EyeOff size={15} />
                      </button>
                      <button type="button" className="icon-button" aria-label="Quitar foto" onClick={() => set("media", d.media.filter((x) => x.id !== m.id))}>
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </figure>
                ))}
              </div>
            </section>
          )}

          {tab === "Propietarios" && confidential && (
            <section className="property-section">
              <p className="property-permission-copy">Datos confidenciales: solo visibles para dirección y administración.</p>
              {d.owners.map((o, i) => (
                <div key={o.id} className="form-grid panel compact-panel">
                  {(["name", "phone", "email", "notes"] as (keyof Owner)[]).map((k) => (
                    <label key={k} className="field">
                      {({ name: "Nombre", phone: "Teléfono", email: "Email", notes: "Notas" } as Record<string, string>)[k]}
                      <input
                        value={String(o[k] ?? "")}
                        onChange={(e) => set("owners", d.owners.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))}
                      />
                    </label>
                  ))}
                  <label className="field">
                    Contacto del CRM
                    <select
                      value={o.contactId ?? ""}
                      onChange={(e) => {
                        const c = state?.contacts.find((x) => x.id === e.target.value);
                        set("owners", d.owners.map((x, j) => (j === i ? { ...x, contactId: e.target.value || undefined, name: c?.name ?? x.name, phone: c?.phone || x.phone, email: c?.email || x.email } : x)));
                      }}
                    >
                      <option value="">Sin vincular</option>
                      {state?.contacts.filter((c) => c.kind === "Propietario").map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button type="button" className="btn btn-secondary" onClick={() => set("owners", d.owners.filter((_, j) => j !== i))}>
                    Quitar propietario
                  </button>
                </div>
              ))}
              <button type="button" className="btn btn-secondary" onClick={() => set("owners", [...d.owners, { id: `o-${crypto.randomUUID()}`, name: "" }])}>
                Añadir propietario
              </button>
            </section>
          )}
        </div>
        <footer className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy || uploading}>
            {busy ? <Loader2 size={16} className="spin" /> : null}
            {property ? "Guardar ficha" : "Crear propiedad"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

const UNIT_STATUSES: Unit["status"][] = ["Disponible", "Reservada", "Alquilada", "No disponible"];

/** Alquiler por habitaciones o por plantas: cada unidad tiene precio y estado propios. */
function UnitsEditor({ d, set }: { d: Draft; set: <K extends keyof Draft>(k: K, v: Draft[K]) => void }) {
  const units = d.units ?? [];
  const kind: Unit["kind"] = d.rentalMode === "Por plantas" ? "Piso" : "Habitación";
  const upd = (i: number, patch: Partial<Unit>) => set("units", units.map((u, j) => (j === i ? { ...u, ...patch } : u)));
  const num = (v: string) => (v === "" ? null : Number(v));
  return (
    <section className="property-section">
      <div className="form-grid">
        <label className="field">
          Modalidad de alquiler
          <select value={d.rentalMode} onChange={(e) => set("rentalMode", e.target.value as Draft["rentalMode"])}>
            <option>Completo</option>
            <option>Por habitaciones</option>
            <option>Por plantas</option>
          </select>
        </label>
        <p className="property-permission-copy">
          {d.rentalMode === "Completo"
            ? "Se alquila o vende el inmueble entero."
            : "Cada unidad tiene su precio, estado e inquilino. En la web sale una ficha por cada unidad disponible."}
        </p>
      </div>
      {d.rentalMode !== "Completo" && (
        <>
          <div className="table-wrap">
            <table className="data-table units-table">
              <thead>
                <tr>
                  <th>Nombre</th>
                  <th>m²</th>
                  <th>Precio €/mes</th>
                  <th>Estado</th>
                  <th>Baño propio</th>
                  <th>Amueblada</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {units.map((u, i) => (
                  <tr key={u.id}>
                    <td>
                      <input aria-label="Nombre" value={u.name} onChange={(e) => upd(i, { name: e.target.value })} />
                    </td>
                    <td>
                      <input aria-label="Superficie" type="number" min={0} value={u.area ?? ""} onChange={(e) => upd(i, { area: num(e.target.value) })} />
                    </td>
                    <td>
                      <input aria-label="Precio" type="number" min={0} value={u.price ?? ""} onChange={(e) => upd(i, { price: num(e.target.value) })} />
                    </td>
                    <td>
                      <select aria-label="Estado" value={u.status} onChange={(e) => upd(i, { status: e.target.value as Unit["status"] })}>
                        {UNIT_STATUSES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    </td>
                    <td>
                      <input aria-label="Baño propio" type="checkbox" checked={!!u.privateBathroom} onChange={(e) => upd(i, { privateBathroom: e.target.checked })} />
                    </td>
                    <td>
                      <input aria-label="Amueblada" type="checkbox" checked={!!u.furnished} onChange={(e) => upd(i, { furnished: e.target.checked })} />
                    </td>
                    <td>
                      <button type="button" className="icon-button" aria-label={`Quitar ${u.name}`} onClick={() => set("units", units.filter((_, j) => j !== i))}>
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() =>
              set("units", [
                ...units,
                { id: `un-${crypto.randomUUID()}`, kind, name: `${kind === "Piso" ? "Planta" : "Habitación"} ${units.length + 1}`, area: null, price: null, status: "Disponible" },
              ])
            }
          >
            <Plus size={16} />
            Añadir {kind === "Piso" ? "planta" : "habitación"}
          </button>
          {!!units.length && (
            <p className="muted small">
              Ocupación: {units.filter((u) => u.status === "Alquilada").length} de {units.length} · renta total si se ocupa entera:{" "}
              {units.reduce((a, u) => a + (u.price ?? 0), 0).toLocaleString("es-ES")} €/mes
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** Intercambia dos fotos de posición (el orden es el de la galería y la web). */
function swap<T>(list: T[], a: number, b: number): T[] {
  const out = [...list];
  [out[a], out[b]] = [out[b], out[a]];
  return out;
}
