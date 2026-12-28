import { callCards } from "/src/http/cards.js";
import { revive } from "./profileApi.js";
import { db } from "./firebase.js";
import { doc, collection, onSnapshot } from "./firestore.js";
import { state, unsubscribers, stopListeners } from "./state.js";
import {
  renderUsername, renderName, renderVerified, renderPronouns, renderPfp, renderPfpShape, renderBanner, renderBio,
} from "./profileHeader.js";
import { updateStat } from "./profileStats.js";
import { renderLinks } from "./links.js";
import { renderAboutMenu } from "./aboutRender.js";
import { scheduleProfileCacheSave } from "./profileCache.js";
import { renderMusic } from "./profileMusic.js";
import { applyProfileTheme } from "/src/shared/profileThemes.js";
import { renderAboutPreview } from "./aboutPreview.js";

const delivered = new Set();

function watchDocument(ref, onData) {
  const stop = onSnapshot(ref, snapshot => {
    if (!snapshot.exists() && snapshot.metadata.fromCache) return;

    delivered.add(onData);

    try {
      onData(snapshot.exists() ? snapshot.data() : {});
      scheduleProfileCacheSave();
    } catch (error) {
      console.error(`[perfil] ${ref.id}`, error);
    }
  }, error => console.error(`[perfil] ${ref.id}`, error));

  unsubscribers.push(stop);
}

function infoDoc(uid, name) {
  return doc(db, "users", uid, "user-infos", name);
}

function handleUser(user) {
  state.profileData.user = user;
  state.profileUsername = user.username || "";
  renderUsername(user);
  renderName(user);
  renderVerified(user);
  renderPfpShape(user);
  renderAboutMenu();
  renderAboutPreview();
}

function handleMedia(media) {
  state.profileData.media = media;
  applyProfileTheme(media.profileTheme);
  renderPfp(media);
  renderBanner(media);
  renderMusic(media);
}

function handleAbout(about) {
  state.profileData.about = about;
  renderPronouns(about);
  renderAboutMenu();
  renderAboutPreview();
}

function handleLikes(likes) {
  state.profileData.likes = likes;
  renderAboutMenu();
}

function handleMoreInfos(moreInfos) {
  state.profileData.moreInfos = moreInfos;
  renderBio(moreInfos);
}

function handleLinks(links) {
  state.profileData.links = links;
  renderLinks(links);
}

function watchFriendsCount(uid) {
  const stop = onSnapshot(collection(db, "users", uid, "friends"), snapshot => {
    if (!snapshot.size && snapshot.metadata.fromCache) return;
    updateStat("friends", snapshot.size);
  }, error => console.error("[perfil] amigos", error));
  unsubscribers.push(stop);
}

export function applyServerProfile(profile) {
  if (!profile) return;

  const { user, media, moreInfos } = state.profileData;

  if (!delivered.has(handleUser)) {
    const { username, name, surname, verified, squarePfp } = profile;
    handleUser({ ...user, username, name, surname, verified, squarePfp });
  }

  if (!delivered.has(handleMedia)) {
    handleMedia({ ...media, userphoto: profile.photo, headerphoto: profile.banner, profileTheme: profile.profileTheme });
  }

  if (!delivered.has(handleMoreInfos)) handleMoreInfos({ ...moreInfos, bio: profile.bio });
}

const REFRESH_MS = 45 * 1000;
const HANDLERS = { "user-media": handleMedia, about: handleAbout, likes: handleLikes, "more-infos": handleMoreInfos, links: handleLinks };

let shown = new Map();
let watchedUid = null;

function deliver(name, onData, data) {
  const text = JSON.stringify(data);
  if (shown.get(name) === text) return;

  shown.set(name, text);
  delivered.add(onData);

  try {
    onData(revive(data));
    scheduleProfileCacheSave();
  } catch (error) {
    console.error(`[perfil] ${name}`, error);
  }
}

export async function refreshProfile() {
  const uid = watchedUid;
  if (!uid) return;

  const result = await callCards("profile", { uid });
  if (watchedUid !== uid || !result.found) return;

  deliver("user", handleUser, result.user);
  Object.entries(HANDLERS).forEach(([name, onData]) => deliver(name, onData, result.infos[name] || {}));
  updateStat("friends", result.friends);
}

function watchDirect(uid) {
  watchDocument(doc(db, "users", uid), handleUser);
  Object.entries(HANDLERS).forEach(([name, onData]) => watchDocument(infoDoc(uid, name), onData));
  watchFriendsCount(uid);
}

export function watchProfile(uid) {
  stopListeners();
  delivered.clear();
  shown = new Map();
  watchedUid = uid;

  const update = () => {
    if (!document.hidden) refreshProfile().catch(error => console.warn("[perfil] atualização adiada:", error.message));
  };
  const timer = setInterval(update, REFRESH_MS);
  let stopped = false;

  document.addEventListener("visibilitychange", update);
  unsubscribers.push(() => {
    stopped = true;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", update);
  });

  refreshProfile().catch(error => {
    console.warn("[perfil] leitura direta:", error.message);
    if (!stopped && watchedUid === uid) watchDirect(uid);
  });
}
