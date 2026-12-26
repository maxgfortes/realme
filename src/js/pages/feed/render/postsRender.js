import { FEED_ENDPOINT, trackPost } from "/src/shared/algoEvents.js";
import { t } from "/src/i18n/i18n.js";
import { db, auth } from "../../../../config/config.js";

import {
    collection,
    getDocs,
    query,
    orderBy,
    limit,
    startAfter,
    where,
    onSnapshot,
    doc,
    getDoc,
    Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

import {
    escapeHTML,
    formatPostDate,
    buildPostMeta,
    joinNames,
    getCachedCreator,
    getUserName,
    getPostMentions,
    appendPost,
    bindPostInteractions,
    clearPostCaches,
    trackListeners
} from "./postCard.js";

import { openComments } from "./openComments.js";
import { renderActivity, bindActivityClicks } from "./activityCard.js";
import { getFeedTag } from "../feedTag.js";
import { fetchWithLimit } from "/src/shared/fetchWithLimit.js";

let lastPost = null;
let newestFeedTime = 0;
let livePostsUnsubscribe = null;
let liveActivitiesUnsubscribe = null;
let openedPostFromUrl = false;

const TOP_THRESHOLD = 40;
let isLoading = false;
let hasMorePosts = true;
let feedStarted = false;
let eventsUpperBound = null;
let creatorIdsPromise = null;

const PAGE_SIZE = 20;
const RENDER_CHUNK = 4;
const LAST_SEEN_KEY = "feedLastSeen";
const DEFAULT_CREATOR_PHOTO = "/public/img/default.jpg";
const LIVE_ACTIVITY_TYPES = new Set([
    "status_change",
    "profile_update",
    "update_bio",
    "new_location",
    "add_profile_music",
    "update_profile_music",
    "new_friendship",
    "wall_post"
]);

let feedCursor = null;
let useLegacyFeed = false;
let endpointPagesLoaded = 0;

const feed = document.getElementById("feed");
const feedRow = document.getElementById("scroll_page");

const EVENT_ICON_SVG = `<svg aria-label="Conteúdo programado" class="x1lliihq x1n2onr6 x5n08af" fill="currentColor" height="18" role="img" viewBox="0 0 24 24" width="18"><title>Conteúdo programado</title><path fill-rule="evenodd" clip-rule="evenodd" d="M19 2.5H18V2C18 1.44727 17.5523 1 17 1C16.4477 1 16 1.44727 16 2V2.5H8V2C8 1.44727 7.55225 1 7 1C6.44775 1 6 1.44727 6 2V2.5H5C2.79443 2.5 1 4.28223 1 6.47266V19.0273C1 21.2178 2.79443 23 5 23H19C21.2056 23 23 21.2178 23 19.0273V6.47266C23 4.28223 21.2056 2.5 19 2.5ZM5 4.5H6V5C6 5.55273 6.44775 6 7 6C7.55225 6 8 5.55273 8 5V4.5H16V5C16 5.55273 16.4477 6 17 6C17.5523 6 18 5.55273 18 5V4.5H19C20.103 4.5 21 5.38477 21 6.47266V7H3V6.47266C3 5.38477 3.89697 4.5 5 4.5ZM19 21H5C3.89697 21 3 20.1152 3 19.0273V9H21V19.0273C21 20.1152 20.103 21 19 21ZM13 12.5C13 13.0523 12.5523 13.5 12 13.5C11.4477 13.5 11 13.0523 11 12.5C11 11.9477 11.4477 11.5 12 11.5C12.5523 11.5 13 11.9477 13 12.5ZM13 17C13 17.5523 12.5523 18 12 18C11.4477 18 11 17.5523 11 17C11 16.4477 11.4477 16 12 16C12.5523 16 13 16.4477 13 17ZM18 12.5C18 13.0523 17.5523 13.5 17 13.5C16.4477 13.5 16 13.0523 16 12.5C16 11.9477 16.4477 11.5 17 11.5C17.5523 11.5 18 11.9477 18 12.5ZM18 17C18 17.5523 17.5523 18 17 18C16.4477 18 16 17.5523 16 17C16 16.4477 16.4477 16 17 16C17.5523 16 18 16.4477 18 17ZM8 12.5C8 13.0523 7.55231 13.5 7 13.5C6.44775 13.5 6 13.0523 6 12.5C6 11.9477 6.44775 11.5 7 11.5C7.55231 11.5 8 11.9477 8 12.5ZM8 17C8 17.5523 7.55231 18 7 18C6.44775 18 6 17.5523 6 17C6 16.4477 6.44775 16 7 16C7.55231 16 8 16.4477 8 17Z"></path></svg>`;

function getFeedCreatorIds() {
    if (!creatorIdsPromise) {
        const myUid = auth.currentUser.uid;

        creatorIdsPromise = getDocs(collection(db, "users", myUid, "friends"))
            .then(snap => [myUid, ...snap.docs.map(d => d.id)])
            .catch(() => [myUid]);
    }

    return creatorIdsPromise;
}

async function fetchEvents(from, to) {
    const ids = await getFeedCreatorIds();

    const snaps = await Promise.all(ids.map(async id => {
        const constraints = [where("creatorId", "==", id)];

        if (from) constraints.push(where("createAt", ">=", from));
        if (to) constraints.push(where("createAt", "<", to));

        try {
            return await getDocs(
                query(collection(db, "events"), ...constraints, orderBy("createAt", "desc"))
            );
        } catch (error) {
            console.error("Erro ao buscar eventos:", error);
            return null;
        }
    }));

    return snaps.filter(Boolean).flatMap(snap => snap.docs);
}

const GOING_SAMPLE_SIZE = 30;

function shuffle(list) {
    const array = [...list];

    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }

    return array;
}

async function renderEventGoing(graph, goingDocs, isCurrent) {
    const total = goingDocs.length;

    if (total === 0) {
        graph.textContent = t("events.nobodyGoing");
        return;
    }

    const picked = shuffle(goingDocs.slice(0, GOING_SAMPLE_SIZE)).slice(0, 2);

    const names = await Promise.all(
        picked.map(goingDoc => getUserName(goingDoc.data().uid || goingDoc.id))
    );

    if (!isCurrent()) return;

    const parts = names.map(name => `<span>${escapeHTML(name)}</span>`);
    const others = total - names.length;

    if (others > 0) {
        const othersText = t("common.otherPeople", { count: others });
        parts.push(`<span>${othersText}</span>`);
    }

    graph.innerHTML = `${joinNames(parts)} ${t("events.goingVerb", { count: total })}`;
}

function loadEventGoing(eventId) {
    const card = feed.querySelector(`.post-card-new[data-event-id="${CSS.escape(eventId)}"]`);
    const graph = card?.querySelector(".event-card-graph");

    if (!graph) return;

    let version = 0;

    const unsubscribe = onSnapshot(
        collection(db, "events", eventId, "going"),
        snapshot => {
            const current = ++version;

            renderEventGoing(graph, snapshot.docs, () => current === version)
                .catch(error => console.error("Erro ao carregar quem vai:", error));
        },
        error => console.error("Erro ao carregar quem vai:", error)
    );

    trackListeners(card, unsubscribe);
}

function postSelector(postId) {
    return `.post-card-new[data-post-id="${CSS.escape(postId)}"]`;
}

function isFeedAtTop() {
    return !feedRow || feedRow.scrollTop <= TOP_THRESHOLD;
}

function animatePostEnter(element) {
    const height = element.offsetHeight;

    element.classList.add("post-live-enter");
    element.style.height = "0px";
    element.style.opacity = "0";

    void element.offsetHeight;

    element.style.height = `${height}px`;
    element.style.opacity = "1";

    let finished = false;

    const finish = () => {
        if (finished) return;

        finished = true;
        element.classList.remove("post-live-enter");
        element.style.height = "";
        element.style.opacity = "";
    };

    element.addEventListener("transitionend", event => {
        if (event.propertyName === "height") finish();
    });

    setTimeout(finish, 900);
}

function placeAtTop(render) {
    const firstCard = feed.querySelector(".post-card-new");
    const atTop = isFeedAtTop();
    const previousTop = feedRow?.scrollTop || 0;
    const previousHeight = feedRow?.scrollHeight || 0;

    const element = render(firstCard);

    if (!element) return null;

    if (atTop) {
        animatePostEnter(element);
        return element;
    }

    feedRow.scrollTop = previousTop + (feedRow.scrollHeight - previousHeight);

    return element;
}

function insertLivePost(postId, data, creator, mentions) {
    placeAtTop(firstPost => appendPost(feed, {
        postId,
        data,
        creator,
        mentions,
        before: firstPost
    }));
}

function eventSelector(eventId) {
    return `.post-card-new[data-event-id="${CSS.escape(eventId)}"]`;
}

async function insertLiveEvent(eventId) {
    if (!feedStarted || !eventId || feed.querySelector(eventSelector(eventId))) return;

    const snapshot = await getDoc(doc(db, "events", eventId));

    if (!snapshot.exists()) return;

    const data = snapshot.data({ serverTimestamps: "estimate" });
    const creator = await getCachedCreator(data.creatorId || "");

    if (!feedStarted || feed.querySelector(eventSelector(eventId))) return;

    const time = data.createAt?.toMillis ? data.createAt.toMillis() : Date.now();

    placeAtTop(firstCard => renderEvent({
        feed,
        eventId,
        title: data.eventTitle || "",
        creator,
        dateText: formatPostDate(new Date(time)),
        creatorid: data.creatorId || "",
        before: firstCard
    }));

    loadEventGoing(eventId);
}

async function handleLiveActivity(activityDoc) {
    if (!feedStarted) return;

    const data = activityDoc.data({ serverTimestamps: "estimate" });

    if (data.visible === false || !data.actorUid || getFeedTag()) return;

    const allowed = await getFeedCreatorIds();

    if (!allowed.includes(data.actorUid)) return;

    if (data.type === "new_event") {
        await insertLiveEvent(data.eventId);
        return;
    }

    if (!LIVE_ACTIVITY_TYPES.has(data.type)) return;
    if (feed.querySelector(`[data-activity-id="${CSS.escape(activityDoc.id)}"]`)) return;

    const [actor, target] = await Promise.all([
        getCachedCreator(data.actorUid),
        data.targetUid ? getCachedCreator(data.targetUid) : null
    ]);

    if (!feedStarted) return;

    placeAtTop(firstCard => renderActivity(feed, {
        activityId: activityDoc.id,
        type: data.type,
        data,
        actor: { uid: data.actorUid, ...actor },
        target: target && { uid: data.targetUid, ...target },
        time: data.createdAt?.toMillis ? data.createdAt.toMillis() : Date.now(),
        before: firstCard
    }));
}

function startLiveActivities() {
    if (liveActivitiesUnsubscribe || !feed) return;

    liveActivitiesUnsubscribe = onSnapshot(
        query(
            collection(db, "activities"),
            where("createdAt", ">", Timestamp.now()),
            orderBy("createdAt", "desc"),
            limit(20)
        ),
        snapshot => {
            snapshot.docChanges().forEach(change => {
                if (change.type !== "added") return;

                handleLiveActivity(change.doc)
                    .catch(error => console.error("Erro ao inserir atividade nova:", error));
            });
        },
        error => console.error("Erro ao observar atividades:", error)
    );
}

window.addEventListener("realme:event-created", event => {
    insertLiveEvent(event.detail?.id)
        .catch(error => console.error("Erro ao inserir evento novo:", error));
});

async function openSharedPost() {
    const postId = new URLSearchParams(location.search).get("post");

    if (!postId || openedPostFromUrl || !/^[\w-]{1,128}$/.test(postId)) return;

    openedPostFromUrl = true;

    const snapshot = await getDoc(doc(db, "posts", postId)).catch(() => null);
    const data = snapshot?.data();

    if (!data || (data.visible === false && data.creatorid !== auth.currentUser?.uid)) return;

    const [creator, mentions] = await Promise.all([getCachedCreator(data.creatorid || ""), getPostMentions(data)]);

    feed.querySelector(postSelector(postId))?.remove();

    const element = appendPost(feed, { postId, data, creator, mentions, before: feed.querySelector(".post-card-new") });

    feedRow?.scrollTo({ top: element.offsetTop - 70 });
}

async function handleLiveAdded(postDoc) {
    if (!feedStarted || feed.querySelector(postSelector(postDoc.id))) return;

    const data = postDoc.data({ serverTimestamps: "estimate" });

    if (data.visible === false || (data.wallTo && data.wallTo !== data.creatorid)) return;

    const time = data.create?.toMillis ? data.create.toMillis() : Date.now();

    if (time < newestFeedTime || getFeedTag()) return;

    const [creator, mentions] = await Promise.all([
        getCachedCreator(data.creatorid || ""),
        getPostMentions(data)
    ]);

    if (!feedStarted || feed.querySelector(postSelector(postDoc.id))) return;

    newestFeedTime = Math.max(newestFeedTime, time);
    insertLivePost(postDoc.id, data, creator, mentions);
}

function removeFeedElement(element) {
    if (!element?.isConnected) return;

    const rowTop = feedRow?.getBoundingClientRect().top ?? 0;
    const rect = element.getBoundingClientRect();

    if (feedRow && rect.bottom <= rowTop) {
        const previousTop = feedRow.scrollTop;
        const previousHeight = feedRow.scrollHeight;

        element.remove();
        feedRow.scrollTop = previousTop - (previousHeight - feedRow.scrollHeight);
        return;
    }

    element.style.height = `${element.offsetHeight}px`;
    element.classList.add("post-live-leave");

    void element.offsetHeight;

    element.style.height = "0px";
    element.style.opacity = "0";

    setTimeout(() => element.remove(), 450);
}

async function handleLiveRemoved(postId) {
    const element = feed.querySelector(postSelector(postId));

    if (!element) return;

    try {
        const snapshot = await getDoc(doc(db, "posts", postId));

        if (!snapshot.exists() || snapshot.data().visible === false) removeFeedElement(element);
    } catch (error) {
        console.error("Erro ao verificar post removido:", error);
    }
}

function startLivePosts() {
    if (livePostsUnsubscribe || !feed) return;

    let firstSnapshot = true;

    livePostsUnsubscribe = onSnapshot(
        query(collection(db, "posts"), orderBy("create", "desc"), limit(PAGE_SIZE)),
        snapshot => {
            if (firstSnapshot) {
                firstSnapshot = false;
                return;
            }

            snapshot.docChanges().forEach(change => {
                if (change.type === "added") {
                    handleLiveAdded(change.doc)
                        .catch(error => console.error("Erro ao inserir post novo:", error));
                } else if (change.type === "removed") {
                    handleLiveRemoved(change.doc.id);
                } else if (change.doc.data().visible === false) {
                    removeFeedElement(feed.querySelector(postSelector(change.doc.id)));
                }
            });
        },
        error => console.error("Erro ao observar novos posts:", error)
    );
}

function openPostFromUrl() {
    const postId = new URLSearchParams(location.search).get("id");

    if (!postId || openedPostFromUrl) return;

    openedPostFromUrl = true;
    openComments(postId);
}

async function loadLegacyPage() {
    const postsQuery = lastPost
        ? query(collection(db, "posts"), orderBy("create", "desc"), startAfter(lastPost), limit(PAGE_SIZE))
        : query(collection(db, "posts"), orderBy("create", "desc"), limit(PAGE_SIZE));

    const postsSnapshot = await getDocs(postsQuery);
    const postDocs = postsSnapshot.docs.filter(postDoc => {
        const data = postDoc.data();
        return data.visible !== false && (!data.wallTo || data.wallTo === data.creatorid);
    });
    const isLastPage = postsSnapshot.docs.length < PAGE_SIZE;

    if (postsSnapshot.docs.length) {
        lastPost = postsSnapshot.docs[postsSnapshot.docs.length - 1];
    }

    const windowStart = isLastPage
        ? null
        : postsSnapshot.docs[postsSnapshot.docs.length - 1].data().create || null;

    const eventDocs = await fetchEvents(windowStart, eventsUpperBound);

    eventsUpperBound = windowStart;
    hasMorePosts = !isLastPage;

    const items = [
        ...postDocs.map(postDoc => {
            const data = postDoc.data();

            return {
                type: "post",
                id: postDoc.id,
                data,
                creatorid: data.creatorid || "",
                time: data.create ? data.create.toMillis() : 0
            };
        }),
        ...eventDocs.map(eventDoc => {
            const data = eventDoc.data();

            return {
                type: "event",
                id: eventDoc.id,
                data,
                creatorid: data.creatorId || "",
                time: data.createAt ? data.createAt.toMillis() : 0
            };
        })
    ].sort((a, b) => b.time - a.time);

    const creators = await Promise.all(items.map(item => getCachedCreator(item.creatorid)));

    return { items, creators };
}

function readLastSeen() {
    try {
        return Number(localStorage.getItem(LAST_SEEN_KEY)) || 0;
    } catch {
        return 0;
    }
}

function saveLastSeen(time) {
    if (!time || time <= readLastSeen()) return;

    try {
        localStorage.setItem(LAST_SEEN_KEY, String(time));
    } catch {
        return;
    }
}

function toTimestamp(value) {
    return typeof value === "number" ? Timestamp.fromMillis(value) : value || null;
}

function reviveFeedItem(item) {
    const data = { ...(item.data || {}) };

    if (item.type === "event") {
        data.createAt = toTimestamp(data.createAt ?? item.createdAt);
        data.eventDate = toTimestamp(data.eventDate);
    } else {
        data.create = toTimestamp(data.create ?? item.createdAt);
    }

    if (item.type === "activity") {
        return {
            type: "activity",
            id: item.id,
            data: item.data || {},
            creatorid: item.creator?.uid || item.data?.actorUid || "",
            time: item.createdAt || 0,
            creator: {
                uid: item.creator?.uid || item.data?.actorUid || "",
                name: item.creator?.name || t("common.user"),
                photo: item.creator?.photo || DEFAULT_CREATOR_PHOTO
            },
            target: item.target ? {
                uid: item.target.uid,
                name: item.target.name || t("common.user"),
                photo: item.target.photo || DEFAULT_CREATOR_PHOTO
            } : null
        };
    }

    return {
        type: item.type === "event" ? "event" : "post",
        id: item.id,
        data,
        tier: item.tier || "",
        source: item.source || "",
        creatorid: (item.type === "event" ? data.creatorId : data.creatorid) || item.creator?.uid || "",
        time: item.createdAt || 0,
        creator: {
            name: item.creator?.name || t("common.user"),
            photo: item.creator?.photo || DEFAULT_CREATOR_PHOTO
        }
    };
}

async function fetchFeedPage() {
    const user = auth.currentUser;

    if (!user) throw new Error("Usuário não autenticado");

    const token = await user.getIdToken();
    const params = new URLSearchParams({ limit: String(PAGE_SIZE), user_id: user.uid });
    if (getFeedTag()) params.set("tag", getFeedTag());

    if (feedCursor) {
        params.set("cursor", feedCursor);
    } else {
        const lastSeen = readLastSeen();
        if (lastSeen) params.set("since", String(lastSeen));
    }

    const response = await fetchWithLimit(`${FEED_ENDPOINT}?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
    });

    if (!response.ok) throw new Error(`Feed respondeu ${response.status}`);

    return response.json();
}

async function loadEndpointPage() {
    const page = await fetchFeedPage();
    const items = (page.items || []).map(reviveFeedItem);

    feedCursor = page.nextCursor || null;
    hasMorePosts = Boolean(page.hasMore && page.nextCursor);
    endpointPagesLoaded++;

    return { items, creators: items.map(item => item.creator) };
}

const nextFrame = () => new Promise(resolve => {
    if (document.hidden) setTimeout(resolve, 0);
    else requestAnimationFrame(() => setTimeout(resolve, 0));
});

function showNotice(text) {
    const notice = document.createElement("div");
    notice.className = "feed-notice";
    notice.textContent = text;
    feed.replaceChildren(notice);
}

async function renderFeedItems(items, creators) {
    newestFeedTime = Math.max(
        newestFeedTime,
        ...items.filter(item => item.type === "post").map(item => item.time),
        0
    );

    saveLastSeen(newestFeedTime);

    if (!feedStarted) {
        feed.innerHTML = "";
        feedStarted = true;
    }

    if (!items.length) {
        if (getFeedTag() && !feed.childElementCount) showNotice(t("feedMenu.empty"));
        return;
    }

    const postMentions = await Promise.all(
        items.map(item =>
            item.type === "post"
                ? getPostMentions(item.data)
                : null
        )
    );

    for (const [index, item] of items.entries()) {
        if (index && index % RENDER_CHUNK === 0) await nextFrame();
        if (feed.querySelector(`[data-${item.type}-id="${CSS.escape(item.id)}"]`)) continue;

        const dateText = item.time ? formatPostDate(new Date(item.time)) : "";

        if (item.type === "activity") {
            renderActivity(feed, {
                activityId: item.id,
                type: item.data.type,
                data: item.data,
                actor: item.creator,
                target: item.target,
                time: item.time
            });

            continue;
        }

        if (item.type === "event") {
            renderEvent({
                feed,
                eventId: item.id,
                title: item.data.eventTitle || "",
                creator: creators[index],
                dateText,
                creatorid: item.creatorid
            });

            loadEventGoing(item.id);

            continue;
        }

        const element = appendPost(feed, {
            postId: item.id,
            data: item.data,
            creator: creators[index],
            mentions: postMentions[index]
        });

        if (element && item.tier) element.dataset.feedTier = item.tier;
        trackPost(element, item.source);
    }
}

async function loadFeed() {
    if (!feed) return;
    if (isLoading || !hasMorePosts) return;

    isLoading = true;

    try {
        let page = null;

        if (!useLegacyFeed) {
            try {
                page = await loadEndpointPage();
            } catch (error) {
                console.warn("Feed ranqueado indisponível:", error);

                if (endpointPagesLoaded === 0 && getFeedTag()) {
                    showNotice(t("feedMenu.error"));
                    return;
                }

                if (endpointPagesLoaded === 0) useLegacyFeed = true;
                else return;
            }
        }

        if (useLegacyFeed) page = await loadLegacyPage();
        if (!page) return;

        await renderFeedItems(page.items, page.creators);
    } catch (error) {
        console.error("Erro ao carregar feed:", error);
    } finally {
        isLoading = false;

        if (feedStarted) {
            startLivePosts();
            startLiveActivities();
            openPostFromUrl();
            openSharedPost().catch(error => console.error("Erro ao abrir post:", error));
        }
    }
}

export async function refreshFeed() {
    while (isLoading) {
        await new Promise(resolve => setTimeout(resolve, 100));
    }

    lastPost = null;
    feedCursor = null;
    endpointPagesLoaded = 0;
    newestFeedTime = 0;
    hasMorePosts = true;
    feedStarted = false;
    eventsUpperBound = null;
    creatorIdsPromise = null;
    clearPostCaches();

    await loadFeed();
}

if (feedRow) {
    feedRow.addEventListener("scroll", () => {
        const distanceFromBottom =
            feedRow.scrollHeight - feedRow.scrollTop - feedRow.clientHeight;

        const scrollableHeight =
            feedRow.scrollHeight - feedRow.clientHeight;

        const threshold = scrollableHeight * 0.3;

        if (distanceFromBottom <= threshold) {
            loadFeed();
        }
    });
}

function renderEvent({ feed, eventId, title, creator, dateText, creatorid, before = null }) {
    const safeCreatorId = escapeHTML(String(creatorid || ""));
    const profileUrl = `profile.html?uid=${encodeURIComponent(creatorid || "")}`;

    const eventHTML = `
        <div class="post-card-new" data-event-id="${escapeHTML(eventId)}">
            <div class="post-header-new">
                <div class="post-pfp-area post-owner-link" data-profile-uid="${safeCreatorId}">
                    <div class="post-pfp" data-presence-uid="${safeCreatorId}">
                        <img src="${escapeHTML(creator.photo)}" alt="">
                    </div>
                </div>

                <div class="post-header-infos">
                    <div class="post-author-name-area">
                        <a
                            class="post-author-name post-profile-link"
                            href="${profileUrl}"
                            data-profile-uid="${safeCreatorId}"
                        >${escapeHTML(creator.name)}</a>${t("events.createdEvent")}
                    </div>

                    ${buildPostMeta({ dateText })}
                </div>

                <div class="post-more-actions">
                    <button
                        class="post-more"
                        data-event-id="${escapeHTML(eventId)}"
                        data-creator-id="${safeCreatorId}"
                    >
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><rect x="2" y="7" width="20" height="2.5" rx="1.25"></rect><rect x="2" y="15" width="15" height="2.5" rx="1.25"></rect></svg>
                    </button>
                </div>
            </div>

            <div class="event-card-area">
                <div class="event-card">
                    <div class="event-card-top">
                        <div class="event-card-icon-area">
                            ${EVENT_ICON_SVG}
                        </div>
                        <div class="event-card-info">
                            <div class="event-card-label">${t("events.label")}</div>
                            <div class="event-card-title">${escapeHTML(title)}</div>
                        </div>
                    </div>
                    <div class="event-card-bottom">
                        <div class="event-card-graph"></div>
                    </div>
                </div>
            </div>
        </div>
    `;

    if (before && before.parentNode === feed) {
        before.insertAdjacentHTML("beforebegin", eventHTML);
        return before.previousElementSibling;
    }

    feed.insertAdjacentHTML("beforeend", eventHTML);
    return feed.lastElementChild;
}

onAuthStateChanged(auth, user => {
    if (!user) return;
    loadFeed();
});

bindPostInteractions(feed);
bindActivityClicks(feed);