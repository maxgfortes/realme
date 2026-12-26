import { fetchWithLimit } from "/src/shared/fetchWithLimit.js";

const CACHE_KEY = "realme.profileSongs";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MAX_CACHED = 120;

function readSongs() {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

const songs = readSongs();

function saveSongs() {
  const newest = Object.entries(songs).sort((a, b) => b[1].at - a[1].at).slice(0, MAX_CACHED);

  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(newest)));
  } catch {}
}

export function youtubeId(link) {
  return String(link || "").match(/(?:v=|\/v\/|youtu\.be\/|\/embed\/|\/shorts\/|^)([\w-]{11})(?:[?&#]|$)/)?.[1] || "";
}

export async function getYoutubeSong(videoId) {
  if (songs[videoId] && Date.now() - songs[videoId].at < TTL_MS) return songs[videoId];

  const link = `https://www.youtube.com/watch?v=${videoId}`;
  const response = await fetchWithLimit(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(link)}`);
  if (!response.ok) return null;

  const { title, author_name: author } = await response.json();

  songs[videoId] = {
    name: title,
    artists: String(author || "").replace(/ - Topic$/, ""),
    cover: `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg`,
    at: Date.now()
  };
  saveSongs();

  return songs[videoId];
}
