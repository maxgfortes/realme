import { auth, db } from "/src/config/config.js";
import { createSignal, countByGroup } from "/src/shared/createSignal.js";

import {
    collection,
    query,
    where,
    limit,
    onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const CACHE_KEY = "hasUnreadNotif";
const LIMIT = 100;
const GROUPS = {
    like: "likes",
    like_comment: "likes",
    like_milestone: "likes",
    note_like: "likes",
    comment: "comments",
    reply: "comments",
    post_mention: "comments",
    mention_post: "comments",
    mention_comment: "comments",
    wall_post: "comments"
};

const root = document.documentElement;
const signal = createSignal();

export const onUnreadNotifications = signal.subscribe;

function setActive(active) {
    root.classList.toggle("has-unread-notif", active);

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

root.classList.toggle("has-unread-notif", readCached());

let unsubscribe = null;

onAuthStateChanged(auth, user => {
    unsubscribe?.();
    unsubscribe = null;

    if (!user) {
        setActive(false);
        signal.emit({ ids: new Set(), counts: {} });
        return;
    }

    unsubscribe = onSnapshot(
        query(
            collection(db, "notifications"),
            where("toUid", "==", user.uid),
            where("read", "==", false),
            limit(LIMIT)
        ),
        snapshot => {
            const unread = snapshot.docs.filter(item => item.data().visible !== false);

            setActive(unread.length > 0);
            if (snapshot.metadata.fromCache && !unread.length) return;

            signal.emit({
                ids: new Set(unread.map(item => item.id)),
                counts: countByGroup(unread, item => GROUPS[item.data().type] || "people")
            });
        },
        error => console.error("Erro ao ouvir notificações:", error)
    );
});
