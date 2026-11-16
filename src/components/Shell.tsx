import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import {
  BarChart3,
  Bell,
  BellRing,
  Building2,
  CalendarDays,
  ChevronDown,
  FileSignature,
  Handshake,
  House,
  Inbox,
  KeyRound,
  LogOut,
  Menu,
  MessagesSquare,
  Newspaper,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCog,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useCore } from "../core/context";
import { ROLE_LABEL } from "../core/domain";
import { DATA_MODE } from "../lib/api";
import { initials } from "../lib/format";
import { computeAlerts } from "../core/automations";
import type { Permission } from "../core/types";
import { Assistant, type AssistantTask } from "./Assistant";

export const NAV: { title: string; path: string; icon: typeof House; perm?: Permission }[] = [
  { title: "Inicio", path: "/", icon: House },
  { title: "Propiedades", path: "/propiedades", icon: Building2 },
  { title: "Captación", path: "/propiedades/captacion", icon: KeyRound },
  { title: "Conversaciones", path: "/conversaciones", icon: MessagesSquare },
  { title: "Leads", path: "/leads", icon: Inbox },
  { title: "Clientes y demandas", path: "/clientes", icon: Users },
  { title: "Newsletter", path: "/campanas/newsletter", icon: Newspaper },
  { title: "Oportunidades", path: "/operaciones", icon: Handshake },
  { title: "Agenda", path: "/agenda", icon: CalendarDays },
  { title: "Contratos", path: "/contratos", icon: FileSignature },
  { title: "Finanzas", path: "/finanzas", icon: Wallet, perm: "confidential" },
  { title: "Reportes", path: "/reportes", icon: BarChart3 },
  { title: "Equipo", path: "/equipo", icon: UserCog },
  { title: "Alertas", path: "/alertas", icon: BellRing },
  { title: "Administración", path: "/administracion", icon: Settings, perm: "manageUsers" },
];

function LogoutButton({ inMenu = false }: { inMenu?: boolean }) {
  const { logout } = useCore();
  const [busy, setBusy] = useState(false);
  const exit = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await logout();
      window.location.replace("/");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se pudo cerrar la sesión. Inténtalo de nuevo.");
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      className={inMenu ? "nav-item logout account-exit-menu" : "account-exit"}
      aria-label="Cerrar sesión y cambiar de usuario"
      title="Cerrar sesión y entrar con otra cuenta"
      disabled={busy}
      aria-busy={busy}
      onClick={exit}
    >
      <LogOut size={17} aria-hidden="true" />
      <span>
        <strong>{busy ? "Cerrando sesión…" : "Cerrar sesión"}</strong>
        <small>Cambiar de usuario</small>
      </span>
    </button>
  );
}

export function Shell({ children }: { children: (openAI: (t?: AssistantTask) => void) => ReactNode }) {
  const { session, can, state, error, refresh } = useCore();
  const [location, navigate] = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTask, setAiTask] = useState<AssistantTask>("general");
  const [query, setQuery] = useState("");

  const openAI = (t: AssistantTask = "general") => {
    setAiTask(t);
    setAiOpen(true);
  };
  const active = NAV.filter((n) => (n.path === "/" ? location === "/" : location.startsWith(n.path))).sort((a, b) => b.path.length - a.path.length)[0];
  const alerts = state ? computeAlerts(state) : [];
  const urgent = alerts.filter((a) => a.severity === "alta").length;
  const close = () => setMenuOpen(false);
  const crumb = location.includes("coincidencias") ? "Coincidencias" : active?.title || "Inicio";

  return (
    <div className="workspace">
      {menuOpen && <div className="mobile-scrim" onClick={close} />}
      <aside className={`sidebar ${menuOpen ? "mobile-open" : ""}`}>
        <header className="sidebar-brand">
          <div>
            <Link href="/" onClick={close}>
              ML CORE
            </Link>
            <span>Real Estate Intelligence</span>
          </div>
          <button className="icon-button mobile-close" aria-label="Cerrar menú" onClick={close}>
            <X size={20} />
          </button>
        </header>
        <p className="sidebar-kicker">TU ESPACIO PRIVADO</p>
        <nav aria-label="Menú principal">
          {NAV.filter((n) => !n.perm || can(n.perm)).map((n) => (
            <Link key={n.path} href={n.path} className={`nav-item ${active?.path === n.path ? "active" : ""}`} onClick={close}>
              <n.icon size={18} strokeWidth={1.5} />
              <span>{n.title}</span>
              {n.path === "/clientes" && <small>{state?.demands.filter((d) => d.active).length || 0}</small>}
              {n.path === "/conversaciones" && !!state?.conversations.some((c) => c.unread) && (
                <small className="urgent">{state.conversations.reduce((a, c) => a + c.unread, 0)}</small>
              )}
              {n.path === "/leads" && <small>{state?.contacts.filter((c) => c.status === "Nuevo").length || 0}</small>}
              {n.path === "/alertas" && !!alerts.length && <small className={urgent ? "urgent" : ""}>{alerts.length}</small>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-intelligence">
          <span className="tiny-label">INTELIGENCIA INMOBILIARIA</span>
          <button
            onClick={() => {
              openAI();
              close();
            }}
          >
            <Sparkles size={18} />
            <span>
              ML CORE AI<small>Consulta fichas guardadas</small>
            </span>
            <span className="ai-dot" />
          </button>
          <Link href="/leads" onClick={close} className="sidebar-match">
            Importar leads (Excel)<span>↗</span>
          </Link>
          <Link href="/clientes/coincidencias" onClick={close} className="sidebar-match">
            Ver coincidencias<span>↗</span>
          </Link>
          <Link href="/propiedades/scout" onClick={close} className="sidebar-match">
            ML Property Scout<span>↗</span>
          </Link>
          <Link href="/operaciones/guardian" onClick={close} className="sidebar-match">
            ML Sales Guardian<span>↗</span>
          </Link>
        </div>
        <div className="sidebar-bottom">
          <div className="sandbox-status">
            <ShieldCheck size={14} />
            <span>{DATA_MODE === "demo" ? "Base simulada en este navegador" : "Base de datos conectada"}</span>
          </div>
          <img src="/brand/MLRE-logo-ivory-transparente.png" alt="Mari Lozada Real Estate" />
          <p>By Mari Lozada Real Estate</p>
          <Link className="nav-item" href="/mi-acceso" onClick={close}>
            Mi acceso
          </Link>
          <LogoutButton inMenu />
        </div>
      </aside>

      <div className="workspace-main">
        <header className="topbar">
          <div className="row">
            <button className="icon-button mobile-menu" onClick={() => setMenuOpen(true)} aria-label="Abrir menú">
              <Menu size={22} />
            </button>
            <span className="breadcrumb">
              ML CORE<span>/</span>
              {crumb}
            </span>
          </div>
          <form
            className="global-search"
            onSubmit={(e) => {
              e.preventDefault();
              navigate(`/propiedades?buscar=${encodeURIComponent(query)}`);
            }}
          >
            <Search size={16} />
            <input
              placeholder="Buscar una propiedad…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Buscar una propiedad"
            />
            <kbd>↵</kbd>
          </form>
          <div className="topbar-tools">
            <button className="icon-button" onClick={() => navigate("/alertas")} aria-label={`Alertas: ${alerts.length}`} title={`${alerts.length} alertas`}>
              <Bell size={18} />
              {!!alerts.length && <span className="notification-dot" />}
            </button>
            <div className="profile">
              <span className="avatar">{initials(session?.user.name)}</span>
              <div>
                <strong>{session?.user.name}</strong>
                <small>{session && ROLE_LABEL[session.user.role]}</small>
              </div>
              <ChevronDown size={13} />
            </div>
            <LogoutButton />
          </div>
        </header>
        {DATA_MODE === "demo" && (
          <div className="prototype-bar">
            <span className="badge">DEMO</span>
            <span>Datos simulados guardados en este navegador · Web pública desconectada</span>
            <span className="prototype-domain">
              core.marilozada.com<small>previsto</small>
            </span>
          </div>
        )}
        {error && (
          <div className="notice" role="alert">
            {error}
            <button className="text-link" onClick={() => refresh().catch(() => {})}>
              Volver a cargar
            </button>
          </div>
        )}
        <main className="page-content">{children(openAI)}</main>
        <button className="floating-ai" onClick={() => openAI()} aria-label="Abrir ML CORE AI">
          <Sparkles size={18} />
          <span>ML CORE AI</span>
        </button>
      </div>
      <Assistant open={aiOpen} task={aiTask} onClose={() => setAiOpen(false)} />
    </div>
  );
}
