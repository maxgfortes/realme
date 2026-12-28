import { t } from "/src/i18n/i18n.js";
import { db } from "/src/config/config.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getUserSummary } from "/src/shared/userSummary.js";
import { createPostThumb } from "/src/shared/postThumb.js";

const VALID_ID = /^[\w-]{1,128}$/;
const DOUBLE_TAP_MS = 320;
const DRAG_PX = 8;
const cache = new Map();

function loadPost(postId) {
  if (!cache.has(postId)) {
    cache.set(postId, getDoc(doc(db, "posts", postId))
      .then(async snapshot => {
        const data = snapshot.data();
        if (!data || data.visible === false) return null;
        return { data, author: await getUserSummary(data.creatorid) };
      })
      .catch(() => null));
  }

  return cache.get(postId);
}

function openOnTap(card, postId) {
  let start = null;
  let timer = null;

  card.addEventListener("pointerdown", event => {
    start = { x: event.clientX, y: event.clientY };
  });

  card.addEventListener("click", event => {
    event.preventDefault();
    if (start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > DRAG_PX) return;

    if (timer) {
      clearTimeout(timer);
      timer = null;
      return;
    }

    timer = setTimeout(() => {
      location.href = `/feed.html?post=${encodeURIComponent(postId)}`;
    }, DOUBLE_TAP_MS);
  });
}

function fill(card, post) {
  card.classList.remove("loading");

  if (!post) {
    card.classList.add("unavailable");
    card.textContent = t("dm.postUnavailable");
    return;
  }

  const { data, author } = post;
  const footer = document.createElement("div");
  const photo = new Image();
  const names = document.createElement("div");
  const name = document.createElement("strong");
  const username = document.createElement("span");

  footer.className = "dm-post-footer";
  photo.alt = "";
  photo.src = author.photo;
  name.textContent = author.name;
  username.textContent = author.username;
  names.append(name, username);
  footer.append(photo, names);

  const thumb = createPostThumb(data);
  card.append(thumb);

  if (!thumb.classList.contains("text") && data.content) {
    const caption = document.createElement("p");
    caption.textContent = data.content;
    card.append(caption);
  }

  card.append(footer);
}

export function createPostMessage(postId) {
  const card = document.createElement("div");
  card.className = "dm-post loading";

  if (!VALID_ID.test(postId || "")) {
    fill(card, null);
    return card;
  }

  loadPost(postId).then(post => {
    fill(card, post);
    if (post) openOnTap(card, postId);
  });

  return card;
}
