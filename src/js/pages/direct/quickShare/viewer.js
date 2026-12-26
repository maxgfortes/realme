import { t } from "/src/i18n/i18n.js";
import { sendToChat } from "/src/shared/directMessages.js";
import { getUserSummary } from "/src/shared/userSummary.js";
import { finishQuickShare, openQuickShare } from "./api.js";

const CLOSE_MS = 280;
const GONE_MS = 1600;
const ABANDONED_MS = 10 * 60 * 1000;
const CLOSE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19"/></svg>';
const SAVE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12.500M6.500 10.500 12 16l5.500-5.500M4 20.500h16"/></svg>'.replace(/00\b/g, "");
const SAVED_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';

const finished = new Set();
let viewer = null;

function build() {
    const area = document.createElement("div");

    area.className = "relance-viewer";
    area.setAttribute("role", "dialog");
    area.setAttribute("aria-modal", "true");
    area.setAttribute("aria-label", t("quickShare.name"));
    area.innerHTML = `
        <div class="relance-frame">
            <img class="relance-blur" alt="">
            <img class="relance-photo" alt="" draggable="false">
            <div class="relance-status"><img class="loading-gif" src="/public/img/loading.gif" alt=""></div>
            <div class="relance-top">
                <img class="relance-pfp" alt="">
                <span class="relance-name"></span>
                <button class="relance-close" type="button">${CLOSE_ICON}</button>
            </div>
        </div>
        <form class="relance-bottom" data-keyboard-lift>
            <input class="relance-reply" type="text" maxlength="500" autocomplete="off" enterkeyhint="send">
            <button class="relance-save" type="button" disabled>${SAVE_ICON}</button>
        </form>
    `;
    area.querySelector(".relance-close").setAttribute("aria-label", t("quickShare.close"));
    area.querySelector(".relance-save").setAttribute("aria-label", t("quickShare.save"));
    area.querySelector(".relance-reply").placeholder = t("quickShare.reply");
    area.addEventListener("contextmenu", event => event.preventDefault());

    return area;
}

function finish(id, save, options) {
    if (finished.has(id)) return Promise.resolve();
    finished.add(id);

    return finishQuickShare(id, save, options).catch(error => {
        finished.delete(id);
        throw error;
    });
}

function close() {
    const current = viewer;
    if (!current || current.saving) return;

    viewer = null;
    if (current.opened && !current.saved) finish(current.id, false).catch(error => console.error("[relance]", error));

    current.area.classList.remove("active");
    setTimeout(() => current.area.remove(), CLOSE_MS);
}

async function save(current, button) {
    if (current.saving || current.saved) return;

    current.saving = true;
    button.disabled = true;

    try {
        await finish(current.id, true);
        current.saved = true;
        button.innerHTML = SAVED_ICON;
        button.classList.add("saved");
        button.setAttribute("aria-label", t("quickShare.saved"));
    } catch (error) {
        console.error("[relance]", error);
        button.disabled = false;
        current.input.placeholder = t("quickShare.saveError");
    } finally {
        current.saving = false;
    }
}

async function reply(current) {
    const content = current.input.value.trim();
    if (!content) return;

    current.input.value = "";

    try {
        await sendToChat(current.chatId, {
            content,
            replyTo: { id: current.id, content: "", sender: current.sender, type: "quickshare" }
        }, content);
        current.input.placeholder = t("quickShare.replied");
    } catch (error) {
        console.error("[relance]", error);
        current.input.value = content;
    }
}

export async function viewQuickShare(message, chatId) {
    if (viewer) return;

    const area = build();
    const current = viewer = { id: message.id, chatId, sender: message.sender, area, input: area.querySelector(".relance-reply") };
    const photo = area.querySelector(".relance-photo");
    const status = area.querySelector(".relance-status");
    const saveButton = area.querySelector(".relance-save");

    area.querySelector(".relance-blur").src = message.blur || "/public/img/default.jpg";
    area.querySelector(".relance-close").addEventListener("click", close);
    saveButton.addEventListener("click", () => save(current, saveButton));
    area.querySelector("form").addEventListener("submit", event => {
        event.preventDefault();
        reply(current);
    });
    getUserSummary(message.sender).then(person => {
        area.querySelector(".relance-pfp").src = person?.photo || "/public/img/default.jpg";
        area.querySelector(".relance-name").textContent = person?.name || t("common.user");
    });

    document.body.append(area);
    void area.offsetWidth;
    area.classList.add("active");

    try {
        const image = await openQuickShare(message.id);

        current.opened = true;
        if (viewer !== current) {
            finish(current.id, false).catch(error => console.error("[relance]", error));
            return;
        }

        photo.src = image;
        await photo.decode().catch(() => null);
        area.classList.add("ready");
        saveButton.disabled = false;
    } catch (error) {
        console.error("[relance]", error);
        status.textContent = t(error.message === "GONE" ? "quickShare.gone" : "quickShare.openError");
        setTimeout(() => {
            if (viewer === current) close();
        }, GONE_MS);
    }
}

export function clearAbandoned(messages, myUid) {
    messages.forEach(message => {
        const openedAt = message.openedAt?.toMillis?.();

        if (message.type !== "quickshare" || !message.opened || message.sender === myUid || viewer?.id === message.id) return;
        if (openedAt && Date.now() - openedAt > ABANDONED_MS) finish(message.id, false).catch(() => null);
    });
}

document.addEventListener("keydown", event => {
    if (event.key === "Escape") close();
});

window.addEventListener("pagehide", () => {
    if (viewer?.opened && !viewer.saved && !viewer.saving) finish(viewer.id, false, { keepalive: true }).catch(() => null);
});
