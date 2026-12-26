import { t } from "/src/i18n/i18n.js";
import { messageLabel } from "/src/shared/messageTypes.js";
let currentReply = null;
const listeners = new Set();

function notify() {
    listeners.forEach((callback) => callback(currentReply));
}

function getFirstName(fullName) {
    if (!fullName) return "";

    return String(fullName).trim().split(/\s+/)[0] || "";
}

export function setReplyingTo(message, senderName) {
    currentReply = {
        id: message.id,
        content: messageLabel(message),
        sender: message.sender,
        senderName: getFirstName(senderName) || t("common.user"),
        timestamp: message.timestamp,
        type: message.type || "text"
    };

    notify();
}

export function clearReplyingTo() {
    currentReply = null;
    notify();
}

export function getReplyingTo() {
    return currentReply;
}

export function consumeReplyingTo() {
    const reply = currentReply;
    currentReply = null;
    notify();
    return reply;
}

export function onReplyChange(callback) {
    listeners.add(callback);
    return () => listeners.delete(callback);
}