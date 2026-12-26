import { t } from "/src/i18n/i18n.js";
import { auth } from "/src/config/config.js";
import { isNewcomer, rememberTip, wasTipSeen } from "./state.js";

const DELAY_MS = 9000;
const VISIBLE_MS = 7000;
const FADE_MS = 300;
const MARGIN = 12;
const BLOCKERS = ".push-modal.active, .feed-page.closed, .drawer.active, .primary-badge.visible, .dm-chat-area.active";

const TIPS = {
  "/feed.html": { id: "create", anchor: "#openPostLayerNav" },
  "/friends.html": { id: "search", anchor: "#btnOpenOptions" },
  "/direct.html": { id: "note", anchor: "#createNoteBtn" }
};

function place(bubble, anchor) {
  const target = anchor.getBoundingClientRect();
  const width = bubble.offsetWidth;
  const center = target.left + target.width / 2;
  const left = Math.min(Math.max(center - width / 2, MARGIN), innerWidth - width - MARGIN);
  const above = target.top > innerHeight / 2;

  bubble.classList.toggle("above", above);
  bubble.style.left = `${left}px`;
  bubble.style.top = above ? `${target.top - bubble.offsetHeight - 14}px` : `${target.bottom + 14}px`;
  bubble.style.setProperty("--arrow", `${center - left}px`);
}

function show(uid, tip) {
  const anchor = document.querySelector(tip.anchor);
  if (!anchor?.getClientRects().length || document.hidden || document.querySelector(BLOCKERS)) return;

  const bubble = document.createElement("div");
  bubble.className = "onboarding-tip";
  bubble.setAttribute("role", "status");
  bubble.textContent = t(`onboarding.tip.${tip.id}`);
  document.body.append(bubble);

  place(bubble, anchor);
  requestAnimationFrame(() => bubble.classList.add("active"));
  rememberTip(uid, tip.id);

  let timer = null;
  const hide = () => {
    clearTimeout(timer);
    removeEventListener("pointerdown", hide, true);
    bubble.classList.remove("active");
    setTimeout(() => bubble.remove(), FADE_MS);
  };

  timer = setTimeout(hide, VISIBLE_MS);
  addEventListener("pointerdown", hide, true);
}

const tip = TIPS[location.pathname];

if (tip) {
  setTimeout(() => {
    const uid = auth.currentUser?.uid;
    if (uid && isNewcomer(uid) && !wasTipSeen(uid, tip.id)) show(uid, tip);
  }, DELAY_MS);
}
