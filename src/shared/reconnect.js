import { db } from "/src/config/config.js";
import { disableNetwork, enableNetwork } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const AWAY_MS = 20 * 1000;
const MIN_GAP_MS = 5 * 1000;

let hiddenAt = 0;
let lastRun = 0;

export async function reconnect() {
  if (Date.now() - lastRun < MIN_GAP_MS) return;
  lastRun = Date.now();

  try {
    await Promise.all([disableNetwork(db), enableNetwork(db)]);
  } catch (error) {
    console.error("[reconnect]", error);
  }
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }

  if (hiddenAt && Date.now() - hiddenAt > AWAY_MS) reconnect();
  hiddenAt = 0;
});

window.addEventListener("pageshow", event => {
  if (event.persisted) reconnect();
});

window.addEventListener("online", reconnect);
