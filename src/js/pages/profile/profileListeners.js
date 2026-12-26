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

export function watchProfile(uid) {
  stopListeners();
  delivered.clear();

  watchDocument(doc(db, "users", uid), handleUser);
  watchDocument(infoDoc(uid, "user-media"), handleMedia);
  watchDocument(infoDoc(uid, "about"), handleAbout);
  watchDocument(infoDoc(uid, "likes"), handleLikes);
  watchDocument(infoDoc(uid, "more-infos"), handleMoreInfos);
  watchDocument(infoDoc(uid, "links"), handleLinks);
  watchFriendsCount(uid);
}
