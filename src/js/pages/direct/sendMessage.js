import {
    collection,
    addDoc,
    doc,
    updateDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { auth, db } from "../../../config/config.js";
import { t } from "/src/i18n/i18n.js";
import { createAttachMenu } from "/src/shared/attachMenu.js";
import { createStickerPicker } from "/src/shared/stickers/picker.js";
import { sendToChat } from "/src/shared/directMessages.js";
import { consumeReplyingTo } from "./replyState.js";

const input = document.getElementById("dmMsgInput");
const sendBtn = document.getElementById("dmSendBtn");
const chatArea = document.getElementById("dmChatArea");

export async function sendMessage() {
    const chatId = chatArea.dataset.chatId;

    if (!chatId) {
        return;
    }

    const content = input.value.trim();

    if (!content) return;

    const user = auth.currentUser;

    if (!user) {
        return;
    }

    input.value = "";
    input.dispatchEvent(new Event("input"));

    try {
        const messagesRef = collection(db, "chats", chatId, "messages");

        const replyTo = consumeReplyingTo();

        const messageData = {
            content: content,
            sender: user.uid,
            read: false,
            timestamp: serverTimestamp()
        };

        if (replyTo) {
            messageData.replyTo = {
                id: replyTo.id,
                content: replyTo.content,
                sender: replyTo.sender,
                type: replyTo.type
            };
        }

        await addDoc(messagesRef, messageData);

        await updateDoc(doc(db, "chats", chatId), {
            lastMessage: content,
            lastMessageTime: serverTimestamp(),
            lastSender: user.uid
        });
    } catch (error) {
        console.error("Erro ao enviar mensagem:", error);
    }
}

async function sendSticker(sticker) {
    const chatId = chatArea.dataset.chatId;

    if (!chatId || !auth.currentUser) return;

    const reply = consumeReplyingTo();
    const message = { type: "sticker", sticker };

    if (reply) message.replyTo = { id: reply.id, content: reply.content, sender: reply.sender, type: reply.type };

    try {
        await sendToChat(chatId, message, t("dm.sentSticker"));
    } catch (error) {
        console.error("Erro ao enviar figurinha:", error);
    }
}

createAttachMenu({
    photoButton: document.getElementById("img-dm"),
    stickers: createStickerPicker({ before: input.closest(".input-area"), input, onPick: sendSticker })
});

sendBtn.addEventListener("click", sendMessage);