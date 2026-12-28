import { currentToken, onUserChanged } from "./auth.js";
import { EMULATED, projectOf } from "./hosts.js";

const KEEP_ALIVE_MS = 45 * 1000;
const RETRY_MAX_MS = 60 * 1000;
const FRAME = 16000;
const ID = "-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz";
const INFO = ".info/connected";

let connection = null;

const clean = path => path.replace(/^\/+|\/+$/g, "");

function childId() {
  let time = Date.now();
  let id = "";
  for (let index = 0; index < 8; index++) {
    id = ID[time % 64] + id;
    time = Math.floor(time / 64);
  }
  return id + [...crypto.getRandomValues(new Uint8Array(12))].map(value => ID[value % 64]).join("");
}

function setAt(root, keys, value) {
  if (!keys.length) return value;
  const next = root && typeof root === "object" ? { ...root } : {};
  const child = setAt(next[keys[0]], keys.slice(1), value);
  if (child === null || child === undefined) delete next[keys[0]];
  else next[keys[0]] = child;
  return Object.keys(next).length ? next : null;
}

class Connection {
  constructor(app) {
    this.url = EMULATED ? `ws://127.0.0.1:9000/.ws?v=5&ns=${projectOf(app)}-default-rtdb` : `${app.options.databaseURL.replace(/^http/, "ws")}/.ws?v=5&ns=${new URL(app.options.databaseURL).hostname.split(".")[0]}`;
    this.watchers = new Map();
    this.waiting = new Map();
    this.queue = [];
    this.number = 0;
    this.failures = 0;
    this.online = false;
    this.uid = undefined;
    onUserChanged(() => this.authenticate());
    globalThis.addEventListener("online", () => this.retryNow());
    globalThis.addEventListener("pageshow", event => { if (event.persisted) this.retryNow(); });
  }

  open() {
    if (this.socket || this.timer) return;
    const socket = new WebSocket(this.url);
    let frames = 0;
    let buffer = "";
    this.socket = socket;

    socket.onmessage = ({ data }) => {
      if (!frames && data.length <= 6 && !Number.isNaN(Number(data))) {
        frames = Number(data);
        return;
      }
      buffer += data;
      if (frames > 1) {
        frames--;
        return;
      }
      frames = 0;
      const message = JSON.parse(buffer);
      buffer = "";
      this.receive(message);
    };
    socket.onclose = () => this.closed(socket);
    this.alive = setInterval(() => socket.readyState === 1 && socket.send("0"), KEEP_ALIVE_MS);
  }

  closed(socket) {
    if (this.socket !== socket) return;
    clearInterval(this.alive);
    this.socket = null;
    this.setOnline(false);
    this.waiting.forEach(({ reject }) => reject(new Error("disconnected")));
    this.waiting.clear();
    const delay = Math.min(RETRY_MAX_MS, 1000 * 1.6 ** this.failures++) * (0.7 + Math.random() * 0.6);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.open();
    }, delay);
  }

  retryNow() {
    if (this.socket || !this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.failures = 0;
    this.open();
  }

  setOnline(value) {
    if (this.online === value) return;
    this.online = value;
    this.watchers.get(INFO)?.listeners.forEach(({ next }) => next(value));
  }

  receive({ t: kind, d: body }) {
    if (kind === "c") {
      if (body.t === "h") this.welcome();
      if (body.t === "r") {
        this.url = this.url.replace(/\/\/[^/]+/, `//${body.d}`);
        this.socket.close();
      }
      return;
    }
    if (body.r !== undefined) {
      const waiting = this.waiting.get(body.r);
      this.waiting.delete(body.r);
      if (body.b.s === "ok") waiting?.resolve(body.b.d);
      else waiting?.reject(new Error(body.b.s));
      return;
    }
    if (body.a === "d" || body.a === "m") this.apply(clean(body.b.p), body.b.d, body.a === "m");
    if (body.a === "c") this.revoke(clean(body.b.p));
    if (body.a === "ac") this.authenticate(true);
  }

  async welcome() {
    this.failures = 0;
    this.uid = undefined;
    const socket = this.socket;
    await this.authenticate();
    if (this.socket !== socket) return;
    this.watchers.forEach((watcher, path) => this.listen(path));
    this.setOnline(true);
    const queue = this.queue.splice(0);
    queue.forEach(({ action, data, resolve, reject }) => this.request(action, data).then(resolve, reject));
  }

  async authenticate(force = false) {
    if (this.socket?.readyState !== 1) return;
    const socket = this.socket;
    const token = await currentToken(force).catch(() => null);
    if (this.socket !== socket || (token === this.uid && !force)) return;
    this.uid = token;
    if (token) await this.request("auth", { cred: token }).catch(() => {});
    else this.request("unauth", {}).catch(() => {});
  }

  transmit(message) {
    const text = JSON.stringify(message);
    if (text.length <= FRAME) {
      this.socket.send(text);
      return;
    }
    const count = Math.ceil(text.length / FRAME);
    this.socket.send(String(count));
    for (let index = 0; index < count; index++) this.socket.send(text.slice(index * FRAME, (index + 1) * FRAME));
  }

  request(action, data) {
    return new Promise((resolve, reject) => {
      if (this.socket?.readyState !== 1) {
        reject(new Error("disconnected"));
        return;
      }
      const number = ++this.number;
      this.waiting.set(number, { resolve, reject });
      this.transmit({ t: "d", d: { r: number, a: action, b: data } });
    });
  }

  send(action, data) {
    this.open();
    if (this.online) return this.request(action, data);
    return new Promise((resolve, reject) => this.queue.push({ action, data, resolve, reject }));
  }

  listen(path) {
    if (path === INFO) return;
    this.request("q", { p: `/${path}`, h: "" }).then(() => {
      const watcher = this.watchers.get(path);
      if (watcher && !watcher.known) this.apply(path, null, false);
    }, error => {
      if (error.message !== "disconnected") this.revoke(path);
    });
  }

  revoke(path) {
    const watcher = this.watchers.get(path);
    this.watchers.delete(path);
    watcher?.listeners.forEach(({ failed }) => failed?.(new Error("permission_denied")));
  }

  apply(path, value, merge) {
    this.watchers.forEach((watcher, watched) => {
      if (path !== watched && !path.startsWith(`${watched}/`)) return;
      const keys = path === watched ? [] : path.slice(watched.length + 1).split("/");
      if (merge) Object.entries(value || {}).forEach(([key, item]) => { watcher.value = setAt(watcher.value, [...keys, ...clean(key).split("/")], item); });
      else watcher.value = setAt(watcher.value, keys, value);
      watcher.value ??= null;
      watcher.known = true;
      watcher.listeners.forEach(({ next }) => next(watcher.value));
    });
  }

  watch(path, listener) {
    let watcher = this.watchers.get(path);
    if (!watcher) {
      watcher = { listeners: new Set(), value: null, known: false };
      this.watchers.set(path, watcher);
      if (this.online) this.listen(path);
    }
    watcher.listeners.add(listener);
    if (path === INFO) queueMicrotask(() => watcher.listeners.has(listener) && listener.next(this.online));
    else if (watcher.known) queueMicrotask(() => watcher.listeners.has(listener) && listener.next(watcher.value));
    this.open();

    return () => {
      watcher.listeners.delete(listener);
      if (watcher.listeners.size || this.watchers.get(path) !== watcher) return;
      this.watchers.delete(path);
      if (this.online && path !== INFO) this.request("n", { p: `/${path}` }).catch(() => {});
    };
  }
}

export function getDatabase(app) {
  connection ??= new Connection(app);
  return connection;
}

export const ref = (database, path = "") => ({ database, path: clean(path), key: clean(path).split("/").pop() || null });
export const push = parent => ref(parent.database, `${parent.path}/${childId()}`);
export const set = (target, value) => target.database.send("p", { p: `/${target.path}`, d: value }).then(() => undefined);
export const remove = target => set(target, null);
export const serverTimestamp = () => ({ ".sv": "timestamp" });
export const onDisconnect = target => ({ remove: () => target.database.send("o", { p: `/${target.path}`, d: null }).then(() => undefined) });

export function onValue(target, next, failed) {
  return target.database.watch(target.path, { next: value => next({ val: () => value, exists: () => value !== null, key: target.key }), failed });
}
