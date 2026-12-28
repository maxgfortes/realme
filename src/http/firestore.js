import { HttpError } from "./app.js";
import { currentToken } from "./auth.js";
import { FIRESTORE, projectOf } from "./hosts.js";
import {
  compare, compareNames, decode, decodeFields, encode, FieldValue, pathText, readPath, stable, Timestamp, writePath
} from "./values.js";
import { codeOf, time, Watcher } from "./watch.js";

export { Timestamp };
export { deleteField, increment, serverTimestamp } from "./values.js";

const BATCH = 20;
const RETRY_MS = [500, 1500, 4000, 10000];
const HOLD_MS = 12 * 1000;
const FILTERS = { "==": "EQUAL", "!=": "NOT_EQUAL", "<": "LESS_THAN", "<=": "LESS_THAN_OR_EQUAL", ">": "GREATER_THAN", ">=": "GREATER_THAN_OR_EQUAL", "array-contains": "ARRAY_CONTAINS", in: "IN" };
const RANGE = new Set(["!=", "<", "<=", ">", ">="]);

let instance = null;

class Database {
  constructor(app, disk) {
    this.app = app;
    this.name = `projects/${projectOf(app)}/databases/(default)`;
    this.root = `${this.name}/documents`;
    this.pending = [];
    this.chains = new Map();
    this.reads = new Map();
    this.watcher = new Watcher(this.name, disk);
    this.watcher.onSnapshot = readTime => this.settle(readTime);
  }

  async call(method, body, { parent = "", keepalive = false } = {}) {
    for (let attempt = 0; ; attempt++) {
      const token = await currentToken(attempt > 0 && this.stale).catch(error => {
        if (error.code === "auth/network-request-failed") throw new HttpError("unavailable", "Sem conexão.");
        return null;
      });
      this.stale = false;
      let response;
      try {
        response = await fetch(`${FIRESTORE}/v1/${this.root}${parent}:${method}`, {
          method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body, keepalive: keepalive && body.length < 60000
        });
      } catch {
        throw new HttpError("unavailable", "Sem conexão.");
      }
      const data = await response.json().catch(() => null);
      if (response.ok && data) return data;
      const error = (Array.isArray(data) ? data[0] : data)?.error;
      if (response.status === 401 && attempt === 0) {
        this.stale = true;
        continue;
      }
      if (response.status === 503 && attempt < 2) {
        await new Promise(resolve => setTimeout(resolve, RETRY_MS[attempt]));
        continue;
      }
      throw new HttpError(codeOf(error?.status || "UNKNOWN"), error?.message || String(response.status));
    }
  }

  get(name) {
    if (!this.reads.has(name)) {
      if (!this.reads.size) setTimeout(() => this.readAll(), 0);
      let settle;
      const promise = new Promise((resolve, reject) => { settle = { resolve, reject }; });
      this.reads.set(name, { promise, ...settle });
    }
    return this.reads.get(name).promise;
  }

  readAll() {
    const entries = [...this.reads];
    this.reads = new Map();
    for (let index = 0; index < entries.length; index += BATCH) this.readSome(entries.slice(index, index + BATCH));
  }

  async readSome(entries) {
    await Promise.all(entries.map(([name]) => this.chains.get(name)));
    try {
      const found = await this.call("batchGet", JSON.stringify({ documents: entries.map(([name]) => name) }));
      const docs = new Map(found.filter(item => item.found).map(item => [item.found.name, item.found]));
      entries.forEach(([name, { resolve }]) => {
        const doc = docs.get(name);
        const value = doc ? { name, fields: doc.fields || {}, version: doc.updateTime } : null;
        this.watcher.write(`get:${name}`, value ? [value] : []);
        resolve({ doc: value, fromCache: false });
      });
    } catch (error) {
      if (error.code !== "unavailable" && entries.length > 1) {
        entries.forEach(entry => this.readSome([entry]));
        return;
      }
      entries.forEach(async ([name, { resolve, reject }]) => {
        const saved = error.code === "unavailable" ? await this.watcher.read(`get:${name}`) || await this.watcher.read(`doc:${name}`) : null;
        if (saved) resolve({ doc: saved.docs[0] || null, fromCache: true });
        else reject(error);
      });
    }
  }

  commit(mutations) {
    const entry = { mutations, commitTime: null };
    const names = [...new Set(mutations.map(item => item.name))];
    const before = Promise.all(names.map(name => this.chains.get(name)));
    this.pending.push(entry);
    this.repaint(names);

    const work = before.then(() => this.send(entry)).then(({ commitTime }) => {
      entry.commitTime = time(commitTime);
      if (this.watcher.readTime >= entry.commitTime) this.settle(this.watcher.readTime);
      setTimeout(() => this.release(entry), HOLD_MS);
    }, error => {
      this.release(entry);
      throw error;
    });
    const quiet = work.catch(() => {});
    names.forEach(name => {
      this.chains.set(name, quiet);
      quiet.then(() => this.chains.get(name) === quiet && this.chains.delete(name));
    });
    return work;
  }

  async send({ mutations }) {
    const body = JSON.stringify({ writes: mutations.map(item => item.write) });
    const repeatable = !mutations.some(item => item.write.updateTransforms?.some(transform => transform.increment));
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.call("commit", body, { keepalive: true });
      } catch (error) {
        if (error.code !== "unavailable" || (!repeatable && navigator.onLine)) throw error;
        await new Promise(resolve => {
          const finish = () => {
            clearTimeout(timer);
            removeEventListener("online", finish);
            resolve();
          };
          const timer = setTimeout(finish, RETRY_MS[Math.min(attempt, RETRY_MS.length - 1)]);
          addEventListener("online", finish);
        });
      }
    }
  }

  settle(readTime) {
    this.pending.filter(entry => entry.commitTime && entry.commitTime <= readTime).forEach(entry => this.release(entry));
  }

  release(entry) {
    const index = this.pending.indexOf(entry);
    if (index < 0) return;
    this.pending.splice(index, 1);
    this.repaint(entry.mutations.map(item => item.name));
  }

  repaint(names) {
    this.watcher.targets.forEach(target => {
      if (names.some(name => target.touches(name))) target.listeners.forEach(({ onChange }) => onChange(target));
    });
  }

  overlay(name, doc) {
    let fields = doc?.fields || null;
    let local = false;
    this.pending.forEach(({ mutations, commitTime }) => mutations.forEach(item => {
      if (item.name !== name) return;
      const next = item.apply(fields);
      if (next === undefined) return;
      fields = next;
      local ||= !commitTime;
    }));
    return fields && { name, fields, local };
  }
}

export const memoryLocalCache = () => ({ disk: false });
export const persistentMultipleTabManager = () => ({});
export const persistentLocalCache = () => ({ disk: true });

export function initializeFirestore(app, { localCache } = {}) {
  instance ??= new Database(app, localCache?.disk !== false && "indexedDB" in globalThis);
  return instance;
}

export const getFirestore = app => initializeFirestore(app);
export const terminate = async db => db.watcher.setEnabled(false);
export const clearIndexedDbPersistence = db => db.watcher.clear();
export const disableNetwork = async db => db.watcher.setEnabled(false);
export const enableNetwork = async db => db.watcher.setEnabled(true);

class DocumentReference {
  constructor(firestore, path) {
    this.type = "document";
    this.firestore = firestore;
    this.path = path;
    this.id = path.slice(path.lastIndexOf("/") + 1);
  }

  get resourceName() {
    return `${this.firestore.root}/${this.path}`;
  }

  get parent() {
    return new CollectionReference(this.firestore, this.path.slice(0, this.path.lastIndexOf("/")));
  }
}

class Query {
  constructor(firestore, from, parts = {}) {
    this.type = "query";
    this.firestore = firestore;
    this.from = from;
    this.parts = { filters: [], orders: [], limit: null, start: null, end: null, ...parts };
  }
}

class CollectionReference extends Query {
  constructor(firestore, path) {
    const split = path.lastIndexOf("/");
    super(firestore, { parent: split < 0 ? "" : path.slice(0, split), id: path.slice(split + 1), all: false });
    this.type = "collection";
    this.path = path;
    this.id = this.from.id;
  }

  get parent() {
    return this.from.parent ? new DocumentReference(this.firestore, this.from.parent) : null;
  }
}

function join(base, segments) {
  const parts = [base, ...segments].filter(part => part !== "").map(String);
  if (segments.some(segment => typeof segment !== "string" || !segment)) throw new HttpError("invalid-argument", "Caminho inválido.");
  return parts.join("/").split("/").filter(Boolean).join("/");
}

export function doc(parent, ...segments) {
  const db = parent.firestore || parent;
  const path = join(parent.path || "", segments.length || parent.type !== "collection" ? segments : [newId()]);
  if (path.split("/").length % 2) throw new HttpError("invalid-argument", `Documento inválido: ${path}`);
  return new DocumentReference(db, path);
}

export function collection(parent, ...segments) {
  const db = parent.firestore || parent;
  const path = join(parent.path || "", segments);
  if (path.split("/").length % 2 === 0) throw new HttpError("invalid-argument", `Coleção inválida: ${path}`);
  return new CollectionReference(db, path);
}

export const collectionGroup = (db, id) => new Query(db, { parent: "", id, all: true });

export const where = (field, op, value) => parts => ({ filters: [...parts.filters, { keys: field.split("."), op, value: encode(value) }] });
export const orderBy = (field, direction = "asc") => parts => ({ orders: [...parts.orders, { keys: field.split("."), desc: direction === "desc" }] });
export const limit = count => () => ({ limit: count });
const cursor = (side, before) => (...values) => () => ({ [side]: { before, snapshot: values[0]?.exists ? values[0] : null, values: values[0]?.exists ? null : values.map(encode) } });
export const startAt = cursor("start", true);
export const startAfter = cursor("start", false);
export const endAt = cursor("end", false);

export function query(source, ...steps) {
  return new Query(source.firestore, source.from, steps.reduce((parts, step) => ({ ...parts, ...step(parts) }), source.parts));
}

function normalize(target) {
  if (target.normal) return target.normal;
  const { firestore, from, parts } = target;
  const orders = parts.orders.map(item => ({ ...item, text: pathText(item.keys) }));
  const desc = orders.length ? orders[orders.length - 1].desc : false;
  const ranged = [...new Set(parts.filters.filter(item => RANGE.has(item.op)).map(item => pathText(item.keys)))].sort();
  ranged.filter(text => !orders.some(item => item.text === text))
    .forEach(text => orders.push({ keys: parts.filters.find(item => pathText(item.keys) === text).keys, desc, text }));
  orders.push({ name: true, desc, text: "__name__" });

  const bound = side => side && {
    before: side.before,
    values: side.values || orders.map(item => item.name ? { referenceValue: side.snapshot.ref.resourceName } : readPath(side.snapshot.fields, item.keys))
  };
  const filters = parts.filters.map(({ keys, op, value }) => {
    const field = { fieldPath: pathText(keys) };
    if ("nullValue" in value && ["==", "!="].includes(op)) return { unaryFilter: { field, op: op === "==" ? "IS_NULL" : "IS_NOT_NULL" } };
    return { fieldFilter: { field, op: FILTERS[op], value } };
  });
  const start = bound(parts.start);
  const end = bound(parts.end);
  const structuredQuery = {
    from: [{ collectionId: from.id, ...(from.all ? { allDescendants: true } : {}) }],
    ...(filters.length ? { where: filters.length === 1 ? filters[0] : { compositeFilter: { op: "AND", filters } } } : {}),
    orderBy: orders.map(item => ({ field: { fieldPath: item.text }, direction: item.desc ? "DESCENDING" : "ASCENDING" })),
    ...(start ? { startAt: start } : {}),
    ...(end ? { endAt: end } : {}),
    ...(parts.limit ? { limit: parts.limit } : {})
  };
  target.normal = {
    parent: from.parent ? `/${from.parent}` : "", structuredQuery, orders, start, end, filters: parts.filters, limit: parts.limit,
    key: `query:${from.parent}:${stable(structuredQuery)}`,
    prefix: from.all ? null : `${firestore.root}/${from.parent ? `${from.parent}/` : ""}${from.id}/`, id: from.id
  };
  return target.normal;
}

function inside(normal, name) {
  if (normal.prefix) return name.startsWith(normal.prefix) && !name.slice(normal.prefix.length).includes("/");
  return name.split("/").at(-2) === normal.id;
}

function passes({ op, value }, field) {
  if (!field) return false;
  if (op === "array-contains") return (field.arrayValue?.values || []).some(item => stable(item) === stable(value));
  if (op === "in") return (value.arrayValue.values || []).some(item => compare(item, field) === 0);
  if ("nullValue" in value) return op === "==" ? "nullValue" in field : !("nullValue" in field);
  if (op === "!=") return !("nullValue" in field) && compare(field, value) !== 0;
  const kind = item => "integerValue" in item || "doubleValue" in item ? "number" : "pendingTime" in item ? "timestampValue" : Object.keys(item)[0];
  if (kind(field) !== kind(value)) return false;
  const result = compare(field, value);
  return { "==": result === 0, "<": result < 0, "<=": result <= 0, ">": result > 0, ">=": result >= 0 }[op];
}

const valueFor = (order, item) => order.name ? { referenceValue: item.name } : readPath(item.fields, order.keys);

function against(orders, item, values) {
  for (let index = 0; index < values.length; index++) {
    const result = compare(valueFor(orders[index], item), values[index]);
    if (result) return orders[index].desc ? -result : result;
  }
  return 0;
}

function matches(normal, item) {
  if (!inside(normal, item.name)) return false;
  if (!normal.filters.every(filter => passes(filter, readPath(item.fields, filter.keys)))) return false;
  if (!normal.orders.every(order => order.name || readPath(item.fields, order.keys))) return false;
  if (normal.start) {
    const side = against(normal.orders, item, normal.start.values);
    if (normal.start.before ? side < 0 : side <= 0) return false;
  }
  if (normal.end) {
    const side = against(normal.orders, item, normal.end.values);
    if (normal.end.before ? side >= 0 : side > 0) return false;
  }
  return true;
}

function sorter({ orders }) {
  return (a, b) => {
    for (const order of orders) {
      const result = order.name ? compareNames(a.name, b.name) : compare(valueFor(order, a), valueFor(order, b));
      if (result) return order.desc ? -result : result;
    }
    return 0;
  };
}

class DocumentSnapshot {
  constructor(ref, item, fromCache) {
    this.ref = ref;
    this.id = ref.id;
    this.fields = item?.fields || null;
    this.metadata = { fromCache, hasPendingWrites: Boolean(item?.local) };
  }

  exists() {
    return this.fields !== null;
  }

  data(options) {
    return this.fields ? decodeFields(this.fields, options) : undefined;
  }

  get(field, options) {
    const value = this.fields && readPath(this.fields, field.split("."));
    return value ? decode(value, options) : undefined;
  }
}

class QuerySnapshot {
  constructor(source, docs, metadata, changes) {
    this.query = source;
    this.docs = docs;
    this.size = docs.length;
    this.empty = !docs.length;
    this.metadata = metadata;
    this.changes = changes;
  }

  forEach(action) {
    this.docs.forEach(item => action(item));
  }

  docChanges() {
    return this.changes;
  }
}

const snapshotOf = (db, item, fromCache) => new DocumentSnapshot(new DocumentReference(db, item.name.slice(db.root.length + 1)), item, fromCache);

function queryResult(source, items, fromCache) {
  const docs = items.map(item => snapshotOf(source.firestore, item, fromCache));
  return new QuerySnapshot(source, docs, { fromCache, hasPendingWrites: items.some(item => item.local) }, docs.map((entry, index) => ({ type: "added", doc: entry, oldIndex: -1, newIndex: index })));
}

export async function getDoc(ref) {
  const { doc: item, fromCache } = await ref.firestore.get(ref.resourceName);
  return new DocumentSnapshot(ref, item, fromCache);
}

export async function getDocs(source) {
  const db = source.firestore;
  const normal = normalize(source);
  await Promise.all([...db.chains].filter(([name]) => inside(normal, name)).map(([, work]) => work));

  try {
    const rows = await db.call("runQuery", JSON.stringify({ structuredQuery: normal.structuredQuery }), { parent: normal.parent });
    const items = rows.filter(row => row.document).map(row => ({ name: row.document.name, fields: row.document.fields || {}, version: row.document.updateTime }));
    db.watcher.write(`get:${normal.key}`, items);
    return queryResult(source, items, false);
  } catch (error) {
    const saved = error.code === "unavailable" ? await db.watcher.read(`get:${normal.key}`) || await db.watcher.read(normal.key) : null;
    if (!saved) throw error;
    return queryResult(source, saved.docs.sort(sorter(normal)), true);
  }
}

export async function getCountFromServer(source) {
  const normal = normalize(source);
  const { orderBy: ignored, ...structuredQuery } = normal.structuredQuery;
  const rows = await source.firestore.call("runAggregationQuery", JSON.stringify({
    structuredAggregationQuery: { structuredQuery: normal.limit || normal.start || normal.end ? normal.structuredQuery : structuredQuery, aggregations: [{ alias: "total", count: {} }] }
  }), { parent: normal.parent });
  const count = Number(rows.find(row => row.result)?.result.aggregateFields.total.integerValue || 0);
  return { data: () => ({ count }) };
}

const report = action => {
  try {
    action();
  } catch (error) {
    setTimeout(() => { throw error; }, 0);
  }
};

export function onSnapshot(source, ...rest) {
  const options = typeof rest[0] === "object" && !rest[0].next ? rest.shift() : {};
  const [next, failed] = rest;
  const db = source.firestore;
  const single = source.type === "document";
  const normal = single ? null : normalize(source);
  const name = single ? source.resourceName : "";
  const key = single ? `doc:${name}` : normal.key;
  const spec = single ? { documents: { documents: [name] } } : { query: { parent: `${db.root}${normal.parent}`, structuredQuery: normal.structuredQuery } };
  let last = null;

  const view = target => {
    if (single) {
      const item = db.overlay(name, target.docs.get(name));
      return item ? [item] : [];
    }
    const names = new Set(target.docs.keys());
    db.pending.forEach(({ mutations }) => mutations.forEach(item => inside(normal, item.name) && names.add(item.name)));
    const items = [...names].map(entry => db.overlay(entry, target.docs.get(entry))).filter(item => item && matches(normal, item)).sort(sorter(normal));
    return normal.limit ? items.slice(0, normal.limit) : items;
  };

  const onChange = target => {
    if (!target.synced && !target.cached) return;
    const items = view(target);
    const fromCache = !target.synced;
    const metadata = { fromCache, hasPendingWrites: items.some(item => item.local) };
    const texts = new Map(items.map(item => [item.name, stable(item.fields)]));
    const before = last?.texts || new Map();
    const changed = items.some(item => before.get(item.name) !== texts.get(item.name)) || before.size !== texts.size;
    const metadataChanged = last && (last.metadata.fromCache !== fromCache || last.metadata.hasPendingWrites !== metadata.hasPendingWrites);
    if (last && !changed && !(metadataChanged && (options.includeMetadataChanges || (last.metadata.fromCache && !items.length)))) {
      last.metadata = metadata;
      return;
    }

    if (single) {
      last = { texts, metadata };
      report(() => next(new DocumentSnapshot(source, items[0], fromCache)));
      return;
    }

    const docs = items.map(item => snapshotOf(db, item, fromCache));
    const order = [...before.keys()];
    const removed = order.filter(entry => !texts.has(entry)).map(entry => ({ type: "removed", doc: last.docs.get(entry), oldIndex: order.indexOf(entry), newIndex: -1 }));
    const others = items.flatMap((item, index) => before.get(item.name) === texts.get(item.name) ? [] : [{
      type: before.has(item.name) ? "modified" : "added", doc: docs[index], oldIndex: order.indexOf(item.name), newIndex: index
    }]);
    last = { texts, metadata, docs: new Map(items.map((item, index) => [item.name, docs[index]])) };
    report(() => next(new QuerySnapshot(source, docs, metadata, [...removed, ...others])));
  };

  const stop = db.watcher.watch(key, spec, onChange, error => failed?.(error));
  const target = db.watcher.targets.get(key);
  target.touches ??= entry => single ? entry === name : inside(normal, entry);
  return stop;
}

function newId() {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let id = "";
  while (id.length < 20) for (const byte of crypto.getRandomValues(new Uint8Array(30))) if (byte < 248 && id.length < 20) id += letters[byte % 62];
  return id;
}

function collect(data, keys, found) {
  Object.entries(data).forEach(([key, value]) => {
    const path = [...keys, key];
    if (value instanceof FieldValue) found.special.push([path, value]);
    else if (value && Object.getPrototypeOf(value) === Object.prototype && Object.keys(value).length) collect(value, path, found);
    else found.plain.push([path, encode(value)]);
  });
  return found;
}

function amount(value, step) {
  const current = value && ("integerValue" in value || "doubleValue" in value) ? Number(value.integerValue ?? value.doubleValue) : 0;
  return encode(current + step);
}

function mutation(ref, data, kind) {
  const name = ref.resourceName;
  const found = { plain: [], special: [] };
  if (kind === "update") {
    Object.entries(data).forEach(([key, value]) => {
      const path = key.split(".");
      if (value instanceof FieldValue) found.special.push([path, value]);
      else if (value && Object.getPrototypeOf(value) === Object.prototype) {
        const inner = collect(value, path, { plain: [], special: [] });
        const whole = inner.plain.reduce((fields, [keys, item]) => writePath(fields, keys.slice(path.length), item), {});
        found.plain.push([path, { mapValue: { fields: whole } }]);
        found.special.push(...inner.special);
      } else found.plain.push([path, encode(value)]);
    });
  } else collect(data, [], found);

  const removed = found.special.filter(([, value]) => value.kind === "delete").map(([keys]) => keys);
  const transforms = found.special.filter(([, value]) => value.kind !== "delete");
  const fields = found.plain.reduce((result, [keys, value]) => writePath(result, keys, value), {});
  const now = Date.now();

  return {
    name,
    write: {
      update: { name, fields },
      ...(kind === "set" ? {} : { updateMask: { fieldPaths: [...found.plain.map(([keys]) => keys), ...removed].map(pathText) } }),
      ...(kind === "update" ? { currentDocument: { exists: true } } : {}),
      ...(transforms.length ? { updateTransforms: transforms.map(([keys, value]) => ({ fieldPath: pathText(keys), ...(value.kind === "time" ? { setToServerValue: "REQUEST_TIME" } : { increment: encode(value.value) }) })) } : {})
    },
    apply(current) {
      if (kind === "update" && !current) return undefined;
      let next = kind === "set" ? fields : found.plain.reduce((result, [keys, value]) => writePath(result, keys, value), current || {});
      removed.forEach(keys => { next = writePath(next, keys, undefined); });
      transforms.forEach(([keys, value]) => { next = writePath(next, keys, value.kind === "time" ? { pendingTime: now } : amount(readPath(next, keys), value.value)); });
      return next;
    }
  };
}

const removal = ref => ({ name: ref.resourceName, write: { delete: ref.resourceName }, apply: () => null });
const one = (ref, item) => ref.firestore.commit([item]).then(() => undefined);

export const setDoc = async (ref, data, { merge = false } = {}) => one(ref, mutation(ref, data, merge ? "merge" : "set"));
export const updateDoc = async (ref, data) => one(ref, mutation(ref, data, "update"));
export const deleteDoc = async ref => one(ref, removal(ref));

export async function addDoc(parent, data) {
  const ref = doc(parent);
  await setDoc(ref, data);
  return ref;
}

export function writeBatch(db) {
  const mutations = [];
  const add = item => {
    mutations.push(item);
    return batch;
  };
  const batch = {
    set: (ref, data, { merge = false } = {}) => add(mutation(ref, data, merge ? "merge" : "set")),
    update: (ref, data) => add(mutation(ref, data, "update")),
    delete: ref => add(removal(ref)),
    commit: async () => { if (mutations.length) await db.commit(mutations); }
  };
  return batch;
}
