import { api } from "./api.js";
import { getPerson } from "./people.js";
import { findPeople } from "./algorithm/people-search.js";
import { createSticker } from "/src/shared/stickers/catalog.js";
import { $, DEFAULT_PFP, confirmAction, emptyState, errorState, esc, fmtAgo, fmtDate, skeleton, toast } from "./ui.js";
import { openUserSheet } from "./users.js";

const TYPES = [
  ["avatars", "Fotos de perfil"], ["banners", "Banners"], ["posts", "Posts"],
  ["comments", "Comentários"], ["wall", "Mural"], ["events", "Eventos"]
];
const SEARCH_DELAY_MS = 350;

let type = "avatars";
let person = null;
let items = [];
let cursor = null;
let session = 0;
let loaded = false;
let searchTimer = null;
let current = null;

function renderFilters() {
  $("mediaTypes").innerHTML = TYPES.map(([key, label]) =>
    `<button type="button" class="${key === type ? "active" : ""}" data-media-type="${key}">${label}</button>`).join("");
  $("mediaPerson").hidden = !person;
  if (person) {
    $("mediaPerson").innerHTML = `
      <img src="${esc(person.photo || DEFAULT_PFP)}" alt=""><span>${esc(person.name)}</span>
      <button class="algo-link" type="button" data-clear-person>Ver todos</button>`;
  }
}

function tileHTML(item, index) {
  const preview = item.video && !item.poster
    ? `<video src="${esc(item.url)}#t=0.1" muted playsinline preload="metadata"></video>`
    : `<img src="${esc(item.poster || item.url)}" alt="" loading="lazy">`;
  const flag = item.archived ? "arquivado" : item.hidden ? "oculto" : item.video ? "vídeo" : "";

  return `<button type="button" class="media-tile ${type}" data-index="${index}">${preview}${flag ? `<span class="status-pill">${flag}</span>` : ""}</button>`;
}

function commentHTML(item, index) {
  return `
    <button type="button" class="item media-comment" data-index="${index}">
      <img class="media-face" src="${DEFAULT_PFP}" alt="" data-face="${esc(item.uid)}">
      <span class="media-comment-text">
        <strong data-name="${esc(item.uid)}">…</strong>
        <span>${esc(item.text || (item.sticker ? "Figurinha" : item.url ? "Foto" : "Sem texto"))}</span>
        <small>${esc(fmtAgo(item.at))}</small>
      </span>
      ${item.url ? `<img class="media-comment-image" src="${esc(item.url)}" alt="" loading="lazy">` : ""}
    </button>`;
}

function fillPeople(root) {
  root.querySelectorAll("[data-name]").forEach(element => getPerson(element.dataset.name).then(found => {
    element.textContent = found.name;
  }));
  root.querySelectorAll("[data-face]").forEach(element => getPerson(element.dataset.face).then(found => {
    element.src = found.photo;
  }));
}

function render() {
  const list = $("mediaList");

  list.classList.toggle("media-grid", type !== "comments" && items.length > 0);
  list.innerHTML = items.map(type === "comments" ? commentHTML : tileHTML).join("") || emptyState("Nada por aqui");
  $("mediaMore").hidden = !cursor;
  fillPeople(list);
}

async function load(reset = false) {
  const token = ++session;

  if (reset) {
    items = [];
    cursor = null;
    $("mediaMore").hidden = true;
    $("mediaList").classList.remove("media-grid");
    skeleton($("mediaList"), 4);
  }

  $("mediaMore").disabled = true;

  try {
    const result = await api.mediaBank({ action: "list", type, uid: person?.uid || "", cursor: cursor || "" });
    if (token !== session) return;

    items.push(...result.items);
    cursor = result.cursor;
    render();
  } catch (error) {
    if (token !== session) return;
    if (reset) $("mediaList").innerHTML = errorState(error);
    else toast(error.message);
  } finally {
    if (token === session) $("mediaMore").disabled = false;
  }
}

const isPost = item => /^(posts\/[^/]+|users\/[^/]+\/wall\/[^/]+)$/.test(item.path || "");

function openDetail(item) {
  current = item;

  const media = item.video
    ? `<video class="media-full" src="${esc(item.url)}" controls playsinline></video>`
    : item.url ? `<img class="media-full" src="${esc(item.url)}" alt="">` : "";
  const actions = [`<button class="btn ghost" type="button" data-media-action="author">Autor</button>`];

  if (item.url) actions.push(`<a class="btn ghost" href="${esc(item.url)}" target="_blank" rel="noopener noreferrer">Abrir arquivo</a>`);
  if (isPost(item)) {
    if (!item.archived) actions.push(`<button class="btn ${item.hidden ? "" : "warn"}" type="button" data-media-action="${item.hidden ? "show" : "hide"}">${item.hidden ? "Reexibir" : "Ocultar post"}</button>`);
    actions.push(`<button class="btn danger" type="button" data-media-action="delete">Apagar post</button>`);
  } else if (type === "events") {
    actions.push(`<button class="btn danger" type="button" data-media-action="delete">Apagar evento</button>`);
  } else {
    actions.push(`<button class="btn danger" type="button" data-media-action="remove">${type === "comments" ? "Apagar comentário" : "Remover imagem"}</button>`);
  }

  $("mediaSheetBody").innerHTML = `
    ${media}
    <div class="media-author"><img class="media-face" src="${DEFAULT_PFP}" alt="" data-face="${esc(item.uid)}"><div><strong data-name="${esc(item.uid)}">…</strong><small>${item.at ? esc(fmtDate(item.at)) : ""}</small></div></div>
    ${item.text ? `<p class="media-text">${esc(item.text)}</p>` : ""}
    <div class="actions wrap">${actions.join("")}</div>`;

  const sticker = createSticker(item.sticker, "media-sticker");
  if (sticker) $("mediaSheetBody").prepend(sticker);

  fillPeople($("mediaSheetBody"));
  $("mediaSheet").classList.add("open");
}

function closeDetail() {
  $("mediaSheet").classList.remove("open");
  $("mediaSheetBody").querySelector("video")?.pause();
  current = null;
}

const QUESTIONS = {
  hide: ["Ocultar este post?", "Some do feed e do perfil, mas pode ser reexibido.", "Ocultar"],
  delete: ["Apagar este conteúdo?", "Apaga também comentários, curtidas e os arquivos guardados. Não pode ser desfeito.", "Apagar"],
  comments: ["Apagar este comentário?", "Não pode ser desfeito.", "Apagar"],
  avatars: ["Remover esta foto de perfil?", "A pessoa volta para a foto padrão.", "Remover"],
  banners: ["Remover este banner?", "O perfil fica sem banner.", "Remover"]
};

async function moderate(action, button) {
  const item = current;
  let reason = "";

  if (action === "author") {
    closeDetail();
    openUserSheet(item.uid);
    return;
  }

  if (action !== "show") {
    const [title, text, confirmLabel] = QUESTIONS[action === "remove" ? type : action];
    const answer = await confirmAction({ title, text, confirmLabel, withReason: true });
    if (!answer.ok) return;
    reason = answer.reason;
  }

  button.disabled = true;

  try {
    if (action === "remove") await api.mediaBank({ action, type, uid: item.uid, path: item.path || "", reason });
    else await api.moderateContent({ path: item.path, action, reason });

    if (["remove", "delete"].includes(action)) items = items.filter(entry => entry !== item && (!item.path || entry.path !== item.path));
    else items.forEach(entry => { if (entry.path === item.path) entry.hidden = action === "hide"; });

    closeDetail();
    render();
    toast("Feito.");
  } catch (error) {
    toast(error.message);
    button.disabled = false;
  }
}

function choosePerson(next) {
  person = next;
  $("mediaSearch").value = "";
  $("mediaPeople").innerHTML = "";
  renderFilters();
  load(true);
}

$("mediaTypes").addEventListener("click", event => {
  const next = event.target.closest("[data-media-type]")?.dataset.mediaType;
  if (!next || next === type) return;
  type = next;
  renderFilters();
  load(true);
});

$("mediaSearch").addEventListener("input", event => {
  clearTimeout(searchTimer);
  const text = event.target.value;

  searchTimer = setTimeout(async () => {
    const found = await findPeople(text).catch(() => []);
    if ($("mediaSearch").value !== text) return;

    $("mediaPeople").replaceChildren(...found.map(entry => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "algo-person";
      button.innerHTML = `<img src="${esc(entry.photo || DEFAULT_PFP)}" alt=""><span><strong>${esc(entry.name)}</strong><small>${esc(entry.username)}</small></span>`;
      button.addEventListener("click", () => choosePerson(entry));
      return button;
    }));
  }, SEARCH_DELAY_MS);
});

$("mediaPerson").addEventListener("click", event => {
  if (event.target.closest("[data-clear-person]")) choosePerson(null);
});

$("mediaList").addEventListener("click", event => {
  const item = items[event.target.closest("[data-index]")?.dataset.index];
  if (item) openDetail(item);
});

$("mediaMore").addEventListener("click", () => load());
$("mediaSheet").querySelector(".sheet-overlay").addEventListener("click", closeDetail);
$("mediaSheetBody").addEventListener("click", event => {
  const button = event.target.closest("[data-media-action]");
  if (button && current) moderate(button.dataset.mediaAction, button);
});

export function loadMedia(force = false) {
  if (loaded && !force) return;
  loaded = true;
  renderFilters();
  load(true);
}
