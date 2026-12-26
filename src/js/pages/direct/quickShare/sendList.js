import { t } from "/src/i18n/i18n.js";
import { loadFriends } from "/src/shared/sharePost/recipients.js";
import { sendQuickShare } from "./api.js";

const MAX_SELECTED = 30;
const DONE_MS = 900;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const LOADING = '<div class="loading-gif-area"><img class="loading-gif" src="/public/img/loading.gif" alt=""></div>';

const page = document.getElementById("sendQuickSharePage");
const list = document.getElementById("quickShareUsers");
const summary = document.getElementById("quickShareSummary");
const sendButton = document.getElementById("sendQuickShare");
const footer = sendButton.closest(".share-send-confirm-area");

const selected = new Map();
let photo = null;
let onSent = null;
let session = 0;
let sending = false;

const firstName = name => String(name || "").split(" ")[0] || t("common.user");

function showSummary() {
    const names = [...selected.values()].map(firstName);

    footer.classList.toggle("active", names.length > 0);
    sendButton.disabled = !names.length || sending;

    if (!names.length) return;
    if (names.length === 1) summary.textContent = t("quickShare.toOne", { name: names[0] });
    else if (names.length === 2) summary.textContent = t("quickShare.toTwo", { first: names[0], second: names[1] });
    else summary.textContent = t("quickShare.toMany", { first: names[0], second: names[1], count: names.length - 2 });
}

function createRow(person) {
    const row = document.createElement("button");
    const picture = document.createElement("span");
    const image = document.createElement("img");
    const name = document.createElement("span");
    const check = document.createElement("span");

    row.type = "button";
    row.className = "share-user-item";
    row.setAttribute("aria-pressed", "false");
    picture.className = "share-item-pfp";
    image.alt = "";
    image.src = person.photo || "/public/img/default.jpg";
    image.onerror = () => {
        image.onerror = null;
        image.src = "/public/img/default.jpg";
    };
    name.className = "share-user-name";
    name.textContent = person.name || t("common.user");
    check.className = "share-user-check";
    check.innerHTML = CHECK;
    picture.append(image);
    row.append(picture, name, check);

    row.addEventListener("click", () => {
        if (sending) return;

        if (selected.has(person.uid)) selected.delete(person.uid);
        else if (selected.size < MAX_SELECTED) selected.set(person.uid, person.name);

        row.setAttribute("aria-pressed", String(selected.has(person.uid)));
        showSummary();
    });

    return row;
}

function showNotice(text) {
    const notice = document.createElement("div");

    notice.className = "quick-share-notice";
    notice.textContent = text;
    list.replaceChildren(notice);
}

export async function openSendList(nextPhoto, whenSent) {
    const current = ++session;

    photo = nextPhoto;
    onSent = whenSent;
    sending = false;
    selected.clear();
    showSummary();
    list.innerHTML = LOADING;
    page.classList.add("active");
    page.inert = false;

    try {
        const friends = await loadFriends();
        if (current !== session) return;

        if (friends.length) list.replaceChildren(...friends.map(createRow));
        else showNotice(t("quickShare.noFriends"));
    } catch (error) {
        console.error("[relance]", error);
        if (current === session) showNotice(t("quickShare.listError"));
    }
}

export function closeSendList() {
    session++;
    photo = null;
    list.replaceChildren();
    page.classList.remove("active");
    page.inert = true;
}

sendButton.addEventListener("click", async () => {
    if (sending || !selected.size || !photo) return;

    const current = session;
    sending = true;
    sendButton.disabled = true;
    sendButton.classList.add("sending");
    summary.textContent = t("share.sending");

    try {
        await sendQuickShare({ ...photo, to: [...selected.keys()] });
        if (current !== session) return;

        summary.textContent = t("quickShare.sent");
        setTimeout(() => {
            if (current === session) onSent?.();
        }, DONE_MS);
    } catch (error) {
        console.error("[relance]", error);
        if (current !== session) return;

        sending = false;
        sendButton.disabled = false;
        summary.textContent = t(error.message === "TOO_MANY" ? "quickShare.tooMany" : "quickShare.sendError");
    } finally {
        sendButton.classList.remove("sending");
    }
});

document.getElementById("quickShareBack").addEventListener("click", closeSendList);
