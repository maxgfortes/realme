const local = /^(localhost|127\.0\.0\.1)$/.test(globalThis.location?.hostname || "");

function emulated() {
  if (!local) return false;
  try {
    return localStorage.getItem("realme.emulator") === "1";
  } catch {
    return false;
  }
}

export const EMULATED = emulated();
export const FIRESTORE = EMULATED ? "http://127.0.0.1:8080" : "https://firestore.googleapis.com";
export const STORAGE = EMULATED ? "http://127.0.0.1:9199/v0/b" : "https://firebasestorage.googleapis.com/v0/b";
export const IDENTITY = EMULATED ? "http://127.0.0.1:9099/identitytoolkit.googleapis.com" : "https://identitytoolkit.googleapis.com";
export const TOKENS = EMULATED ? "http://127.0.0.1:9099/securetoken.googleapis.com" : "https://securetoken.googleapis.com";
export const projectOf = app => EMULATED ? "demo-realme" : app.options.projectId;
export const functionUrl = (app, region, name) => EMULATED
  ? `http://127.0.0.1:5001/${projectOf(app)}/${region}/${name}`
  : `https://${region}-${app.options.projectId}.cloudfunctions.net/${name}`;
