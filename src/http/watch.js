import { HttpError } from "./app.js";
import { currentUid, onUserChanged } from "./auth.js";
import { Channel } from "./channel.js";
import { dropDatabase, run } from "./idb.js";
import { parseTime } from "./values.js";

const CACHE = "realme-http";
const RESUME_MS = 25 * 60 * 1000;
const KEEP = 500;
const SAVE_MS = 700;
const IDLE_MS = 60 * 1000;
const RETRY_MAX_MS = 60 * 1000;

export const time = text => text ? parseTime(text).valueOf() : "";
export const codeOf = status => typeof status === "string" ? status.toLowerCase().replace(/_/g, "-")
  : ["ok", "cancelled", "unknown", "invalid-argument", "deadline-exceeded", "not-found", "already-exists", "permission-denied", "resource-exhausted", "failed-precondition", "aborted", "out-of-range", "unimplemented", "internal", "unavailable", "data-loss", "unauthenticated"][status] || "unknown";

const cache = (mode, action) => run(CACHE, "targets", mode, action);

export class Watcher {
  constructor(database, disk) {
    this.database = database;
    this.disk = disk;
    this.targets = new Map();
    this.active = new Map();
    this.dirty = new Set();
    this.number = 0;
    this.failures = 0;
    this.enabled = true;
    this.uid = null;
    onUserChanged(() => this.userChanged());
    addEventListener("online", () => this.retryNow());
    addEventListener("pagehide", () => {
      this.save();
      this.drop();
    });
    addEventListener("pageshow", event => { if (event.persisted) this.connect(); });
    if (disk) setTimeout(() => this.prune().catch(() => {}), 20000);
  }

  userChanged() {
    const uid = currentUid();
    if (this.uid === uid) return;
    this.uid = uid;
    this.targets.forEach(target => { target.token = null; });
    if (this.channel) {
      this.drop();
      this.connect();
    }
  }

  watch(key, spec, onChange, onError) {
    let target = this.targets.get(key);
    if (!target) {
      target = { key, spec, docs: new Map(), next: new Map(), token: null, synced: false, listeners: new Set(), id: 0, changes: new Map() };
      this.targets.set(key, target);
      this.start(target);
    }
    const listener = { onChange, onError };
    target.listeners.add(listener);
    if (target.synced || target.cached) queueMicrotask(() => target.listeners.has(listener) && onChange(target));

    return () => {
      if (!target.listeners.delete(listener) || target.listeners.size || this.targets.get(key) !== target) return;
      this.targets.delete(key);
      if (this.dirty.has(target)) this.save();
      if (this.active.delete(target.id)) this.channel?.send({ database: this.database, removeTarget: target.id });
      if (!this.targets.size) this.idle = setTimeout(() => !this.targets.size && this.drop(), IDLE_MS);
    };
  }

  async start(target) {
    const saved = await this.read(target.key);
    if (this.targets.get(target.key) !== target) return;
    if (saved) {
      target.docs = new Map(saved.docs.map(doc => [doc.name, doc]));
      target.token = Date.now() - saved.at < RESUME_MS ? saved.token : null;
      target.cached = true;
      target.listeners.forEach(({ onChange }) => onChange(target));
    }
    target.ready = true;
    if (this.channel) this.add(target);
    else this.connect();
  }

  add(target) {
    target.id = ++this.number;
    target.next = target.token ? new Map(target.docs) : new Map();
    target.changes = new Map();
    target.current = false;
    target.count = null;
    this.active.set(target.id, target);
    this.channel.send({ database: this.database, addTarget: { ...target.spec, targetId: target.id, ...(target.token ? { resumeToken: target.token } : {}) } });
  }

  connect() {
    clearTimeout(this.idle);
    if (this.channel || this.timer || !this.enabled || !this.targets.size) return;
    const channel = new Channel(this.database, {
      onOpen: () => {},
      onMessage: message => this.channel === channel && this.receive(message),
      onClose: error => this.closed(channel, error)
    });
    channel.renew = this.renew;
    this.renew = false;
    this.channel = channel;
    this.active.clear();
    this.targets.forEach(target => target.ready && this.add(target));
    channel.open();
  }

  drop() {
    clearTimeout(this.timer);
    this.timer = null;
    const channel = this.channel;
    this.channel = null;
    this.active.clear();
    channel?.close();
  }

  closed(channel, error) {
    if (this.channel !== channel) return;
    this.channel = null;
    this.active.clear();
    if (error?.status === 401 || codeOf(error?.reason || "") === "unauthenticated") this.renew = true;
    const delay = this.failures ? Math.min(RETRY_MAX_MS, 1000 * 1.5 ** this.failures) * (0.5 + Math.random()) : 0;
    this.failures++;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.connect();
    }, delay);
  }

  retryNow() {
    this.failures = 0;
    if (!this.timer) return;
    clearTimeout(this.timer);
    this.timer = null;
    this.connect();
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    if (enabled) {
      this.failures = 0;
      this.connect();
    } else this.drop();
  }

  receive({ targetChange, documentChange, documentDelete, documentRemove, filter }) {
    this.failures = 0;
    if (documentChange) {
      const { name, fields = {}, updateTime } = documentChange.document;
      (documentChange.targetIds || []).forEach(id => this.active.get(id)?.changes.set(name, { name, fields, version: updateTime }));
      (documentChange.removedTargetIds || []).forEach(id => this.active.get(id)?.changes.set(name, null));
    }
    const gone = documentDelete || documentRemove;
    if (gone) (gone.removedTargetIds || []).forEach(id => this.active.get(id)?.changes.set(gone.document, null));
    if (filter) {
      const target = this.active.get(filter.targetId);
      if (target) target.count = filter.count || 0;
    }
    if (targetChange) this.changeTargets(targetChange);
  }

  changeTargets({ targetChangeType: type = "NO_CHANGE", targetIds = [], cause, resumeToken, readTime }) {
    const affected = targetIds.length ? targetIds.map(id => this.active.get(id)).filter(Boolean) : [...this.active.values()];

    if (type === "REMOVE") {
      affected.forEach(target => {
        this.active.delete(target.id);
        this.targets.delete(target.key);
        if (this.disk) cache("readwrite", store => store.delete(this.keyOf(target.key))).catch(() => {});
        const error = new HttpError(codeOf(cause?.code ?? 2), cause?.message || "");
        target.listeners.forEach(({ onError }) => onError(error));
      });
      return;
    }
    if (type === "RESET") affected.forEach(target => {
      target.next = new Map();
      target.changes.clear();
      target.current = false;
      target.token = null;
    });
    if (type === "CURRENT") affected.forEach(target => { target.current = true; });
    if (resumeToken) affected.forEach(target => { target.pendingToken = resumeToken; });
    if (type === "NO_CHANGE" && !targetIds.length && readTime) this.snapshot(time(readTime));
  }

  snapshot(readTime) {
    this.readTime = readTime;
    const touched = [];
    this.active.forEach(target => {
      const { changes } = target;
      changes.forEach((doc, name) => doc ? target.next.set(name, doc) : target.next.delete(name));
      target.changes = new Map();
      if (!target.current) return;

      if (target.count !== null && target.count !== target.next.size) {
        this.active.delete(target.id);
        this.channel.send({ database: this.database, removeTarget: target.id });
        target.token = null;
        this.add(target);
        return;
      }
      target.count = null;
      const fresh = !target.synced || target.docs !== target.next;
      target.docs = target.next;
      target.synced = true;
      if (target.pendingToken) target.token = target.pendingToken;
      if (fresh || changes.size) {
        touched.push(target);
        this.dirty.add(target);
      }
    });
    this.onSnapshot?.(readTime);
    touched.forEach(target => target.listeners.forEach(({ onChange }) => onChange(target)));
    if (this.dirty.size) this.saveTimer ??= setTimeout(() => this.save(), SAVE_MS);
  }

  keyOf(key) {
    return `${currentUid()}|${key}`;
  }

  async read(key) {
    if (!this.disk) return null;
    return cache("readonly", store => store.get(this.keyOf(key))).catch(() => null);
  }

  write(key, docs, token = null) {
    if (!this.disk) return;
    cache("readwrite", store => store.put({ at: Date.now(), docs, token }, this.keyOf(key))).catch(() => {});
  }

  save() {
    clearTimeout(this.saveTimer);
    this.saveTimer = null;
    this.dirty.forEach(target => this.write(target.key, [...target.docs.values()], target.token));
    this.dirty.clear();
  }

  async prune() {
    const keys = await cache("readonly", store => store.getAllKeys());
    if (keys.length <= KEEP) return;
    const entries = await Promise.all(keys.map(async key => [key, (await cache("readonly", store => store.get(key)))?.at || 0]));
    entries.sort((a, b) => a[1] - b[1]).slice(0, keys.length - KEEP).forEach(([key]) => cache("readwrite", store => store.delete(key)).catch(() => {}));
  }

  async clear() {
    clearTimeout(this.saveTimer);
    this.dirty.clear();
    this.disk = false;
    await Promise.all([dropDatabase(CACHE), dropDatabase(`firestore/[DEFAULT]/${this.database.split("/")[1]}/main`)]);
  }
}
