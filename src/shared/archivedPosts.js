import { auth, db } from "/src/config/config.js";
import {
  collection, doc, getDocs, limit, query, serverTimestamp, updateDoc, where
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const MAX_ARCHIVED = 300;
const VISIBILITY_EVENT = "realme:post-visibility";

const archived = new Set();

export const canArchive = postId => !String(postId).includes("/");
export const isArchived = postId => archived.has(postId);

export function onPostVisibility(listener) {
  document.addEventListener(VISIBILITY_EVENT, event => listener(event.detail));
}

export function announceVisibility(postId, visible) {
  if (visible) archived.delete(postId);
  document.dispatchEvent(new CustomEvent(VISIBILITY_EVENT, { detail: { postId, visible } }));
}

const timeOf = data => (data.archivedAt || data.create)?.toMillis?.() || 0;

export async function loadArchivedPosts() {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];

  const snapshot = await getDocs(query(
    collection(db, "posts"),
    where("creatorid", "==", uid),
    where("archived", "==", true),
    limit(MAX_ARCHIVED)
  ));
  const posts = snapshot.docs
    .map(item => ({ id: item.id, userid: uid, data: item.data() }))
    .sort((a, b) => timeOf(b.data) - timeOf(a.data));

  archived.clear();
  posts.forEach(post => archived.add(post.id));

  return posts;
}

async function setActivityVisible(uid, postId, visible) {
  const snapshot = await getDocs(query(
    collection(db, "activities"),
    where("actorUid", "==", uid),
    where("payload.postId", "==", postId)
  ));

  await Promise.all(snapshot.docs.map(item => updateDoc(item.ref, { visible })));
}

export async function setArchived(postId, value) {
  await updateDoc(doc(db, "posts", postId), {
    visible: !value,
    archived: value,
    archivedAt: serverTimestamp()
  });

  if (value) archived.add(postId);
  announceVisibility(postId, !value);

  setActivityVisible(auth.currentUser.uid, postId, !value)
    .catch(error => console.warn("[arquivados] atividade", error));
}
