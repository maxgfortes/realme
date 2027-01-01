const ACTIVE_CLASS = "new-year-active";
const STORAGE_KEY = "new-year-shown";
const SEEN_AFTER_MS = 4000;

let running = false;

function wasShown(year) {
  try {
    return localStorage.getItem(STORAGE_KEY) === String(year);
  } catch {
    return false;
  }
}

function markShown(year) {
  try {
    localStorage.setItem(STORAGE_KEY, String(year));
  } catch {
    return;
  }
}

async function celebrate(year) {
  running = true;
  document.documentElement.classList.add(ACTIVE_CLASS);

  let timer = 0;

  try {
    const { playNewYearShow } = await import("/src/shared/newYearShow.js");
    timer = setTimeout(markShown, SEEN_AFTER_MS, year);
    await playNewYearShow(year);
    markShown(year);
  } catch (error) {
    console.warn("[new-year]", error);
    clearInterval(watcher);
  } finally {
    clearTimeout(timer);
    document.documentElement.classList.remove(ACTIVE_CLASS);
    running = false;
  }
}

function checkNewYear() {
  const now = new Date();
  const year = now.getFullYear();

  if (now.getMonth() !== 0 || now.getDate() !== 1) return;
  if (running || document.hidden || wasShown(year)) return;

  celebrate(year);
}

const watcher = setInterval(checkNewYear, 1000);
checkNewYear();
