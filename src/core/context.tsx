import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { api, ApiError, setCsrf } from "../lib/api";
import type { CoreState, Permission, Session } from "./types";

interface CoreContextValue {
  session: Session | null;
  state: CoreState | null;
  loading: boolean;
  error: string;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  can: (p: Permission) => boolean;
}

const CoreContext = createContext<CoreContextValue | null>(null);

export function CoreProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [state, setState] = useState<CoreState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const refresh = useCallback(async () => {
    try {
      setState(await api<CoreState>("/state"));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo cargar la base de datos.");
      throw e;
    }
  }, []);

  useEffect(() => {
    let alive = true;
    api<Session>("/auth/me")
      .then(async (s) => {
        if (!alive) return;
        setCsrf(s.csrf);
        setSession(s);
        await refresh();
      })
      .catch(() => alive && setSession(null))
      .finally(() => alive && setLoading(false));
    const expired = () => {
      setSession(null);
      setState(null);
      setCsrf();
    };
    window.addEventListener("mlcore-session-expired", expired);
    return () => {
      alive = false;
      window.removeEventListener("mlcore-session-expired", expired);
    };
  }, [refresh]);

  const login = async (username: string, password: string) => {
    const s = await api<Session>("/auth/login", "POST", { username, password });
    setCsrf(s.csrf);
    try {
      await refresh();
      setSession(s);
    } catch (e) {
      setSession(null);
      setState(null);
      throw e;
    }
  };

  const logout = async () => {
    try {
      await api("/auth/logout", "POST", {});
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) throw e;
    }
    setCsrf();
    setSession(null);
    setState(null);
    setError("");
  };

  return (
    <CoreContext.Provider
      value={{
        session,
        state,
        loading,
        error,
        login,
        logout,
        refresh,
        can: (p) => !!session?.user.permissions.includes(p),
      }}
    >
      {children}
    </CoreContext.Provider>
  );
}

export function useCore() {
  const ctx = useContext(CoreContext);
  if (!ctx) throw new Error("CoreProvider missing");
  return ctx;
}

/** Ejecuta una mutación, refresca el estado y muestra el resultado. */
export function useAction() {
  const { refresh } = useCore();
  const [busy, setBusy] = useState("");
  const run = async (key: string, fn: () => Promise<unknown>, success?: string) => {
    setBusy(key);
    try {
      await fn();
      await refresh();
      if (success) toast.success(success);
      return true;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "No se ha podido completar la acción.");
      return false;
    } finally {
      setBusy("");
    }
  };
  return { busy, run };
}
