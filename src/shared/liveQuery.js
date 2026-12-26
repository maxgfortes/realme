import { onSnapshot } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { reconnect } from "./reconnect.js";

const RETRY_MS = [1000, 3000, 8000, 20000];
const SILENCE_MS = 9000;
const MEMORY_KEY = "realme.memoryDb";

async function siteResponds() {
  try {
    const response = await fetch("/manifest.json", { method: "HEAD", cache: "no-store", signal: AbortSignal.timeout(4000) });
    return response.ok;
  } catch {
    return false;
  }
}

function isTyping() {
  const field = document.activeElement;
  return Boolean(field?.matches?.("input, textarea, [contenteditable=true]") && (field.value || field.textContent));
}

async function restartWithoutDisk() {
  if (document.hidden || isTyping() || !await siteResponds()) return;

  try {
    if (sessionStorage.getItem(MEMORY_KEY)) return;
    sessionStorage.setItem(MEMORY_KEY, "1");
  } catch {
    return;
  }

  location.reload();
}

export function watchQuery(target, onNext) {
  let unsubscribe = null;
  let retryTimer = null;
  let silenceTimer = null;
  let attempts = 0;
  let silences = 0;
  let stopped = false;

  const checkSilence = () => {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(async () => {
      if (stopped) return;

      if (!document.hidden) {
        silences++;
        if (silences === 1) reconnect();
        else await restartWithoutDisk();
      }

      if (!stopped) checkSilence();
    }, SILENCE_MS);
  };

  const listen = () => {
    if (stopped) return;

    unsubscribe = onSnapshot(target, snapshot => {
      attempts = 0;
      clearTimeout(silenceTimer);
      onNext(snapshot);
    }, error => {
      console.error("[liveQuery]", error);
      clearTimeout(silenceTimer);
      if (attempts >= RETRY_MS.length) return;
      retryTimer = setTimeout(listen, RETRY_MS[attempts++]);
    });

    checkSilence();
  };

  listen();

  return () => {
    stopped = true;
    clearTimeout(retryTimer);
    clearTimeout(silenceTimer);
    unsubscribe?.();
  };
}
