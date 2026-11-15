import { useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { useCore } from "../core/context";
import { ROLE_LABEL } from "../core/domain";
import { DATA_MODE } from "../lib/api";
import { DEMO_PASSWORD, seedUsers } from "../demo/seed";

export function Login() {
  const { login } = useCore();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const enter = async (u: string, p: string) => {
    setBusy(true);
    setError("");
    try {
      await login(u, p);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se ha podido acceder.");
    } finally {
      setBusy(false);
    }
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void enter(username, password);
  };

  return (
    <main className="login-page">
      <section className="login-brand">
        <img className="login-signature" src="/brand/MLRE-logo-ivory-transparente.png" alt="Mari Lozada Real Estate" />
        <div className="login-brand-center">
          <span className="eyebrow">TU NÚCLEO INMOBILIARIO</span>
          <h1>ML CORE</h1>
          <p className="login-descriptor">Real Estate Intelligence</p>
          <div className="fine-line" />
          <blockquote>
            «Todas tus propiedades.
            <br />
            Todos tus clientes.
            <br />
            Todas tus oportunidades.
            <br />
            <em>Un solo lugar.</em>»
          </blockquote>
          <p className="login-byline">By Mari Lozada Real Estate</p>
        </div>
        <footer>
          <span>COSTA BLANCA · VALENCIA</span>
          <span>PRIVATE WORKSPACE</span>
        </footer>
      </section>

      <section className="login-access">
        <div className="login-form-wrap">
          <div className="lock-symbol">
            <LockKeyhole size={22} strokeWidth={1.25} />
          </div>
          <span className="eyebrow">ACCESO PRIVADO</span>
          <h2>Tu espacio de trabajo.</h2>
          <p className="muted">
            Inteligencia, organización y oportunidades.
            <br />
            Todo empieza aquí.
          </p>
          <form onSubmit={submit}>
            <label className="field">
              Usuario o email individual
              <input
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Tu usuario o email individual"
                required
                maxLength={80}
              />
            </label>
            <label className="field">
              Contraseña
              <div className="password-field">
                <input
                  type={show ? "text" : "password"}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Tu contraseña"
                  required
                />
                <button
                  className="icon-button"
                  type="button"
                  aria-label={show ? "Ocultar contraseña" : "Mostrar contraseña"}
                  onClick={() => setShow(!show)}
                >
                  {show ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>
            </label>
            {error && (
              <p role="alert" className="notice">
                {error}
              </p>
            )}
            <button disabled={busy} className="btn btn-primary login-submit">
              {busy ? <Loader2 size={18} className="spin" /> : "Entrar en ML CORE"}
              {!busy && <ArrowRight size={18} />}
            </button>
          </form>
          <p className="login-help">
            ¿Has olvidado la contraseña? Solicita a administración un enlace individual de recuperación. No hay registro
            público.
          </p>
          <div className="login-secure">
            <ShieldCheck size={16} />
            <span>Acceso individual. Información privada.</span>
          </div>

          {DATA_MODE === "demo" && (
            <div className="demo-access">
              <span className="tiny-label">MODO DEMOSTRACIÓN · DATOS SIMULADOS</span>
              <p className="login-help">Entra con un perfil de prueba para ver qué puede hacer cada rol.</p>
              <div className="demo-access-grid">
                {seedUsers.map((u) => (
                  <button
                    key={u.id}
                    type="button"
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void enter(u.username, DEMO_PASSWORD)}
                  >
                    {ROLE_LABEL[u.role]}
                    <small>{u.name}</small>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <footer className="login-version">
          ML CORE <span>{DATA_MODE === "demo" ? "DEMO · DATOS SIMULADOS EN ESTE NAVEGADOR" : "PRODUCCIÓN"}</span>
        </footer>
      </section>
    </main>
  );
}
