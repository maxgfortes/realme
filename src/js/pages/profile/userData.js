import { getPerson } from "/src/shared/people.js";


import { DEFAULT_PHOTO } from "./constants.js";
import { getDisplayName } from "./format.js";
import { loadProfileCache } from "./profileCache.js";

const summaries = new Map();

export async function getUsername(uid) {
  return (await getPerson(uid)).username;
}

export async function getCurrentUsername(uid) {
  const cached = loadProfileCache(uid);
  return cached?.user?.username || getUsername(uid);
}

export async function getUserPhoto(uid) {
  const person = await getPerson(uid);
  return person.photo || person.pfp || DEFAULT_PHOTO;
}

export async function getUserSummary(uid) {
  if (summaries.has(uid)) return summaries.get(uid);

  const user = await getPerson(uid);
  const summary = {
    uid,
    username: user.username || uid,
    name: getDisplayName(user),
    photo: user.photo || user.pfp || DEFAULT_PHOTO,
  };

  summaries.set(uid, summary);
  return summary;
}
