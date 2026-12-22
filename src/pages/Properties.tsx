import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearch } from "wouter";
import {
  Bath,
  BedDouble,
  Building2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  LayoutGrid,
  List,
  MapPin,
  Pencil,
  Plus,
  Ruler,
  Search,
  ShieldCheck,
  Globe,
  Download,
  FileText,
  Send,
  Map as MapIcon,
} from "lucide-react";
import { useAction, useCore } from "../core/context";
import { fieldsFor, fieldValue, goodMatches, isOffMarket, propertyQuality, PROPERTY_STATUSES, OPERATIONS, WEB_STATUSES, webVisibility } from "../core/domain";
import { PrivateLinksPanel } from "../components/PrivateLinks";
import type { Property } from "../core/types";
import { Modal } from "../components/Modal";
import { PropertyImage } from "../components/PropertyImage";
import { PropertyGallery } from "../components/PropertyGallery";
import { BulkBar, ExportModal, SavedFilters, type FilterSet } from "./PropertyTools";
import { SendTemplateModal } from "../components/SendTemplate";
import { insidePolygon, PropertiesMap, type LatLng } from "../components/PropertiesMap";
import { PropertyForm } from "./PropertyForm";
import { api } from "../lib/api";
import { DocumentList } from "../components/Documents";
import { toCatalogue } from "../core/catalogue";
import { formatDate, money, normalize } from "../lib/format";

const PAGE = 12;
const VALENCIA = new Set(["valència", "valencia", "alboraya"].map(normalize));
const market = (p: Property) =>
  VALENCIA.has(normalize(p.municipality)) ? "Valencia" : p.municipality ? "Costa Blanca" : "Por clasificar";

function PropertyMeta({ p }: { p: Property }) {
  return (
    <div className="property-meta" aria-label="Datos de la propiedad">
      {p.bedrooms !== null && (
        <span>
          <BedDouble aria-hidden="true" /> {p.bedrooms}
        </span>
      )}
      {p.bathrooms !== null && (
        <span>
          <Bath aria-hidden="true" /> {p.bathrooms}
        </span>
      )}
      {p.area !== null && (
        <span>
          <Ruler aria-hidden="true" /> {p.area} m²
        </span>
      )}
    </div>
  );
}

const verification = (p: Property) =>
  p.availabilityStatus === "Confirmada" ? "confirmada" : p.availabilityStatus === "No disponible" ? "no disponible" : "pendiente";

function PropertyCard({
  p,
  view,
  onOpen,
  confidential,
  selected,
  onToggle,
}: {
  p: Property;
  view: string;
  onOpen: () => void;
  confidential: boolean;
  selected?: boolean;
  onToggle?: () => void;
}) {
  const q = propertyQuality(p, confidential);
  return (
    <article className={`card property-card ${view === "list" ? "property-row" : ""} ${selected ? "is-selected" : ""}`}>
      {onToggle && (
        <label className="card-select" title="Seleccionar">
          <input type="checkbox" checked={!!selected} onChange={onToggle} aria-label={`Seleccionar ${p.reference}`} />
        </label>
      )}
      <button type="button" className="property-card-main" onClick={onOpen} aria-label={`Abrir ficha de ${p.title}`}>
        <PropertyImage property={p} className="property-image" />
        <div className="property-info">
          <div className="row between">
            {isOffMarket(p) ? (
              <span className="badge badge-off-market" title="Cartera privada: no se publica, solo cruces y enlaces privados">OFF MARKET</span>
            ) : (
              <span className="badge">{p.source === "demo" ? "DEMO" : p.source === "import" ? "IMPORTADA" : "PROPIA"}</span>
            )}
            <span className={`badge ${p.availabilityStatus === "Confirmada" ? "status-confirmed" : "status-pending"}`}>
              Verificación: {verification(p)}
            </span>
          </div>
          <h3>{p.title || "Sin título"}</h3>
          <p className="muted">ML CORE · {p.reference}</p>
          <p className="property-location">
            <MapPin aria-hidden="true" />
            {[p.zone, p.municipality].filter(Boolean).join(" · ") || "Ubicación pendiente"}
          </p>
          <PropertyMeta p={p} />
          <div className="property-detail-status">
            <span className="badge">Comunicada: {p.status || "—"}</span>
            <span className="badge">Ficha: {q.completion}%</span>
            <span className={`badge ${webVisibility(p).visible ? "status-confirmed" : ""}`} title={webVisibility(p).reason}>{webVisibility(p).visible ? "En la web" : "No está en la web"}</span>
            {p.rentalMode && p.rentalMode !== "Completo" && !!p.units?.length && (
              <span className="badge">
                {p.rentalMode}: {p.units.filter((u) => u.status === "Disponible").length}/{p.units.length} libres
              </span>
            )}
          </div>
        </div>
        <div className="property-price">
          <span>{p.operation || "No facilitado"}</span>
          <strong>
            {money(p.price)}
            {p.price !== null && p.operation === "Alquiler" ? "/mes" : ""}
          </strong>
          {p.priceStatus && <span>{p.priceStatus}</span>}
        </div>
      </button>
    </article>
  );
}

export function Properties() {
  const { state, can, session } = useCore();
  const search = useSearch();
  const handled = useRef("");
  const [q, setQ] = useState("");
  const [manager, setManager] = useState("all");
  const [web, setWeb] = useState("all");
  const [area, setArea] = useState<LatLng[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState<Property[] | null>(null);
  const [status, setStatus] = useState("all");
  const [operation, setOperation] = useState("all");
  const [zone, setZone] = useState("all");
  const [confirm, setConfirm] = useState("all");
  const [quality, setQuality] = useState("all");
  const [collection, setCollection] = useState("active");
  const [view, setView] = useState("grid");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Property | null>(null);
  const [editing, setEditing] = useState<Property | "new" | null>(null);
  const edit = can("edit");
  const confidential = can("confidential");

  useEffect(() => setPage(1), [q, status, operation, zone, confirm, quality, collection, manager, area, web]);

  /** Captador o gestor de la ficha; «mine» = las de la persona conectada (por nombre o agente asignado). */
  const managers = useMemo(
    () =>
      [...new Set((state?.properties ?? []).flatMap((p) => [p.details?.managedBy, p.details?.capturedBy]).filter(Boolean).map(String))].sort((a, b) =>
        a.localeCompare(b, "es"),
      ),
    [state],
  );
  const isManagedBy = (p: Property, who: string) => {
    const names = [p.details?.managedBy, p.details?.capturedBy].map((x) => normalize(String(x ?? "")));
    if (who === "mine") {
      const me = session?.user;
      if (!me) return false;
      const first = normalize(me.name.split(" ")[0]);
      return p.agentId === me.id || names.some((n) => n && (n === normalize(me.name) || n === first));
    }
    return names.includes(normalize(who));
  };

  useEffect(() => {
    const params = new URLSearchParams(search);
    const buscar = params.get("buscar");
    const sel = params.get("seleccionar");
    if (buscar !== null) setQ(buscar);
    if (params.get("calidad") === "pendientes") setQuality("critical");
    if (params.get("crear") === "1" && edit && handled.current !== "create") {
      handled.current = "create";
      setEditing("new");
    }
    if (sel && state && handled.current !== sel) {
      const p = state.properties.find((x) => x.id === sel);
      if (p) {
        handled.current = sel;
        setSelected(p);
      }
    }
    if (!sel && params.get("crear") !== "1") handled.current = "";
  }, [search, state, edit]);

  // Mantener la ficha abierta sincronizada tras guardar.
  useEffect(() => {
    if (selected && state) setSelected(state.properties.find((p) => p.id === selected.id) ?? null);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  const list = useMemo(() => {
    const needle = normalize(q);
    return (state?.properties ?? []).filter((p) => {
      const hay = normalize([p.title, p.reference, p.address, p.zone, p.municipality].join(" "));
      const qq = propertyQuality(p, confidential);
      return (
        (collection === "archive" ? !!p.archivedAt : !p.archivedAt) &&
        (!needle || hay.includes(needle)) &&
        (!area || (!!p.mapPoint && insidePolygon(p.mapPoint, area))) &&
        (web === "all" || (web === "offmarket" ? isOffMarket(p) : web === "public" ? !isOffMarket(p) : (web === "on") === webVisibility(p).visible)) &&
        (manager === "all" || isManagedBy(p, manager)) &&
        (status === "all" || p.status === status) &&
        (operation === "all" || p.operation === operation) &&
        (zone === "all" || market(p) === zone) &&
        (confirm === "all" ||
          (confirm === "confirmed" && p.availabilityStatus === "Confirmada") ||
          (confirm === "pending" && p.availabilityStatus === "Pendiente de confirmar") ||
          (confirm === "unavailable" && p.availabilityStatus === "No disponible")) &&
        (quality === "all" ||
          (quality === "complete" && !qq.criticalMissing.length) ||
          (quality === "critical" && qq.criticalMissing.length > 0) ||
          (quality === "nophotos" && !qq.hasPhotos))
      );
    });
  }, [state, q, status, operation, zone, confirm, quality, collection, confidential, manager, area, web]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state)
    return (
      <div className="panel empty-state">
        <Building2 aria-hidden="true" />
        <p>Cargando propiedades…</p>
      </div>
    );

  const pages = Math.max(1, Math.ceil(list.length / PAGE));
  const current = Math.min(page, pages);
  const shown = list.slice((current - 1) * PAGE, current * PAGE);
  const filters: FilterSet = { q, manager, status, operation, zone, confirm, quality, collection, web, area: area ? JSON.stringify(area) : "" };
  const applyFilters = (f: FilterSet) => {
    setQ(f.q ?? "");
    setManager(f.manager ?? "all");
    setStatus(f.status ?? "all");
    setOperation(f.operation ?? "all");
    setZone(f.zone ?? "all");
    setConfirm(f.confirm ?? "all");
    setQuality(f.quality ?? "all");
    setCollection(f.collection ?? "active");
    setWeb(f.web ?? "all");
    setArea(f.area ? (JSON.parse(f.area) as LatLng[]) : null);
  };
  const selectable = edit || can("export") || can("publish");
  const toggle = (id: string) =>
    setPicked((x) => {
      const n = new Set(x);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const selectedList = state.properties.filter((p) => picked.has(p.id));
  const clear = () => {
    setQ("");
    setStatus("all");
    setOperation("all");
    setZone("all");
    setConfirm("all");
    setQuality("all");
    setCollection("active");
    setManager("all");
    setArea(null);
    setWeb("all");
  };

  return (
    <div className="properties-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">ML CORE · INVENTARIO</p>
          <h1>Propiedades</h1>
          <p className="muted">Inventario privado, borradores y control de calidad de ficha.</p>
        </div>
        <button
          className="btn btn-secondary"
          type="button"
          title="Descarga el catálogo que lee la web pública (mismo formato que VITE_CATALOG_URL)"
          onClick={() => {
            const data = toCatalogue(state.properties);
            const a = document.createElement("a");
            a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
            a.download = "catalogo-web.json";
            a.click();
            URL.revokeObjectURL(a.href);
          }}
        >
          <Globe aria-hidden="true" />
          Catálogo web ({toCatalogue(state.properties).properties.length})
        </button>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => setEditing("new")}
          disabled={!edit}
          title={edit ? undefined : "No tienes permiso para editar fichas."}
        >
          <Plus aria-hidden="true" />
          Nueva propiedad
        </button>
      </header>

      <section
        className={`panel toolbar property-toolbar-filters ${filtersOpen ? "filters-open" : ""}`}
        aria-label="Filtros de propiedades"
        id="properties-filter-controls"
      >
        <label className="search-field">
          <Search aria-hidden="true" />
          <span className="sr-only">Buscar propiedades</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Referencia, zona, municipio o título" />
        </label>
        <button
          className="btn btn-secondary mobile-filter-toggle"
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="properties-filter-controls"
          onClick={() => setFiltersOpen((v) => !v)}
        >
          {filtersOpen ? "Cerrar filtros" : "Filtrar propiedades"}
        </button>
        <Select label="Conjunto" value={collection} onChange={setCollection} options={[["active", "Cartera activa"], ["archive", "Archivo"]]} />
        <Select
          label="Captador o gestor"
          value={manager}
          onChange={setManager}
          options={[["all", "Todos los gestores"], ["mine", "Mis propiedades"], ...managers.map((m) => [m, m] as [string, string])]}
        />
        <Select label="Estado comercial" value={status} onChange={setStatus} options={[["all", "Estado comercial"], ...PROPERTY_STATUSES.map((s) => [s, s] as [string, string])]} />
        <Select
          label="Confirmación"
          value={confirm}
          onChange={setConfirm}
          options={[["all", "Confirmación"], ["confirmed", "Disponibilidad confirmada"], ["pending", "Pendiente de confirmar"], ["unavailable", "No disponible"]]}
        />
        <Select
          label="Calidad"
          value={quality}
          onChange={setQuality}
          options={[["all", "Calidad de ficha"], ["complete", "Sin críticos"], ["critical", "Con críticos"], ["nophotos", "Sin fotografías"]]}
        />
        <Select label="Zona" value={zone} onChange={setZone} options={[["all", "Todas las zonas"], ["Valencia", "Valencia"], ["Costa Blanca", "Costa Blanca"], ["Por clasificar", "Por clasificar"]]} />
        <Select label="Web" value={web} onChange={setWeb} options={[["all", "Web: todas"], ["on", "En la web"], ["off", "No están en la web"], ["public", "Cartera pública"], ["offmarket", "OFF MARKET | Cartera privada"]]} />
        <Select label="Operación" value={operation} onChange={setOperation} options={[["all", "Todas las operaciones"], ...OPERATIONS.map((o) => [o, o] as [string, string])]} />
        <SavedFilters current={filters} onApply={applyFilters} />
        <div className="view-toggle" role="group" aria-label="Vista de resultados">
          <button className={`icon-button ${view === "grid" ? "active" : ""}`} type="button" aria-label="Vista de tarjetas" aria-pressed={view === "grid"} onClick={() => setView("grid")}>
            <LayoutGrid aria-hidden="true" />
          </button>
          <button className={`icon-button ${view === "list" ? "active" : ""}`} type="button" aria-label="Vista de lista" aria-pressed={view === "list"} onClick={() => setView("list")}>
            <List aria-hidden="true" />
          </button>
          <button className={`icon-button ${view === "map" ? "active" : ""}`} type="button" aria-label="Vista de mapa" aria-pressed={view === "map"} onClick={() => setView("map")}>
            <MapIcon aria-hidden="true" />
          </button>
        </div>
      </section>

      <div className="row results-head">
        <p className="muted">
          {list.length} {list.length === 1 ? "propiedad" : "propiedades"}
        </p>
        {!edit && <p className="muted">Consulta sin permiso de edición.</p>}
        <div className="row results-actions">
          {selectable && !!shown.length && (
            <button type="button" className="text-link" onClick={() => setPicked((x) => new Set([...x, ...shown.map((p) => p.id)]))}>
              Seleccionar esta página
            </button>
          )}
          {can("export") && (
            <button type="button" className="btn btn-secondary btn-small" onClick={() => setExporting(list)} disabled={!list.length}>
              <Download size={14} /> Exportar a Excel
            </button>
          )}
        </div>
      </div>
      {selectedList.length > 0 && (
        <BulkBar
          selected={selectedList}
          properties={state.properties}
          filteredCount={list.length}
          onSelectFiltered={() => setPicked(new Set(list.map((p) => p.id)))}
          onClear={() => setPicked(new Set())}
          onExport={() => setExporting(selectedList)}
        />
      )}

      {(view === "map" || area) && (
        <PropertiesMap properties={list} area={area} onArea={setArea} onOpen={(p) => setSelected(p)} />
      )}
      {shown.length ? (
        <section className={`property-grid ${view === "list" ? "property-list" : ""}`} aria-label="Resultados de propiedades">
          {shown.map((p) => (
            <PropertyCard key={p.id} p={p} view={view} onOpen={() => setSelected(p)} confidential={confidential} selected={picked.has(p.id)} onToggle={selectable ? () => toggle(p.id) : undefined} />
          ))}
        </section>
      ) : (
        <section className="panel empty-state">
          <Building2 aria-hidden="true" />
          <h2>No hay propiedades con estos filtros</h2>
          <p className="muted">Ajusta los filtros de inventario o limpia la búsqueda.</p>
          <button className="btn btn-secondary" type="button" onClick={clear}>
            Limpiar filtros
          </button>
        </section>
      )}

      {pages > 1 && (
        <nav className="pagination" aria-label="Paginación de propiedades">
          <button className="icon-button" type="button" aria-label="Página anterior" disabled={current === 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>
            <ChevronLeft aria-hidden="true" />
          </button>
          <span>
            Página {current} de {pages}
          </span>
          <button className="icon-button" type="button" aria-label="Página siguiente" disabled={current === pages} onClick={() => setPage((v) => Math.min(pages, v + 1))}>
            <ChevronRight aria-hidden="true" />
          </button>
        </nav>
      )}

      {selected && (
        <PropertyDetail
          p={selected}
          onClose={() => setSelected(null)}
          onEdit={() => {
            setEditing(selected);
            setSelected(null);
          }}
        />
      )}
      {exporting && <ExportModal properties={exporting} onClose={() => setExporting(null)} />}
      {editing && <PropertyForm property={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} />}
    </div>
  );
}

function Select({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <label className="field compact-field">
      <span className="sr-only">{label}</span>
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Ubicación: mapa de OpenStreetMap con el punto exacto y los datos de dirección. */
function PropertyLocation({ p }: { p: Property }) {
  const d = p.details ?? {};
  const pt = p.mapPoint;
  const facts: [string, unknown][] = [
    ["Dirección", p.address],
    ["Código postal", d.postalCode],
    ["Planta", d.floor],
    ["Puerta", d.door],
    ["Zona", p.zone],
    ["Municipio", p.municipality],
    ["Provincia", d.province],
    ["Orientación", d.orientation],
  ];
  const delta = 0.006;
  const src = pt
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${pt.lng - delta * 1.6},${pt.lat - delta},${pt.lng + delta * 1.6},${pt.lat + delta}&layer=mapnik&marker=${pt.lat},${pt.lng}`
    : "";
  return (
    <section className="panel compact-panel property-location-panel">
      <div className="section-title">
        <h3>
          <MapPin size={16} aria-hidden="true" /> Ubicación
        </h3>
        {pt && (
          <a className="text-link" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${pt.lat}&mlon=${pt.lng}#map=17/${pt.lat}/${pt.lng}`}>
            Ampliar mapa <ExternalLink size={14} />
          </a>
        )}
      </div>
      <div className="property-location-grid">
        {pt ? (
          <iframe className="property-map" title={`Mapa de ${p.title}`} src={src} referrerPolicy="strict-origin-when-cross-origin" />
        ) : (
          <div className="property-map property-placeholder">
            <MapPin size={28} strokeWidth={1} />
            <span>SIN COORDENADAS · AÑÁDELAS EN LA FICHA</span>
          </div>
        )}
        <dl className="details-list">
          {facts.map(([label, v]) => (
            <div key={label}>
              <dt className="muted">{label}</dt>
              <dd>{v === undefined || v === null || v === "" ? "—" : String(v)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

function PropertyDetail({ p, onClose, onEdit }: { p: Property; onClose: () => void; onEdit: () => void }) {
  const { state, can } = useCore();
  const { busy, run } = useAction();
  const confidential = can("confidential");
  const q = propertyQuality(p, confidential);
  const deals = state?.deals.filter((d) => d.propertyId === p.id) ?? [];
  const matches = state ? goodMatches([p], state.demands) : [];
  const sections = [...new Set(fieldsFor(p.typology, confidential).map((f) => f.section))];
  const cover = p.media.filter((m) => m.type.startsWith("image/"));
  const [sending, setSending] = useState(false);

  const confirmAvailability = () =>
    run(
      "confirm",
      () => api(`/properties/${p.id}`, "PATCH", { availabilityStatus: "Confirmada", availabilityConfirmedAt: new Date().toISOString() }),
      "Disponibilidad confirmada.",
    );
  const archive = () =>
    run(
      "archive",
      () => api(`/properties/${p.id}`, "PATCH", { archivedAt: p.archivedAt ? null : new Date().toISOString() }),
      p.archivedAt ? "Propiedad recuperada." : "Propiedad archivada.",
    );

  const vis = webVisibility(p);
  const toggleWeb = () => {
    if (vis.visible) {
      if (!confirm(`¿Quitar ${p.reference} de marilozada.com? Seguirá en el CRM.`)) return;
      return run("web", () => api(`/properties/${p.id}`, "PATCH", { publishOnWeb: false }), "Desactivada: ya no aparece en la web.");
    }
    const patch: Record<string, unknown> = { publishOnWeb: true };
    if (can("publish")) patch.approvedForMarketing = true;
    return run("web", () => api(`/properties/${p.id}`, "PATCH", patch), "Activada en la web.");
  };
  const offMarket = isOffMarket(p);
  const canActivate = !offMarket && !p.archivedAt && WEB_STATUSES.includes(p.status) && (p.approvedForMarketing || can("publish"));

  const show = (v: unknown) => (v === true ? "Sí" : v === false ? "No" : v === null || v === undefined || v === "" ? "No facilitado" : String(v));

  return (
    <Modal eyebrow={`ML CORE · ${p.reference}`} title={p.title || "Sin título"} onClose={onClose} className="property-dialog">
      <div className="property-dialog-content">
        <div className={`web-switch ${vis.visible ? "is-on" : ""}`}>
          <Globe size={18} aria-hidden="true" />
          <div>
            <strong>{vis.visible ? "Visible en marilozada.com" : offMarket ? "OFF MARKET | Cartera privada" : "No aparece en marilozada.com"}</strong>
            <span className="muted">
              {vis.visible
                ? "Los cambios de la ficha (precio, fotos, textos) se ven en la web al momento."
                : offMarket
                  ? "Nunca se publica en la web. Compártela solo con clientes concretos mediante enlaces privados."
                  : !canActivate && vis.reason
                  ? `${vis.reason}.${!WEB_STATUSES.includes(p.status) ? " Cambia el estado para poder activarla." : ""}`
                  : vis.reason}
            </span>
          </div>
          {can("edit") && (vis.visible || canActivate) && (
            <button type="button" className={`btn ${vis.visible ? "btn-secondary" : "btn-primary"}`} disabled={!!busy} onClick={toggleWeb}>
              {vis.visible ? "Desactivar en la web" : "Activar en la web"}
            </button>
          )}
          {vis.visible && (
            <a className="text-link" href={`https://marilozada.com/propiedades/`} target="_blank" rel="noreferrer">
              Ver la web <ExternalLink size={13} />
            </a>
          )}
        </div>
        <div className="property-hero">
          <PropertyGallery property={p} />
          <div className="stack">
            <div className="row between">
              <span className="badge">{p.operation || "Operación pendiente"}</span>
              <span className={`badge ${p.availabilityStatus === "Confirmada" ? "status-confirmed" : "status-pending"}`}>
                {p.availabilityStatus}
              </span>
            </div>
            <dl className="property-detail-summary">
              <div>
                <dt className="muted">Precio</dt>
                <dd>
                  {money(p.price)}
                  {p.operation === "Alquiler" && p.price !== null ? " /mes" : ""}
                </dd>
              </div>
              <div>
                <dt className="muted">Ubicación</dt>
                <dd>{[p.address, p.zone, p.municipality].filter(Boolean).join(", ") || "No facilitado"}</dd>
              </div>
              <div>
                <dt className="muted">Estado</dt>
                <dd>{p.status || "No facilitado"}</dd>
              </div>
              <div>
                <dt className="muted">Disponibilidad</dt>
                <dd>
                  {p.availability || "No facilitado"}
                  {p.availabilityConfirmedAt ? ` · confirmada ${formatDate(p.availabilityConfirmedAt)}` : ""}
                </dd>
              </div>
              <div>
                <dt className="muted">Captación y gestión</dt>
                <dd>
                  Captó {String(p.details?.capturedBy || "—")} · gestiona {String(p.details?.managedBy || "—")}
                </dd>
              </div>
              <div>
                <dt className="muted">Alta y actualización</dt>
                <dd>
                  Alta {formatDate(p.createdAt)} · actualizada {formatDate(p.updatedAt)}
                </dd>
              </div>
            </dl>
            <PropertyMeta p={p} />
            <p>{p.description}</p>
            <a
              className="text-link"
              target="_blank"
              rel="noreferrer"
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.mapPoint ? `${p.mapPoint.lat},${p.mapPoint.lng}` : [p.address, p.municipality, "España"].join(", "))}`}
            >
              Ver en Google Maps <ExternalLink size={14} />
            </a>
          </div>
        </div>

        <PropertyLocation p={p} />

        {offMarket && <OffMarketSummary p={p} confidential={confidential} />}
        {offMarket && <PrivateLinksPanel p={p} />}

        <div className="property-quality-strip">
          <strong>Ficha completada al {q.completion}%</strong>
          <div className="quality-tags">
            {q.criticalMissing.map((m) => (
              <span key={m} className="badge status-pending">
                Falta: {m}
              </span>
            ))}
            {!q.hasPhotos && <span className="badge status-pending">Sin fotografías</span>}
            {!q.criticalMissing.length && <span className="badge status-confirmed">Obligatorios completos</span>}
          </div>
        </div>

        <section className="panel compact-panel">
          <div className="section-title">
            <h3>Ficha completa</h3>
          </div>
          {sections.map((s) => (
            <div key={s}>
              <span className="tiny-label">{s.toUpperCase()}</span>
              <dl className="details-list">
                {fieldsFor(p.typology, confidential)
                  .filter((f) => f.section === s)
                  .map((f) => (
                    <div key={f.key}>
                      <dt className="muted">{f.label}</dt>
                      <dd>
                        {f.key === "price" ? (
                          money(p.price)
                        ) : typeof fieldValue(p, f.key) === "string" && /^https?:\/\//.test(String(fieldValue(p, f.key))) ? (
                          <a className="text-link" href={String(fieldValue(p, f.key))} target="_blank" rel="noreferrer">
                            Abrir enlace
                          </a>
                        ) : (
                          show(fieldValue(p, f.key))
                        )}
                      </dd>
                    </div>
                  ))}
              </dl>
            </div>
          ))}
        </section>

        <section className="panel compact-panel">
          <div className="section-title">
            <h3>Clientes compatibles</h3>
            <Link className="text-link" href="/clientes/coincidencias">
              Ver coincidencias
            </Link>
          </div>
          {matches.length ? (
            matches.map((m) => {
              const c = state?.contacts.find((x) => x.id === m.contactId);
              return (
                <p key={m.demandId}>
                  <Link href={`/clientes/360/${m.contactId}`}>{c?.name ?? "Cliente"}</Link> · {m.decision}
                </p>
              );
            })
          ) : (
            <p className="muted">Ninguna demanda activa encaja con los datos confirmados.</p>
          )}
        </section>

        <section className="panel compact-panel">
          <h3>ML DEAL FLOW · Operaciones de esta propiedad</h3>
          {deals.length ? (
            deals.map((d) => (
              <p key={d.id}>
                <strong>{d.title}</strong> · {d.stage}
                {confidential && d.expectedFee !== null ? ` · ${money(d.expectedFee)} previstos` : ""}
              </p>
            ))
          ) : (
            <p className="muted">Sin operaciones abiertas.</p>
          )}
        </section>

        {p.rentalMode && p.rentalMode !== "Completo" && (
          <section className="panel compact-panel">
            <div className="section-title">
              <h3>{p.rentalMode}</h3>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Unidad</th>
                    <th>m²</th>
                    <th>Precio</th>
                    <th>Estado</th>
                    <th>Inquilino</th>
                  </tr>
                </thead>
                <tbody>
                  {(p.units ?? []).map((u) => {
                    const ct = state?.contracts.find((c) => c.unitId === u.id && c.status === "Firmado");
                    return (
                      <tr key={u.id}>
                        <td>
                          {u.name}
                          <small className="muted d-block">
                            {[u.privateBathroom ? "baño propio" : "", u.furnished ? "amueblada" : ""].filter(Boolean).join(" · ")}
                          </small>
                        </td>
                        <td>{u.area ?? "—"}</td>
                        <td>{money(u.price)}/mes</td>
                        <td>
                          <span className={`badge ${u.status === "Disponible" ? "status-confirmed" : "status-pending"}`}>{u.status}</span>
                        </td>
                        <td>{ct ? `${ct.counterpartName} · hasta ${ct.endDate ?? "—"}` : "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )}

        <section className="panel compact-panel">
          <div className="section-title">
            <h3>Documentos legales</h3>
          </div>
          <DocumentList
            docs={p.documents ?? []}
            canEdit={can("edit")}
            onChange={(documents) => run("docs", () => api(`/properties/${p.id}`, "PATCH", { documents }), "Documentos guardados.")}
          />
        </section>

        <section className="panel compact-panel">
          <div className="section-title">
            <h3>Fotos</h3>
          </div>
          {cover.length ? (
            <div className="media-grid">
              {cover.map((m) => (
                <figure key={m.id} className="media-item">
                  <img src={m.url} alt={m.name} loading="lazy" />
                </figure>
              ))}
            </div>
          ) : (
            <div className="empty-state">Sin fotografías. Añádelas desde «Editar ficha».</div>
          )}
        </section>

        {confidential && (
          <section className="panel compact-panel">
            <div className="section-title">
              <h3>Propietarios</h3>
              <ShieldCheck size={16} />
            </div>
            {p.owners.length ? (
              p.owners.map((o) => (
                <dl key={o.id} className="property-detail-summary">
                  <div>
                    <dt className="muted">Nombre</dt>
                    <dd>{o.name || "Nombre pendiente"}</dd>
                  </div>
                  <div>
                    <dt className="muted">Teléfono</dt>
                    <dd>{o.phone || "Teléfono pendiente"}</dd>
                  </div>
                  <div>
                    <dt className="muted">Email</dt>
                    <dd>{o.email || "Email pendiente"}</dd>
                  </div>
                </dl>
              ))
            ) : (
              <p className="muted">Sin propietarios registrados.</p>
            )}
          </section>
        )}

        <section className="panel compact-panel">
          <h3>Historial</h3>
          <ul className="property-history">
            {p.history.map((h) => (
              <li key={h.id}>
                <strong>{h.action}</strong> <span className="muted">· {h.by} · {formatDate(h.at)}</span>
                {h.detail && <p className="muted">{h.detail}</p>}
              </li>
            ))}
          </ul>
        </section>
      </div>
      <footer className="form-actions property-dialog-actions">
        {can("edit") && (
          <button className="btn btn-secondary" disabled={!!busy} onClick={archive}>
            {p.archivedAt ? "Recuperar" : "Archivar"}
          </button>
        )}
        <div className="dialog-main-actions">
          {can("edit") && (
            <button className="btn btn-secondary" disabled={!!busy} onClick={confirmAvailability}>
              {p.availabilityStatus === "Confirmada" ? "Volver a confirmar disponibilidad" : "Confirmar disponibilidad"}
            </button>
          )}
          {can("edit") && (
            <Link className="btn btn-secondary" href={`/operaciones?nueva=${p.id}`}>
              Nueva oportunidad
            </Link>
          )}
          {can("edit") && (
            <Link className="btn btn-secondary" href={`/agenda?crear=1`}>
              Programar visita
            </Link>
          )}
          <button className="btn btn-secondary" onClick={() => window.open(`/ficha?ids=${p.id}&imprimir=1`, "_blank")}>
            <FileText size={16} />
            Ficha PDF
          </button>
          <button className="btn btn-secondary" onClick={() => setSending(true)}>
            <Send size={16} />
            Enviar a un cliente
          </button>
          {can("edit") && (
            <button className="btn btn-primary" onClick={onEdit}>
              <Pencil size={16} />
              Editar ficha
            </button>
          )}
        </div>
      </footer>
      {sending && <SendTemplateModal property={p} defaultTemplate="tpl-propuesta" onClose={() => setSending(false)} />}
    </Modal>
  );
}

/** Origen de un inmueble OFF MARKET. Datos del colaborador y condiciones: solo con permiso de confidencial. */
function OffMarketSummary({ p, confidential }: { p: Property; confidential: boolean }) {
  const d = p.details ?? {};
  return (
    <section className="panel compact-panel">
      <div className="section-title">
        <h3>OFF MARKET · Origen</h3>
        <ShieldCheck size={16} />
      </div>
      <dl className="property-detail-summary">
        <div>
          <dt className="muted">Origen</dt>
          <dd>{String(d.offMarketSource || "No indicado")}</dd>
        </div>
        {d.offMarketSource === "Colaborador" && (
          <div>
            <dt className="muted">Colaborador</dt>
            <dd>{String(d.collaboratorName || "—")}</dd>
          </div>
        )}
        {confidential && d.collaboratorContact && (
          <div>
            <dt className="muted">Contacto</dt>
            <dd>{String(d.collaboratorContact)}</dd>
          </div>
        )}
        {confidential && d.collaboratorTerms && (
          <div>
            <dt className="muted">Condiciones</dt>
            <dd>{String(d.collaboratorTerms)}</dd>
          </div>
        )}
        {p.externalUrl && (
          <div>
            <dt className="muted">Anuncio original</dt>
            <dd>
              <a className="text-link" href={p.externalUrl} target="_blank" rel="noreferrer">
                Abrir enlace <ExternalLink size={13} />
              </a>
            </dd>
          </div>
        )}
        {d.authNotes && (
          <div>
            <dt className="muted">Notas de la autorización</dt>
            <dd>{String(d.authNotes)}</dd>
          </div>
        )}
      </dl>
    </section>
  );
}
