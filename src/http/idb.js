const opened = new Map();

const done = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

export function openStore(name, store, options) {
  if (!opened.has(name)) {
    opened.set(name, new Promise((resolve, reject) => {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(store, options);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => {
          db.close();
          opened.delete(name);
        };
        db.onclose = () => opened.delete(name);
        resolve(db);
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("blocked"));
    }).catch(error => {
      opened.delete(name);
      throw error;
    }));
  }
  return opened.get(name);
}

export async function run(name, store, mode, action, options) {
  const db = await openStore(name, store, options);
  return done(action(db.transaction(store, mode).objectStore(store)));
}

export async function dropDatabase(name) {
  (await opened.get(name)?.catch(() => null))?.close();
  opened.delete(name);
  return new Promise(resolve => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = request.onerror = request.onblocked = () => resolve();
  });
}
