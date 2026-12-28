import { db } from "/src/config/config.js";
import { callCards } from "/src/http/cards.js";
import { doc, getDoc } from "/src/http/firestore.js";

const TTL_MS = 5 * 60 * 1000;
const BATCH = 60;
const WAIT_MS = 15;

const known = new Map();
let queue = new Map();

const text = value => typeof value === "string" ? value : "";

function toPerson(uid, data) {
  const fullName = `${data.name || ""} ${data.surname || ""}`.trim();
  return { uid, found: false, name: "", surname: "", username: "", alias: "", verified: false, photo: "", pfp: "", song: "", ...data, fullName };
}

async function readDirect(uid) {
  const [userSnap, mediaSnap] = await Promise.all([
    getDoc(doc(db, "users", uid)),
    getDoc(doc(db, "users", uid, "user-infos", "user-media")).catch(() => null)
  ]);
  const user = userSnap.data() || {};
  const media = mediaSnap?.data() || {};

  return toPerson(uid, {
    found: userSnap.exists(), name: text(user.name), surname: text(user.surname), username: text(user.username), alias: text(user.displayName) || text(user.displayname),
    verified: user.verified === true, photo: text(media.userphoto), pfp: text(media.pfp) || text(user.userphoto), song: text(media.musicTheme)
  });
}

async function readBatch(entries) {
  let people = null;

  try {
    people = (await callCards("people", { uids: entries.map(([uid]) => uid) })).people;
  } catch {
    people = null;
  }

  entries.forEach(([uid, { resolve, reject }]) => {
    if (people?.[uid]) resolve(toPerson(uid, people[uid]));
    else readDirect(uid).then(resolve, reject);
  });
}

function flush() {
  const entries = [...queue];
  queue = new Map();
  for (let index = 0; index < entries.length; index += BATCH) readBatch(entries.slice(index, index + BATCH));
}

export function rememberPeople(people) {
  Object.entries(people || {}).forEach(([uid, data]) => known.set(uid, { at: Date.now(), promise: Promise.resolve(toPerson(uid, data)) }));
}

export function getPerson(uid) {
  if (!uid) return Promise.resolve(toPerson("", {}));

  const saved = known.get(uid);
  if (saved && Date.now() - saved.at < TTL_MS) return saved.promise;

  const promise = new Promise((resolve, reject) => {
    if (!queue.size) setTimeout(flush, WAIT_MS);
    queue.set(uid, { resolve, reject });
  });

  known.set(uid, { at: Date.now(), promise });
  promise.catch(() => known.delete(uid));
  return promise;
}
