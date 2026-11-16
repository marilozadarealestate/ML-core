import { Link, Redirect, Route, Switch, useLocation } from "wouter";
import { Loader2 } from "lucide-react";
import { Toaster } from "sonner";
import { CoreProvider, useCore } from "./core/context";
import { Shell } from "./components/Shell";
import { Login } from "./pages/Login";
import { Dashboard } from "./pages/Dashboard";
import { Properties } from "./pages/Properties";
import { Leads } from "./pages/Leads";
import { Conversations } from "./pages/Conversations";
import { Clients } from "./pages/Clients";
import { Client360 } from "./pages/Client360";
import { Matching } from "./pages/Matching";
import { Agenda, Operations } from "./pages/Operations";
import { Contracts } from "./pages/Contracts";
import { Finance } from "./pages/Finance";
import { Reports } from "./pages/Reports";
import { Team } from "./pages/Team";
import { Automations } from "./pages/Automations";
import { Administration, ComingSoon, MyAccess } from "./pages/Admin";
import { Captacion } from "./pages/Captacion";
import { PrintSheet } from "./pages/PrintSheet";
import { Newsletter } from "./pages/Newsletter";

function Workspace() {
  const [location] = useLocation();
  return (
    <Shell>
      {(openAI) => (
        <Switch>
          <Route path="/">
            <Dashboard openAI={openAI} />
          </Route>
          <Route path="/propiedades/scout">
            <ComingSoon path={location} />
          </Route>
          <Route path="/propiedades/captacion">
            <Captacion />
          </Route>
          <Route path="/propiedades/vista-privada">
            <ComingSoon path={location} />
          </Route>
          <Route path="/propiedades">
            <Properties />
          </Route>
          <Route path="/leads">
            <Leads />
          </Route>
          <Route path="/conversaciones">
            <Conversations />
          </Route>
          <Route path="/clientes/atc">
            <Redirect to="/conversaciones" />
          </Route>
          <Route path="/clientes/coincidencias">
            <Matching />
          </Route>
          <Route path="/clientes/360/:id">{(p) => <Client360 id={p.id} />}</Route>
          <Route path="/campanas/newsletter">
            <Newsletter />
          </Route>
          <Route path="/campanas/reactivacion/*?">
            <ComingSoon path="/campanas/reactivacion" />
          </Route>
          <Route path="/clientes">
            <Clients />
          </Route>
          <Route path="/agenda">
            <Agenda />
          </Route>
          <Route path="/operaciones/agenda">
            <Redirect to="/agenda" />
          </Route>
          <Route path="/operaciones/guardian">
            <ComingSoon path={location} />
          </Route>
          <Route path="/operaciones">
            <Operations />
          </Route>
          <Route path="/contratos">
            <Contracts />
          </Route>
          <Route path="/finanzas">
            <Finance />
          </Route>
          <Route path="/negocio/comisiones">
            <Redirect to="/finanzas" />
          </Route>
          <Route path="/negocio">
            <Redirect to="/finanzas" />
          </Route>
          <Route path="/reportes">
            <Reports />
          </Route>
          <Route path="/equipo">
            <Team />
          </Route>
          <Route path="/alertas">
            <Automations />
          </Route>
          <Route path="/mi-acceso">
            <MyAccess />
          </Route>
          <Route path="/administracion">
            <Administration />
          </Route>
          <Route>
            <div className="empty-state">
              <h1>Esta página no existe.</h1>
              <Link className="btn btn-primary" href="/">
                Volver a Inicio
              </Link>
            </div>
          </Route>
        </Switch>
      )}
    </Shell>
  );
}

function Gate() {
  const { session, loading } = useCore();
  const [location] = useLocation();
  if (loading)
    return (
      <main className="loading-screen" aria-label="Comprobando acceso">
        <span>ML CORE</span>
        <Loader2 className="spin" size={20} />
        <p>Verificando tu sesión privada…</p>
      </main>
    );
  if (session && location.startsWith("/ficha")) return <PrintSheet />;
  return session ? <Workspace /> : <Login />;
}

export default function App() {
  return (
    <CoreProvider>
      <Gate />
      <Toaster position="top-right" richColors closeButton />
    </CoreProvider>
  );
}
