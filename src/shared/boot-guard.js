(function () {
  var REPAIR_KEY = "realme.bootRepair";
  var MEMORY_KEY = "realme.memoryDb";
  var CACHE_PREFIX = "realme-version-";
  var MAX_REPAIRS = 2;
  var RETRY_AFTER_MS = 10 * 60 * 1000;
  var FETCH_LIMIT_MS = 6000;
  var EDITING_CHECK_MS = 3000;
  var KEEP_AFTER_MS = 2500;

  var MODULE_ERROR = /provide an export|Importing binding name|Importing a module script failed|dynamically imported module|Failed to resolve module|ambiguous indirect export/i;
  var DATABASE_ERROR = /INTERNAL ASSERTION FAILED|Indexed Database server lost|IndexedDbTransactionError|database connection is closing/i;
  var TEXT = {
    pt: ["O RealMe não carregou por completo.", "Tentar de novo"],
    en: ["RealMe did not finish loading.", "Try again"],
    ru: ["RealMe загрузился не полностью.", "Повторить"]
  };

  var local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname);
  var working = false;

  function read(key) {
    try {
      return sessionStorage.getItem(key);
    } catch (error) {
      return null;
    }
  }

  function write(key, value) {
    try {
      sessionStorage.setItem(key, value);
      return true;
    } catch (error) {
      return false;
    }
  }

  function takeAttempt() {
    var saved = { count: 0, at: 0 };

    try {
      saved = JSON.parse(read(REPAIR_KEY)) || saved;
    } catch (error) {
      saved = { count: 0, at: 0 };
    }

    if (Date.now() - saved.at > RETRY_AFTER_MS) saved.count = 0;
    if (saved.count >= MAX_REPAIRS) return false;

    return write(REPAIR_KEY, JSON.stringify({ count: saved.count + 1, at: Date.now() }));
  }

  function codeUrls() {
    var urls = {};

    performance.getEntriesByType("resource").forEach(function (entry) {
      if (entry.name.indexOf(location.origin + "/") === 0 && /\.(js|css)(\?|$)/.test(entry.name)) urls[entry.name] = true;
    });

    return Object.keys(urls);
  }

  function clearCode() {
    if (!("caches" in window)) return Promise.resolve();

    return caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        return key.indexOf(CACHE_PREFIX) === 0 ? caches.delete(key) : null;
      }));
    }).catch(function () {});
  }

  function downloadAgain() {
    var limit = new Promise(function (resolve) { setTimeout(resolve, FETCH_LIMIT_MS); });
    var downloads = Promise.all(codeUrls().map(function (url) {
      return fetch(url, { cache: "reload" }).catch(function () {});
    }));

    return Promise.race([downloads, limit]);
  }

  function siteResponds() {
    return fetch("/manifest.json", { method: "HEAD", cache: "no-store" })
      .then(function (response) { return response.ok; })
      .catch(function () { return false; });
  }

  function refreshCode() {
    return siteResponds().then(function (online) {
      if (!online) return false;

      return clearCode().then(downloadAgain).then(function () {
        location.reload();
        return true;
      });
    });
  }

  function showRetry() {
    if (document.getElementById("bootRetry") || !document.body) return;

    var language = "pt";
    try { language = localStorage.getItem("realme.lang") || "pt"; } catch (error) { language = "pt"; }

    var text = TEXT[language] || TEXT.pt;
    var box = document.createElement("div");
    var label = document.createElement("span");
    var button = document.createElement("button");

    box.id = "bootRetry";
    box.setAttribute("role", "alert");
    box.style.cssText = "position:fixed;z-index:100000;left:12px;right:12px;bottom:calc(92px + env(safe-area-inset-bottom));max-width:420px;margin:auto;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-radius:16px;background:#262626;color:#fff;font:600 14px -apple-system,BlinkMacSystemFont,Arial,sans-serif;box-shadow:0 10px 34px rgba(0,0,0,.45)";
    button.style.cssText = "flex:none;padding:0;border:0;background:none;color:#7b8cff;font:inherit;font-weight:700";
    label.textContent = text[0];
    button.textContent = text[1];
    button.addEventListener("click", function () {
      button.disabled = true;
      refreshCode().then(function (reloading) { button.disabled = reloading; });
    });

    box.appendChild(label);
    box.appendChild(button);
    document.body.appendChild(box);
  }

  function repairCode() {
    if (working || navigator.onLine === false) return;
    working = true;

    if (!takeAttempt()) {
      showRetry();
      return;
    }

    refreshCode().then(function (reloading) {
      if (!reloading) showRetry();
    });
  }

  function repairUnlessMissing(url) {
    fetch(url, { method: "HEAD", cache: "no-store" })
      .then(function (response) { return response.status === 404; })
      .catch(function () { return false; })
      .then(function (missing) { if (!missing) repairCode(); });
  }

  function isEditing() {
    var element = document.activeElement;
    if (!element) return false;
    return element.isContentEditable || (/^(INPUT|TEXTAREA)$/.test(element.tagName) && element.value !== "");
  }

  function reloadWhenIdle() {
    if (isEditing()) setTimeout(reloadWhenIdle, EDITING_CHECK_MS);
    else location.reload();
  }

  function repairDatabase() {
    if (working || read(MEMORY_KEY) || !write(MEMORY_KEY, "1")) return;
    working = true;
    reloadWhenIdle();
  }

  function inspect(text) {
    if (DATABASE_ERROR.test(text)) repairDatabase();
    else if (MODULE_ERROR.test(text)) repairCode();
  }

  window.addEventListener("error", function (event) {
    var target = event.target;

    if (target && target.tagName === "SCRIPT") {
      if (target.src.indexOf(location.origin + "/") === 0) repairUnlessMissing(target.src);
      return;
    }

    if (event.message) inspect(event.message + " " + (event.error && event.error.message || ""));
  }, true);

  window.addEventListener("unhandledrejection", function (event) {
    var reason = event.reason;
    inspect(String(reason && (reason.name + " " + reason.message) || reason));
  });

  window.addEventListener("load", function () {
    if (local || !window.isSecureContext || !("serviceWorker" in navigator)) return;

    navigator.serviceWorker.register("/service-worker.js", { scope: "/" })
      .then(function () { return navigator.serviceWorker.ready; })
      .then(function (registration) {
        setTimeout(function () {
          registration.active.postMessage({ type: "realme:keep", urls: codeUrls() });
        }, KEEP_AFTER_MS);
      })
      .catch(function () {});
  });
})();
