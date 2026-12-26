import { t } from "/src/i18n/i18n.js";
import { PROFILE_THEMES, isSelectableTheme } from "/src/shared/profileThemes.js";
import { app, db, auth } from "/src/config/config.js";
import {
  doc, getDoc, setDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import {
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  getFunctions, httpsCallable
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-functions.js";
import { withLimit, TIMED_OUT } from "/src/shared/withLimit.js";
import "/src/shared/desktopAlert.js";

const UPLOAD_LIMIT_MS = 60 * 1000;
const SAVE_LIMIT_MS = 10 * 1000;

const IMGBB_API_KEY = "fc8497dcdf559dc9cbff97378c82344c";

const fields = {
  name: document.getElementById("name"),
  surname: document.getElementById("surname"),
  username: document.getElementById("username"),
  pronomes: document.getElementById("pronomes"),
  bio: document.getElementById("bio"),
  genero: document.getElementById("genero"),
  localizacao: document.getElementById("localizacao"),
  relacionamento: document.getElementById("relacionamento"),
  musica: document.getElementById("musica"),
  profileTheme: document.getElementById("profileTheme")
};

const pfpImg = document.querySelector(".pfp");
const bannerImg = document.querySelector(".banner");
const pfpArea = document.querySelector(".pfp-area");
const bannerArea = document.querySelector(".banner-area");

const linkInputs = document.querySelectorAll("[data-link]");

const saveBtn = document.querySelector(".save-btn");
const linksToggle = document.getElementById("links-toggle");
const linksList = document.querySelector(".links-list");

let currentUser = null;
let oldData = {};
let loaded = false;
const edited = new Set();
const pendingUploads = {
  pfp: null,
  banner: null
};

const CACHE_PREFIX = "profileEditCache:";

function getCache(uid) {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + uid);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
}

function setCache(uid, data) {
  try {
    localStorage.setItem(CACHE_PREFIX + uid, JSON.stringify(data));
  } catch (error) {
    return;
  }
}

let toastEl = null;
let toastTimeout = null;

function ensureToastStyles() {
  if (document.getElementById("app-toast-styles")) return;

  const style = document.createElement("style");
  style.id = "app-toast-styles";
  style.textContent = `
    .app-toast {
      position: fixed;
      left: 50%;
      bottom: 0;
      transform: translate(-50%, 140%);
      background: rgb(20, 20, 20);
      color: #fff;
      padding: 12px 22px;
      border-radius: 10px;
      font-size: 14px;
      line-height: 1.4;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.3);
      transition: all 0.3s ease;
      z-index: 99999;
      width: 90%;
      text-align: center;
      pointer-events: none;
    }

    .app-toast.show {
      transform: translate(-50%, -60px);
    }
  `;
  document.head.appendChild(style);
}

function showToast(message, options = {}) {
  const { persist = false, duration = 2600 } = options;

  ensureToastStyles();

  if (!toastEl) {
    toastEl = document.createElement("div");
    toastEl.className = "app-toast";
    document.body.appendChild(toastEl);
  }

  clearTimeout(toastTimeout);
  toastEl.textContent = message;

  requestAnimationFrame(() => {
    toastEl.classList.add("show");
  });

  if (!persist) {
    toastTimeout = setTimeout(() => {
      hideToast();
    }, duration);
  }
}

function hideToast() {
  clearTimeout(toastTimeout);
  if (toastEl) {
    toastEl.classList.remove("show");
  }
}

function setSelectValue(select, rawValue) {
  const value = (rawValue || "").trim();

  if (!value) {
    select.value = "";
    return;
  }

  const match = Array.from(select.options).find(
    option => option.value.trim().toLowerCase() === value.toLowerCase()
  );

  if (match) {
    select.value = match.value;
    return;
  }

  const extraOption = document.createElement("option");
  extraOption.value = value;
  extraOption.textContent = value;
  select.appendChild(extraOption);
  select.value = value;
}

async function uploadImage(file) {
  const formData = new FormData();
  formData.append("image", file);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPLOAD_LIMIT_MS);

  const data = await fetch(
    `https://api.imgbb.com/1/upload?key=${IMGBB_API_KEY}`,
    {
      method: "POST",
      body: formData,
      signal: controller.signal
    }
  ).then(response => response.json()).finally(() => clearTimeout(timer));

  if (!data.success) {
    throw new Error(t("edit.uploadError"));
  }

  return data.data.url;
}

function compressImage(file, type) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();

      img.onload = () => {
        const canvas = document.createElement("canvas");
        const ctx = canvas.getContext("2d");

        if (type === "pfp") {
          canvas.width = 200;
          canvas.height = 200;

          const size = Math.min(img.width, img.height);
          const sx = (img.width - size) / 2;
          const sy = (img.height - size) / 2;

          ctx.drawImage(
            img,
            sx,
            sy,
            size,
            size,
            0,
            0,
            200,
            200
          );
        } else {
          const width = 750;
          const height = Math.round(
            (img.height / img.width) * width
          );

          canvas.width = width;
          canvas.height = height;

          ctx.drawImage(
            img,
            0,
            0,
            width,
            height
          );
        }

        canvas.toBlob(
          blob => {
            if (!blob) {
              reject(new Error(t("edit.compressError")));
              return;
            }

            resolve(
              new File(
                [blob],
                `${type}.jpg`,
                {
                  type: "image/jpeg",
                  lastModified: Date.now()
                }
              )
            );
          },
          "image/jpeg",
          0.8
        );
      };

      img.onerror = () => {
        reject(new Error(t("edit.loadError")));
      };

      img.src = reader.result;
    };

    reader.onerror = () => {
      reject(new Error(t("edit.readError")));
    };

    reader.readAsDataURL(file);
  });
}

function chooseImage(type) {
  const input = document.createElement("input");

  input.type = "file";
  input.accept = "image/*";

  input.onchange = async () => {
    const file = input.files[0];

    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      showToast(t("edit.imageTooBig"));
      return;
    }

    const preview = URL.createObjectURL(file);
    const image = type === "pfp" ? pfpImg : bannerImg;

    edited.add(image);
    image.src = preview;

    try {
      const compressedFile = await compressImage(file, type);

      if (type === "pfp") {
        pendingUploads.pfp = compressedFile;
      } else {
        pendingUploads.banner = compressedFile;
      }
    } catch (error) {
      showToast(t("edit.processError"));
    }
  };

  input.click();
}

pfpArea.onclick = () => chooseImage("pfp");
bannerArea.onclick = () => chooseImage("banner");

const NAME_REGEX = /^[A-Za-zÀ-ÖØ-öø-ÿ]+(?:[' -][A-Za-zÀ-ÖØ-öø-ÿ]+)*$/;

const RULES = {
  name: v => {
    if (!v) return t("edit.nameRequired");
    if (v.length > 10) return t("edit.nameTooLong");
    if (!NAME_REGEX.test(v)) return t("edit.nameInvalid");
    return null;
  },

  surname: v => {
    if (!v) return t("edit.surnameRequired");
    if (v.length > 15) return t("edit.surnameTooLong");
    if (!NAME_REGEX.test(v)) return t("edit.surnameInvalid");
    return null;
  },

  username: v => {
    if (!v) return t("edit.usernameRequired");
    if (v.length < 3) return t("edit.usernameTooShort");
    if (v.length > 20) return t("edit.usernameTooLong");
    if (!/^[a-z0-9_]+$/.test(v)) {
      return t("edit.usernameRules");
    }
    return null;
  },

  pronomes: v => (
    v.length > 30
      ? t("edit.pronounsTooLong")
      : null
  ),

  bio: v => (
    v.length > 150
      ? t("edit.bioTooLong")
      : null
  ),

  localizacao: v => (
    v.length > 50
      ? t("edit.locationTooLong")
      : null
  ),

  musica: v => (
    v && !/youtube\.com|youtu\.be/.test(v)
      ? t("edit.youtubeInvalid")
      : null
  )
};

function validate(values) {
  const saved = {
    name: oldData.name,
    surname: oldData.surname,
    username: oldData.username
  };

  for (const key of Object.keys(RULES)) {
    if (values[key] && values[key] === saved[key]) continue;

    const error = RULES[key](values[key]);

    if (error) return error;
  }

  return null;
}

function fill(input, value) {
  if (!edited.has(input)) input.value = value;
}

function fillSelect(input, value) {
  if (!edited.has(input)) setSelectValue(input, value);
}

function applyUserData(data) {
  const media = data.media || {};
  const more = data.more || {};
  const about = data.about || {};
  const links = data.links || {};

  fill(fields.name, data.name || "");
  fill(fields.surname, data.surname || "");
  fill(fields.username, data.username || "");
  fill(fields.bio, more.bio || "");
  fill(fields.localizacao, about.location || "");
  fill(fields.musica, media.musicTheme || "");
  fill(fields.profileTheme, isSelectableTheme(media.profileTheme) ? media.profileTheme : "");

  fill(fields.pronomes, about.pronom1
    ? about.pronom1 + (about.pronom2 ? "/" + about.pronom2 : "")
    : "");

  fillSelect(fields.genero, about.gender);
  fillSelect(fields.relacionamento, about.maritalStatus);

  const pfpUrl = media.userphoto || media.pfp;

  if (pfpUrl && !edited.has(pfpImg)) {
    pfpImg.src = pfpUrl;
  }

  const bannerUrl = media.headerphoto || media.banner;

  if (bannerUrl && !edited.has(bannerImg)) {
    bannerImg.src = bannerUrl;
  }

  linkInputs.forEach(input => {
    fill(input, links[input.dataset.link] || "");
  });
}

async function loadUser() {
  const uid = currentUser.uid;
  const cached = getCache(uid);

  if (cached) {
    loaded = true;
    oldData = cached;
    applyUserData(cached);
  }

  const [
    userSnap,
    mediaSnap,
    moreSnap,
    aboutSnap,
    linksSnap
  ] = await Promise.all([
    getDoc(doc(db, "users", uid)),
    getDoc(doc(db, `users/${uid}/user-infos/user-media`)),
    getDoc(doc(db, `users/${uid}/user-infos/more-infos`)),
    getDoc(doc(db, `users/${uid}/user-infos/about`)),
    getDoc(doc(db, `users/${uid}/user-infos/links`))
  ]);

  const user = userSnap.exists() ? userSnap.data() : {};
  const media = mediaSnap.exists() ? mediaSnap.data() : {};
  const more = moreSnap.exists() ? moreSnap.data() : {};
  const about = aboutSnap.exists() ? aboutSnap.data() : {};
  const links = linksSnap.exists() ? linksSnap.data() : {};

  const fresh = {
    ...user,
    media,
    more,
    about,
    links
  };

  loaded = true;
  oldData = fresh;
  applyUserData(fresh);
  setCache(uid, fresh);
}

async function usernameAvailable(username) {
  if (username === oldData.username) {
    return true;
  }

  const snap = await getDoc(
    doc(db, "usernames", username)
  );

  if (!snap.exists()) {
    return true;
  }

  return snap.data().uid === currentUser.uid;
}

async function changeUsername(username) {
  if (username === oldData.username) return true;

  try {
    await httpsCallable(getFunctions(app, "us-central1"), "changeUsername")({ username });
    oldData = { ...oldData, username };
    setCache(currentUser.uid, oldData);
    return true;
  } catch (error) {
    const reasons = {
      "functions/already-exists": "edit.usernameTaken",
      "functions/resource-exhausted": "edit.usernameLimit"
    };

    console.error("[editar] nome de usuário", error);
    hideToast();
    showToast(t(reasons[error.code] || "edit.usernameError"));
    return false;
  }
}

saveBtn.onclick = async () => {
  if (!currentUser) {
    showToast(t("edit.signInRequired"));
    return;
  }

  if (!loaded) {
    showToast(t("edit.loadDataError"));
    loadUser().catch(() => {});
    return;
  }

  const values = {
    name: fields.name.value.trim(),
    surname: fields.surname.value.trim(),
    username: fields.username.value.trim(),
    pronomes: fields.pronomes.value.trim(),
    bio: fields.bio.value.trim(),
    genero: fields.genero.value.trim(),
    localizacao: fields.localizacao.value.trim(),
    relacionamento: fields.relacionamento.value.trim(),
    musica: fields.musica.value.trim(),
    profileTheme: isSelectableTheme(fields.profileTheme.value) ? fields.profileTheme.value : ""
  };

  const error = validate(values);

  if (error) {
    showToast(error);
    return;
  }

  saveBtn.disabled = true;

  const isUploadingImages = Boolean(
    pendingUploads.pfp || pendingUploads.banner
  );

  try {
    const available = await withLimit(usernameAvailable(values.username), SAVE_LIMIT_MS, true);

    if (!available) {
      showToast(t("edit.usernameTaken"));
      return;
    }

    let pfpUrl =
      oldData.media?.userphoto ||
      oldData.media?.pfp ||
      "";

    let bannerUrl =
      oldData.media?.headerphoto ||
      oldData.media?.banner ||
      "";

    if (isUploadingImages) {
      showToast(t("edit.uploadingImages"), { persist: true });
    }

    [pfpUrl, bannerUrl] = await Promise.all([
      pendingUploads.pfp ? uploadImage(pendingUploads.pfp) : pfpUrl,
      pendingUploads.banner ? uploadImage(pendingUploads.banner) : bannerUrl
    ]);

    if (!await changeUsername(values.username)) return;

    const uid = currentUser.uid;
    const [pronom1, pronom2] = values.pronomes.split("/");

    const saved = await withLimit(Promise.all([
      setDoc(
        doc(db, "users", uid),
        {
          name: values.name,
          surname: values.surname
        },
        { merge: true }
      ),

      setDoc(
        doc(db, `users/${uid}/user-infos/user-media`),
        {
          userphoto: pfpUrl,
          headerphoto: bannerUrl,
          musicTheme: values.musica,
          profileTheme: values.profileTheme
        },
        { merge: true }
      ),

      setDoc(
        doc(db, `users/${uid}/user-infos/more-infos`),
        {
          bio: values.bio
        },
        { merge: true }
      ),

      setDoc(
        doc(db, `users/${uid}/user-infos/about`),
        {
          gender: values.genero,
          location: values.localizacao,
          maritalStatus: values.relacionamento,
          pronom1: pronom1 || "",
          pronom2: pronom2 || ""
        },
        { merge: true }
      ),

      setDoc(
        doc(db, `users/${uid}/user-infos/links`),
        collectLinks(),
        { merge: true }
      )
    ]), SAVE_LIMIT_MS);

    setCache(uid, {
      ...oldData,
      name: values.name,
      surname: values.surname,
      username: values.username,
      media: {
        ...(oldData.media || {}),
        userphoto: pfpUrl,
        headerphoto: bannerUrl,
        musicTheme: values.musica,
        profileTheme: values.profileTheme
      },
      more: {
        ...(oldData.more || {}),
        bio: values.bio
      },
      about: {
        ...(oldData.about || {}),
        gender: values.genero,
        location: values.localizacao,
        maritalStatus: values.relacionamento,
        pronom1: pronom1 || "",
        pronom2: pronom2 || ""
      },
      links: collectLinks()
    });

    hideToast();
    showToast(t(saved === TIMED_OUT ? "edit.savedOffline" : "edit.saved"));

    setTimeout(() => {
      window.location.href = "profile.html";
    }, 1200);

  } catch (err) {
    console.error("[editar] não foi possível salvar", err);
    hideToast();
    showToast(t("edit.saveError"));
  } finally {
    saveBtn.disabled = false;
  }
};

function collectLinks() {
  const links = {};

  linkInputs.forEach(input => {
    links[input.dataset.link] = input.value.trim();
  });

  return links;
}

[...Object.values(fields), ...linkInputs].forEach(input => {
  ["input", "change"].forEach(type => input?.addEventListener(type, () => edited.add(input)));
});

fields.username.addEventListener("input", () => {
  fields.username.value = fields.username.value
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "");
});

linksToggle.onclick = () => {
  linksList.classList.toggle("open");
};

onAuthStateChanged(auth, async user => {
  if (!user) {
    window.location.href = "/welcome.html";
    return;
  }

  currentUser = user;

  try {
    await loadUser();
  } catch (err) {
    showToast(t("edit.loadDataError"));
  }
});

if (fields.profileTheme) {
  fields.profileTheme.innerHTML = "";
  PROFILE_THEMES.filter(theme => theme.selectable !== false).forEach(theme => {
    fields.profileTheme.add(new Option(theme.label || t("edit.temaPadrao"), theme.id));
  });
}
