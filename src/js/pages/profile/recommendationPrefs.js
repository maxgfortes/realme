import { t } from "/src/i18n/i18n.js";
import { loadPrefs, savePrefs } from "/src/shared/algoEvents.js";

const FIELDS = ["styles", "personality", "characters", "music", "hobbies", "location", "lookingFor", "age"];

const panel = document.querySelector("[data-rec-panel]");
const body = document.querySelector("[data-rec-body]");

let prefs = null;

function row(key, label, checked) {
  return `
    <button class="rec-row" type="button" role="switch" aria-checked="${checked}" data-rec-key="${key}">
      <span>${label}</span>
      <i class="rec-switch"></i>
    </button>`;
}

function section(title, rows, hint) {
  return `
    <div class="section-title">${title}</div>
    <div class="menu-conjunt">${rows}</div>
    <div class="side-menu-footer"><div class="footer-text-item">${hint}</div></div>`;
}

function render() {
  const hidden = new Set(prefs.hiddenFields || []);
  const discoverable = prefs.discoverable !== false;
  const fields = discoverable
    ? FIELDS.map(field => row(field, t(`friends.field.${field}`), !hidden.has(field))).join("")
    : "";

  body.innerHTML =
    section(t("common.notificacoes"), row("recNotifications", t("recPrefs.push"), prefs.recNotifications !== false), t("recPrefs.pushHint")) +
    section(t("recPrefs.discovery"), row("discoverable", t("recPrefs.appear"), discoverable) + fields, t("recPrefs.discoveryHint"));
}

async function load() {
  if (!prefs) body.innerHTML = `<div class="loading-gif-area"><img class="loading-gif" src="/public/img/loading.gif" alt=""></div>`;

  try {
    prefs = await loadPrefs();
    render();
  } catch (error) {
    console.error("Erro ao carregar preferências:", error);
    if (!prefs) body.innerHTML = `<div class="side-menu-footer"><div class="footer-text-item">${t("recPrefs.error")}</div></div>`;
  }
}

function changeOf(key, enabled) {
  if (!FIELDS.includes(key)) return { [key]: enabled };

  const hidden = new Set(prefs.hiddenFields || []);

  if (enabled) hidden.delete(key);
  else hidden.add(key);

  return { hiddenFields: [...hidden] };
}

async function toggle(button) {
  const previous = prefs;
  const change = changeOf(button.dataset.recKey, button.getAttribute("aria-checked") !== "true");

  prefs = { ...prefs, ...change };
  render();
  body.classList.add("saving");

  try {
    prefs = await savePrefs(change);
  } catch (error) {
    console.error("Erro ao salvar preferências:", error);
    prefs = previous;
  }

  body.classList.remove("saving");
  render();
}

function open(event) {
  event.preventDefault();
  document.querySelectorAll(".side-menu.active:not([data-rec-panel])").forEach(menu => menu.classList.add("behind"));
  panel.classList.add("active");
  load();
}

function close() {
  panel.classList.remove("active");
  document.querySelectorAll(".side-menu.active.behind").forEach(menu => menu.classList.remove("behind"));
}

if (panel && body) {
  document.querySelectorAll("[data-rec-trigger]").forEach(trigger => trigger.addEventListener("click", open));
  panel.querySelector("[data-rec-close]").addEventListener("click", close);
  body.addEventListener("click", event => {
    const button = event.target.closest("[data-rec-key]");
    if (button && !body.classList.contains("saving")) toggle(button);
  });
}
