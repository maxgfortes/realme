import { auth } from "/src/config/config.js";

export const FEED_ENDPOINT = "https://us-central1-ifriendmatch.cloudfunctions.net/feed";

const FLUSH_MS = 60 * 1000;
const VISIBLE_MS = 1000;
const VISIBLE_RATIO = 0.5;
const MAX_VIEWS = 50;

const queue = { views: new Map(), search: [], served: 0 };
const timers = new Map();
const counted = new Set();

let flushTimer = null;
let observer = null;
let lastToken = null;

async function send(body, { keepalive = false } = {}) {
  const user = auth.currentUser;
  if (!user) return null;

  if (!keepalive || !lastToken) lastToken = await user.getIdToken();

  const response = await fetch(FEED_ENDPOINT, {
    method: "POST",
    keepalive,
    headers: { "Content-Type": "text/plain", Authorization: `Bearer ${lastToken}` },
    body: JSON.stringify(body)
  });

  if (!response.ok) throw new Error(`Eventos responderam ${response.status}`);

  return response.json();
}

function flush(options) {
  clearTimeout(flushTimer);
  flushTimer = null;

  if (!queue.views.size && !queue.search.length && !queue.served) return;

  const body = {
    served: queue.served,
    views: [...queue.views].slice(0, MAX_VIEWS).map(([id, source]) => ({ id, source })),
    search: queue.search.slice(0, 20)
  };

  queue.views.clear();
  queue.search = [];
  queue.served = 0;

  send(body, options).catch(error => console.warn("Eventos de recomendação não enviados:", error.message));
}

function schedule() {
  if (queue.views.size >= MAX_VIEWS) flush();
  else flushTimer ??= setTimeout(flush, FLUSH_MS);
}

function onVisible(entries) {
  entries.forEach(({ target, isIntersecting }) => {
    clearTimeout(timers.get(target));
    timers.delete(target);

    if (!isIntersecting) return;

    timers.set(target, setTimeout(() => {
      const { postId, recSource } = target.dataset;

      timers.delete(target);
      observer.unobserve(target);

      if (!postId || counted.has(postId)) return;

      counted.add(postId);
      queue.views.set(postId, recSource || "");
      schedule();
    }, VISIBLE_MS));
  });
}

export function trackPost(element, source = "") {
  if (!element || !("IntersectionObserver" in window)) return;

  if (source) {
    element.dataset.recSource = source;
    queue.served++;
  }

  observer ??= new IntersectionObserver(onVisible, { threshold: VISIBLE_RATIO });
  observer.observe(element);
}

export function trackSearch(action, fields = []) {
  queue.search.push({ action, fields });
  schedule();
}

export async function loadPrefs() {
  return (await send({ prefs: null }))?.prefs || {};
}

export async function savePrefs(prefs) {
  return (await send({ prefs }))?.prefs || {};
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") flush({ keepalive: true });
});
