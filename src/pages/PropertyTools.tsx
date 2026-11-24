// Herramientas del listado de propiedades (como Inmovilla): filtros guardados, exportación a
// Excel eligiendo campos y acciones masivas sobre la selección.
import { useEffect, useMemo, useState } from "react";
import { Archive, BadgeCheck, Bookmark, Download, FileText, Globe, Trash2, UserRoundCog, X } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { fieldsFor, fieldValue, PROPERTY_STATUSES, webVisibility } from "../core/domain";
import type { Property } from "../core/types";
import { Modal } from "../components/Modal";
import { api } from "../lib/api";
import { formatDate } from "../lib/format";

// ---------- Filtros guardados (por persona, en este navegador) ----------
export type FilterSet = Record<string, string>;
interface Saved {
  name: string;
  filters: FilterSet;
}

const store = {
  read<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      return raw ? (JSON.parse(raw) as T) : fallback;
    } catch {
      return fallback;
    }
  },
  write(key: string, value: unknown) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* navegador sin almacenamiento: el filtro no se guarda */
    }
  },
};

export function SavedFilters({ current, onApply }: { current: FilterSet; onApply: (f: FilterSet) => void }) {
  const { session } = useCore();
  const key = `mlcore-filtros-${session?.user.id ?? "anon"}`;
  const [saved, setSaved] = useState<Saved[]>(() => store.read(key, []));
  useEffect(() => setSaved(store.read(key, [])), [key]);
  const persist = (list: Saved[]) => {
    setSaved(list);
    store.write(key, list);
  };
  const active = saved.find((s) => JSON.stringify(s.filters) === JSON.stringify(current));
  return (
    <div className="saved-filters">
      <label className="field compact-field">
        <span className="sr-only">Filtros guardados</span>
        <select
          aria-label="Filtros guardados"
          value={active?.name ?? ""}
          onChange={(e) => {
            const s = saved.find((x) => x.name === e.target.value);
            if (s) onApply(s.filters);
          }}
        >
          <option value="">{saved.length ? "Mis filtros guardados" : "Sin filtros guardados"}</option>
          {saved.map((s) => (
            <option key={s.name} value={s.name}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="icon-button"
        aria-label="Guardar los filtros actuales"
        title="Guardar los filtros actuales"
        onClick={() => {
          const name = prompt("Nombre para este filtro", active?.name ?? "")?.trim();
          if (name) persist([...saved.filter((s) => s.name !== name), { name, filters: current }]);
        }}
      >
        <Bookmark size={16} />
      </button>
      {active && (
        <button type="button" className="icon-button" aria-label={`Borrar el filtro «${active.name}»`} title="Borrar este filtro guardado" onClick={() => persist(saved.filter((s) => s !== active))}>
          <Trash2 size={16} />
        </button>
      )}
    </div>
  );
}

// ---------- Exportar a Excel ----------
type Col = { key: string; label: string; get: (p: Property) => string | number | boolean | null; confidential?: boolean };

const yesNo = (v: unknown) => (v === true ? "Sí" : v === false ? "No" : v === null || v === undefined || v === "" ? null : (v as string | number));

function columns(confidential: boolean, userName: (id?: string) => string): Col[] {
  const base: Col[] = [
    { key: "reference", label: "Referencia", get: (p) => p.reference },
    { key: "title", label: "Título", get: (p) => p.title },
    { key: "operation", label: "Operación", get: (p) => p.operation || null },
    { key: "status", label: "Estado", get: (p) => p.status || null },
    { key: "price", label: "Precio (€)", get: (p) => p.price },
    { key: "typology", label: "Tipo", get: (p) => p.typology ?? null },
    { key: "address", label: "Dirección", get: (p) => p.address },
    { key: "zone", label: "Zona", get: (p) => p.zone },
    { key: "municipality", label: "Municipio", get: (p) => p.municipality },
    { key: "bedrooms", label: "Dormitorios", get: (p) => p.bedrooms },
    { key: "bathrooms", label: "Baños", get: (p) => p.bathrooms },
    { key: "area", label: "Superficie (m²)", get: (p) => p.area },
    { key: "availabilityStatus", label: "Disponibilidad", get: (p) => p.availabilityStatus },
    { key: "capturedBy", label: "Captado por", get: (p) => (p.details?.capturedBy as string) ?? null },
    { key: "managedBy", label: "Gestionado por", get: (p) => (p.details?.managedBy as string) ?? null },
    { key: "agent", label: "Comercial asignado", get: (p) => (p.agentId ? userName(p.agentId) : null) },
    { key: "web", label: "Visible en la web", get: (p) => yesNo(webVisibility(p).visible) },
    { key: "photos", label: "Nº de fotos", get: (p) => p.media.filter((m) => m.type.startsWith("image/")).length },
    { key: "features", label: "Características", get: (p) => p.features.join(", ") || null },
    { key: "createdAt", label: "Alta", get: (p) => formatDate(p.createdAt) },
    { key: "updatedAt", label: "Última actualización", get: (p) => formatDate(p.updatedAt) },
    { key: "description", label: "Descripción", get: (p) => p.description || null },
  ];
  const top = new Set(base.map((c) => c.key));
  const extra: Col[] = fieldsFor(undefined, confidential)
    .filter((f) => !top.has(f.key))
    .map((f) => ({ key: f.key, label: f.label, get: (p: Property) => yesNo(fieldValue(p, f.key)), confidential: f.internal }));
  const owners: Col[] = confidential
    ? [
        { key: "ownerName", label: "Propietario", get: (p) => p.owners.map((o) => o.name).join(" / ") || null, confidential: true },
        { key: "ownerPhone", label: "Teléfono del propietario", get: (p) => p.owners.map((o) => o.phone).filter(Boolean).join(" / ") || null, confidential: true },
        { key: "notes", label: "Notas internas", get: (p) => p.notes || null, confidential: true },
      ]
    : [];
  return [...base, ...extra, ...owners];
}

const DEFAULT_COLUMNS = ["reference", "title", "operation", "status", "price", "typology", "zone", "municipality", "bedrooms", "bathrooms", "area", "availabilityStatus", "managedBy"];

export function ExportModal({ properties, onClose }: { properties: Property[]; onClose: () => void }) {
  const { state, can, session } = useCore();
  const confidential = can("confidential");
  const userName = (id?: string) => state?.users.find((u) => u.id === id)?.name ?? "";
  const cols = useMemo(() => columns(confidential, userName), [confidential, state]); // eslint-disable-line react-hooks/exhaustive-deps
  const key = `mlcore-export-cols-${session?.user.id ?? "anon"}`;
  const [chosen, setChosen] = useState<string[]>(() => store.read(key, DEFAULT_COLUMNS).filter((k) => cols.some((c) => c.key === k)));
  const [busy, setBusy] = useState(false);
  const toggle = (k: string) => setChosen((x) => (x.includes(k) ? x.filter((y) => y !== k) : [...x, k]));

  const download = async () => {
    setBusy(true);
    try {
      store.write(key, chosen);
      const picked = cols.filter((c) => chosen.includes(c.key));
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      const header = picked.map((c) => ({ value: c.label, fontWeight: "bold" as const, backgroundColor: "#13273F", color: "#F6EFE6" }));
      const rows = properties.map((p) => picked.map((c) => ({ value: c.get(p) ?? null })));
      await writeXlsxFile([header, ...rows] as never, {
        sheet: "Propiedades",
        columns: picked.map((c) => ({ width: c.key === "description" ? 60 : c.key === "title" || c.key === "address" ? 34 : 16 })),
        stickyRowsCount: 1,
      }).toFile(`propiedades-ml-core-${new Date().toISOString().slice(0, 10)}.xlsx`);
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal eyebrow="EXPORTAR A EXCEL" title={`${properties.length} ${properties.length === 1 ? "propiedad" : "propiedades"}`} onClose={onClose}>
      <p className="muted">Elige las columnas. La selección se recuerda para la próxima vez.</p>
      <div className="row export-quick">
        <button type="button" className="text-link" onClick={() => setChosen(cols.map((c) => c.key))}>
          Todas
        </button>
        <button type="button" className="text-link" onClick={() => setChosen(DEFAULT_COLUMNS)}>
          Básicas
        </button>
        <button type="button" className="text-link" onClick={() => setChosen([])}>
          Ninguna
        </button>
      </div>
      <fieldset className="export-columns">
        <legend className="sr-only">Columnas</legend>
        {cols.map((c) => (
          <label key={c.key} className="checkbox-row">
            <input type="checkbox" checked={chosen.includes(c.key)} onChange={() => toggle(c.key)} />
            {c.label}
            {c.confidential && <span className="badge">confidencial</span>}
          </label>
        ))}
      </fieldset>
      <div className="form-actions">
        <button type="button" className="btn btn-secondary" onClick={onClose}>
          Cancelar
        </button>
        <button type="button" className="btn btn-primary" disabled={!chosen.length || busy} onClick={download}>
          <Download size={16} /> Descargar Excel
        </button>
      </div>
    </Modal>
  );
}

// ---------- Acciones masivas ----------
export function BulkBar({
  selected,
  properties,
  filteredCount,
  onSelectFiltered,
  onClear,
  onExport,
}: {
  selected: Property[];
  properties: Property[];
  filteredCount: number;
  onSelectFiltered: () => void;
  onClear: () => void;
  onExport: () => void;
}) {
  const { can } = useCore();
  const { busy, run } = useAction();
  const [manager, setManager] = useState("");
  const n = selected.length;
  const managers = [...new Set(properties.flatMap((p) => [p.details?.managedBy, p.details?.capturedBy]).filter(Boolean).map(String))];
  const each = (label: string, patch: (p: Property) => Partial<Property> | null, success: string) => {
    if (!confirm(`${label} en ${n} ${n === 1 ? "propiedad" : "propiedades"}?`)) return;
    void run(
      "bulk",
      async () => {
        for (const p of selected) {
          const body = patch(p);
          if (body) await api(`/properties/${p.id}`, "PATCH", body);
        }
      },
      success,
    ).then((ok) => ok && onClear());
  };

  return (
    <section className="panel bulk-bar" aria-label="Acciones sobre la selección">
      <strong>
        {n} {n === 1 ? "seleccionada" : "seleccionadas"}
      </strong>
      {n < filteredCount && (
        <button type="button" className="text-link" onClick={onSelectFiltered}>
          Seleccionar las {filteredCount} filtradas
        </button>
      )}
      <button type="button" className="text-link" onClick={onClear}>
        <X size={14} /> Quitar selección
      </button>
      <span className="bulk-sep" aria-hidden="true" />
      {can("edit") && (
        <>
          <label className="field compact-field">
            <span className="sr-only">Cambiar estado</span>
            <select
              aria-label="Cambiar estado comercial"
              value=""
              disabled={!!busy}
              onChange={(e) => {
                const status = e.target.value as Property["status"];
                if (status) each(`¿Cambiar el estado a «${status}»`, () => ({ status }), `Estado cambiado a ${status}.`);
              }}
            >
              <option value="">Cambiar estado…</option>
              {PROPERTY_STATUSES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <span className="bulk-manager">
            <input list="bulk-managers" placeholder="Gestor" aria-label="Asignar gestor" value={manager} onChange={(e) => setManager(e.target.value)} />
            <datalist id="bulk-managers">
              {managers.map((m) => (
                <option key={m} value={m} />
              ))}
            </datalist>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={!manager.trim() || !!busy}
              onClick={() => each(`¿Asignar el gestor «${manager.trim()}»`, (p) => ({ details: { ...p.details, managedBy: manager.trim() } }), "Gestor asignado.")}
            >
              <UserRoundCog size={14} /> Asignar
            </button>
          </span>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={!!busy}
            onClick={() => each("¿Confirmar la disponibilidad hoy", () => ({ availabilityStatus: "Confirmada", availabilityConfirmedAt: new Date().toISOString() }), "Disponibilidad confirmada.")}
          >
            <BadgeCheck size={14} /> Confirmar disponibilidad
          </button>
        </>
      )}
      {can("publish") && (
        <>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={!!busy}
            onClick={() => each("¿Activar en la web", () => ({ approvedForMarketing: true, publishOnWeb: true }), "Activadas en la web.")}
          >
            <Globe size={14} /> Activar en la web
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={!!busy}
            onClick={() => each("¿Desactivar en la web", () => ({ publishOnWeb: false }), "Desactivadas en la web.")}
          >
            Desactivar en la web
          </button>
        </>
      )}
      <button
        type="button"
        className="btn btn-secondary btn-small"
        onClick={() => window.open(`/ficha?ids=${selected.map((p) => p.id).join(",")}&imprimir=1`, "_blank")}
        title="Una ficha por página, lista para guardar en PDF"
      >
        <FileText size={14} /> Fichas PDF
      </button>
      {can("export") && (
        <button type="button" className="btn btn-secondary btn-small" onClick={onExport}>
          <Download size={14} /> Exportar
        </button>
      )}
      {can("edit") && (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={!!busy}
          onClick={() => each("¿Archivar", (p) => (p.archivedAt ? null : { archivedAt: new Date().toISOString() }), "Propiedades archivadas.")}
        >
          <Archive size={14} /> Archivar
        </button>
      )}
    </section>
  );
}
