import { HttpError } from "./app.js";
import { currentToken } from "./auth.js";
import { STORAGE } from "./hosts.js";

const RETRY_MS = [1000, 3000, 8000];

export const getStorage = app => ({ app, bucket: app.options.storageBucket });
export const ref = (storage, path) => ({ storage, fullPath: path, name: path.split("/").pop() });

const base = file => `${STORAGE}/${file.storage.bucket}/o`;

async function headers(extra = {}) {
  const token = await currentToken();
  return { ...(token ? { Authorization: `Firebase ${token}` } : {}), ...extra };
}

function failure(status) {
  if (status === 401) return new HttpError("storage/unauthenticated", "Entre de novo para enviar.");
  if (status === 403) return new HttpError("storage/unauthorized", "Sem permissão para enviar.");
  if (status === 404) return new HttpError("storage/object-not-found", "Arquivo não encontrado.");
  return new HttpError("storage/unknown", `Falha no envio (${status}).`);
}

function urlOf(file, metadata) {
  const token = String(metadata.downloadTokens || "").split(",")[0];
  return token ? `${base(file)}/${encodeURIComponent(file.fullPath)}?alt=media&token=${token}` : null;
}

async function start(file, blob, metadata) {
  const response = await fetch(`${base(file)}?name=${encodeURIComponent(file.fullPath)}`, {
    method: "POST",
    headers: await headers({
      "X-Goog-Upload-Protocol": "resumable",
      "X-Goog-Upload-Command": "start",
      "X-Goog-Upload-Header-Content-Length": String(blob.size),
      "X-Goog-Upload-Header-Content-Type": metadata.contentType || blob.type || "application/octet-stream",
      "Content-Type": "application/json; charset=utf-8"
    }),
    body: JSON.stringify({ name: file.fullPath, ...metadata })
  });
  const url = response.headers.get("x-goog-upload-url");
  if (!response.ok || !url) throw failure(response.status);
  return url;
}

function sendRest(url, blob, offset, onProgress) {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", url);
    request.setRequestHeader("X-Goog-Upload-Command", "upload, finalize");
    request.setRequestHeader("X-Goog-Upload-Offset", String(offset));
    request.upload.onprogress = event => onProgress(offset + event.loaded);
    request.onerror = () => reject(new HttpError("storage/retry-limit-exceeded", "Sem conexão."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve(JSON.parse(request.responseText));
      else reject(failure(request.status));
    };
    request.send(offset ? blob.slice(offset) : blob);
  });
}

async function received(url) {
  const response = await fetch(url, { method: "POST", headers: { "X-Goog-Upload-Command": "query" } });
  if (!response.ok) throw failure(response.status);
  if (response.headers.get("x-goog-upload-status") === "final") return { final: await response.json() };
  return { offset: Number(response.headers.get("x-goog-upload-size-received")) || 0 };
}

async function upload(file, blob, metadata, onProgress = () => {}) {
  const url = await start(file, blob, metadata);
  let offset = 0;

  for (let attempt = 0; ; attempt++) {
    try {
      const result = await sendRest(url, blob, offset, onProgress);
      file.url = urlOf(file, result);
      return result;
    } catch (error) {
      if (error.code !== "storage/retry-limit-exceeded" || attempt >= RETRY_MS.length) throw error;
      await new Promise(resolve => setTimeout(resolve, RETRY_MS[attempt]));
      const state = await received(url).catch(() => null);
      if (state?.final) {
        file.url = urlOf(file, state.final);
        return state.final;
      }
      if (state) offset = state.offset;
    }
  }
}

export async function uploadBytes(file, blob, metadata = {}) {
  return { ref: file, metadata: await upload(file, blob, metadata) };
}

export function uploadBytesResumable(file, blob, metadata = {}) {
  let progress = () => {};
  const snapshot = { ref: file, bytesTransferred: 0, totalBytes: blob.size };
  const finished = Promise.resolve().then(() => upload(file, blob, metadata, sent => {
    snapshot.bytesTransferred = Math.min(sent, blob.size);
    progress(snapshot);
  })).then(() => {
    snapshot.bytesTransferred = blob.size;
    return snapshot;
  });

  return {
    snapshot,
    on(event, next, error, complete) {
      progress = next || progress;
      finished.then(() => complete?.(), failed => error?.(failed));
    },
    then: (resolve, reject) => finished.then(resolve, reject)
  };
}

export async function getDownloadURL(file) {
  if (file.url) return file.url;
  const response = await fetch(`${base(file)}/${encodeURIComponent(file.fullPath)}`, { headers: await headers() });
  if (!response.ok) throw failure(response.status);
  const url = urlOf(file, await response.json());
  if (!url) throw new HttpError("storage/no-download-url", "Arquivo sem link.");
  return url;
}
