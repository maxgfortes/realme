import { t } from "/src/i18n/i18n.js";
import { collection, query, orderBy, startAt, endAt, getDocs, doc, getDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { limit, where } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { db } from "../../../config/config.js";
import { createPostThumb } from "/src/shared/postThumb.js";

const SEARCH_LIMIT = 15;
const PREVIEW_POSTS = 3;
const PREVIEW_FETCH = 6;
const recentPosts = new Map();

const searchInput = document.getElementById("searchInput");
const searchResults = document.getElementById("searchResults");
const cancelSearchArea = document.getElementById("cancelSearchArea");
const cancelSearchBtn = document.getElementById("cancelSearchBtn");

const usersRef = collection(db, "users");
const RECENT_SEARCHES_KEY = "realme_recent_searches";
const MAX_RECENT_SEARCHES = 20;
const DEFAULT_PHOTO = "../public/img/default.jpg";

let searchTimer = null;
let searchToken = 0;

searchInput.addEventListener("focus", () => {
  searchResults.classList.add("visible");
  cancelSearchArea.classList.add("active");

  if (!searchInput.value.trim()) {
    renderRecentSearches();
  }
});

cancelSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  searchResults.innerHTML = "";
  searchResults.classList.remove("visible");
  cancelSearchArea.classList.remove("active");
  searchInput.blur();
});

searchInput.addEventListener("input", () => {
  clearTimeout(searchTimer);
  searchToken++;

  const term = searchInput.value.trim().toLowerCase();

  if (!term) {
    renderRecentSearches();
    return;
  }

  searchTimer = setTimeout(() => searchUsers(term), 300);
});

async function searchUsers(term) {
  const token = ++searchToken;

  searchResults.innerHTML = `
    <div class="search-loading">
      <img src="/public/img/loading.gif" alt="Buscando...">
      <span>Buscando...</span>
    </div>
  `;

  try {
    const queries = [
      searchField("username", term),
      searchField("name", term),
      searchField("surname", term)
    ];

    const snapshots = await Promise.all(queries.map(q => getDocs(q)));
    const users = new Map();

    if (token !== searchToken) return;

    snapshots.forEach(snapshot => {
      snapshot.forEach(docSnap => {
        if (users.has(docSnap.id)) return;

        const data = docSnap.data();

        users.set(docSnap.id, {
          id: docSnap.id,
          username: data.username || "",
          name: data.name || "",
          surname: data.surname || ""
        });
      });
    });

    const results = Array.from(users.values()).filter(user => {
      const username = user.username.toLowerCase();
      const name = user.name.toLowerCase();
      const surname = user.surname.toLowerCase();
      const fullName = `${name} ${surname}`.trim();

      return (
        username.includes(term) ||
        name.includes(term) ||
        surname.includes(term) ||
        fullName.includes(term)
      );
    });

    renderResults(results);
  } catch (error) {
    console.error("[explore-search]", error);

    searchResults.innerHTML = `
      <div class="no-results">${t("search.usersError")}</div>
    `;
  }
}

function searchField(field, term) {
  return query(
    usersRef,
    orderBy(field),
    startAt(term),
    endAt(term + "\uf8ff"),
    limit(SEARCH_LIMIT)
  );
}

async function renderResults(users) {
  searchResults.innerHTML = "";

  if (!users.length) {
    searchResults.innerHTML = `
      <div class="no-results">${t("search.noUsers")}</div>
    `;
    return;
  }

  users.forEach(async user => {
    const li = document.createElement("div");
    li.className = "search-result-item";

    const fullName =
      `${user.name} ${user.surname}`.trim() ||
      user.username ||
      t("common.user");

    li.innerHTML = `
      <img src="${DEFAULT_PHOTO}" alt="${escapeHtml(fullName)}" class="search-user-photo"   onerror="this.onerror=null; this.src='${DEFAULT_PHOTO}';">

      <div class="search-user-info">
        <span class="search-user-name">${escapeHtml(fullName)}</span>
        <span class="search-user-username">${escapeHtml(user.username)}</span>
      </div>
    `;

    searchResults.appendChild(li);
    previewObserver.observe(li);
    li.dataset.uid = user.id;

    const img = li.querySelector(".search-user-photo");
    const photo = await getUserPhoto(user.id);

    if (photo) img.src = photo;

    li.addEventListener("click", async () => {
      const photo = await getUserPhoto(user.id);

      saveRecentSearch({
        ...user,
        photo
      });

      window.location.href =
        `profile.html?username=${encodeURIComponent(user.username)}`;
    });
  });
}

function fetchRecentPosts(uid) {
  if (!recentPosts.has(uid)) {
    recentPosts.set(uid, getDocs(query(
      collection(db, "posts"),
      where("creatorid", "==", uid),
      orderBy("create", "desc"),
      limit(PREVIEW_FETCH)
    )).then(snapshot => snapshot.docs
      .map(item => item.data())
      .filter(post => post.visible !== false && (!post.wallTo || post.wallTo === uid))
      .slice(0, PREVIEW_POSTS)
    ).catch(error => {
      console.warn("[explore-search] prévia", error);
      recentPosts.delete(uid);
      return [];
    }));
  }

  return recentPosts.get(uid);
}

const previewObserver = new IntersectionObserver(entries => {
  entries.filter(entry => entry.isIntersecting).forEach(async ({ target }) => {
    previewObserver.unobserve(target);

    const posts = await fetchRecentPosts(target.dataset.uid);
    if (!posts.length || !target.isConnected || target.querySelector(".search-posts")) return;

    const area = document.createElement("div");
    area.className = "search-posts";
    area.append(...posts.map(createPostThumb));
    target.append(area);
  });
}, { root: searchResults });

function getRecentSearches() {
  try {
    const saved = localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!saved) return [];

    const data = JSON.parse(saved);
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function saveRecentSearch(user) {
  let recent = getRecentSearches();

  recent = recent.filter(item => item.id !== user.id);

  recent.unshift({
    id: user.id,
    username: user.username,
    name: user.name,
    surname: user.surname,
    photo: user.photo || DEFAULT_PHOTO
  });

  recent = recent.slice(0, MAX_RECENT_SEARCHES);

  localStorage.setItem(
    RECENT_SEARCHES_KEY,
    JSON.stringify(recent)
  );
}

async function renderRecentSearches() {
  const recent = getRecentSearches();

  searchResults.innerHTML = "";

  if (!recent.length) return;

  const title = document.createElement("div");
  title.className = "searchTitle";
  title.textContent = "Recentes";
  searchResults.appendChild(title);

  recent.forEach(user => {
    const li = document.createElement("div");
    li.className = "search-result-item";

    const fullName =
      `${user.name} ${user.surname}`.trim() ||
      user.username ||
      t("common.user");

    li.innerHTML = `
      <img src="${escapeHtml(user.photo || DEFAULT_PHOTO)}" alt="${escapeHtml(fullName)}" class="search-user-photo"   onerror="this.onerror=null; this.src='${DEFAULT_PHOTO}';">

      <div class="search-user-info">
        <span class="search-user-name">${escapeHtml(fullName)}</span>
        <span class="search-user-username">${escapeHtml(user.username)}</span>
      </div>
    `;

    searchResults.appendChild(li);
    previewObserver.observe(li);
    li.dataset.uid = user.id;

    li.addEventListener("click", () => {
      saveRecentSearch(user);

      window.location.href =
        `profile.html?username=${encodeURIComponent(user.username)}`;
    });
  });
}

async function getUserPhoto(uid) {
  try {
    const photoRef = doc(
      db,
      "users",
      uid,
      "user-infos",
      "user-media"
    );

    const snapshot = await getDoc(photoRef);

    if (!snapshot.exists()) {
      return DEFAULT_PHOTO;
    }

    return snapshot.data().userphoto || DEFAULT_PHOTO;
  } catch {
    return DEFAULT_PHOTO;
  }
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}