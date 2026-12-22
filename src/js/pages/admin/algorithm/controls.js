import { esc } from "../ui.js";
import { state, setValue, resetPaths } from "./store.js";

const format = value => Number(value).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export function displayValue(param, value) {
  if (param.type === "boolean") return value ? "Ligado" : "Desligado";
  if (param.type === "enum") return param.options.find(option => option[0] === value)?.[1] || String(value);
  if (param.type === "multi") return value.length ? value.map(item => param.options.find(option => option[0] === item)?.[1] || item).join(", ") : "Nenhuma";
  return `${format(value)} ${param.unit}`;
}

const isChanged = param => {
  const current = state.values[param.path];
  const base = state.published.values[param.path];
  return Array.isArray(current) ? current.length !== base.length || current.some(item => !base.includes(item)) : current !== base;
};

function help(param) {
  return `<button class="algo-help" type="button" aria-label="${esc(param.help)}" data-tip="${esc(param.help)}">?</button>`;
}

function head(param, extra = "") {
  return `<div class="algo-control-head"><strong>${esc(param.label)}${help(param)}</strong>${extra}</div>`;
}

const switchButton = (param, value) =>
  `<button class="switch" type="button" role="switch" aria-label="${esc(param.label)}" aria-checked="${value}" data-algo="${param.path}"></button>`;

function numberControl(param, value) {
  return `
    ${head(param, `
      <label class="algo-number">
        <input type="number" inputmode="decimal" min="${param.min}" max="${param.max}" step="${param.step}" value="${value}" data-algo="${param.path}" aria-label="${esc(param.label)}">
        <span>${esc(param.unit)}</span>
      </label>`)}
    <input class="algo-range" type="range" min="${param.min}" max="${param.max}" step="${param.step}" value="${value}" data-algo="${param.path}" aria-label="${esc(param.label)}" style="--fill:${fill(param, value)}%">
    <div class="algo-limits"><span>${format(param.min)}</span><span>padrão ${format(param.default)}</span><span>${format(param.max)}</span></div>`;
}

const fill = (param, value) => (value - param.min) / (param.max - param.min) * 100;

function body(param, value) {
  if (param.type === "number") return numberControl(param, value);
  if (param.type === "boolean") return head(param, switchButton(param, value));

  if (param.type === "enum") {
    return `${head(param)}<div class="algo-options">${param.options.map(([key, label]) =>
      `<button type="button" class="${key === value ? "active" : ""}" data-algo="${param.path}" data-option="${key}">${esc(label)}</button>`).join("")}</div>`;
  }

  return `${head(param)}<div class="algo-options">${param.options.map(([key, label]) =>
    `<button type="button" class="${value.includes(key) ? "active" : ""}" data-algo="${param.path}" data-multi="${key}">${esc(label)}</button>`).join("")}</div>`;
}

export function control(path) {
  const param = state.byPath.get(path);
  return `<div class="algo-control ${isChanged(param) ? "changed" : ""}" data-control="${path}">${body(param, state.values[path])}</div>`;
}

export const pathsOf = group => state.params.filter(param => param.group === group).map(param => param.path);

export function groupCard(title, paths, { note = "" } = {}) {
  return `
    <div class="card algo-card">
      <div class="algo-card-head">
        <div class="card-title">${esc(title)}</div>
        <button class="algo-link" type="button" data-reset="${paths.join(",")}">Restaurar padrão</button>
      </div>
      ${note ? `<p class="hint">${esc(note)}</p>` : ""}
      ${paths.map(control).join("")}
    </div>`;
}

export function sourceCard(title, group) {
  const paths = pathsOf(group);
  const toggle = state.byPath.get(`${group}.enabled`);
  const rest = paths.filter(path => path !== `${group}.enabled`);
  const on = !toggle || state.values[toggle.path];

  return `
    <details class="card algo-card algo-fold ${on ? "" : "off"}" data-fold="${group}">
      <summary>
        <strong>${esc(title)}${toggle ? help(toggle) : ""}</strong>
        ${toggle ? switchButton(toggle, on) : ""}
      </summary>
      ${rest.map(control).join("")}
      <button class="algo-link" type="button" data-reset="${paths.join(",")}">Restaurar padrão</button>
    </details>`;
}

function parse(param, raw) {
  if (raw === "") return null;
  const value = Number(raw);
  if (!Number.isFinite(value)) return null;
  const stepped = Number((Math.round((value - param.min) / param.step) * param.step + param.min).toFixed(4));
  return Math.min(param.max, Math.max(param.min, stepped));
}

export function bindControls(container) {
  container.addEventListener("input", event => {
    const input = event.target.closest("input[data-algo]");
    if (!input) return;

    const param = state.byPath.get(input.dataset.algo);
    const value = parse(param, input.value);
    if (value === null) return;

    const box = input.closest(".algo-control");
    const range = box.querySelector(".algo-range");

    range.value = value;
    range.style.setProperty("--fill", `${fill(param, value)}%`);
    if (input.type === "range") box.querySelector(".algo-number input").value = value;

    setValue(param.path, value);
    box.classList.toggle("changed", isChanged(param));
  });

  container.addEventListener("change", event => {
    const input = event.target.closest(".algo-number input[data-algo]");
    if (input) input.value = state.values[input.dataset.algo];
  });

  container.addEventListener("click", event => {
    const reset = event.target.closest("[data-reset]");
    if (reset) return resetPaths(reset.dataset.reset.split(","));

    const tip = event.target.closest(".algo-help");
    if (tip) {
      event.preventDefault();
      container.querySelectorAll(".algo-help.open").forEach(other => { if (other !== tip) other.classList.remove("open"); });
      tip.classList.toggle("open");
      return;
    }

    const button = event.target.closest("button[data-algo]");
    if (!button) return;

    event.preventDefault();

    const { algo: path, option, multi } = button.dataset;
    const current = state.values[path];

    if (option) setValue(path, option);
    else if (multi) setValue(path, current.includes(multi) ? current.filter(item => item !== multi) : [...current, multi]);
    else setValue(path, !current);

    const box = button.closest(".algo-control");

    if (box) box.outerHTML = control(path);
    else {
      button.setAttribute("aria-checked", String(state.values[path]));
      button.closest(".algo-fold")?.classList.toggle("off", !state.values[path]);
    }
  });
}
