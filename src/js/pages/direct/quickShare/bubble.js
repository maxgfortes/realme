import { t } from "/src/i18n/i18n.js";
import { viewQuickShare } from "./viewer.js";

const MOVE_LIMIT_PX = 10;
const SAFE_BLUR = /^data:image\/(jpeg|webp|png);base64,[A-Za-z0-9+/=]+$/;
const ICON = '<svg viewBox="22 21.5 52 52" aria-hidden="true"><ellipse cx="48.002" cy="49.524" fill="none" rx="10.444" ry="10.476" stroke="currentColor" stroke-width="3"/><path d="M63.994 69A8.02 8.02 0 0 0 72 60.968V39.456a8.023 8.023 0 0 0-8.01-8.035h-1.749a4.953 4.953 0 0 1-4.591-3.242C56.61 25.696 54.859 25 52.469 25h-8.983c-2.39 0-4.141.695-5.181 3.178a4.954 4.954 0 0 1-4.592 3.242H32.01a8.024 8.024 0 0 0-8.012 8.035v21.512A8.02 8.02 0 0 0 32.007 69Z" fill="none" stroke="currentColor" stroke-width="3"/></svg>';

export function createQuickShareBubble(message, isMine, chatId) {
    const card = document.createElement(isMine ? "div" : "button");
    const image = document.createElement("img");
    const label = document.createElement("span");
    const name = document.createElement("strong");
    const hint = document.createElement("small");
    let start = null;

    card.className = "relance-card";
    image.alt = "";
    image.draggable = false;
    if (SAFE_BLUR.test(message.blur || "")) image.src = message.blur;
    name.textContent = t("quickShare.name");
    hint.textContent = t(isMine ? "quickShare.waiting" : "quickShare.tap");
    label.innerHTML = ICON;
    label.append(name, hint);
    card.append(image, label);

    if (isMine) return card;

    card.type = "button";
    card.addEventListener("pointerdown", event => {
        start = [event.clientX, event.clientY];
    });
    card.addEventListener("click", event => {
        if (start && Math.hypot(event.clientX - start[0], event.clientY - start[1]) > MOVE_LIMIT_PX && event.detail) return;
        viewQuickShare({ ...message }, chatId);
    });

    return card;
}
