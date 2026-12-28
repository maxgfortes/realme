import { t } from "/src/i18n/i18n.js";
import { auth, db } from "../../../../config/config.js";
import { callCards } from "/src/http/cards.js";
import {
    collection, doc, getCountFromServer, getDoc, getDocs, limit, orderBy, query
} from "/src/http/firestore.js";
import { getPerson, rememberPeople } from "/src/shared/people.js";
import { postSegments } from "./postPath.js";
import { updateLikeIcon } from "./likePost.js";
import { renderLikersFooter } from "./postFooter.js";
import { renderCommentsPreview } from "./commentsPreview.js";

const BATCH = 30;
const WAIT_MS = 30;
const REFRESH_MS = 30 * 1000;

const cards = new Map();
const states = new Map();
const versions = new Map();
const waiting = new Set();
const fresh = new Set();
let timer = null;

const pathOf = postId => postSegments(postId).join("/");

export const likedState = postId => states.get(String(postId))?.liked;

async function readDirect(postId) {
    const path = postSegments(postId);
    const likers = collection(db, ...path, "likers");
    const comments = collection(db, ...path, "coments");
    const [likes, total, first, last, mine] = await Promise.all([
        getCountFromServer(likers),
        getCountFromServer(comments),
        getDocs(query(likers, limit(2))),
        getDocs(query(comments, orderBy("create", "desc"), limit(2))),
        getDoc(doc(db, ...path, "likers", auth.currentUser.uid))
    ]);

    return {
        likes: likes.data().count,
        comments: total.data().count,
        likers: first.docs.map(item => item.id),
        preview: last.docs.map(item => ({ id: item.id, ...item.data() })).reverse(),
        liked: mine.exists()
    };
}

async function paint(postId, state) {
    const elements = [...cards.get(postId) || []];

    elements.forEach(element => {
        element.querySelector(".like-count").textContent = state.likes;
        element.querySelector(".comment-count").textContent = state.comments;
        updateLikeIcon(element, state.liked);
    });

    const isCurrent = () => states.get(postId) === state;
    const people = await Promise.all(state.likers.map(uid => getPerson(uid).catch(() => null)));
    if (!isCurrent()) return;

    const names = people.map(person => person?.fullName || t("common.user"));
    while (names.length < Math.min(2, state.likes)) names.push(t("common.user"));

    await Promise.all(elements.map(element => {
        renderLikersFooter(element, names, state.likes);
        return renderCommentsPreview(element, state.preview, isCurrent);
    }));
}

function apply(postId, state, version) {
    if (versions.get(postId) !== version) return;
    states.set(postId, state);
    paint(postId, state).catch(error => console.error("Erro ao mostrar contadores:", error));
}

async function readBatch(ids, isFresh) {
    const started = new Map(ids.map(id => [id, versions.get(id)]));
    let result = null;

    try {
        result = await callCards("posts", { ids: ids.map(pathOf), fresh: isFresh });
        rememberPeople(result.people);
    } catch {
        result = null;
    }

    ids.forEach(id => {
        const state = result?.posts[pathOf(id)];
        if (state) apply(id, state, started.get(id));
        else readDirect(id).then(value => apply(id, value, started.get(id))).catch(error => console.warn("Contadores indisponíveis:", error.code || error.message));
    });
}

function flush() {
    timer = null;
    if (!auth.currentUser) return;

    const ids = [...waiting].filter(id => cards.has(id));
    waiting.clear();
    const urgent = ids.filter(id => fresh.has(id));
    const normal = ids.filter(id => !fresh.has(id));
    fresh.clear();

    if (urgent.length) readBatch(urgent, true);
    for (let index = 0; index < normal.length; index += BATCH) readBatch(normal.slice(index, index + BATCH), false);
}

function request(postId, isFresh = false) {
    waiting.add(postId);
    if (isFresh) fresh.add(postId);
    timer ??= setTimeout(flush, WAIT_MS);
}

export function refreshPost(postId) {
    const id = String(postId);
    if (!cards.has(id)) return;
    versions.set(id, (versions.get(id) || 0) + 1);
    request(id, true);
}

export function showLike(postId, liked) {
    const id = String(postId);
    const state = states.get(id);
    if (!state || state.liked === liked) return;

    const uid = auth.currentUser?.uid;
    const others = state.likers.filter(item => item !== uid);
    const next = { ...state, liked, likes: Math.max(0, state.likes + (liked ? 1 : -1)), likers: liked && others.length < 2 ? [...others, uid] : others };

    versions.set(id, (versions.get(id) || 0) + 1);
    states.set(id, next);
    paint(id, next).catch(() => {});
}

export function listenPostCount(postId, postElement = document.querySelector(
    `.post-card-new[data-post-id="${CSS.escape(String(postId))}"]`
)) {
    if (!postElement) return () => {};

    const id = String(postId);
    if (!cards.has(id)) cards.set(id, new Set());
    cards.get(id).add(postElement);
    if (states.has(id)) paint(id, states.get(id)).catch(() => {});
    request(id);

    return () => {
        const elements = cards.get(id);
        elements?.delete(postElement);
        if (elements?.size) return;
        cards.delete(id);
        states.delete(id);
    };
}

function onScreen(element) {
    const { top, bottom, width } = element.getBoundingClientRect();
    return element.isConnected && width > 0 && bottom > 0 && top < innerHeight;
}

function refreshVisible() {
    if (document.hidden) return;
    cards.forEach((elements, id) => { if ([...elements].some(onScreen)) request(id); });
}

setInterval(refreshVisible, REFRESH_MS);
document.addEventListener("visibilitychange", refreshVisible);
