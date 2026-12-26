import { t } from "/src/i18n/i18n.js";
import { auth } from "/src/config/config.js";
import { loadStyle } from "/src/shared/loadStyle.js";
import { ensureChat, sendToChat } from "/src/shared/directMessages.js";
import { loadRecipients, searchRecipients } from "./recipients.js";

loadStyle("/src/styles/shared/post-share.css");

const MAX_SELECTED = 20;
const MAX_FACES = 4;
const SEARCH_DELAY_MS = 300;
const CLOSE_MS = 320;
const DONE_MS = 900;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

let sheet = null;
let postId = null;
let people = [];
let session = 0;
let searchTimer = null;
const selected = new Map();

const find = selector => sheet.querySelector(selector);

function build() {
  const area = document.createElement("div");

  area.className = "share-area";
  area.inert = true;
  area.innerHTML = `
    <div class="share-overlay"></div>
    <div class="share-sheet" role="dialog" aria-modal="true">
      <div class="share-title"></div>
      <input class="share-search" type="search" autocomplete="off" spellcheck="false" maxlength="40">
      <div class="share-grid"></div>
      <textarea class="share-message" rows="1" maxlength="500"></textarea>
      <div class="share-bottom">
        <div class="share-faces" aria-hidden="true"></div>
        <button class="share-send" type="button" disabled></button>
      </div>
    </div>`;

  sheet = area;
  find(".share-title").textContent = t("share.title");
  find(".share-search").placeholder = t("share.search");
  find(".share-message").placeholder = t("share.message");
  find(".share-sheet").setAttribute("aria-label", t("share.title"));
  find(".share-overlay").addEventListener("click", close);
  find(".share-search").addEventListener("input", onSearch);
  find(".share-grid").addEventListener("click", onPick);
  find(".share-send").addEventListener("click", send);
  document.addEventListener("keydown", event => {
    if (event.key === "Escape" && sheet.classList.contains("active")) close();
  });

  document.body.append(area);
}

function notice(text) {
  const element = document.createElement("div");
  element.className = "share-notice";
  element.textContent = text;
  find(".share-grid").replaceChildren(element);
}

function personButton(person) {
  const button = document.createElement("button");
  const face = document.createElement("span");
  const photo = new Image();
  const name = document.createElement("span");

  button.type = "button";
  button.className = "share-person";
  button.dataset.uid = person.uid;
  button.setAttribute("aria-pressed", String(selected.has(person.uid)));
  face.className = "share-photo";
  photo.alt = "";
  photo.src = person.photo;
  face.append(photo);
  face.insertAdjacentHTML("beforeend", `<i>${CHECK}</i>`);
  name.className = "share-name";
  name.textContent = person.name || person.username;
  button.append(face, name);

  return button;
}

function renderPeople(list, emptyText) {
  if (list.length) find(".share-grid").replaceChildren(...list.map(personButton));
  else notice(emptyText);
}

function renderSelection() {
  const chosen = [...selected.values()];
  const faces = chosen.slice(-MAX_FACES).map(person => {
    const photo = new Image();
    photo.alt = "";
    photo.src = person.photo;
    return photo;
  });

  if (chosen.length > MAX_FACES) {
    const more = document.createElement("span");
    more.textContent = `+${chosen.length - MAX_FACES}`;
    faces.push(more);
  }

  find(".share-faces").replaceChildren(...faces);
  find(".share-send").disabled = !chosen.length;
  find(".share-send").textContent = t("share.send");
}

function onPick(event) {
  const button = event.target.closest(".share-person");
  if (!button) return;

  const { uid } = button.dataset;
  if (selected.has(uid)) selected.delete(uid);
  else if (selected.size < MAX_SELECTED) selected.set(uid, button.person || people.find(person => person.uid === uid));

  button.setAttribute("aria-pressed", String(selected.has(uid)));
  renderSelection();
}

const matches = (person, term) => `${person.name} ${person.username}`.toLowerCase().includes(term);

function onSearch() {
  clearTimeout(searchTimer);

  const term = find(".share-search").value.trim().toLowerCase();
  const current = ++session;
  const local = term ? people.filter(person => matches(person, term)) : people;

  renderPeople(local, term ? t("share.searching") : t("share.empty"));
  if (!term) return;

  searchTimer = setTimeout(async () => {
    const found = await searchRecipients(term).catch(() => []);
    if (current !== session) return;

    const known = new Set(people.map(person => person.uid));
    people = [...people, ...found.filter(person => !known.has(person.uid))];
    renderPeople(people.filter(person => matches(person, term)), t("share.notFound"));
  }, SEARCH_DELAY_MS);
}

async function send() {
  const button = find(".share-send");
  const text = find(".share-message").value.trim();
  const targets = [...selected.keys()];
  const sharedId = postId;

  button.disabled = true;
  button.textContent = t("share.sending");

  const results = await Promise.allSettled(targets.map(async uid => {
    const chatId = await ensureChat(uid);
    await sendToChat(chatId, { type: "post", postId: sharedId }, t("dm.sentPost"));
    if (text) await sendToChat(chatId, { content: text }, text);
  }));

  results.forEach((result, index) => {
    if (result.status === "fulfilled") selected.delete(targets[index]);
    else console.error("[enviar post]", result.reason);
  });

  if (selected.size) {
    renderSelection();
    button.textContent = t("share.retry");
    return;
  }

  button.textContent = t("share.sent");
  setTimeout(close, DONE_MS);
}

function close() {
  session++;
  sheet.classList.remove("active");
  sheet.inert = true;
  setTimeout(() => {
    if (!sheet.classList.contains("active")) sheet.style.visibility = "hidden";
  }, CLOSE_MS);
}

export async function openSharePost(id) {
  if (!auth.currentUser || !id) return;
  if (!sheet) build();

  const current = ++session;

  postId = id;
  selected.clear();
  find(".share-search").value = "";
  find(".share-message").value = "";
  renderSelection();

  document.body.append(sheet);
  sheet.style.visibility = "visible";
  sheet.inert = false;
  void sheet.offsetWidth;
  sheet.classList.add("active");

  if (people.length) renderPeople(people);
  else find(".share-grid").innerHTML = `<div class="share-notice"><img src="/public/img/loading.gif" alt="" width="24"></div>`;

  try {
    const loaded = await loadRecipients();
    if (current !== session) return;
    people = loaded;
    renderPeople(people, t("share.empty"));
  } catch (error) {
    console.error("[enviar post]", error);
    if (current === session) notice(t("share.error"));
  }
}

document.addEventListener("click", event => {
  const button = event.target.closest(".share-btn");
  const id = button?.closest(".post-card-new")?.dataset.postId;
  if (id) openSharePost(id);
});
