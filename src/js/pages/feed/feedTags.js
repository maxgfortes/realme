import { t } from "/src/i18n/i18n.js";
import { loadStyle } from "/src/shared/loadStyle.js";
import { getFeedTag, onFeedTag, setFeedTag } from "./feedTag.js";
import { refreshFeed } from "./render/postsRender.js";

loadStyle("/src/styles/pages/feed/feed-tag.css");

const feed = document.getElementById("feed");
let bar = null;

function renderBar(tag) {
  bar?.remove();
  bar = null;
  if (!tag) return;

  const name = document.createElement("strong");
  const button = document.createElement("button");

  bar = document.createElement("div");
  bar.className = "feed-tag";
  name.textContent = `#${tag}`;
  button.type = "button";
  button.textContent = t("feedMenu.clearTag");
  button.addEventListener("click", () => setFeedTag(""));
  bar.append(name, button);
  feed.before(bar);
}

document.addEventListener("click", event => {
  const link = event.target.closest(".hashtag");
  if (!link || event.metaKey || event.ctrlKey) return;

  event.preventDefault();
  document.getElementById("commentsOverlay")?.click();
  setFeedTag(link.dataset.hashtag);
  document.getElementById("scroll_page")?.scrollTo({ top: 0 });
}, true);

onFeedTag(tag => {
  renderBar(tag);
  feed.innerHTML = `<div class="loading-gif-area"><img class="loading-gif" src="/public/img/loading.gif" alt=""></div>`;
  refreshFeed();
});

renderBar(getFeedTag());
