import { auth, db } from "/src/config/config.js";
import { collection, getDocs, limit, orderBy, query, where } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { getYoutubeSong, youtubeId } from "/src/shared/youtubeSong.js";

const MAX_SONGS = 20;
const POSTS_READ = 40;

const storageKey = () => `realme.recentSongs.${auth.currentUser?.uid || "anon"}`;

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey()));
    return { songs: Array.isArray(saved?.songs) ? saved.songs : [], imported: Boolean(saved?.imported) };
  } catch {
    return { songs: [], imported: false };
  }
}

function write(state) {
  try {
    localStorage.setItem(storageKey(), JSON.stringify(state));
  } catch {}
}

function unique(songs) {
  const seen = new Set();
  return songs.filter(song => song?.id && !seen.has(song.id) && seen.add(song.id)).slice(0, MAX_SONGS);
}

async function songsFromPosts(uid) {
  const posts = await getDocs(query(
    collection(db, "posts"),
    where("creatorid", "==", uid),
    orderBy("create", "desc"),
    limit(POSTS_READ)
  ));
  const ids = [...new Set(posts.docs.map(post => youtubeId(post.data().music)).filter(Boolean))].slice(0, MAX_SONGS);
  const songs = await Promise.all(ids.map(async id => {
    const song = await getYoutubeSong(id).catch(() => null);
    return song && { id, title: song.name, author: song.artists, thumb: song.cover };
  }));

  return songs.filter(Boolean);
}

export const getRecentSongs = () => read().songs;

export const needsImport = () => Boolean(auth.currentUser) && !read().imported;

export function addRecentSong({ id, title, author, thumb }) {
  const state = read();
  write({ ...state, songs: unique([{ id, title, author, thumb }, ...state.songs]) });
}

export async function importRecentSongs() {
  const uid = auth.currentUser?.uid;
  if (!uid) return [];

  const found = await songsFromPosts(uid);
  const songs = unique([...read().songs, ...found]);

  write({ songs, imported: true });
  return songs;
}
