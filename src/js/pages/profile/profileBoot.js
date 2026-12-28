import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { auth } from "./firebase.js";
import { state, createEmptyProfileData } from "./state.js";
import { LOGIN_PAGE } from "./constants.js";
import { getCurrentUsername } from "./userData.js";
import { resolveProfileUid, hasProfileInUrl, getCachedProfileUid } from "./profileResolver.js";
import { loadProfileCache, clearProfileCache, saveOwnUid } from "./profileCache.js";
import { renderProfile } from "./profileRender.js";
import { renderAuthMenu } from "./auth.js";
import { setupProfileButtons } from "./profileButtons.js";
import { setupAboutPermissions } from "./aboutMenu.js";
import { watchProfile, applyServerProfile } from "./profileListeners.js";
import { watchFriendship } from "./friendship.js";
import { loadPostStats, updateStat } from "./profileStats.js";
import { loadPostsGrid, seedPostsGrid, refreshFirstPage } from "./postsGrid.js";
import { loadWall, renderCachedWall } from "./wall.js";
import { fetchProfileContent, readContentCache, writeContentCache } from "./profileApi.js";
import { openPublicProfile } from "./publicProfile.js";
import { showProfileNotFound } from "./profileNotFound.js";
import { stopMusic } from "./profileMusic.js";
import { initProfileEvents } from "./profileEvents.js";
import { applyProfileTheme } from "/src/shared/profileThemes.js";
import { watchNowPlaying, setSpotifyViewer } from "./spotify.js";
import { withLimit, TIMED_OUT } from "/src/shared/withLimit.js";

const RESOLVE_LIMIT_MS = 6000;

let authSession = 0;

function safely(label, run) {
  try {
    const result = run();
    result?.catch?.(error => console.error(`[perfil] ${label}`, error));
    return result;
  } catch (error) {
    console.error(`[perfil] ${label}`, error);
    return undefined;
  }
}

function renderCachedProfile() {
  const uid = getCachedProfileUid();
  const cached = uid ? loadProfileCache(uid) : null;
  if (!cached) return;

  try {
    state.profileUserId = uid;
    state.profileData = { ...createEmptyProfileData(), ...cached };
    state.profileUsername = state.profileData.user.username || "";
    renderProfile(state.profileData);
  } catch (error) {
    console.error("[perfil] cache descartado", error);
    clearProfileCache(uid);
    state.profileUserId = null;
    state.profileUsername = "";
    state.profileData = createEmptyProfileData();
  }
}

async function resolveUid() {
  const uid = await withLimit(resolveProfileUid(), RESOLVE_LIMIT_MS).catch(() => TIMED_OUT);
  if (uid !== TIMED_OUT) return uid;

  const username = new URLSearchParams(location.search).get("username") || new URLSearchParams(location.search).get("u");
  if (!username) return state.currentUserId;

  const content = await fetchProfileContent({ username });
  return content.profile?.uid || null;
}

async function openProfile(uid) {
  if (state.profileUserId !== uid) {
    state.profileData = createEmptyProfileData();
    applyProfileTheme(null);
    stopMusic();
  }

  state.profileUserId = uid;
  state.isOwnProfile = uid === state.currentUserId;

  safely("botões", setupProfileButtons);
  safely("permissões", setupAboutPermissions);

  safely("dados", () => watchProfile(uid));
  safely("música", () => watchNowPlaying(uid));
  safely("amizade", () => watchFriendship(uid));

  const cached = readContentCache(uid);
  const content = fetchProfileContent({ uid }).then(result => {
    writeContentCache(uid, result);
    return result;
  });

  content
    .then(result => {
      if (state.profileUserId === uid) applyServerProfile(result?.profile);
    })
    .catch(error => console.warn("Perfil pelo servidor indisponível:", error));

  safely("mural", () => loadWall(uid, content.then(result => result.wall)));
  if (cached?.wall) safely("mural salvo", () => renderCachedWall(uid, cached.wall));

  safely("posts", () => {
    loadPostsGrid(uid);
    seedPostsGrid(uid, cached?.posts ? Promise.resolve(cached) : content);
  });
  if (cached?.posts) content.then(result => refreshFirstPage(uid, result)).catch(() => {});

  initProfileEvents({ profileUid: uid, isOwner: state.isOwnProfile })
    .catch(err => console.error("Erro ao carregar eventos:", err));

  if (state.isOwnProfile) {
    await loadPostStats(uid);
    return;
  }

  const applyStats = result => {
    if (state.profileUserId !== uid || !result?.profile?.stats) return;
    updateStat("posts", result.profile.stats.posts);
    updateStat("photos", result.profile.stats.photos);
  };

  if (cached?.profile) applyStats(cached);
  await content.then(applyStats).catch(() => loadPostStats(uid));
}

async function handleAuthChange(user) {
  const session = ++authSession;

  state.currentUserId = user ? user.uid : null;
  state.currentUsername = "";

  if (user) {
    saveOwnUid(user.uid);
    getCurrentUsername(user.uid)
      .then(username => {
        if (session === authSession) state.currentUsername = username;
      })
      .catch(error => console.warn("[perfil] nome de usuário indisponível", error));
  }

  safely("spotify", () => setSpotifyViewer(state.currentUserId));
  safely("menu", renderAuthMenu);

  if (!user && hasProfileInUrl()) {
    await openPublicProfile();
    return;
  }

  document.body.classList.remove("public-profile");

  const uid = await resolveUid();
  if (session !== authSession) return;

  if (uid) await openProfile(uid);
  else if (hasProfileInUrl()) showProfileNotFound();
  else location.replace(LOGIN_PAGE);
}

export function startProfile() {
  renderCachedProfile();
  onAuthStateChanged(auth, user => {
    handleAuthChange(user).catch(error => {
      if (error?.code === "not-found") showProfileNotFound();
      else console.error("[perfil] falha ao abrir", error);
    });
  });
}