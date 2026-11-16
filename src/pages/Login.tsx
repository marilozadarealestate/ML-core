import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, Eye, EyeOff, Loader2, LockKeyhole, ShieldCheck } from "lucide-react";
import { useCore } from "../core/context";
import { ROLE_LABEL } from "../core/domain";
import { api, DATA_MODE } from "../lib/api";
import { DEMO_PASSWORD, seedUsers } from "../demo/seed";

export function Login() {
  const { login } = useCore();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // Modo api: si aún no existe ninguna cuenta, esta pantalla crea la de administración.
  const [setup, setSetup] = useState(false);
  const [name, setName] = useState("");
  const real = DATA_MODE === "api";

  useEffect(() => {
    if (real) api<{ needsSetup: boolean }>("/auth/status").then((s) => setSetup(s.needsSetup)).catch(() => {});
  }, [real]);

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
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!setup) return void enter(username, password);
    if (password.length < 10) return setError("La contraseña debe tener al menos 10 caracteres.");
    setBusy(true);
    setError("");
    try {
      await api("/auth/bootstrap", "POST", { name, email: username, password });
      setSetup(false);
      await login(username, password);
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo crear la cuenta.");
    } finally {
      setBusy(false);
    }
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
          <span className="eyebrow">{setup ? "PRIMER ACCESO" : "ACCESO PRIVADO"}</span>
          <h2>{setup ? "Crea la cuenta de administración." : "Tu espacio de trabajo."}</h2>
          <p className="muted">
            Inteligencia, organización y oportunidades.
            <br />
            Todo empieza aquí.
          </p>
          {setup && (
            <p className="login-help">
              Este CRM aún no tiene cuentas. La primera que se crea es la de administración; después, las demás personas se dan de alta desde
              Administración.
            </p>
          )}
          <form onSubmit={submit}>
            {setup && (
              <label className="field">
                Tu nombre
                <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} autoComplete="name" />
              </label>
            )}
            <label className="field">
              {real ? "Email individual" : "Usuario o email individual"}
              <input
                type={real ? "email" : "text"}
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder={real ? "tu@email.com" : "Tu usuario o email individual"}
                required
                maxLength={80}
              />
            </label>
            <label className="field">
              Contraseña
              <div className="password-field">
                <input
                  type={show ? "text" : "password"}
                  autoComplete={setup ? "new-password" : "current-password"}
                  minLength={setup ? 10 : undefined}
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
              {busy ? <Loader2 size={18} className="spin" /> : setup ? "Crear cuenta y entrar" : "Entrar en ML CORE"}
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
