import { app, auth } from "/src/config/config.js";
import {
  getDownloadURL, getStorage, ref, uploadBytes
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

const LIMIT_MS = 60 * 1000;
const CACHE = "public,max-age=31536000,immutable";
const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };

export const IMAGE_KINDS = ["profile", "banners", "posts", "comments", "events", "chats"];

const newName = type => `${Date.now()}-${crypto.getRandomValues(new Uint32Array(2)).join("")}.${EXTENSIONS[type]}`;

export async function storeImage(blob, kind) {
  const uid = auth.currentUser?.uid;

  if (!uid) throw new Error("not-signed-in");
  if (!IMAGE_KINDS.includes(kind)) throw new Error(`unknown image kind: ${kind}`);

  const contentType = EXTENSIONS[blob.type] ? blob.type : "image/jpeg";
  const file = ref(getStorage(app), `images/${kind}/${uid}/${newName(contentType)}`);
  let timer = null;

  const limit = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error("upload-timeout")), LIMIT_MS);
  });

  try {
    await Promise.race([uploadBytes(file, blob, { contentType, cacheControl: CACHE }), limit]);
    return await Promise.race([getDownloadURL(file), limit]);
  } finally {
    clearTimeout(timer);
  }
}
