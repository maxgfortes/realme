import { api } from "../api.js";

const listeners = new Set();

export const state = {
  params: [],
  byPath: new Map(),
  presets: [],
  labels: {},
  published: null,
  draftSaved: null,
  values: {},
  ready: false
};

const equal = (a, b) => Array.isArray(a) && Array.isArray(b)
  ? a.length === b.length && a.every(item => b.includes(item))
  : a === b;

export function onChange(listener) {
  listeners.add(listener);
}

function emit(reason) {
  listeners.forEach(listener => listener(reason));
}

function difference(from, to) {
  return state.params.filter(param => !equal(from[param.path], to[param.path]));
}

export const changes = () => difference(state.published.values, state.values);
export const unsaved = () => difference(state.draftSaved || state.published.values, state.values).length > 0;

export async function loadConfig() {
  const data = await api.algorithm({ action: "config" });

  Object.assign(state, {
    params: data.params,
    byPath: new Map(data.params.map(param => [param.path, param])),
    presets: data.presets,
    labels: data.labels,
    published: data.published,
    draftSaved: data.draft?.values || null,
    stale: Boolean(data.draft?.stale),
    values: structuredClone(data.draft?.values || data.published.values),
    ready: true
  });

  emit("load");
}

export function setValue(path, value) {
  state.values[path] = value;
  emit("value");
}

export function setValues(values) {
  state.values = structuredClone(values);
  emit("load");
}

export function resetPaths(paths) {
  paths.forEach(path => { state.values[path] = structuredClone(state.byPath.get(path).default); });
  emit("load");
}

export async function saveDraft() {
  const result = await api.algorithm({ action: "saveDraft", values: state.values });
  state.draftSaved = structuredClone(result.values);
  state.stale = false;
  emit("saved");
  return result;
}

export async function discardDraft() {
  if (state.draftSaved) await api.algorithm({ action: "discardDraft" });
  await loadConfig();
}

export async function publishDraft(note) {
  if (unsaved() || !state.draftSaved || state.stale) await saveDraft();
  const result = await api.algorithm({ action: "publish", note });
  await loadConfig();
  return result;
}
