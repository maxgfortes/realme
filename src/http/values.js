const PLAIN = /^[A-Za-z_][A-Za-z0-9_]*$/;

export class Timestamp {
  constructor(seconds, nanoseconds) {
    this.seconds = seconds;
    this.nanoseconds = nanoseconds;
  }

  static now() {
    return Timestamp.fromMillis(Date.now());
  }

  static fromDate(date) {
    return Timestamp.fromMillis(date.getTime());
  }

  static fromMillis(millis) {
    const seconds = Math.floor(millis / 1000);
    return new Timestamp(seconds, Math.floor((millis - seconds * 1000) * 1e6));
  }

  toMillis() {
    return this.seconds * 1000 + this.nanoseconds / 1e6;
  }

  toDate() {
    return new Date(this.toMillis());
  }

  isEqual(other) {
    return other instanceof Timestamp && other.seconds === this.seconds && other.nanoseconds === this.nanoseconds;
  }

  valueOf() {
    return `${String(this.seconds + 62135596800).padStart(12, "0")}.${String(this.nanoseconds).padStart(9, "0")}`;
  }

  toJSON() {
    return { seconds: this.seconds, nanoseconds: this.nanoseconds };
  }
}

export class FieldValue {
  constructor(kind, value) {
    this.kind = kind;
    this.value = value;
  }
}

export const serverTimestamp = () => new FieldValue("time");
export const deleteField = () => new FieldValue("delete");
export const increment = value => new FieldValue("add", value);

export function parseTime(text) {
  const [, whole, fraction = ""] = /^(.*?)(?:\.(\d+))?Z$/.exec(text);
  return new Timestamp(Date.parse(`${whole}Z`) / 1000, Number(fraction.padEnd(9, "0")));
}

const timeText = stamp => `${new Date(stamp.seconds * 1000).toISOString().slice(0, 19)}.${String(stamp.nanoseconds).padStart(9, "0")}Z`;

export function encode(value) {
  if (value === null) return { nullValue: null };
  if (value === undefined) throw new Error("Unsupported field value: undefined");
  if (typeof value === "boolean") return { booleanValue: value };
  if (typeof value === "string") return { stringValue: value };
  if (typeof value === "number") return Number.isSafeInteger(value) && !Object.is(value, -0) ? { integerValue: String(value) } : { doubleValue: Number.isFinite(value) ? value : String(value) };
  if (value instanceof Timestamp) return { timestampValue: timeText(value) };
  if (value instanceof Date) return { timestampValue: timeText(Timestamp.fromDate(value)) };
  if (value.resourceName) return { referenceValue: value.resourceName };
  if (Array.isArray(value)) return { arrayValue: { values: value.map(encode) } };
  if (value instanceof FieldValue) throw new Error("FieldValue em lugar não permitido");
  return { mapValue: { fields: Object.fromEntries(Object.entries(value).map(([key, item]) => [key, encode(item)])) } };
}

export function decode(value, options = {}) {
  if ("pendingTime" in value) return options.serverTimestamps === "estimate" ? Timestamp.fromMillis(value.pendingTime) : null;
  if ("nullValue" in value) return null;
  if ("booleanValue" in value) return value.booleanValue;
  if ("stringValue" in value) return value.stringValue;
  if ("integerValue" in value) return Number(value.integerValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("timestampValue" in value) return parseTime(value.timestampValue);
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(item => decode(item, options));
  if ("mapValue" in value) return decodeFields(value.mapValue.fields, options);
  if ("referenceValue" in value) return value.referenceValue;
  return value.bytesValue ?? value.geoPointValue ?? null;
}

export const decodeFields = (fields = {}, options) => Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, decode(value, options)]));

export const pathText = keys => keys.map(key => PLAIN.test(key) ? key : `\`${key.replace(/\\/g, "\\\\").replace(/`/g, "\\`")}\``).join(".");

export function readPath(fields, keys) {
  let value = fields?.[keys[0]];
  for (const key of keys.slice(1)) value = value?.mapValue?.fields?.[key];
  return value;
}

export function writePath(fields, keys, value) {
  const next = { ...fields };
  if (keys.length === 1) {
    if (value === undefined) delete next[keys[0]];
    else next[keys[0]] = value;
    return next;
  }
  if (value === undefined && !next[keys[0]]?.mapValue) return next;
  next[keys[0]] = { mapValue: { fields: writePath(next[keys[0]]?.mapValue?.fields || {}, keys.slice(1), value) } };
  return next;
}

const RANKS = ["nullValue", "booleanValue", "number", "timestampValue", "pendingTime", "stringValue", "bytesValue", "referenceValue", "geoPointValue", "arrayValue", "mapValue"];
const kindOf = value => "integerValue" in value || "doubleValue" in value ? "number" : Object.keys(value)[0];
const order = (a, b) => a < b ? -1 : a > b ? 1 : 0;

export function compareText(a, b) {
  const length = Math.min(a.length, b.length);
  for (let index = 0; index < length; index++) {
    const x = a.charCodeAt(index);
    const y = b.charCodeAt(index);
    if (x === y) continue;
    const high = code => code >= 0xd800 && code <= 0xdfff;
    if (high(x) !== high(y)) return high(x) ? 1 : -1;
    return x - y;
  }
  return a.length - b.length;
}

export function compare(a, b) {
  const kind = kindOf(a);
  const rank = RANKS.indexOf(kind) - RANKS.indexOf(kindOf(b));
  if (rank) return rank;
  if (kind === "nullValue") return 0;
  if (kind === "number") return order(Number(a.integerValue ?? a.doubleValue), Number(b.integerValue ?? b.doubleValue));
  if (kind === "timestampValue") return order(parseTime(a.timestampValue).valueOf(), parseTime(b.timestampValue).valueOf());
  if (kind === "stringValue") return compareText(a.stringValue, b.stringValue);
  if (kind === "referenceValue") return compareNames(a.referenceValue, b.referenceValue);
  if (kind === "arrayValue") {
    const [x, y] = [a.arrayValue.values || [], b.arrayValue.values || []];
    for (let index = 0; index < Math.min(x.length, y.length); index++) {
      const result = compare(x[index], y[index]);
      if (result) return result;
    }
    return x.length - y.length;
  }
  if (kind === "mapValue") return order(stable(a), stable(b));
  return order(a[kind], b[kind]);
}

export function compareNames(a, b) {
  const [x, y] = [a.split("/"), b.split("/")];
  for (let index = 0; index < Math.min(x.length, y.length); index++) {
    const result = compareText(x[index], y[index]);
    if (result) return result;
  }
  return x.length - y.length;
}

export function stable(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stable).join()}]`;
  return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${stable(value[key])}`).join()}}`;
}
