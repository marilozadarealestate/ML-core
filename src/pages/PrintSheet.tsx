import { useEffect } from "react";
import { useSearch } from "wouter";
import { Printer } from "lucide-react";
import { useCore } from "../core/context";
import type { Property } from "../core/types";
import { money } from "../lib/format";

/** Datos de contacto de la agencia que aparecen en la ficha para el cliente. */
const AGENCY = { name: "Mari Lozada Real Estate", phone: "+34 641 21 21 54", web: "marilozada.com" };

/**
 * Ficha para el cliente (una o varias propiedades), lista para «Guardar como PDF».
 * Solo datos comerciales: nada de propietarios, notas internas, honorarios ni dirección exacta
 * (salvo que la ficha tenga permiso para publicarla).
 */
export function PrintSheet() {
  const { state } = useCore();
  const params = new URLSearchParams(useSearch());
  const ids = (params.get("ids") ?? "").split(",").filter(Boolean);
  const list = (state?.properties ?? []).filter((p) => ids.includes(p.id)).sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  const auto = params.get("imprimir") === "1";

  useEffect(() => {
    document.title = list.length === 1 ? `${list[0].reference} · ${list[0].title}` : `Selección de ${list.length} propiedades · ${AGENCY.name}`;
    if (auto && list.length) {
      const t = setTimeout(() => window.print(), 900);
      return () => clearTimeout(t);
    }
  }, [list.length, auto]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!state) return null;
  if (!list.length) return <p className="print-empty">No hay propiedades para mostrar.</p>;
  return (
    <div className="print-root">
      <div className="print-toolbar no-print">
        <span>
          {list.length} {list.length === 1 ? "ficha" : "fichas"} · usa «Guardar como PDF» en el diálogo de impresión
        </span>
        <button className="btn btn-primary" onClick={() => window.print()}>
          <Printer size={16} /> Imprimir o guardar PDF
        </button>
      </div>
      {list.map((p) => (
        <Sheet key={p.id} p={p} agentName={state.users.find((u) => u.id === p.agentId)?.name} />
      ))}
    </div>
  );
}

function Sheet({ p, agentName }: { p: Property; agentName?: string }) {
  const d = p.details ?? {};
  const photos = p.media.filter((m) => m.type.startsWith("image/") && !m.restricted).sort((a, b) => Number(!!b.cover) - Number(!!a.cover));
  const rent = p.operation !== "Venta" && p.price !== null;
  const facts: [string, unknown][] = [
    ["Tipo", p.typology],
    ["Superficie", p.area ? `${p.area} m²` : null],
    ["Útiles", d.usefulArea ? `${d.usefulArea} m²` : null],
    ["Dormitorios", p.bedrooms],
    ["Baños", p.bathrooms],
    ["Planta", d.floor],
    ["Ascensor", d.lift === true ? "Sí" : d.lift === false ? "No" : null],
    ["Amueblado", d.furnished === true ? "Sí" : null],
    ["Estado", d.condition],
    ["Certificado energético", d.energyCertificate],
    ["Parcela", d.plotArea ? `${d.plotArea} m²` : null],
    ["Duración", d.rentalDuration],
    ["Fianza", d.deposit ? money(Number(d.deposit)) : null],
    ["Mascotas", d.petsAllowed === true ? "Admitidas" : d.petsAllowed === false ? "No admitidas" : null],
  ].filter(([, v]) => v !== null && v !== undefined && v !== "") as [string, unknown][];
  const where = [p.publishAddress ? p.address : "", p.zone, p.municipality, d.province].filter(Boolean).join(", ");
  const contact = String(d.managedBy || agentName || "");

  return (
    <article className="print-sheet">
      <header className="print-head">
        <img src="/brand/MLRE-logo-ivory-transparente.png" alt={AGENCY.name} />
        <span>REF. {p.reference}</span>
      </header>
      <section className="print-title">
        <div>
          <p className="print-eyebrow">{[p.operation, p.typology].filter(Boolean).join(" · ").toUpperCase()}</p>
          <h1>{p.title}</h1>
          <p className="print-where">{where}</p>
        </div>
        <div className="print-price">
          {p.price !== null ? money(p.price) : "Precio a consultar"}
          {rent && <small>/mes</small>}
        </div>
      </section>
      {photos.length ? (
        <section className={`print-photos n${Math.min(photos.length, 5)}`}>
          {photos.slice(0, 5).map((m) => (
            <img key={m.id} src={m.url} alt="" />
          ))}
        </section>
      ) : (
        <section className="print-photos-empty">Fotografías disponibles bajo petición</section>
      )}
      <section className="print-body">
        <div>
          <h2>Descripción</h2>
          {(p.description || "").split(/\n+/).map((para, i) => (
            <p key={i}>{para}</p>
          ))}
          {!!p.features.length && (
            <>
              <h2>Características</h2>
              <ul className="print-features">
                {p.features.map((f) => (
                  <li key={f}>{f}</li>
                ))}
              </ul>
            </>
          )}
        </div>
        <aside>
          <h2>Datos</h2>
          <dl>
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{String(v)}</dd>
              </div>
            ))}
          </dl>
        </aside>
      </section>
      <footer className="print-foot">
        <div>
          <strong>{AGENCY.name}</strong>
          {contact && <span>Te atiende: {contact}</span>}
        </div>
        <div>
          <span>{AGENCY.phone}</span>
          <span>{AGENCY.web}</span>
        </div>
      </footer>
      <p className="print-legal">
        Información orientativa sin valor contractual, sujeta a cambios y a disponibilidad. Superficies aproximadas. Los honorarios y gastos se
        informan antes de la firma.
      </p>
    </article>
  );
}
