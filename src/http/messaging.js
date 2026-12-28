import { HttpError } from "./app.js";
import { run } from "./idb.js";

const INSTALLATIONS = "https://firebaseinstallations.googleapis.com/v1";
const REGISTRATIONS = "https://fcmregistrations.googleapis.com/v1";
const SDK = "w:0.6.7";
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const TOKEN_MARGIN_MS = 60 * 60 * 1000;
const DONE = 2;

const installs = (mode, action) => run("firebase-installations-database", "firebase-installations-store", mode, action);
const tokens = (mode, action) => run("firebase-messaging-database", "firebase-messaging-store", mode, action);

const encode = buffer => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));

export async function isSupported() {
  return "indexedDB" in globalThis && "serviceWorker" in navigator && "PushManager" in globalThis && "Notification" in globalThis &&
    "showNotification" in ServiceWorkerRegistration.prototype && "getKey" in PushSubscription.prototype;
}

export const getMessaging = app => ({ app });

async function request(url, { method = "POST", headers = {}, body }) {
  const response = await fetch(url, { method, headers: { Accept: "application/json", "Content-Type": "application/json", ...headers }, body: body && JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  throw Object.assign(new HttpError("messaging/request-failed", data.error?.message || String(response.status)), { status: response.status });
}

function newInstallId() {
  const bytes = crypto.getRandomValues(new Uint8Array(17));
  bytes[0] = 0b01110000 + (bytes[0] % 0b00010000);
  return encode(bytes).slice(0, 22);
}

const authToken = data => ({ token: data.token, expiresIn: Number(data.expiresIn.replace("s", "")) * 1000, creationTime: Date.now(), requestStatus: DONE });

async function installation({ options, name }) {
  const key = `${name}!${options.appId}`;
  const root = `${INSTALLATIONS}/projects/${options.projectId}/installations`;
  const apiKey = { "x-goog-api-key": options.apiKey };
  const saved = await installs("readonly", store => store.get(key));

  if (saved?.registrationStatus === DONE) {
    const { authToken: current } = saved;
    if (current?.requestStatus === DONE && current.creationTime + current.expiresIn - TOKEN_MARGIN_MS > Date.now()) return current.token;
    try {
      const data = await request(`${root}/${saved.fid}/authTokens:generate`, {
        headers: { ...apiKey, Authorization: `FIS_v2 ${saved.refreshToken}` }, body: { installation: { sdkVersion: SDK, appId: options.appId } }
      });
      const next = { ...saved, authToken: authToken(data) };
      await installs("readwrite", store => store.put(next, key));
      return next.authToken.token;
    } catch (error) {
      if (![401, 404].includes(error.status)) throw error;
    }
  }

  const fid = newInstallId();
  const data = await request(root, { headers: apiKey, body: { fid, authVersion: "FIS_v2", appId: options.appId, sdkVersion: SDK } });
  const created = { fid: data.fid || fid, registrationStatus: DONE, refreshToken: data.refreshToken, authToken: authToken(data.authToken) };
  await installs("readwrite", store => store.put(created, key));
  return created.authToken.token;
}

async function call(app, method, path, subscription) {
  const headers = { "x-goog-api-key": app.options.apiKey, "x-goog-firebase-installations-auth": `FIS ${await installation(app)}` };
  const web = subscription && { endpoint: subscription.endpoint, auth: subscription.auth, p256dh: subscription.p256dh, applicationPubKey: subscription.vapidKey };
  return request(`${REGISTRATIONS}/projects/${app.options.projectId}/registrations${path}`, { method, headers, body: web && { web } });
}

async function subscribe(registration, vapidKey) {
  const options = { userVisibleOnly: true, applicationServerKey: decode(vapidKey) };
  const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe(options);
  return { vapidKey, swScope: registration.scope, endpoint: subscription.endpoint, auth: encode(subscription.getKey("auth")), p256dh: encode(subscription.getKey("p256dh")) };
}

const same = (a, b) => ["vapidKey", "endpoint", "auth", "p256dh"].every(key => a?.[key] === b[key]);

export async function getToken({ app }, { vapidKey, serviceWorkerRegistration }) {
  const { appId } = app.options;
  const subscriptionOptions = await subscribe(serviceWorkerRegistration, vapidKey);
  const saved = await tokens("readonly", store => store.get(appId));
  const store = token => tokens("readwrite", target => target.put({ token, createTime: Date.now(), subscriptionOptions }, appId));

  if (saved?.token && same(saved.subscriptionOptions, subscriptionOptions)) {
    if (Date.now() < saved.createTime + WEEK_MS) return saved.token;
    const { token } = await call(app, "PATCH", `/${saved.token}`, subscriptionOptions);
    await store(token);
    return token;
  }

  if (saved?.token) await call(app, "DELETE", `/${saved.token}`).catch(() => {});
  const { token } = await call(app, "POST", "", subscriptionOptions);
  await store(token);
  return token;
}

export async function deleteToken({ app }) {
  const { appId } = app.options;
  const saved = await tokens("readonly", store => store.get(appId));
  if (saved?.token) {
    await call(app, "DELETE", `/${saved.token}`);
    await tokens("readwrite", store => store.delete(appId));
  }
  const registration = await navigator.serviceWorker.getRegistration("/");
  await (await registration?.pushManager.getSubscription())?.unsubscribe();
  return true;
}

export function onMessage(messaging, next) {
  const listener = ({ data }) => {
    if (data?.isFirebaseMessaging && data.messageType === "push-received") next({ data: data.data, notification: data.notification, from: data.from, messageId: data.fcmMessageId });
  };
  navigator.serviceWorker.addEventListener("message", listener);
  return () => navigator.serviceWorker.removeEventListener("message", listener);
}
