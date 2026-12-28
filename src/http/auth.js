import { HttpError } from "./app.js";
import { IDENTITY, TOKENS } from "./hosts.js";
import { run } from "./idb.js";

const DATABASE = "firebaseLocalStorageDb";
const STORE = "firebaseLocalStorage";
const STORE_OPTIONS = { keyPath: "fbase_key" };
const FAST_KEY = "realme.session";
const MARGIN_MS = 60 * 1000;

const CODES = {
  INVALID_LOGIN_CREDENTIALS: "invalid-credential",
  INVALID_PASSWORD: "wrong-password",
  EMAIL_NOT_FOUND: "user-not-found",
  INVALID_EMAIL: "invalid-email",
  USER_DISABLED: "user-disabled",
  USER_NOT_FOUND: "user-token-expired",
  TOKEN_EXPIRED: "user-token-expired",
  INVALID_REFRESH_TOKEN: "user-token-expired",
  INVALID_ID_TOKEN: "user-token-expired",
  TOO_MANY_ATTEMPTS_TRY_LATER: "too-many-requests"
};
const ENDED = new Set(["auth/user-disabled", "auth/user-token-expired"]);

let instance = null;

async function post(url, body, type = "application/json") {
  let response;
  try {
    response = await fetch(url, { method: "POST", headers: { "Content-Type": type }, body });
  } catch {
    throw new HttpError("auth/network-request-failed", "Sem conexão.");
  }
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  const reason = String(data.error?.message || "").split(/[\s:]/)[0];
  throw new HttpError(`auth/${CODES[reason] || "internal-error"}`, reason);
}

class User {
  constructor(auth, data) {
    this.auth = auth;
    this.assign(data);
  }

  assign(data) {
    const { stsTokenManager, ...profile } = data;
    this.uid = profile.uid;
    this.email = profile.email ?? null;
    this.displayName = profile.displayName ?? null;
    this.photoURL = profile.photoURL ?? null;
    this.emailVerified = profile.emailVerified === true;
    this.profile = profile;
    this.tokens = stsTokenManager;
  }

  toJSON() {
    return { ...this.profile, stsTokenManager: this.tokens };
  }

  async getIdToken(force = false) {
    if (!force && this.tokens.accessToken && this.tokens.expirationTime > Date.now() + MARGIN_MS) return this.tokens.accessToken;
    this.refreshing ??= this.refresh().finally(() => { this.refreshing = null; });
    return this.refreshing;
  }

  async refresh() {
    try {
      const body = new URLSearchParams({ grant_type: "refresh_token", refresh_token: this.tokens.refreshToken });
      const data = await post(`${TOKENS}/v1/token?key=${this.auth.app.options.apiKey}`, body, "application/x-www-form-urlencoded");
      this.tokens = { refreshToken: data.refresh_token, accessToken: data.id_token, expirationTime: Date.now() + Number(data.expires_in) * 1000 };
      if (this.auth.currentUser === this) await this.auth.save();
      return this.tokens.accessToken;
    } catch (error) {
      if (ENDED.has(error.code) && this.auth.currentUser === this) await this.auth.change(null);
      throw error;
    }
  }
}

class Auth {
  constructor(app) {
    this.app = app;
    this.key = `firebase:authUser:${app.options.apiKey}:[DEFAULT]`;
    this.currentUser = null;
    this.listeners = new Set();
    this.settled = false;

    const saved = this.readFast();
    if (saved) {
      this.currentUser = new User(this, saved);
      this.settled = true;
      this.ready = Promise.resolve();
    } else {
      this.ready = this.readDisk().then(data => {
        if (!this.currentUser && data) {
          this.currentUser = new User(this, data);
          this.writeFast(data);
        }
      }).catch(() => {}).then(() => {
        this.settled = true;
        this.announce();
      });
    }

    if (this.currentUser) this.ready.then(() => setTimeout(() => this.verify(), 3000));
    globalThis.addEventListener?.("storage", event => this.onStorage(event));
  }

  readFast() {
    try {
      const saved = JSON.parse(localStorage.getItem(FAST_KEY));
      return saved?.uid && saved.apiKey === this.app.options.apiKey ? saved : null;
    } catch {
      return null;
    }
  }

  writeFast(data) {
    try {
      if (data) localStorage.setItem(FAST_KEY, JSON.stringify(data));
      else localStorage.removeItem(FAST_KEY);
    } catch {}
  }

  async readDisk() {
    const saved = await run(DATABASE, STORE, "readonly", store => store.get(this.key), STORE_OPTIONS);
    return saved?.value?.uid ? saved.value : null;
  }

  async save() {
    const data = this.currentUser?.toJSON() || null;
    this.writeFast(data);
    await run(DATABASE, STORE, "readwrite", store => data ? store.put({ fbase_key: this.key, value: data }) : store.delete(this.key), STORE_OPTIONS).catch(() => {});
  }

  async change(user) {
    this.currentUser = user;
    this.settled = true;
    await this.save();
    this.announce();
  }

  announce() {
    this.listeners.forEach(listener => listener());
  }

  onStorage(event) {
    if (event.key !== FAST_KEY && event.key !== null) return;
    const saved = this.readFast();
    const uid = this.currentUser?.uid || null;
    if (saved && saved.uid === uid) {
      this.currentUser.assign(saved);
      return;
    }
    if ((saved?.uid || null) === uid) return;
    this.currentUser = saved ? new User(this, saved) : null;
    this.announce();
  }

  async verify() {
    const user = this.currentUser;
    if (!user) return;
    try {
      await post(`${IDENTITY}/v1/accounts:lookup?key=${this.app.options.apiKey}`, JSON.stringify({ idToken: await user.getIdToken() }));
    } catch (error) {
      if (ENDED.has(error.code) && this.currentUser === user) await this.change(null);
    }
  }
}

export function getAuth(app) {
  instance ??= new Auth(app);
  return instance;
}

export function onAuthStateChanged(auth, next) {
  let last;
  let active = true;
  const listener = () => {
    if (!active || !auth.settled) return;
    const uid = auth.currentUser?.uid || null;
    if (uid === last) return;
    last = uid;
    next(auth.currentUser);
  };
  auth.listeners.add(listener);
  auth.ready.then(listener);
  return () => {
    active = false;
    auth.listeners.delete(listener);
  };
}

export async function signInWithEmailAndPassword(auth, email, password) {
  const { apiKey } = auth.app.options;
  const data = await post(`${IDENTITY}/v1/accounts:signInWithPassword?key=${apiKey}`, JSON.stringify({ email, password, returnSecureToken: true }));
  const user = new User(auth, {
    uid: data.localId, email: data.email, emailVerified: false, displayName: data.displayName || undefined, isAnonymous: false,
    providerData: [{ providerId: "password", uid: data.email, displayName: data.displayName || null, email: data.email, phoneNumber: null, photoURL: null }],
    stsTokenManager: { refreshToken: data.refreshToken, accessToken: data.idToken, expirationTime: Date.now() + Number(data.expiresIn) * 1000 },
    lastLoginAt: String(Date.now()), apiKey, appName: "[DEFAULT]"
  });
  await auth.change(user);
  return { user };
}

export const signOut = auth => auth.change(null);

export async function currentToken(force = false) {
  if (!instance) return null;
  await instance.ready;
  return instance.currentUser ? instance.currentUser.getIdToken(force) : null;
}

export const currentUid = () => instance?.currentUser?.uid || "";

export function onUserChanged(listener) {
  instance?.listeners.add(listener);
}
