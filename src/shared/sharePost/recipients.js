import { auth, db } from "/src/config/config.js";
import {
  collection, endAt, getDocs, limit, orderBy, query, startAt, where
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getUserSummary } from "/src/shared/userSummary.js";

const MAX_FRIENDS = 100;
const SEARCH_LIMIT = 12;

async function loadPeople(friendsOnly) {
  const uid = auth.currentUser.uid;
  const [friends, chats] = await Promise.all([
    getDocs(query(collection(db, "users", uid, "friends"), limit(MAX_FRIENDS))),
    getDocs(query(collection(db, "chats"), where("participants", "array-contains", uid))).catch(() => ({ docs: [] }))
  ]);

  const recent = chats.docs
    .map(item => item.data())
    .filter(chat => chat.isGroup !== true && chat.lastMessageTime)
    .sort((a, b) => b.lastMessageTime.toMillis() - a.lastMessageTime.toMillis())
    .map(chat => chat.participants.find(id => id !== uid));
  const friendIds = friends.docs.map(item => item.id);
  const known = new Set(friendIds);
  const ids = [...new Set([...recent, ...friendIds])].filter(id => id && (!friendsOnly || known.has(id)));

  return Promise.all(ids.map(getUserSummary));
}

export const loadRecipients = () => loadPeople(false);

export const loadFriends = () => loadPeople(true);

export async function searchRecipients(text) {
  const term = text.trim().toLowerCase();
  if (!term) return [];

  const snapshot = await getDocs(query(
    collection(db, "users"), orderBy("username"), startAt(term), endAt(`${term}\uf8ff`), limit(SEARCH_LIMIT)
  ));

  return Promise.all(snapshot.docs
    .filter(item => item.id !== auth.currentUser.uid && item.data().banned !== true)
    .map(item => getUserSummary(item.id)));
}
