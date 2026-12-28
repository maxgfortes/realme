import { db } from "/src/config/config.js";
import {
  collection, doc, getDoc, getDocs, limit, query, serverTimestamp, setDoc, where
} from "/src/http/firestore.js";

const KEY = "realme.onboarding";
const NEW_ACCOUNT_MS = 30 * 24 * 60 * 60 * 1000;

function readLocal(uid) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return saved?.uid === uid ? saved : { uid };
  } catch {
    return { uid };
  }
}

export function updateLocal(uid, patch) {
  const next = { ...readLocal(uid), ...patch };

  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    return next;
  }

  return next;
}

export const isFinished = uid => readLocal(uid).status === "done";
export const isNewcomer = uid => Boolean(readLocal(uid).newcomer);
export const wasTipSeen = (uid, id) => Boolean(readLocal(uid).tips?.[id]);

export function rememberTip(uid, id) {
  updateLocal(uid, { tips: { ...readLocal(uid).tips, [id]: 1 } });
}

const seenRef = uid => doc(db, "users", uid, "seenMessages", "onboarding");

export async function finish(uid) {
  updateLocal(uid, { status: "done" });

  try {
    if (!(await getDoc(seenRef(uid))).exists()) await setDoc(seenRef(uid), { seenAt: serverTimestamp() });
  } catch {
    return;
  }
}

async function hasAny(source) {
  return !(await getDocs(query(source, limit(1)))).empty;
}

export const hasPost = uid => hasAny(query(collection(db, "posts"), where("creatorid", "==", uid)));

async function hasFriends(uid) {
  return await hasAny(collection(db, "users", uid, "friends")) ||
    hasAny(query(collection(db, "friendRequests"), where("from", "==", uid)));
}

const filled = (data, fields) => fields.some(field => String(data?.[field] || "").trim());

export async function loadProgress(uid) {
  const info = name => getDoc(doc(db, "users", uid, "user-infos", name)).then(snap => snap.data() || {});

  const [seen, user] = await Promise.all([getDoc(seenRef(uid)), getDoc(doc(db, "users", uid))]);
  if (seen.exists()) return null;

  const createdAt = user.data()?.criadoem?.toMillis?.() || 0;
  const [media, likes, about, friends, posts] = await Promise.all([
    info("user-media"), info("likes"), info("about"), hasFriends(uid), hasPost(uid)
  ]);
  const newcomer = Date.now() - createdAt < NEW_ACCOUNT_MS;

  if (!newcomer && friends) return null;

  updateLocal(uid, { newcomer: true });

  return {
    photo: Boolean(media.userphoto || media.pfp),
    tastes: filled(likes, ["music", "movies", "books", "characters", "foods", "hobbies", "games", "others"]) ||
      filled(about, ["searching", "overview"]),
    friends,
    post: posts
  };
}
