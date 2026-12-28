import { refreshProfile } from "./profileListeners.js";
import { t } from "/src/i18n/i18n.js";
import { db } from "./firebase.js";
import { doc, setDoc } from "./firestore.js";
import { $ } from "./dom.js";
import { state } from "./state.js";
import { showToast } from "./toast.js";
import { fillEditInputs, readEditInputs } from "./aboutRender.js";
import { aboutDocFields, likesDocFields } from "./aboutFields.js";
import { withLimit } from "/src/shared/withLimit.js";

const SAVE_LIMIT_MS = 8000;

const aboutMenuArea = $("aboutMenuArea");
const aboutMenuOverlay = $("aboutMenuOverlay");
const aboutMenu = $("aboutMenu");

const aboutContent = $("aboutContent");
const aboutContentEdit = $("aboutContentEdit");

const openViewMoreBtn = $("openViewMoreBtn");
const editAboutBtn = $("editAboutBtn");
const saveAboutBtn = $("saveAboutBtn");
const cancelAboutBtn = $("cancelAboutBtn");
const profilePage = document.getElementById("profilePage");

function openAboutMenu() {
  aboutMenuArea.classList.add("active");
  aboutMenuOverlay.classList.add("active");
  aboutMenu.classList.add("active");
  profilePage.classList.add("about-open");
}

function closeAboutMenu() {
  aboutMenuOverlay.classList.remove("active");
  aboutMenu.classList.remove("active");
  profilePage.classList.remove("about-open");
  setTimeout(() => aboutMenuArea.classList.remove("active"), 300);
}

function openEditMode() {
  fillEditInputs();

  editAboutBtn.classList.remove("active");
  cancelAboutBtn.classList.add("active");
  saveAboutBtn.classList.add("active");

  aboutContent.classList.remove("active");
  aboutContentEdit.classList.add("active");
}

function closeEditMode() {
  editAboutBtn.classList.toggle("active", state.isOwnProfile);
  cancelAboutBtn.classList.remove("active");
  saveAboutBtn.classList.remove("active");

  aboutContent.classList.add("active");
  aboutContentEdit.classList.remove("active");
}

function pickFields(values, fields) {
  return Object.fromEntries(fields.map(field => [field, values[field]]));
}

function infoDoc(name) {
  return doc(db, "users", state.currentUserId, "user-infos", name);
}

async function saveAbout() {
  const values = readEditInputs();

  saveAboutBtn.disabled = true;

  try {
    await withLimit(Promise.all([
      setDoc(infoDoc("about"), pickFields(values, aboutDocFields), { merge: true }),
      setDoc(infoDoc("likes"), pickFields(values, likesDocFields), { merge: true }),
    ]), SAVE_LIMIT_MS);
    await refreshProfile().catch(() => {});

    closeEditMode();
    showToast(t("profile.savedInfo"));
  } catch (error) {
    console.error("[perfil] não foi possível salvar", error);
    showToast(t("edit.saveError"));
  } finally {
    saveAboutBtn.disabled = false;
  }
}

let openedFromLink = false;

export function setupAboutPermissions() {
  editAboutBtn.classList.toggle("active", state.isOwnProfile);

  if (openedFromLink || !state.isOwnProfile || !new URLSearchParams(location.search).has("about")) return;

  openedFromLink = true;
  openAboutMenu();
}

editAboutBtn.addEventListener("click", openEditMode);
cancelAboutBtn.addEventListener("click", closeEditMode);
saveAboutBtn.addEventListener("click", saveAbout);

openViewMoreBtn.addEventListener("click", openAboutMenu);
aboutMenuOverlay.addEventListener("click", closeAboutMenu);
