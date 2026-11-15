// Cliente de la API de ML CORE. Mismas rutas que el original (/api/core/*).
// VITE_DATA_MODE=demo (por defecto) usa el servidor simulado en el navegador;
// VITE_DATA_MODE=api llama al servidor real con cookie de sesión y token CSRF.
import { ApiError, demoRequest } from "../demo/server";

export { ApiError };

export const DATA_MODE: "demo" | "api" = import.meta.env.VITE_DATA_MODE === "api" ? "api" : "demo";

let csrfToken = "";
export function setCsrf(token?: string) {
  csrfToken = token ?? "";
}

export async function api<T = unknown>(path: string, method = "GET", body?: unknown): Promise<T> {
  try {
    if (DATA_MODE === "demo") return await demoRequest<T>(path, method, body);

    const headers: Record<string, string> = {};
    if (method !== "GET" && csrfToken) headers["X-CSRF-Token"] = csrfToken;
    const isForm = body instanceof FormData;
    if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";
    const res = await fetch(`/api/core${path}`, {
      method,
      headers,
      credentials: "include",
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });
    if (res.status === 204) return undefined as T;
    const data = await res.json().catch(() => ({ error: "No se pudo leer la respuesta del servidor." }));
    if (!res.ok) throw new ApiError(res.status, data.error ?? "No se ha podido completar la acción.");
    return data as T;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && path !== "/auth/me" && path !== "/auth/login")
      window.dispatchEvent(new Event("mlcore-session-expired"));
    throw e;
  }
}

export const errorMessage = (e: unknown, fallback = "No se ha podido completar la acción.") =>
  e instanceof Error ? e.message : fallback;
