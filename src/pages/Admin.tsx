import { useState, type FormEvent } from "react";
import { Link } from "wouter";
import { Construction, KeyRound, Plus, RotateCcw, ShieldCheck } from "lucide-react";
import { useAction, useCore } from "../core/context";
import { PERMISSION_LABEL, ROLE_DEFAULT_PERMISSIONS, ROLE_LABEL } from "../core/domain";
import type { Permission, Role, User } from "../core/types";
import { Modal } from "../components/Modal";
import { api, DATA_MODE } from "../lib/api";
import { resetDemoDatabase } from "../demo/server";
import { formatDate } from "../lib/format";

export function Administration() {
  const { state, can, session } = useCore();
  const { busy, run } = useAction();
  const [editor, setEditor] = useState<User | "new" | null>(null);
  if (!state) return null;
  if (!can("manageUsers"))
    return (
      <div className="empty-state">
        <h1>Sin acceso.</h1>
        <p className="muted">Solo administración puede gestionar el equipo.</p>
      </div>
    );

  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">ADMINISTRACIÓN</span>
          <h1>Equipo y permisos</h1>
          <p className="muted">Acceso individual por persona. Cada rol parte de unos permisos y se pueden ajustar.</p>
        </div>
        <button className="btn btn-primary" onClick={() => setEditor("new")}>
          <Plus size={16} />
          Añadir persona
        </button>
      </header>
      <section className="panel">
        <div className="table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Persona</th>
                <th>Rol</th>
                <th>Permisos</th>
                <th>Estado</th>
                <th>
                  <span className="sr-only">Acciones</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {state.users.map((u) => (
                <tr key={u.id}>
                  <td>
                    <strong>{u.name}</strong>
                    <br />
                    <span className="muted">
                      {u.username} · {u.email}
                    </span>
                  </td>
                  <td>{ROLE_LABEL[u.role]}</td>
                  <td className="muted">{u.permissions.length} de {Object.keys(PERMISSION_LABEL).length}</td>
                  <td>
                    <span className={`badge ${u.active ? "status-confirmed" : "status-pending"}`}>{u.active ? "Activo" : "Desactivado"}</span>
                  </td>
                  <td>
                    <button className="text-link" onClick={() => setEditor(u)}>
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
      {DATA_MODE === "demo" && (
        <section className="panel">
          <h2>Modo demostración</h2>
          <p className="muted">Los datos viven en este navegador. Puedes volver al estado inicial en cualquier momento.</p>
          <button
            className="btn btn-secondary"
            disabled={!!busy}
            onClick={() => {
              if (confirm("¿Restablecer la base de demostración? Se pierden los cambios hechos en este navegador."))
                run("reset", async () => resetDemoDatabase(), "Base de demostración restablecida.");
            }}
          >
            <RotateCcw size={16} />
            Restablecer datos de demostración
          </button>
        </section>
      )}
      {editor && <UserEditor user={editor === "new" ? undefined : editor} self={session?.user.id} onClose={() => setEditor(null)} />}
    </div>
  );
}

function UserEditor({ user, self, onClose }: { user?: User; self?: string; onClose: () => void }) {
  const { busy, run } = useAction();
  const [u, setU] = useState({
    name: user?.name ?? "",
    email: user?.email ?? "",
    username: user?.username ?? "",
    role: user?.role ?? ("agent" as Role),
    permissions: user?.permissions ?? ROLE_DEFAULT_PERMISSIONS.agent,
    active: user?.active ?? true,
  });
  const [password, setPassword] = useState("");
  const toggle = (p: Permission) =>
    setU((x) => ({ ...x, permissions: x.permissions.includes(p) ? x.permissions.filter((y) => y !== p) : [...x.permissions, p] }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const ok = await run("user", () => (user ? api(`/users/${user.id}`, "PATCH", u) : api("/users", "POST", { ...u, password })), user ? "Persona actualizada." : "Persona añadida.");
    if (ok) onClose();
  };

  return (
    <Modal eyebrow="EQUIPO" title={user ? user.name : "Añadir persona"} onClose={onClose} wide={false}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field">
            Nombre
            <input value={u.name} onChange={(e) => setU({ ...u, name: e.target.value })} required />
          </label>
          <label className="field">
            Email individual
            <input type="email" value={u.email} onChange={(e) => setU({ ...u, email: e.target.value })} required />
          </label>
          <label className="field">
            Usuario
            <input value={u.username} onChange={(e) => setU({ ...u, username: e.target.value.toLowerCase().replace(/\s/g, "") })} required />
          </label>
          <label className="field">
            Rol
            <select value={u.role} onChange={(e) => setU({ ...u, role: e.target.value as Role, permissions: ROLE_DEFAULT_PERMISSIONS[e.target.value as Role] })}>
              {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
          {!user && DATA_MODE === "api" && (
            <label className="field crm-field-span">
              Contraseña inicial (mínimo 10 caracteres)
              <input type="password" autoComplete="new-password" minLength={10} required value={password} onChange={(e) => setPassword(e.target.value)} />
              <small className="muted">Pásasela por un canal seguro; podrá cambiarla en «Mi acceso».</small>
            </label>
          )}
          <fieldset className="crm-field-span">
            <legend>Permisos</legend>
            {(Object.keys(PERMISSION_LABEL) as Permission[]).map((p) => (
              <label key={p} className="checkbox-row">
                <input type="checkbox" checked={u.permissions.includes(p)} onChange={() => toggle(p)} />
                {PERMISSION_LABEL[p]}
              </label>
            ))}
          </fieldset>
          <label className="checkbox-row">
            <input type="checkbox" checked={u.active} disabled={user?.id === self} onChange={(e) => setU({ ...u, active: e.target.checked })} />
            Acceso activo
          </label>
        </div>
        {!user && (
          <p className="notice">
            {DATA_MODE === "demo"
              ? "En la demo, la nueva persona entra con la contraseña de demostración."
              : "La persona entra con su email y la contraseña inicial, y puede cambiarla en «Mi acceso»."}
          </p>
        )}
        <div className="form-actions">
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" disabled={!!busy}>
            Guardar
          </button>
        </div>
      </form>
    </Modal>
  );
}

export function MyAccess() {
  const { session } = useCore();
  const { busy, run } = useAction();
  const [pw, setPw] = useState("");
  if (!session) return null;
  const u = session.user;
  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">MI ACCESO</span>
          <h1>{u.name}</h1>
          <p className="muted">
            {ROLE_LABEL[u.role]} · {u.email} · Alta {formatDate(u.createdAt)}
          </p>
        </div>
      </header>
      <section className="panel">
        <h2>
          <ShieldCheck size={18} /> Qué puedes hacer
        </h2>
        <ul className="crm-selection-list">
          {(Object.keys(PERMISSION_LABEL) as Permission[]).map((p) => (
            <li key={p} className={u.permissions.includes(p) ? "" : "muted"}>
              {u.permissions.includes(p) ? "✓" : "—"} {PERMISSION_LABEL[p]}
            </li>
          ))}
        </ul>
      </section>
      <section className="panel">
        <h2>
          <KeyRound size={18} /> Contraseña
        </h2>
        {DATA_MODE === "demo" ? (
          <p className="muted">En la demo las contraseñas no se cambian. Con el servidor real, aquí podrás actualizarla.</p>
        ) : (
          <form
            className="row"
            onSubmit={(e) => {
              e.preventDefault();
              void run("pw", () => api("/auth/password", "POST", { password: pw }), "Contraseña actualizada.").then((ok) => ok && setPw(""));
            }}
          >
            <input type="password" autoComplete="new-password" minLength={10} required value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Nueva contraseña (mínimo 10 caracteres)" aria-label="Nueva contraseña" />
            <button className="btn btn-primary" disabled={!!busy}>
              Cambiar
            </button>
          </form>
        )}
      </section>
    </div>
  );
}

const MODULES: Record<string, { title: string; eyebrow: string; text: string }> = {
  "/propiedades/scout": { eyebrow: "ML PROPERTY SCOUT", title: "Radar de captación", text: "Detecta oportunidades de captación en portales y las convierte en prospectos con su tarea." },
  "/propiedades/captacion": { eyebrow: "CAPTACIÓN", title: "Centro de captación", text: "Prospectos de propietarios, hoja comercial para el propietario y seguimiento hasta la firma del encargo." },
  "/propiedades/vista-privada": { eyebrow: "VISTA PRIVADA", title: "Catálogo privado", text: "Selecciones de inmuebles para enviar a un cliente concreto, con enlace privado y ficha en PDF." },
  "/clientes/atc": { eyebrow: "ATC INBOX", title: "Atención a clientes", text: "Bandeja única de leads entrantes (web, portales, WhatsApp) con asignación y primera respuesta." },
  "/operaciones/guardian": { eyebrow: "ML SALES GUARDIAN", title: "Riesgos comerciales", text: "Alertas de disponibilidad caducada, precios sin verificar, clientes sin seguimiento y operaciones paradas." },
  "/negocio/comisiones": { eyebrow: "COMISIONES Y ALIANZAS", title: "Comisiones", text: "Casos, reglas de reparto, liquidaciones a colaboradores, importación de extractos y exportación." },
  "/campanas/reactivacion": { eyebrow: "CAMPAÑAS", title: "Reactivación de leads", text: "Plan de reactivación de contactos antiguos con mensajes, servicios y seguimiento por tandas." },
};

export function ComingSoon({ path }: { path: string }) {
  const m = Object.entries(MODULES).find(([k]) => path.startsWith(k))?.[1] ?? {
    eyebrow: "ML CORE",
    title: "Módulo en reconstrucción",
    text: "Esta sección del CRM original se incorporará en las siguientes fases.",
  };
  return (
    <div className="crm-page">
      <header className="page-head">
        <div>
          <span className="eyebrow">{m.eyebrow}</span>
          <h1>{m.title}</h1>
          <p className="muted">{m.text}</p>
        </div>
      </header>
      <section className="panel empty-state">
        <Construction />
        <h2>En reconstrucción</h2>
        <p className="muted">Este módulo existe en el ML CORE original y está planificado para la fase 2 de la reconstrucción.</p>
        <Link className="btn btn-secondary" href="/">
          Volver a Inicio
        </Link>
      </section>
    </div>
  );
}
