import { t } from "/src/i18n/i18n.js";
import { auth } from "/src/config/config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { openCreationModal } from "/src/js/pages/feed/postCreation/open-creation-modal.js";
import { finish, hasPost, isFinished, loadProgress } from "./state.js";

const START_DELAY_MS = 1200;
const FAREWELL_MS = 6000;
const CHECK_POST_MS = 4000;
const CLOSE_MS = 400;

const STEPS = [
  {
    id: "photo",
    href: "edit.html",
    icon: '<circle cx="12" cy="6.5" r="5.5" fill="currentColor"/><path d="M12 13.5c3.955 0 7.465 1.88 9.552 4.77 1.015 1.406.219 3.252-1.361 3.69-1.705.473-4.518 1.04-8.192 1.04-3.67 0-6.488-.57-8.2-1.046-1.587-.44-2.356-2.295-1.351-3.686C4.534 15.38 8.045 13.5 12 13.5Z" fill="currentColor"/>'
  },
  {
    id: "tastes",
    href: "profile.html?about=1",
    icon: '<path d="M16.792 3.904A4.989 4.989 0 0 1 21.5 9.122c0 3.072-2.652 4.959-5.197 7.222-2.512 2.243-3.865 3.469-4.303 3.752-.477-.309-2.143-1.823-4.303-3.752C5.141 14.072 2.5 12.167 2.5 9.122a4.989 4.989 0 0 1 4.708-5.218 4.21 4.21 0 0 1 3.675 1.941c.84 1.175.98 1.763 1.12 1.763s.278-.588 1.11-1.766a4.17 4.17 0 0 1 3.679-1.938Z" fill="currentColor"/>'
  },
  {
    id: "friends",
    href: "friends.html",
    icon: '<path d="M19 10.5A8.5 8.5 0 1 1 10.5 2a8.5 8.5 0 0 1 8.5 8.5Z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"/><line fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" x1="16.511" x2="22" y1="16.511" y2="22"/>'
  },
  {
    id: "post",
    open: openCreationModal,
    icon: '<path d="M21 11h-8V3a1 1 0 1 0-2 0v8H3a1 1 0 1 0 0 2h8v8a1 1 0 1 0 2 0v-8h8a1 1 0 1 0 0-2Z" fill="currentColor"/>'
  }
];

let uid = null;
let progress = null;
let card = null;
let postTimer = null;

function buildCard() {
  const element = document.createElement("section");

  element.className = "onboarding-card";
  element.setAttribute("aria-label", t("onboarding.title"));
  element.innerHTML = `
    <div class="onboarding-steps" aria-hidden="true">${STEPS.map(() => "<i></i>").join("")}</div>
    <div class="onboarding-row">
      <div class="onboarding-icon"><svg viewBox="0 0 24 24" aria-hidden="true"></svg></div>
      <div class="onboarding-text"><strong></strong><p></p></div>
    </div>
    <div class="onboarding-actions">
      <button type="button" class="onboarding-later"></button>
      <button type="button" class="onboarding-action"></button>
    </div>`;

  element.querySelector(".onboarding-later").textContent = t("onboarding.skip");
  element.querySelector(".onboarding-later").addEventListener("click", dismiss);
  element.querySelector(".onboarding-action").addEventListener("click", act);

  return element;
}

const currentStep = () => STEPS.find(step => !progress[step.id]);

function act() {
  const step = currentStep();
  if (!step) return;

  if (step.open) {
    step.open();
    watchPost();
  } else {
    location.href = step.href;
  }
}

function close() {
  clearInterval(postTimer);
  if (!card) return;

  const element = card;
  card = null;
  element.style.height = `${element.offsetHeight}px`;
  void element.offsetHeight;
  element.classList.add("closing");
  setTimeout(() => element.remove(), CLOSE_MS);
}

function dismiss() {
  finish(uid);
  close();
}

function watchPost() {
  clearInterval(postTimer);
  postTimer = setInterval(async () => {
    if (document.hidden || document.querySelector(".feed-page.closed")) return;
    if (!await hasPost(uid).catch(() => false)) return;

    clearInterval(postTimer);
    progress.post = true;
    render();
  }, CHECK_POST_MS);
}

function render() {
  const step = currentStep();
  const key = step ? step.id : "done";
  const title = card.querySelector("strong");

  card.querySelectorAll(".onboarding-steps i").forEach((bar, index) => {
    bar.classList.toggle("done", progress[STEPS[index].id]);
  });
  card.querySelector("svg").innerHTML = (step || STEPS[1]).icon;
  title.textContent = t(`onboarding.${key}.title`);
  card.querySelector("p").textContent = t(`onboarding.${key}.text`);
  card.querySelector(".onboarding-actions").hidden = !step;

  if (step) {
    card.querySelector(".onboarding-action").textContent = t(`onboarding.${key}.action`);
    return;
  }

  finish(uid);
  setTimeout(close, FAREWELL_MS);
}

async function start(user) {
  uid = user.uid;
  if (isFinished(uid)) return;

  progress = await loadProgress(uid);

  if (uid !== auth.currentUser?.uid) return;

  if (!progress || !currentStep()) {
    finish(uid);
    return;
  }

  const place = document.getElementById("server-messages");
  if (!place || card) return;

  card = buildCard();
  render();
  place.before(card);
  requestAnimationFrame(() => card?.classList.add("active"));
}

onAuthStateChanged(auth, user => {
  close();
  uid = null;
  if (user) setTimeout(() => start(user).catch(error => console.warn("[onboarding]", error)), START_DELAY_MS);
});
