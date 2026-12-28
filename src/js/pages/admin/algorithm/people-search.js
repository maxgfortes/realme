import { db } from "/src/config/config.js";
import { collection, getDocs, limit, orderBy, query, startAt, endAt } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { fullName, getPerson } from "../people.js";

const MAX = 8;
const cache = new Map();

const byPrefix = (field, term) =>
  getDocs(query(collection(db, "users"), orderBy(field), startAt(term), endAt(`${term}\uf8ff`), limit(MAX)));

export async function findPeople(text) {
  const term = text.trim().replace(/^@/, "");
  if (!term) return [];
  if (cache.has(term)) return cache.get(term);

  const lower = term.toLowerCase();
  const snaps = await Promise.all([
    byPrefix("username", lower),
    byPrefix("name", lower[0].toUpperCase() + lower.slice(1))
  ]);
  const found = new Map(snaps.flatMap(snap => snap.docs).map(doc => [doc.id, doc.data()]));
  const people = await Promise.all([...found].slice(0, MAX).map(async ([uid, data]) => ({
    uid,
    name: fullName(data) || data.username || uid,
    username: data.username || "",
    photo: (await getPerson(uid)).photo
  })));

  cache.set(term, people);
  return people;
}
