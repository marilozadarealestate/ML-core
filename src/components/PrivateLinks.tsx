import { useEffect, useState } from "react";
import { Copy, Link2, Loader2, MessageCircle, XCircle } from "lucide-react";
import { toast } from "sonner";
import { useCore } from "../core/context";
import { waLink } from "../core/automations";
import { offMarketAuth } from "../core/domain";
import type { Property, ShareLink } from "../core/types";
import { DATA_MODE, errorMessage, privado } from "../lib/api";
import { formatDate } from "../lib/format";

export async function createPrivateLink(input: { propertyId: string; contactId?: string; demandId?: string; days?: number; note?: string }) {
  return privado<ShareLink>("/links", "POST", input);
}

export const linkMessage = (p: Property, url: string, name?: string) =>
  `Hola${name ? ` ${name.split(" ")[0]}` : ""}, te comparto en privado un inmueble que no está publicado y encaja con lo que buscas: ${p.title}. Puedes verlo aquí: ${url}\nEl enlace es solo para ti y caduca en unos días. Mari Lozada Real Estate`;

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success("Enlace copiado.");
  } catch {
    prompt("Copia el enlace:", text);
  }
}

const linkState = (l: ShareLink) => (l.revokedAt ? "Anulado" : Date.parse(l.expiresAt) < Date.now() ? "Caducado" : "Activo");

/** Panel de la ficha: enlaces privados por cliente de un inmueble OFF MARKET. */
export function PrivateLinksPanel({ p }: { p: Property }) {
  const { state, can } = useCore();
  const auth = offMarketAuth(p);
  const [links, setLinks] = useState<ShareLink[] | null>(null);
  const [contactId, setContactId] = useState("");
  const [days, setDays] = useState(15);
  const [busy, setBusy] = useState("");
  const edit = can("edit") || can("manageDemands");
  const live = DATA_MODE === "api";

  const load = () =>
    privado<ShareLink[]>(`/links?propertyId=${p.id}`)
      .then(setLinks)
      .catch((e) => {
        setLinks([]);
        toast.error(errorMessage(e));
      });
  useEffect(() => {
    if (live && edit) void load();
  }, [p.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const create = async () => {
    setBusy("new");
    try {
      const l = await createPrivateLink({ propertyId: p.id, contactId: contactId || undefined, days });
      await copy(l.url);
      setContactId("");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy("");
    }
  };
  const revoke = async (l: ShareLink) => {
    if (!confirm("¿Anular este enlace? El cliente dejará de poder ver la ficha.")) return;
    setBusy(l.id);
    try {
      await privado(`/links/${l.id}/revoke`, "POST");
      toast.success("Enlace anulado.");
      await load();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy("");
    }
  };

  const clients = (state?.contacts ?? []).filter((c) => c.kind !== "Propietario");

  return (
    <section className="panel compact-panel">
      <div className="section-title">
        <h3>Enlaces privados</h3>
        <Link2 size={16} />
      </div>
      <p className="muted">
        Autorización del propietario: {auth.share ? "compartir con clientes ✓" : "sin permiso para compartir"} · fotos {auth.photos ? "✓" : "no"} · dirección{" "}
        {auth.address ? "✓" : "no"}
        {auth.date ? ` · firmada ${formatDate(auth.date)}` : ""}
      </p>
      {!live ? (
        <p className="muted">Los enlaces privados solo funcionan con la base de datos real.</p>
      ) : !auth.share ? (
        <p className="notice">Registra en «Editar ficha» la autorización del propietario para compartir con clientes antes de crear enlaces.</p>
      ) : (
        edit && (
          <div className="row private-link-form">
            <label className="field">
              Cliente
              <select value={contactId} onChange={(e) => setContactId(e.target.value)}>
                <option value="">Sin cliente concreto</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Caduca en
              <select value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[3, 7, 15, 30].map((d) => (
                  <option key={d} value={d}>
                    {d} días
                  </option>
                ))}
              </select>
            </label>
            <button type="button" className="btn btn-primary" disabled={!!busy} onClick={create}>
              {busy === "new" ? <Loader2 size={16} className="spin" /> : <Link2 size={16} />}
              Crear y copiar enlace
            </button>
          </div>
        )
      )}
      {live && links === null && <p className="muted">Cargando enlaces…</p>}
      {!!links?.length && (
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Creado</th>
                <th>Caduca</th>
                <th>Visto</th>
                <th>Estado</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {links.map((l) => {
                const c = state?.contacts.find((x) => x.id === l.contactId);
                const st = linkState(l);
                return (
                  <tr key={l.id}>
                    <td>{c?.name ?? "—"}</td>
                    <td>
                      {formatDate(l.createdAt)}
                      <small className="muted d-block">{l.createdBy}</small>
                    </td>
                    <td>{formatDate(l.expiresAt)}</td>
                    <td>{l.views ? `${l.views} ${l.views === 1 ? "vez" : "veces"} · ${formatDate(l.lastViewedAt ?? undefined)}` : "Aún no"}</td>
                    <td>
                      <span className={`badge ${st === "Activo" ? "status-confirmed" : "status-pending"}`}>{st}</span>
                    </td>
                    <td>
                      {st === "Activo" && (
                        <div className="row">
                          <button type="button" className="icon-button" aria-label="Copiar enlace" title="Copiar enlace" onClick={() => copy(l.url)}>
                            <Copy size={15} />
                          </button>
                          {c?.phone && (
                            <a className="icon-button" aria-label="Enviar por WhatsApp" title="Enviar por WhatsApp" target="_blank" rel="noreferrer" href={waLink(c.phone, linkMessage(p, l.url, c.name))}>
                              <MessageCircle size={15} />
                            </a>
                          )}
                          {edit && (
                            <button type="button" className="icon-button" aria-label="Anular enlace" title="Anular enlace" disabled={!!busy} onClick={() => revoke(l)}>
                              <XCircle size={15} />
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {links && !links.length && auth.share && <p className="muted">Aún no se ha compartido con ningún cliente.</p>}
    </section>
  );
}
