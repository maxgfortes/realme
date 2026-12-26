const listeners = new Set();

let current = (new URLSearchParams(location.search).get("tag") || "").replace(/^#/, "").trim().toLowerCase().slice(0, 50);

export const getFeedTag = () => current;

export function onFeedTag(listener) {
  listeners.add(listener);
}

export function setFeedTag(tag) {
  if (tag === current) return;

  current = tag;
  history.replaceState(null, "", tag ? `?tag=${encodeURIComponent(tag)}` : location.pathname);
  listeners.forEach(listener => listener(current));
}
