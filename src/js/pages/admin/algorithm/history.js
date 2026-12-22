import { api } from "../api.js";
import { confirmAction, emptyState, errorState, esc, fmtDate, toast } from "../ui.js";
import { displayValue } from "./controls.js";
import { loadConfig, state } from "./store.js";

let versions = [];
let more = false;
let root = null;

export function changesHTML(changes) {
  return changes.map(change => {
    const param = state.byPath.get(change.path);
    const show = value => param ? displayValue(param, value) : String(value);
    return `<div class="algo-change"><span>${esc(change.label)}</span><span><s>${esc(show(change.from))}</s> <b>${esc(show(change.to))}</b></span></div>`;
  }).join("");
}

function versionHTML(item) {
  const count = item.changes.length;
  const active = item.version === state.published.version;

  return `
    <details class="card algo-version">
      <summary>
        <span class="algo-result-text">
          <strong>Versão ${item.version}${active ? ` <span class="status-pill ok">Publicada</span>` : ""}</strong>
          <small>${esc(item.admin?.name || item.by)}, ${esc(fmtDate(item.at))}</small>
          <small>${count} ${count === 1 ? "alteração" : "alterações"}${item.restoredFrom !== null && item.restoredFrom !== undefined ? `, restaurada da ${item.restoredFrom ? `versão ${item.restoredFrom}` : "configuração padrão"}` : ""}</small>
        </span>
      </summary>
      ${item.note ? `<p class="hint">${esc(item.note)}</p>` : ""}
      ${changesHTML(item.changes)}
      ${active ? "" : `<button class="btn ghost small-btn" type="button" data-restore="${item.version}">Restaurar esta versão</button>`}
    </details>`;
}

function render() {
  root.innerHTML = `
    ${versions.map(versionHTML).join("") || emptyState("Nenhuma versão publicada", "O histórico começa na primeira publicação.")}
    ${more ? `<button class="btn ghost load-more" type="button" data-more>Carregar mais</button>` : ""}
    ${versions.length ? `<button class="algo-link" type="button" data-restore="0">Voltar para a configuração padrão</button>` : ""}`;
}

async function load(before = null) {
  try {
    const result = await api.algorithm({ action: "history", before });
    versions = before ? [...versions, ...result.versions] : result.versions;
    more = result.versions.length === 20;
    render();
  } catch (error) {
    root.innerHTML = errorState(error);
  }
}

async function restore(version) {
  const { ok } = await confirmAction({
    title: version ? `Restaurar a versão ${version}?` : "Voltar para a configuração padrão?",
    text: "Ela é publicada como uma versão nova e passa a valer em até um minuto. O rascunho atual é descartado.",
    confirmLabel: "Restaurar",
    danger: false
  });
  if (!ok) return;

  try {
    await api.algorithm({ action: "restore", version });
    await loadConfig();
    await load();
    toast("Versão restaurada");
  } catch (error) {
    toast(error.message);
  }
}

export function renderHistory(container) {
  if (root !== container) {
    root = container;
    root.addEventListener("click", event => {
      const button = event.target.closest("[data-restore]");
      if (button) restore(Number(button.dataset.restore));
      if (event.target.closest("[data-more]")) load(versions[versions.length - 1].version);
    });
  }
  load();
}
