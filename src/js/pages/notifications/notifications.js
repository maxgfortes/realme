import { t } from "/src/i18n/i18n.js";
import { db, auth } from "../../../config/config.js";
import "/src/config/authGuard.js";
import "/src/shared/desktopAlert.js";
import "/src/shared/push.js";
import "/src/shared/nav-pic.js";

import {
    collection,
    query,
    where,
    orderBy,
    limit,
    onSnapshot,
    doc,
    getDoc,
    updateDoc,
    Timestamp
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import {
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

import { formatDate } from "./formatDate.js";
import { getUser } from "./getUser.js";
import { getNotificationMessage } from "./notificationMessages.js";
import { groupByDay } from "./groupByDay.js";
import { deleteNotification } from "./deleteNotification.js";
import {
    acceptFriendRequest,
    declineFriendRequest,
    subscribeFriendRequests,
    unsubscribeFriendRequestsListener,
    isRequestPending,
    onPendingRequests
} from "./friendRequests.js";
import { enableSwipe } from "./swipe.js";


const notificationsList = document.querySelector("#notifications-list");


const defaultAvatar = "../public/img/default.jpg";

const POSTS_CACHE_KEY = "realme.notifPosts.v1";

function readPostsCache() {
    try {
        return JSON.parse(localStorage.getItem(POSTS_CACHE_KEY) || "{}") || {};
    } catch {
        return {};
    }
}

const posts = readPostsCache();

function savePostsCache() {
    try {
        const entries = Object.entries(posts).slice(-200);
        localStorage.setItem(POSTS_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
    } catch {}
}

function compactPost(data) {
    const first = Array.isArray(data.imgs) ? data.imgs[0] : null;
    const url = typeof first === "string" ? first : first?.poster || first?.url || data.img || "";

    return url ? { imgs: [{ url }] } : {};
}

function escapeHTML(value) {
    const area = document.createElement("div");
    area.textContent = value ?? "";
    return area.innerHTML.replace(/"/g, "&quot;");
}

const pageSize = 50;


const finishList = document.querySelector("#notificationsContainer .finish-list");

let renderedSignature = "";

const maxAgeDays = 30;


let unsubscribeNotifications = null;

let currentLimit = pageSize;

let hasMore = false;

let isLoadingMore = false;

let subscriptionToken = 0;

let sentinelObserver = null;


const unreadIds = new Set();


function renderEmpty() {

    notificationsList.innerHTML = `
        <div class="nt-empty">
            <p class="nt-empty-title">${t("notif.emptyTitle")}</p>
            <p class="nt-empty-sub">${t("notif.emptySub")}</p>
        </div>
    `;
}


async function getPost(postId) {

    if (!postId) {
        return null;
    }


    if (postId in posts) {
        return posts[postId];
    }


    const postReference =
        doc(
            db,
            "posts",
            postId
        );


    const postResult =
        await getDoc(
            postReference
        ).catch(() => null);


    posts[postId] = postResult?.exists() && postResult.data().visible !== false ? compactPost(postResult.data()) : null;
    savePostsCache();

    return posts[postId];
}


function createNotification(
    notification,
    user,
    post,
    meUid
) {

    const item =
        document.createElement("div");


    item.classList.add(
        "notification-item"
    );


    if (unreadIds.has(notification.id)) {
        item.classList.add(
            "unread"
        );
    }


    item.dataset.notificationId =
        notification.id;


    let message =
        getNotificationMessage(
            notification.type
        );


    if (notification.type === "comment") {

        message = `
            <span class="notification-action">
                ${t("notif.commentedWith")}
            </span>

            <span class="notification-comment">
                "${escapeHTML(notification.message)}"
            </span>
        `;
    }



    const date =
        formatDate(
            notification.createdAt
        );


        let preview = "";

        if (post) {

            if (post.imgs) {

                if (post && post.imgs && post.imgs.length > 0) {

                    preview = `
                        <div class="notification-social">

                            <div class="post-preview">

                                <img
                                    src="${post.imgs[0].url}"
                                    alt="${t("notif.postAlt")}"
                                    onerror="this.parentElement.style.display='none'"
                                >

                            </div>

                        </div>
                    `;
                }

            }
        }


    let actions = "";

    if (notification.type === "friend_request") {
        actions = `
            <div class="notification-friend-actions">
                <button class="friend-request-btn" type="button">${t("common.accept")}</button>
                <button class="friend-request-btn sec" type="button">×</button>
            </div>
        `;
    }


    item.innerHTML = `

        <div class="notification-item-content">

            <div class="notification-user-pfp" style="cursor: pointer;">

                <img
                    src="${user.userphoto}"
                    alt="${escapeHTML(user.username)}"
                    onerror="this.onerror=null; this.src='${defaultAvatar}'"
                >

            </div>


            <div class="notification-body">

                <div class="notification-content">

                    <span class="notification-name" data-uid="${notification.fromUid}" style="cursor: pointer;">
                        ${escapeHTML(user.username)}
                    </span>

                    ${message}

                    <span class="notification-date">
                        ${date}
                    </span>

                </div>

                ${actions}

            </div>


            ${preview}

        </div>


        <div class="notification-item-options">

            <button
                class="item-btn delete"
                type="button"
            >

                <svg viewBox="0 0 512 512" xmlns="http://www.w3.org/2000/svg"><g id="SVGRepo_bgCarrier" stroke-width="0"></g><g id="SVGRepo_tracerCarrier" stroke-linecap="round" stroke-linejoin="round"></g><g id="SVGRepo_iconCarrier"><path d="M432,144,403.33,419.74A32,32,0,0,1,371.55,448H140.46a32,32,0,0,1-31.78-28.26L80,144" style="fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:32px"></path><rect x="32" y="64" width="448" height="80" rx="16" ry="16" style="fill:none;;stroke-linecap:round;stroke-linejoin:round;stroke-width:32px"></rect><line x1="312" y1="240" x2="200" y2="352" style="fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:32px"></line><line x1="312" y1="352" x2="200" y2="240" style="fill:none;stroke-linecap:round;stroke-linejoin:round;stroke-width:32px"></line></g></svg>
          

                </svg>

            </button>

        </div>
    `;


    function goToProfile() {
        window.location.href = "profile.html?uid=" + notification.fromUid;
    }


    const nameElement =
        item.querySelector(".notification-name");

    const pfpElement =
        item.querySelector(".notification-user-pfp");

    nameElement.addEventListener("click", goToProfile);
    pfpElement.addEventListener("click", goToProfile);


    if (notification.type === "friend_request") {

        const acceptButton =
            item.querySelector(".friend-request-btn");

        const declineButton =
            item.querySelector(".friend-request-btn.sec");

        const actionsArea = item.querySelector(".notification-friend-actions");

        item.dataset.requestFrom = notification.fromUid;
        actionsArea.hidden = !isRequestPending(notification.fromUid);

        async function respond(action) {
            acceptButton.disabled = true;
            declineButton.disabled = true;

            try {
                await action(notification.fromUid, meUid);
                deleteNotification(notification.id);
                item.remove();
            } catch (error) {
                console.error(error);
                acceptButton.disabled = false;
                declineButton.disabled = false;
                actionsArea.hidden = !isRequestPending(notification.fromUid);
            }
        }

        acceptButton.addEventListener("click", () => respond(acceptFriendRequest));
        declineButton.addEventListener("click", () => respond(declineFriendRequest));
    }


    enableSwipe(item, function() {
        deleteNotification(notification.id);
    });


    return item;
}


function cacheKey(uid) {
    return "rm_notifications_cache_" + uid;
}


function saveNotificationsCache(uid, resolvedList) {

    try {

        const serializable = resolvedList.map(function(item) {

            return {
                notification: {
                    ...item.notification,
                    createdAt: item.notification.createdAt
                        ? item.notification.createdAt.toISOString()
                        : null
                },
                user: item.user,
                post: item.post
            };
        });

        localStorage.setItem(
            cacheKey(uid),
            JSON.stringify(serializable)
        );

    } catch (error) {
        console.log("notifications.js: não foi possivel salvar o cache.", error);
    }
}


function loadNotificationsCache(uid) {

    try {

        const raw = localStorage.getItem(cacheKey(uid));

        if (!raw) {
            return null;
        }

        const parsed = JSON.parse(raw);

        return parsed.map(function(item) {

            return {
                notification: {
                    ...item.notification,
                    createdAt: item.notification.createdAt
                        ? new Date(item.notification.createdAt)
                        : null
                },
                user: item.user,
                post: item.post
            };
        });

    } catch (error) {
        console.log("notifications.js: não foi possivel ler o cache", error);
        return null;
    }
}


async function resolveNotification(notification) {

    const user =
        await getUser(
            notification.fromUid
        );


    let post = null;


    if (notification.postId) {

        post =
            await getPost(
                notification.postId
            );
    }


    return {
        notification: notification,
        user: user,
        post: post
    };
}


function renderResolvedNotifications(resolvedList, uid) {

    const signature = JSON.stringify([hasMore, resolvedList.map(function(item) {
        return [item.notification.id, item.user.username, item.user.userphoto, Boolean(item.post)];
    })]);

    finishList?.classList.remove("waiting");

    if (signature === renderedSignature && notificationsList.childElementCount) {
        return;
    }

    renderedSignature = signature;
    sentinelObserver?.disconnect();
    sentinelObserver = null;

    notificationsList.innerHTML = "";


    if (resolvedList.length === 0) {
        renderEmpty();
        return;
    }


    const resolvedById = {};

    resolvedList.forEach(function(item) {
        resolvedById[item.notification.id] = item;
    });


    const notifications =
        resolvedList.map(function(item) {
            return item.notification;
        });


    const grouped =
        groupByDay(notifications);


    for (const label of grouped.order) {

        const groupTitle =
            document.createElement("div");

        groupTitle.classList.add(
            "notification-group-title"
        );

        groupTitle.textContent = label;

        notificationsList.appendChild(groupTitle);


        for (const notification of grouped.groups[label]) {

            const resolved = resolvedById[notification.id];

            const notificationElement =
                createNotification(
                    notification,
                    resolved.user,
                    resolved.post,
                    uid
                );


            notificationsList.appendChild(
                notificationElement
            );
        }
    }


    watchSentinel(uid);
}


function loadMore(uid) {

    if (!hasMore || isLoadingMore) {
        return;
    }

    isLoadingMore = true;

    currentLimit += pageSize;

    subscribeNotifications(uid);
}

function watchSentinel(uid) {

    if (!hasMore) {
        return;
    }

    const sentinel =
        document.createElement("div");

    sentinel.classList.add(
        "notifications-sentinel"
    );

    sentinel.style.height = "60px";

    notificationsList.appendChild(sentinel);

    sentinelObserver =
        new IntersectionObserver(function(entries) {

            if (entries[0].isIntersecting) {
                loadMore(uid);
            }
        });

    sentinelObserver.observe(sentinel);
}


function renderLoading() {
    notificationsList.innerHTML = `<div class="loading-gif-area"><img class="loading-gif" src="/public/img/loading.gif" alt=""></div>`;
    finishList?.classList.add("waiting");
}

onPendingRequests(() => {
    notificationsList.querySelectorAll("[data-request-from]").forEach(item => {
        item.querySelector(".notification-friend-actions").hidden = !isRequestPending(item.dataset.requestFrom);
    });
});


function loadNotifications(uid) {

    currentLimit = pageSize;
    hasMore = false;
    isLoadingMore = false;

    const cached = loadNotificationsCache(uid);

    if (cached) {
        renderResolvedNotifications(cached, uid);
    } else {
        renderLoading();
    }

    subscribeNotifications(uid);
}


function subscribeNotifications(uid) {

    const date =
        new Date();


    date.setDate(
        date.getDate() - maxAgeDays
    );


    const notificationsReference =
        collection(
            db,
            "notifications"
        );


    const notificationsQuery =
        query(

            notificationsReference,

            where(
                "toUid",
                "==",
                uid
            ),

            where(
                "visible",
                "!=",
                false
            ),

            where(
                "createdAt",
                ">=",
                Timestamp.fromDate(date)
            ),

            orderBy(
                "createdAt",
                "desc"
            ),

            limit(currentLimit)
        );


    if (unsubscribeNotifications) {
        unsubscribeNotifications();
        unsubscribeNotifications = null;
    }


    const token = ++subscriptionToken;


    unsubscribeNotifications =
        onSnapshot(
            notificationsQuery,
            async function(result) {

                const notifications = [];
                


                for (
                    const notificationDocument
                    of result.docs
                ) {

                    const notificationData =
                        notificationDocument.data();


                    const notification = {

                        id:
                            notificationDocument.id,

                        ...notificationData

                    };

                    if (
                        notification.createdAt
                    ) {

                        notification.createdAt =
                            notification.createdAt.toDate();
                    }


                    if (!notification.read) {
                        unreadIds.add(notification.id);

                        updateDoc(
                            doc(db, "notifications", notification.id),
                            { read: true }
                        );
                    }


                    notifications.push(notification);
                }

                if (result.empty && result.metadata.fromCache) {
                    return;
                }

                const resolvedList =
                    await Promise.all(
                        notifications.map(resolveNotification)
                    );


                if (token !== subscriptionToken) {
                    return;
                }

                hasMore = result.size >= currentLimit;

                isLoadingMore = false;


                renderResolvedNotifications(resolvedList, uid);

                saveNotificationsCache(uid, resolvedList.slice(0, pageSize));
            },
            function(error) {
                console.error("notifications.js", error);
                finishList?.classList.remove("waiting");
                if (notificationsList.querySelector(".loading-gif-area")) renderEmpty();
            }
        );
}

onAuthStateChanged(
    auth,
    function(user) {

        if (unsubscribeNotifications) {
            unsubscribeNotifications();
            unsubscribeNotifications = null;
        }

        if (!user) {
            renderEmpty();
            unsubscribeFriendRequestsListener();
            return;
        }

        loadNotifications(
            user.uid
        );

        subscribeFriendRequests(
            user.uid
        );
    }
);