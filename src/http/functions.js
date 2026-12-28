import { HttpError } from "./app.js";
import { currentToken } from "./auth.js";
import { functionUrl } from "./hosts.js";

const LIMIT_MS = 70 * 1000;

export const getFunctions = (app, region = "us-central1") => ({ app, region });

export function httpsCallable(functions, name) {
  return async data => {
    const token = await currentToken();
    let response;

    try {
      response = await fetch(functionUrl(functions.app, functions.region, name), {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ data: data ?? null }),
        signal: AbortSignal.timeout(LIMIT_MS)
      });
    } catch (error) {
      throw new HttpError(error.name === "TimeoutError" ? "functions/deadline-exceeded" : "functions/internal", error.name === "TimeoutError" ? "deadline-exceeded" : "internal");
    }

    const body = await response.json().catch(() => null);
    if (body?.error) throw new HttpError(`functions/${String(body.error.status || "internal").toLowerCase().replace(/_/g, "-")}`, body.error.message || "internal", body.error.details);
    if (!response.ok || !body) throw new HttpError("functions/internal", "internal");
    return { data: body.result ?? body.data ?? null };
  };
}
