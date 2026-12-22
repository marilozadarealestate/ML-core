// Cliente de la API de ML CORE. Las pantallas siempre llaman a api("/ruta"); aquí se decide a dónde va:
//   · demo (por defecto): servidor simulado en el navegador (src/demo/server.ts), sin red.
//   · api: backend real en Supabase (función «core»), con sesión de Supabase Auth.
// Modo api:  npm run dev:api  /  npm run build:api  (lee .env.api)
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { ApiError, demoRequest } from "../demo/server";

export { ApiError };

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const SUPABASE_KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;

export const DATA_MODE: "demo" | "api" = import.meta.env.VITE_DATA_MODE === "api" && SUPABASE_URL && SUPABASE_KEY ? "api" : "demo";

/** Cliente de Supabase: solo se usa para la sesión (login, renovación del token). Los datos van por la API. */
const supabase: SupabaseClient | null = DATA_MODE === "api" ? createClient(SUPABASE_URL!, SUPABASE_KEY!) : null;
const BASE = `${SUPABASE_URL}/functions/v1/core`;

// Se conserva por compatibilidad con el contexto; en Supabase la sesión va por token, no por CSRF.
export function setCsrf(_token?: string) {}

async function http<T>(path: string, method: string, body: unknown, token?: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.");
  });
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({ error: "No se pudo leer la respuesta del servidor." }));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "No se ha podido completar la acción.");
  return data as T;
}

async function remote<T>(path: string, method: string, body: unknown): Promise<T> {
  const auth = supabase!.auth;
  // Rutas públicas: estado del alta inicial y creación de la primera cuenta.
  if (path === "/auth/status" || path === "/auth/bootstrap") return http<T>(path, method, body);

  if (path === "/auth/login") {
    const { username, password } = body as { username: string; password: string };
    const { error } = await auth.signInWithPassword({ email: username.trim().toLowerCase(), password });
    if (error) throw new ApiError(401, "Email o contraseña incorrectos.");
    return remote<T>("/auth/me", "GET", undefined);
  }
  if (path === "/auth/logout") {
    await auth.signOut();
    return undefined as T;
  }
  const { data } = await auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "La sesión no es válida o ha caducado.");
  try {
    return await http<T>(path, method, body, token);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) await auth.signOut();
    throw e;
  }
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  try {
    return DATA_MODE === "demo" ? await demoRequest<T>(path, method, body) : await remote<T>(path, method, body);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && !path.startsWith("/auth/")) window.dispatchEvent(new Event("mlcore-session-expired"));
    throw e;
  }
}

/** Enlaces privados de la cartera OFF MARKET (función «privado» de Supabase). Solo con base de datos real. */
export async function privado<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  if (DATA_MODE !== "api") throw new ApiError(400, "Los enlaces privados solo funcionan con la base de datos real (no en el modo demo).");
  const { data } = await supabase!.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new ApiError(401, "La sesión no es válida o ha caducado.");
  const res = await fetch(`${SUPABASE_URL}/functions/v1/privado${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new ApiError(0, "No hay conexión con el servidor. Revisa tu internet e inténtalo de nuevo.");
  });
  const out = await res.json().catch(() => ({ error: "No se pudo leer la respuesta del servidor." }));
  if (!res.ok) throw new ApiError(res.status, out.error ?? "No se ha podido completar la acción.");
  return out as T;
}

export const errorMessage =(e: unknown, fallback = "No se ha podido completar la acción.") => (e instanceof Error ? e.message : fallback);
