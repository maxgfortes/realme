const apps = [];

export class HttpError extends Error {
  constructor(code, message, details) {
    super(message || code);
    this.name = "FirebaseError";
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function initializeApp(options) {
  const app = { name: "[DEFAULT]", options };
  apps.push(app);
  return app;
}

export const getApps = () => [...apps];

export function getApp() {
  if (!apps.length) throw new HttpError("app/no-app", "Aplicativo não iniciado.");
  return apps[0];
}
