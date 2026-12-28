import { db, auth } from "../../../../config/config.js";
import { postSegments } from "./postPath.js";

import {
    doc,
    getDoc,
    setDoc,
    deleteDoc,
    serverTimestamp
} from "/src/http/firestore.js";

import "./dbClickLike.js";
import { likedState, refreshPost, showLike } from "./postCounters.js";

async function saveLike(postId, liked, write) {
    const before = likedState(postId);
    showLike(postId, liked);

    try {
        await write();
        refreshPost(postId);
    } catch (error) {
        if (before !== undefined) showLike(postId, before);
        throw error;
    }
}

export function likePost(postId) {

    const user = auth.currentUser;

    if (!user) return;

    const userId = user.uid;

    const likeRef = doc(
        db,
        ...postSegments(postId),
        "likers",
        userId
    );

    return saveLike(postId, true, () => setDoc(likeRef, {
        timestamp: serverTimestamp()
    }));
}

export function unlikePost(postId) {

    const user = auth.currentUser;

    if (!user) return;

    const userId = user.uid;

    const likeRef = doc(
        db,
        ...postSegments(postId),
        "likers",
        userId
    );

    return saveLike(postId, false, () => deleteDoc(likeRef));
}

export async function hasLikedPost(postId) {

    const user = auth.currentUser;

    if (!user) return false;

    const known = likedState(postId);

    if (known !== undefined) return known;

    const userId = user.uid;

    const likeRef = doc(
        db,
        ...postSegments(postId),
        "likers",
        userId
    );

    const likeSnapshot = await getDoc(likeRef);

    return likeSnapshot.exists();
}

export function updateLikeIcon(postElement, liked) {

    const outline = postElement.querySelector(".heart-outline");
    const filled = postElement.querySelector(".heart-fill");

    if (liked) {
        outline.classList.add("active");
        filled.classList.add("active");
    } else {
        outline.classList.remove("active");
        filled.classList.remove("active");
    }
}