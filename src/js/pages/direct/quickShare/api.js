import { app, auth } from "/src/config/config.js";
import { getStorage, ref, uploadBytes } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

const ENDPOINT = "https://us-central1-ifriendmatch.cloudfunctions.net/quickShare";
const LIMIT_MS = 45 * 1000;

const randomId = () => crypto.getRandomValues(new Uint32Array(3)).join("");

let lastToken = "";

async function call(data, { keepalive = false } = {}) {
    lastToken = keepalive && lastToken ? lastToken : await auth.currentUser.getIdToken();

    const response = await fetch(ENDPOINT, {
        method: "POST",
        keepalive,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${lastToken}` },
        body: JSON.stringify({ data }),
        ...(keepalive ? {} : { signal: AbortSignal.timeout(LIMIT_MS) })
    });
    const body = await response.json();

    if (!response.ok) throw new Error(body.error?.message || `HTTP_${response.status}`);
    return body.result;
}

export async function sendQuickShare({ blob, blur, to }) {
    const file = `quickshare/${auth.currentUser.uid}/${Date.now()}-${randomId()}.jpg`;

    await uploadBytes(ref(getStorage(app), file), blob, { contentType: "image/jpeg" });
    return call({ action: "send", file, blur, to });
}

export async function openQuickShare(id) {
    const request = { action: "open", id, view: randomId() };
    const { image } = await call(request).catch(error => {
        if (error.message === "GONE") throw error;
        return call(request);
    });

    return `data:image/jpeg;base64,${image}`;
}

export const finishQuickShare = (id, save, options) => call({ action: "finish", id, save }, options);
