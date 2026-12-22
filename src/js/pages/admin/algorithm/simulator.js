import { api } from "../api.js";
import { DEFAULT_PFP, emptyState, errorState, esc, fmtAgo, fmtDate, num, skeleton } from "../ui.js";
import { findPeople } from "./people-search.js";
import { state } from "./store.js";
import { ADJUSTMENT, DISTANCE, STATUS, reason } from "./labels.js";

const TEXT_FIELDS = ["styles", "personality", "characters", "lookingFor", "music", "location", "hobbies"];
const IMPORTANCE = [["", "Padrão"], ["low", "Baixa"], ["medium", "Média"], ["high", "Alta"], ["required", "Obrigatório"]];
const LEVEL = { low: "baixa", medium: "média", high: "alta" };

const view = { mode: "feed", side: "published", user: null, feed: null, search: null };
let root = null;

const decimal = value => value === null || value === undefined ? "Sem dado" : value.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const count = (value, one, many) => `${num(value)} ${value === 1 ? one : many}`;
const labelOf = field => state.labels.searchFields[field] || field;
const pills = (keys, tone) => keys.map(key => `<span class="status-pill ${tone}">${esc(reason(key))}</span>`).join("");

function personHTML(person) {
  return `
    <button class="algo-person" type="button" data-pick="${esc(person.uid)}">
      <img src="${esc(person.photo || DEFAULT_PFP)}" alt="" onerror="this.src='${DEFAULT_PFP}'">
      <span><strong>${esc(person.name)}</strong><small>@${esc(person.username)}</small></span>
    </button>`;
}

function bars(entries) {
  return entries.map(([label, value, text]) => `
    <div class="algo-share">
      <span>${esc(label)}</span>
      <div class="algo-share-bar"><i style="width:${Math.min(100, value)}%"></i></div>
      <b>${esc(text)}</b>
    </div>`).join("");
}

function movement(item, other) {
  if (!other) return "";
  const match = other.items.find(entry => (entry.id || entry.uid) === (item.id || item.uid));
  if (!match || match.rank === item.rank) return "";
  if (!match.rank) return `<span class="status-pill ok">Entrou</span>`;
  if (!item.rank) return `<span class="status-pill bad">Saiu</span>`;
  return `<span class="status-pill">${match.rank > item.rank ? "Subiu" : "Desceu"} ${Math.abs(match.rank - item.rank)}</span>`;
}

function resultCard({ photo, title, subtitle, item, other, tags, detail }) {
  return `
    <details class="card algo-result ${item.rank ? "" : "blocked"}">
      <summary>
        <span class="rank-pos">${item.rank || ""}</span>
        <img class="rank-pfp" src="${esc(photo || DEFAULT_PFP)}" alt="" onerror="this.src='${DEFAULT_PFP}'">
        <span class="algo-result-text"><strong>${esc(title)}</strong><small>${esc(subtitle)}</small><span class="algo-pills">${tags}${movement(item, other)}</span></span>
        <b class="algo-score">${decimal(item.score)}</b>
      </summary>
      ${detail}
    </details>`;
}

function postCard(item, result, other) {
  const author = result.people[item.authorId] || { name: item.authorId };
  const contributions = Object.entries(item.contributions).sort((a, b) => b[1] - a[1]);
  const adjustments = item.adjustments.map(entry => `${ADJUSTMENT[entry.key]}: ${decimal(entry.factor)} vezes`);

  return resultCard({
    photo: author.photo, title: author.name, item, other,
    subtitle: `${fmtDate(item.time)}${item.text ? ` · ${item.text}` : ""}`,
    tags: `<span class="status-pill">${esc(item.source ? state.labels.sources[item.source] : DISTANCE[item.distance])}</span>${pills(item.blocked, "bad")}${item.couldNotify ? `<span class="status-pill ok">Pode notificar</span>` : ""}`,
    detail: `
      ${bars(contributions.map(([key, value]) => [state.labels.factors[key], value, `${decimal(value)} ${value === 1 ? "ponto" : "pontos"}`]))}
      <div class="algo-facts">
        <span>${esc(DISTANCE[item.distance])}, ${count(item.mutual, "amigo em comum", "amigos em comum")}</span>
        <span>Nota dos critérios: ${decimal(item.base)}</span>
        ${adjustments.map(text => `<span>${esc(text)}</span>`).join("")}
        <span>Posição no feed: ${item.feedPosition || "não aparece"}</span>
        <span>Nota para notificar: ${decimal(item.notifyScore)}${item.category ? `, ${esc(state.labels.categories[item.category])}` : ""}</span>
        ${item.notifyBlocked.length ? `<span class="algo-pills">${pills(item.notifyBlocked, "")}</span>` : ""}
      </div>`
  });
}

function profileCard(item, other) {
  return resultCard({
    photo: item.photo, title: item.name, subtitle: `@${item.username}`, item, other,
    tags: item.reason ? pills([item.reason], "bad") : "",
    detail: `
      ${bars(item.details.map(detail => [labelOf(detail.field) + (detail.required ? " (obrigatório)" : ""), detail.contribution, detail.known ? `${decimal(detail.contribution)} pontos` : "Não informado"]))}
      <div class="algo-facts">
        ${item.details.filter(detail => detail.matched.length).map(detail => `<span>Em comum em ${esc(labelOf(detail.field))}: ${esc(detail.matched.join(", "))}</span>`).join("")}
        ${item.details.filter(detail => detail.missed.length).map(detail => `<span>Não encontrado em ${esc(labelOf(detail.field))}: ${esc(detail.missed.join(", "))}</span>`).join("")}
      </div>`
  });
}

function sideTabs(result) {
  if (!result.draft) return "";
  return `<div class="segmented">${[["published", "Publicado"], ["draft", "Rascunho"]].map(([key, label]) =>
    `<button type="button" class="${view.side === key ? "active" : ""}" data-side="${key}">${label}</button>`).join("")}</div>`;
}

const current = result => result.draft && view.side === "draft" ? [result.draft, result.published] : [result.published, null];

function feedResult() {
  const result = view.feed;
  if (!result) return emptyState("Escolha uma pessoa", "A simulação não envia nada nem altera o histórico.");

  const [side, other] = current(result);
  const presence = side.presence.range ? state.labels.ranges[side.presence.range] : "Ativa";

  return `
    ${sideTabs(result)}
    <div class="card algo-facts">
      <strong>${esc(result.user.name)}</strong>
      <span>${esc(presence)}, último acesso ${esc(fmtAgo(result.lastActiveAt))}</span>
      <span>${count(result.signals.friends, "amigo", "amigos")}, ${count(result.signals.friendsOfFriends, "amigo de amigo", "amigos de amigos")}, ${count(result.signals.authors, "autor aprendido", "autores aprendidos")} e ${count(result.signals.topics, "tema aprendido", "temas aprendidos")}</span>
      <span>${side.wouldSend ? `Enviaria agora: ${esc(state.labels.categories[side.wouldSend.category])}` : "Não enviaria nada agora"}</span>
      ${side.gates.length ? `<span class="algo-pills">${pills(side.gates, "")}</span>` : ""}
      <button class="algo-link" type="button" data-explain>Ver avisos já enviados</button>
      <div data-explained></div>
    </div>
    ${side.items.map(item => postCard(item, result, other)).join("") || emptyState("Nenhuma publicação candidata")}`;
}

function searchResult() {
  const result = view.search;
  if (!result) return emptyState("Preencha os campos e simule", "Usa o mesmo cálculo da busca de amigos.");

  const [side, other] = current(result);

  return `
    ${sideTabs(result)}
    <div class="card">
      <div class="card-title">Peso de cada critério nesta busca</div>
      ${bars(side.criteria.map(item => [`${labelOf(item.field)}, ${item.required ? "obrigatório" : LEVEL[item.importance]}`, item.share, `${decimal(item.share)}%`]))}
      <p class="hint">${count(side.total, "perfil compatível", "perfis compatíveis")} e ${num(side.rejected)} fora das regras.</p>
    </div>
    ${side.items.map(item => profileCard(item, other)).join("") || emptyState("Nenhum perfil compatível")}`;
}

function searchForm() {
  return `
    <form class="card algo-search-form" data-search-form>
      ${TEXT_FIELDS.map(field => `
        <label><span>${esc(labelOf(field))}</span>
          <input type="text" name="${field}" maxlength="300" autocomplete="off">
          <select name="${field}:level" aria-label="Importância de ${esc(labelOf(field))}">${IMPORTANCE.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select>
        </label>`).join("")}
      <button class="btn" type="submit">Simular busca</button>
    </form>`;
}

function render() {
  root.innerHTML = `
    <div class="segmented">
      <button type="button" class="${view.mode === "feed" ? "active" : ""}" data-mode="feed">Publicações</button>
      <button type="button" class="${view.mode === "search" ? "active" : ""}" data-mode="search">Busca de pessoas</button>
    </div>
    ${view.mode === "feed" ? `
      <input class="search" type="search" placeholder="Nome ou @usuário" autocomplete="off" data-user-search>
      <div data-people></div>` : searchForm()}
    <div data-result></div>`;
  paint();
}

function paint() {
  root.querySelector("[data-result]").innerHTML = view.mode === "feed" ? feedResult() : searchResult();
}

async function run(payload, key) {
  const box = root.querySelector("[data-result]");
  skeleton(box, 4);

  try {
    view[key] = await api.algorithm({ ...payload, values: state.values });
    if (!view[key].draft) view.side = "published";
    paint();
  } catch (error) {
    box.innerHTML = errorState(error);
  }
}

const runFeed = uid => {
  view.user = uid;
  return run({ action: "simulate", uid }, "feed");
};

let searchTimer = null;

function onInput(event) {
  const input = event.target.closest("[data-user-search]");
  if (!input) return;

  clearTimeout(searchTimer);
  searchTimer = setTimeout(async () => {
    const people = root.querySelector("[data-people]");
    try {
      const found = await findPeople(input.value);
      people.innerHTML = found.map(personHTML).join("") || (input.value.trim() ? emptyState("Ninguém encontrado") : "");
    } catch (error) {
      people.innerHTML = errorState(error);
    }
  }, 350);
}

function onSubmit(event) {
  if (!event.target.matches("[data-search-form]")) return;
  event.preventDefault();

  const form = new FormData(event.target);
  const filters = {};
  const options = {};

  TEXT_FIELDS.forEach(field => {
    const value = String(form.get(field)).trim();
    const level = form.get(`${field}:level`);
    if (!value) return;
    filters[field] = value;
    if (level) options[field] = level === "required" ? { importance: "high", required: true } : { importance: level };
  });

  if (Object.keys(filters).length) run({ action: "simulateSearch", filters, options }, "search");
}

async function explain() {
  const box = root.querySelector("[data-explained]");
  skeleton(box, 1);

  try {
    const { items } = await api.algorithm({ action: "explain", uid: view.user });
    box.innerHTML = items.map(item => {
      const top = Object.entries(item.contributions).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([key]) => state.labels.factors[key]);
      return `<div class="algo-log"><strong>${esc(state.labels.categories[item.category])}</strong><span>${esc(fmtDate(item.createdAt))}, nota ${decimal(item.notifyScore)}, ${esc(STATUS[item.status] || item.status)}</span><span>${esc(top.join(", "))}</span></div>`;
    }).join("") || emptyState("Nenhum aviso enviado ainda");
  } catch (error) {
    box.innerHTML = errorState(error);
  }
}

function onClick(event) {
  const pick = event.target.closest("[data-pick]");
  const mode = event.target.closest("[data-mode]");
  const side = event.target.closest("[data-side]");

  if (pick) {
    root.querySelector("[data-people]").innerHTML = "";
    runFeed(pick.dataset.pick);
  } else if (mode && mode.dataset.mode !== view.mode) {
    view.mode = mode.dataset.mode;
    render();
  } else if (side) {
    view.side = side.dataset.side;
    paint();
  } else if (event.target.closest("[data-explain]")) explain();
}

export function renderSimulator(container) {
  if (root !== container) {
    root = container;
    root.addEventListener("input", onInput);
    root.addEventListener("submit", onSubmit);
    root.addEventListener("click", onClick);
  }

  render();
  if (view.mode === "feed" && view.user) runFeed(view.user);
}
