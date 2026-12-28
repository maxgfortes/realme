import { t } from "/src/i18n/i18n.js";
import { db, auth } from "../../../../config/config.js";
import { postSegments } from "./postPath.js";
import { submitReport } from "/src/shared/report.js";
import { openActionSheet } from "/src/shared/actionSheet.js";
import { announceVisibility, canArchive, isArchived, setArchived } from "/src/shared/archivedPosts.js";

import {
    doc,
    deleteDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

let selectedPostId = null;
let actionType = null;
let overlay = null;
let title = null;
let text = null;
let confirmBtn = null;
let cancelBtn = null;

function createAlert() {
    if (overlay) return;

    document.body.insertAdjacentHTML("beforeend", `
        <div class="overlay-alert" id="overlayAlert">
            <div class="alert-box">
                <div class="alert-area">
                    <div class="alert-title"></div>
                    <div class="alert-text"></div>
                </div>
                <div class="alert-actions">
                    <button class="alert-btn" id="cancelAlertBtn">${t("common.cancel")}</button>
                    <button class="alert-btn critic-btn" id="confirmAlertBtn"></button>
                </div>
            </div>
        </div>
    `);

    overlay = document.querySelector(".overlay-alert");
    title = overlay.querySelector(".alert-title");
    text = overlay.querySelector(".alert-text");
    confirmBtn = overlay.querySelector("#confirmAlertBtn");
    cancelBtn = overlay.querySelector("#cancelAlertBtn");

    setupAlert();
}

const ALERTS = {
    delete: { title: "post.deleteTitle", text: "post.deleteText", confirm: "common.delete", critical: true },
    archive: { title: "post.archiveTitle", text: "post.archiveText", confirm: "post.archive" },
    restore: { title: "post.restoreTitle", text: "post.restoreText", confirm: "post.restore" },
    report: { title: "post.reportTitle", text: "post.reportText", confirm: "post.report", critical: true }
};

function showAlert(type, postId) {
    createAlert();

    const alert = ALERTS[type];

    selectedPostId = postId;
    actionType = type;
    title.textContent = t(alert.title);
    text.textContent = t(alert.text);
    confirmBtn.textContent = t(alert.confirm);
    confirmBtn.classList.toggle("critic-btn", Boolean(alert.critical));

    overlay.classList.add("active");
}

function closeAlert() {
    overlay.classList.remove("active");
    selectedPostId = null;
    actionType = null;
}

function removeCards(postId) {
    document.querySelectorAll(`.post-card-new[data-post-id="${CSS.escape(postId)}"]`).forEach(card => {
        card.classList.add("hidden");
        setTimeout(() => card.remove(), 1000);
    });
}

async function runAction(type, postId) {
    if (type === "delete") {
        await deleteDoc(doc(db, ...postSegments(postId)));
        announceVisibility(postId, false);
    } else {
        await setArchived(postId, type === "archive");
    }

    removeCards(postId);
}

async function openOwnerMenu(postId) {
    const archived = isArchived(postId);
    const actions = [{ id: "delete", label: t("post.deleteTitle"), critical: true }];

    if (canArchive(postId)) {
        actions.unshift(archived
            ? { id: "restore", label: t("post.restore") }
            : { id: "archive", label: t("post.archive") });
    }

    const action = await openActionSheet(actions);
    if (action) showAlert(action, postId);
}

function setupAlert() {
    cancelBtn.addEventListener("click", closeAlert);

    confirmBtn.addEventListener("click", async () => {
        if (!selectedPostId) return;

        if (actionType === "report") {
            const postId = selectedPostId;

            confirmBtn.disabled = true;

            try {
                await submitReport("post", postSegments(postId).join("/"));
                text.textContent = t("report.sent");
            } catch (error) {
                console.error("Erro ao denunciar post:", error);
                text.textContent = t("report.error");
            }

            setTimeout(() => {
                confirmBtn.disabled = false;
                closeAlert();
            }, 1400);
            return;
        }

        const type = actionType;

        confirmBtn.disabled = true;

        try {
            await runAction(type, selectedPostId);
            closeAlert();
        } catch (error) {
            console.error("Erro ao alterar post:", error);
            text.textContent = t("post.actionError");
        } finally {
            confirmBtn.disabled = false;
        }
    });
}

document.addEventListener("click", event => {
    const button = event.target.closest(".post-more");

    if (!button) return;

    const postId = button.dataset.postId;
    const creatorId = button.dataset.creatorId;
    const user = auth.currentUser;

    if (!user) return;

    if (user.uid === creatorId) openOwnerMenu(postId);
    else showAlert("report", postId);
});