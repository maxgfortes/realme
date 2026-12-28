import { getApp } from "./app.js";
import { currentToken } from "./auth.js";
import { functionUrl } from "./hosts.js";

const LIMIT_MS = 12 * 1000;
const PAUSE_MS = 30 * 1000;

let pausedUntil = 0;

export async function callCards(action, data) {
  if (Date.now() < pausedUntil) throw new Error("cards em pausa");
  const token = await currentToken();
  if (!token) throw new Error("cards sem sessão");

  try {
    const response = await fetch(functionUrl(getApp(), "us-central1", "cards"), {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ token, action, ...data }),
      signal: AbortSignal.timeout(LIMIT_MS)
    });
    if (!response.ok) throw new Error(`cards ${response.status}`);
    return await response.json();
  } catch (error) {
    pausedUntil = Date.now() + PAUSE_MS;
    throw error;
  }
}
