const DEFAULT_ICON = "/public/img/icon.png";
const DEFAULT_URL = "/feed.html";
const EVENTS_URL = "https://us-central1-ifriendmatch.cloudfunctions.net/feed";

const CACHE_PREFIX = "realme-version-";
const LEGACY_CACHE = /^realme-version-\d+(\.\d+)+$/;
const META_CACHE = "realme-meta";
const VERSION_KEY = "/__version";
const VERSION_PROBE = "/manifest.json";
const SLOW_PAGE_MS = 6000;
const RETRY_MS = 400;
const PROBE_LIMIT_MS = 4000;
const ASSET_LIMIT_MS = 10000;
const IS_LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(self.location.hostname);

let version;

const TRUSTED_HOSTS = ["socialrealme.com", "www.socialrealme.com"];

async function visiblePages() {
  const pages = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  return pages.some((page) => page.visibilityState === "visible") ? pages : [];
}

function readPush(event) {
  try {
    return event.data?.json() || null;
  } catch {
    return null;
  }
}

async function handlePush(payload) {
  const pages = await visiblePages();

  if (pages.length) {
    pages.forEach((page) => page.postMessage({ ...payload, messageType: "push-received", isFirebaseMessaging: true }));
    return;
  }

  const d = { ...payload.notification, ...payload.data };

  await Promise.all([
    self.registration.showNotification(
      d.title || "RealMe",
      {
        body: d.body || "Você tem uma nova notificação",
        icon: d.icon || DEFAULT_ICON,
        badge: d.badge || DEFAULT_ICON,
        image: d.image || undefined,
        tag: d.tag || undefined,
        renotify: Boolean(d.tag),
        vibrate: [100, 50, 100],
        data: {
          url: safeTarget(d.url || d.click_action || DEFAULT_URL),
          rid: d.rid || ""
        }
      }
    ),
    reportStage(d.rid, "delivered")
  ]);
}

self.addEventListener("push", (event) => {
  const payload = readPush(event);
  if (payload) event.waitUntil(handlePush(payload));
});

function reportStage(rid, stage) {
  if (!rid) return Promise.resolve();

  return fetch(EVENTS_URL, {
    method: "POST",
    keepalive: true,
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ rid, stage })
  }).catch(() => undefined);
}

function safeTarget(rawUrl) {
  const fallback = new URL(DEFAULT_URL, self.location.origin).href;

  try {
    const url = new URL(
      rawUrl || DEFAULT_URL,
      self.location.origin
    );

    if (url.origin === self.location.origin) {
      return url.href;
    }

    if (TRUSTED_HOSTS.includes(url.hostname)) {
      return new URL(`${url.pathname}${url.search}${url.hash}`, self.location.origin).href;
    }

    return fallback;
  } catch {
    return fallback;
  }
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const target = safeTarget(
    event.notification.data?.url || DEFAULT_URL
  );

  event.waitUntil(reportStage(event.notification.data?.rid, "clicked"));

  event.waitUntil(
    clients.matchAll({
      type: "window",
      includeUncontrolled: true
    }).then(async (windows) => {
      for (const win of windows) {
        if (
          new URL(win.url).origin === self.location.origin &&
          "focus" in win
        ) {
          try {
            const navigated = await win.navigate(target);
            return (navigated || win).focus();
          } catch {

            break;
          }
        }
      }

      return clients.openWindow(target);
    })
  );
});

self.addEventListener("notificationclose", (event) => {
  event.waitUntil(reportStage(event.notification.data?.rid, "dismissed"));
});

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    clearCaches((key) => LEGACY_CACHE.test(key))
      .then(() => self.clients.claim())
  );
});

function cacheName(value) {
  return CACHE_PREFIX + value;
}

function clearCaches(isOld) {
  return caches.keys().then((keys) =>
    Promise.all(keys.filter(isOld).map((key) => caches.delete(key)))
  );
}

async function readVersion() {
  if (version !== undefined) return version;

  const saved = await (await caches.open(META_CACHE)).match(VERSION_KEY);
  const value = saved ? await saved.text() : null;

  if (version === undefined) version = value;
  return version;
}

async function fetchWithin(input, options, ms) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);

  try {
    return await fetch(input, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function publishedVersion() {
  const response = await fetchWithin(VERSION_PROBE, { method: "HEAD", cache: "no-store" }, PROBE_LIMIT_MS);
  if (!response.ok) return null;
  return response.headers.get("last-modified") || response.headers.get("etag");
}

async function useVersion(next) {
  const previous = await readVersion();
  if (!next || next === previous) return;

  version = next;
  await (await caches.open(META_CACHE)).put(VERSION_KEY, new Response(next));

  const kept = [cacheName(next), previous && cacheName(previous)];
  await clearCaches((key) => key.startsWith(CACHE_PREFIX) && !kept.includes(key));
}

async function findPage(key) {
  const current = await readVersion();
  const cached = current && await (await caches.open(cacheName(current))).match(key);
  return cached || caches.match(key);
}

async function openPage(request, key, attempt) {
  const [page, next] = await Promise.all([
    fetch(request, { cache: "no-cache" }),
    publishedVersion().catch(() => null)
  ]);

  if (attempt.abandoned || !page.ok) return page;

  await useVersion(next);

  if (version && !page.redirected) {
    const copy = page.clone();
    const cache = await caches.open(cacheName(version));
    await cache.put(key, copy).catch(() => undefined);
  }

  return page;
}

function offlinePage() {
  return new Response("Você está offline. Verifique sua conexão e tente novamente.", {
    status: 503,
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

async function handlePage(request, url) {
  const attempt = { abandoned: false };
  const network = openPage(request, url.pathname, attempt);

  network.catch(() => undefined);

  const cached = await findPage(url.pathname);
  if (!cached) return network.catch(offlinePage);

  const slow = new Promise((resolve) => {
    setTimeout(() => {
      attempt.abandoned = true;
      resolve(cached);
    }, SLOW_PAGE_MS);
  });

  return Promise.race([network, slow]).catch(() => cached);
}

async function download(request) {
  try {
    return await fetchWithin(request, { cache: "no-cache" }, ASSET_LIMIT_MS);
  } catch {
    await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
    return fetchWithin(request, { cache: "no-cache" }, ASSET_LIMIT_MS);
  }
}

function alwaysAsk(response) {
  const headers = new Headers(response.headers);
  headers.set("Cache-Control", "no-cache");
  headers.delete("Content-Encoding");
  headers.delete("Content-Length");

  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

async function handleAsset(request) {
  const current = await readVersion();
  if (!current) return fetch(request);

  const cache = await caches.open(cacheName(current));
  const cached = await cache.match(request);
  if (cached) return cached;

  try {
    const response = await download(request);
    if (response.status !== 200) return response;

    const ready = ["script", "style"].includes(request.destination) ? alwaysAsk(response) : response;
    cache.put(request, ready.clone()).catch(() => undefined);
    return ready;
  } catch {
    return (await caches.match(request)) || Response.error();
  }
}

async function keep(urls) {
  if (!await readVersion()) await useVersion(await publishedVersion());
  if (!version) return;

  const cache = await caches.open(cacheName(version));

  await Promise.all(urls.map(async (url) => {
    if (await cache.match(url)) return;

    const response = await fetch(url, { cache: "no-cache" });
    if (response.status === 200) await cache.put(url, alwaysAsk(response));
  }));
}

self.addEventListener("message", (event) => {
  if (IS_LOCAL || event.data?.type !== "realme:keep" || !Array.isArray(event.data.urls)) return;

  const urls = event.data.urls.filter((url) => typeof url === "string" && url.startsWith(`${self.location.origin}/`));
  event.waitUntil(keep(urls).catch(() => undefined));
});

self.addEventListener("fetch", (event) => {
  const request = event.request;

  if (IS_LOCAL || request.method !== "GET" || request.headers.has("range")) return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(handlePage(request, url));
    return;
  }

  if (["script", "style", "image", "font"].includes(request.destination)) {
    event.respondWith(handleAsset(request));
  }
});
