import { t } from "/src/i18n/i18n.js";
import { loadArchivedPosts, onPostVisibility } from "/src/shared/archivedPosts.js";
import { createPostPreview } from "./postPreview.js";
import { openProfileTimeline } from "./timeline.js";

const panel = document.querySelector("[data-archived-panel]");
const grid = panel?.querySelector("[data-archived-grid]");

let posts = [];
let session = 0;

function message(title, text) {
  const element = document.createElement("div");
  const heading = document.createElement("h3");
  const paragraph = document.createElement("p");

  element.className = "empty-state";
  heading.textContent = title;
  paragraph.textContent = text;
  element.append(heading, paragraph);

  return element;
}

function gridItem(post) {
  const item = createPostPreview(post.data);

  item.dataset.postId = post.id;
  item.addEventListener("click", () => {
    openProfileTimeline([...posts], posts.findIndex(entry => entry.id === post.id), "", t("archived.title"));
  });

  return item;
}

function render() {
  if (posts.length) grid.replaceChildren(...posts.map(gridItem));
  else grid.replaceChildren(message(t("archived.emptyTitle"), t("archived.emptyText")));
}

async function load() {
  const current = ++session;

  grid.innerHTML = `<div class="loading-gif-area"><img class="loading-gif" src="/public/img/loading.gif" alt=""></div>`;

  try {
    const loaded = await loadArchivedPosts();
    if (current !== session) return;
    posts = loaded;
    render();
  } catch (error) {
    if (current !== session) return;
    console.error("[arquivados]", error);
    grid.replaceChildren(message(t("archived.errorTitle"), t("archived.errorText")));
  }
}

function open(event) {
  event.preventDefault();

  document
    .querySelectorAll(".side-menu.active:not([data-archived-panel])")
    .forEach(menu => menu.classList.add("behind"));

  panel.classList.add("active");
  load();
}

function close() {
  session++;
  panel.classList.remove("active");

  document
    .querySelectorAll(".side-menu.active.behind")
    .forEach(menu => menu.classList.remove("behind"));
}

if (panel && grid) {
  document.querySelectorAll("[data-archived-trigger]").forEach(trigger => trigger.addEventListener("click", open));
  panel.querySelector("[data-archived-close]").addEventListener("click", close);

  onPostVisibility(({ postId }) => {
    if (!posts.some(post => post.id === postId)) return;
    posts = posts.filter(post => post.id !== postId);
    render();
  });
}
