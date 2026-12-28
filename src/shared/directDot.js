import { auth, db } from "/src/config/config.js";
import { createSignal } from "/src/shared/createSignal.js";

import {
    collection,
    query,
    where,
    orderBy,
    limit,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const CACHE_KEY = "hasUnreadDm";
const RECENT_MESSAGES = 30;
const RETRY_MS = 3000;

const root = document.documentElement;
const signal = createSignal();
const chats = new Map();

let currentUid = null;
let stopChats = null;

export const onUnreadMessages = signal.subscribe;

function setActive(active) {
    root.classList.toggle("has-unread-dm", active);

    try {
        localStorage.setItem(CACHE_KEY, active ? "1" : "0");
    } catch {}
}

function readCached() {
    try {
        return localStorage.getItem(CACHE_KEY) === "1";
    } catch {
        return false;
    }
}

function isUnread(message, chat) {
    if (!message.sender || message.sender === currentUid || message.type === "system") return false;
    if (chat.isGroup) return (message.timestamp?.toMillis?.() || 0) > chat.readAt;
    return message.read === false;
}

function render() {
    const all = [...chats.values()];
    const ids = new Set();

    chats.forEach((chat, chatId) => {
        chat.messages?.forEach(message => {
            if (isUnread(message.data, chat)) ids.add(`${chatId}/${message.id}`);
        });
    });

    if (ids.size || all.every(chat => chat.messages)) setActive(ids.size > 0);
    if (all.every(chat => chat.messages)) signal.emit({ ids, counts: { messages: ids.size } });
}

function listenMessages(id, chat) {
    const latest = query(
        collection(db, "chats", id, "messages"),
        orderBy("timestamp", "desc"),
        limit(RECENT_MESSAGES)
    );

    return onSnapshot(latest, snapshot => {
        chat.messages = snapshot.docs.map(item => ({ id: item.id, data: item.data() }));
        render();
    }, () => {
        chat.messages = chat.messages || [];
        render();

        if (chat.retried) return;
        chat.retried = true;
        setTimeout(() => {
            if (chats.get(id) === chat) chat.unsubscribe = listenMessages(id, chat);
        }, RETRY_MS);
    });
}

function stop() {
    stopChats?.();
    stopChats = null;
    chats.forEach(chat => chat.unsubscribe?.());
    chats.clear();
}

root.classList.toggle("has-unread-dm", readCached());

onAuthStateChanged(auth, user => {
    stop();
    currentUid = user?.uid || null;

    if (!user) {
        setActive(false);
        signal.emit({ ids: new Set(), counts: {} });
        return;
    }

    stopChats = onSnapshot(
        query(collection(db, "chats"), where("participants", "array-contains", user.uid)),
        snapshot => {
            const ids = new Set(snapshot.docs.map(item => item.id));

            chats.forEach((chat, id) => {
                if (ids.has(id)) return;
                chat.unsubscribe?.();
                chats.delete(id);
            });

            snapshot.docs.forEach(item => {
                const data = item.data();
                const chat = chats.get(item.id) || { messages: null, unsubscribe: null };

                chat.isGroup = data.isGroup === true;
                chat.readAt = Number(data.readBy?.[user.uid]) || 0;

                if (chats.has(item.id)) return;
                chats.set(item.id, chat);
                chat.unsubscribe = listenMessages(item.id, chat);
            });

            if (snapshot.metadata.fromCache && !snapshot.size) return;
            render();
        },
        error => console.error("Erro ao ouvir conversas:", error)
    );
});
