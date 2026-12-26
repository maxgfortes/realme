import { t } from "/src/i18n/i18n.js";
import { onUnreadNotifications } from "/src/shared/ntDot.js";
import { onUnreadMessages } from "/src/shared/directDot.js";
import { onNewActivities } from "/src/shared/activityDot.js";

const SHOWN_KEY = "realme.badgesShownAt";
const VISIBLE_MS = 7000;
const RETURN_MS = 5 * 60 * 1000;
const START_LIMIT_MS = 5000;
const MAX = 99;

const SOURCES = {
  notifications: { subscribe: onUnreadNotifications, anchor: ".top-btn2" },
  messages: { subscribe: onUnreadMessages, anchor: ".navbar-bottom .direct-dot" },
  activities: { subscribe: onNewActivities, anchor: ".navbar-bottom .explore-dot" }
};

const navbarTop = document.querySelector(".navbar-top");
const scroller = document.querySelector(".welcome-container");
const badges = [...document.querySelectorAll("[data-badge]")]
  .filter(element => SOURCES[element.dataset.badge])
  .map(element => ({ element, ...SOURCES[element.dataset.badge], state: null, timer: null }));

let entering = isEntering();
let hiddenAt = 0;

function isEntering() {
  const reloaded = performance.getEntriesByType("navigation")[0]?.type === "reload";

  try {
    return reloaded || Date.now() - (Number(sessionStorage.getItem(SHOWN_KEY)) || 0) > RETURN_MS;
  } catch {
    return true;
  }
}

function rememberShown() {
  try {
    sessionStorage.setItem(SHOWN_KEY, String(Date.now()));
  } catch {}
}

function fill(badge) {
  const { counts } = badge.state;
  const labels = [];
  let total = 0;

  badge.element.querySelectorAll("[data-count]").forEach(item => {
    const key = item.dataset.count;
    const count = counts[key] || 0;

    item.hidden = !count;
    item.querySelector(".badge-label").textContent = count > MAX ? `${MAX}+` : String(count);
    if (count) labels.push(t(`badges.${badge.element.dataset.badge}.${key}`, { count }));
    total += count;
  });

  badge.element.setAttribute("aria-label", labels.join(", "));
  return total;
}

function hide(badge) {
  clearTimeout(badge.timer);
  badge.element.classList.remove("visible");
  badge.element.inert = true;
}

function isBlocked() {
  return Boolean(document.querySelector(".push-modal.active, .feed-page.closed, .drawer.active"));
}

function show(badge) {
  const anchor = document.querySelector(badge.anchor);
  if (!badge.state || !anchor?.getClientRects().length || isBlocked()) return;

  if (!fill(badge)) {
    hide(badge);
    return;
  }

  if (badge.element.dataset.badge === "notifications" && navbarTop) {
    navbarTop.classList.remove("hidden");
    navbarTop.style.transform = "translateY(0%)";
  }

  badge.element.inert = false;
  badge.element.classList.add("visible");

  clearTimeout(badge.timer);
  badge.timer = setTimeout(() => hide(badge), VISIBLE_MS);
}

function showAll() {
  badges.forEach(show);
  rememberShown();
}

function onState(badge, next) {
  const previous = badge.state;
  const arrived = previous && [...next.ids].some(id => !previous.ids.has(id));

  badge.state = next;

  if (entering || arrived) show(badge);
  else if (badge.element.classList.contains("visible") && !fill(badge)) hide(badge);
}

badges.forEach(badge => {
  badge.element.inert = true;
  badge.subscribe(state => onState(badge, state));
});

if (entering) {
  rememberShown();
  setTimeout(() => { entering = false; }, START_LIMIT_MS);
}

scroller?.addEventListener("scroll", () => {
  const badge = badges.find(item => item.element.dataset.badge === "notifications");
  if (badge && navbarTop?.classList.contains("hidden")) hide(badge);
}, { passive: true });

document.addEventListener("visibilitychange", () => {
  if (document.hidden) hiddenAt = Date.now();
  else if (hiddenAt && Date.now() - hiddenAt > RETURN_MS) showAll();
});
