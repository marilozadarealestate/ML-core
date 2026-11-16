import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Check, PenLine, Trash2, Undo2 } from "lucide-react";
import type { Property } from "../core/types";
import { money } from "../lib/format";

export type LatLng = [number, number];

/** ¿Está el punto dentro del polígono? (trazado de rayos). */
export function insidePolygon(pt: { lat: number; lng: number }, poly: LatLng[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i];
    const [yj, xj] = poly[j];
    if (yi > pt.lat !== yj > pt.lat && pt.lng < ((xj - xi) * (pt.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const NAVY = "#13273f";
const COLOR: Record<string, string> = { Disponible: NAVY, Reservada: "#8a6d4b", Alquilada: "#7d8794", Vendida: "#7d8794", Retirada: "#b9b2a8" };

/**
 * Mapa de la cartera (OpenStreetMap). Cada propiedad con coordenadas es un punto; «Dibujar zona»
 * permite marcar un polígono con clics y filtrar el listado a lo que queda dentro.
 */
export function PropertiesMap({
  properties,
  area,
  onArea,
  onOpen,
}: {
  properties: Property[];
  area: LatLng[] | null;
  onArea: (a: LatLng[] | null) => void;
  onOpen: (p: Property) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const markers = useRef<L.LayerGroup | null>(null);
  const shape = useRef<L.Layer | null>(null);
  const [drawing, setDrawing] = useState(false);
  const [draft, setDraft] = useState<LatLng[]>([]);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;

  // Crear el mapa una vez.
  useEffect(() => {
    if (!box.current || map.current) return;
    const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([39.47, -0.37], 10);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(m);
    markers.current = L.layerGroup().addTo(m);
    map.current = m;
    // El contenedor cambia de tamaño al montarse y con la ventana: Leaflet tiene que saberlo.
    const ro = new ResizeObserver(() => m.invalidateSize());
    ro.observe(box.current);
    const t = setTimeout(() => m.invalidateSize(), 250);
    return () => {
      ro.disconnect();
      clearTimeout(t);
      m.remove();
      map.current = null;
    };
  }, []);

  // Puntos de las propiedades.
  const withPoint = properties.filter((p) => p.mapPoint?.lat && p.mapPoint?.lng);
  const key = withPoint.map((p) => `${p.id}:${p.status}`).join("|");
  useEffect(() => {
    const m = map.current;
    const g = markers.current;
    if (!m || !g) return;
    g.clearLayers();
    for (const p of withPoint) {
      const mk = L.circleMarker([p.mapPoint!.lat, p.mapPoint!.lng], {
        radius: 8,
        color: "#fff",
        weight: 2,
        fillColor: COLOR[p.status] ?? NAVY,
        fillOpacity: 0.95,
      });
      const el = document.createElement("div");
      el.className = "map-popup";
      const title = document.createElement("strong");
      title.textContent = p.title;
      const meta = document.createElement("span");
      meta.textContent = `${p.reference} · ${p.price !== null ? money(p.price) + (p.operation !== "Venta" ? "/mes" : "") : "Precio pendiente"} · ${p.status || "Sin estado"}`;
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "text-link";
      btn.textContent = "Abrir ficha";
      btn.onclick = () => openRef.current(p);
      el.append(title, meta, btn);
      mk.bindPopup(el);
      mk.bindTooltip(`${p.reference} · ${p.title}`);
      g.addLayer(mk);
    }
    if (withPoint.length && !area) m.fitBounds(L.latLngBounds(withPoint.map((p) => [p.mapPoint!.lat, p.mapPoint!.lng])), { padding: [30, 30], maxZoom: 15 });
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Zona dibujada (o borrador mientras se dibuja).
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (shape.current) m.removeLayer(shape.current);
    shape.current = null;
    const pts = drawing ? draft : area ?? [];
    if (!pts.length) return;
    shape.current = (drawing ? L.polyline(pts, { color: "#8a6d4b", dashArray: "6 6", weight: 2 }) : L.polygon(pts, { color: "#8a6d4b", weight: 2, fillOpacity: 0.08 })).addTo(m);
    if (!drawing && area) m.fitBounds(L.latLngBounds(area), { padding: [30, 30] });
  }, [area, draft, drawing]);

  // Clics para añadir vértices.
  useEffect(() => {
    const m = map.current;
    if (!m || !drawing) return;
    const click = (e: L.LeafletMouseEvent) => setDraft((d) => [...d, [e.latlng.lat, e.latlng.lng]]);
    m.on("click", click);
    m.getContainer().style.cursor = "crosshair";
    m.doubleClickZoom.disable();
    return () => {
      m.off("click", click);
      m.getContainer().style.cursor = "";
      m.doubleClickZoom.enable();
    };
  }, [drawing]);

  const finish = () => {
    if (draft.length >= 3) onArea(draft);
    setDrawing(false);
    setDraft([]);
  };

  return (
    <section className="panel properties-map-panel" aria-label="Mapa de propiedades">
      <div className="row properties-map-tools">
        {!drawing ? (
          <>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => (setDraft([]), setDrawing(true))}>
              <PenLine size={14} /> {area ? "Dibujar otra zona" : "Dibujar zona"}
            </button>
            {area && (
              <button type="button" className="btn btn-secondary btn-small" onClick={() => onArea(null)}>
                <Trash2 size={14} /> Quitar zona
              </button>
            )}
            <span className="muted">
              {withPoint.length} de {properties.length} con ubicación en el mapa
              {area ? " · filtrando por la zona dibujada" : ""}
            </span>
          </>
        ) : (
          <>
            <span className="muted">Haz clic en el mapa para marcar los vértices ({draft.length}). Mínimo 3.</span>
            <button type="button" className="btn btn-secondary btn-small" disabled={!draft.length} onClick={() => setDraft((d) => d.slice(0, -1))}>
              <Undo2 size={14} /> Deshacer
            </button>
            <button type="button" className="btn btn-primary btn-small" disabled={draft.length < 3} onClick={finish}>
              <Check size={14} /> Terminar zona
            </button>
            <button type="button" className="text-link" onClick={() => (setDrawing(false), setDraft([]))}>
              Cancelar
            </button>
          </>
        )}
      </div>
      <div ref={box} className="properties-map" />
    </section>
  );
}
