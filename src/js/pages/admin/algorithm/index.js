import { $, confirmAction, errorState, esc, skeleton, toast } from "../ui.js";
import { bindControls } from "./controls.js";
import { changesHTML, renderHistory } from "./history.js";
import { renderOverview } from "./overview.js";
import { sections, sharesHTML, togglesHTML } from "./sections.js";
import { renderSimulator } from "./simulator.js";
import { api } from "../api.js";
import { changes, discardDraft, loadConfig, onChange, publishDraft, saveDraft, setValues, state, unsaved } from "./store.js";

const TABS = [
  ["overview", "Visão geral"], ["weights", "Pesos do algoritmo"], ["sources", "Recomendações"], ["notifications", "Notificações"],
  ["inactivity", "Usuários inativos"], ["diversity", "Diversidade e frequência"], ["search", "Busca de pessoas"], ["simulator", "Simulador"], ["history", "Histórico"]
];

let active = "overview";
let bound = false;

const views = { overview: renderOverview, simulator: renderSimulator, history: renderHistory };

function renderTabs() {
  $("algoTabs").innerHTML = TABS.map(([key, label]) => `<button type="button" class="${key === active ? "active" : ""}" data-algo-tab="${key}">${label}</button>`).join("");
}

function renderPresets() {
  const visible = Boolean(sections[active]);
  $("algoPresets").hidden = !visible;
  if (!visible) return;

  $("algoPresets").innerHTML = `
    <div class="card-title">Começar por uma predefinição</div>
    <div class="algo-preset-list">${state.presets.map(preset => `<button type="button" data-preset="${preset.key}"><strong>${esc(preset.label)}</strong><span>${esc(preset.description)}</span></button>`).join("")}</div>`;
}

function renderBar() {
  const list = changes();
  $("algoBar").hidden = !list.length && !state.draftSaved;
  $("algoBarText").textContent = `${list.length} ${list.length === 1 ? "alteração" : "alterações"} no rascunho${unsaved() ? "" : ", salvo"}`;
  $("algoSave").disabled = !unsaved();
  $("algoPublish").disabled = !list.length;
}

async function renderView(force = false) {
  const container = $(`algoView-${active}`);

  document.querySelectorAll(".algo-view").forEach(view => { view.hidden = view !== container; });
  renderTabs();
  renderPresets();
  renderBar();

  if (sections[active]) {
    container.innerHTML = sections[active]();
    return;
  }

  if (active === "overview" && !container.childElementCount) skeleton(container, 4);

  try {
    await views[active](container, force);
  } catch (error) {
    container.innerHTML = errorState(error);
  }
}

async function guarded(button, task, message) {
  button.disabled = true;
  try {
    await task();
    if (message) toast(message);
  } catch (error) {
    toast(error.message);
  }
  button.disabled = false;
  renderBar();
}

async function reviewAndPublish(button) {
  const list = changes().map(param => ({ path: param.path, label: labelFor(param), from: state.published.values[param.path], to: state.values[param.path] }));

  $("algoReview").innerHTML = changesHTML(list);
  $("algoReview").hidden = false;

  const { ok, reason } = await confirmAction({
    title: `Publicar ${list.length} ${list.length === 1 ? "alteração" : "alterações"}?`,
    text: "Passa a valer para todos em até um minuto. Você pode restaurar a versão anterior no histórico.",
    confirmLabel: "Publicar",
    withReason: true,
    danger: false
  });

  $("algoReview").hidden = true;
  if (!ok) return;

  await guarded(button, async () => {
    const result = await publishDraft(reason);
    toast(`Versão ${result.version} publicada`);
  });
}

function labelFor(param) {
  const owner = param.group.split(".").slice(1).join(".");
  const names = { ...state.labels.factors, ...state.labels.sources, ...state.labels.ranges };
  const group = param.group.startsWith("search.fields.") ? state.labels.searchFields[param.group.split(".")[2]] : names[owner];
  return group && group !== param.label ? `${group}, ${param.label}` : param.label;
}

async function applyPreset(name) {
  const preset = state.presets.find(item => item.key === name);
  const { ok } = await confirmAction({
    title: `Usar ${preset.label}?`,
    text: "Preenche todas as configurações no rascunho. Você ainda pode ajustar cada uma antes de publicar.",
    confirmLabel: "Preencher",
    danger: false
  });
  if (!ok) return;

  try {
    setValues((await api.algorithm({ action: "preset", name })).values);
    toast(`${preset.label} no rascunho`);
  } catch (error) {
    toast(error.message);
  }
}

function bind() {
  bound = true;

  TABS.forEach(([key]) => {
    const container = $(`algoView-${key}`);
    if (sections[key] || key === "overview") bindControls(container);
  });

  $("algoTabs").addEventListener("click", event => {
    const tab = event.target.closest("[data-algo-tab]")?.dataset.algoTab;
    if (!tab || tab === active) return;
    active = tab;
    renderView();
    $("algoTabs").querySelector(".active")?.scrollIntoView({ block: "nearest", inline: "center" });
  });

  $("algoPresets").addEventListener("click", event => {
    const name = event.target.closest("[data-preset]")?.dataset.preset;
    if (name) applyPreset(name);
  });

  $("algoSave").addEventListener("click", event => guarded(event.currentTarget, saveDraft, "Rascunho salvo"));
  $("algoPublish").addEventListener("click", event => reviewAndPublish(event.currentTarget));
  $("algoDiscard").addEventListener("click", async event => {
    const button = event.currentTarget;
    const { ok } = await confirmAction({ title: "Descartar o rascunho?", text: "As alterações que não foram publicadas serão perdidas.", confirmLabel: "Descartar" });
    if (ok) guarded(button, discardDraft, "Rascunho descartado");
  });

  onChange(kind => {
    renderBar();
    document.querySelectorAll("[data-shares]").forEach(box => { box.innerHTML = sharesHTML(); });
    if (kind !== "load") return;
    if (sections[active]) $(`algoView-${active}`).innerHTML = sections[active]();
    const toggles = document.querySelector("#algoView-overview [data-toggles]");
    if (toggles) toggles.innerHTML = togglesHTML();
  });

  addEventListener("beforeunload", event => {
    if (state.ready && unsaved()) event.preventDefault();
  });
}

export async function loadAlgorithm(force = false) {
  if (!bound) bind();

  try {
    if (!state.ready) {
      renderTabs();
      skeleton($(`algoView-${active}`), 4);
      await loadConfig();
    }
    await renderView(force);
  } catch (error) {
    $(`algoView-${active}`).innerHTML = errorState(error);
  }
}
