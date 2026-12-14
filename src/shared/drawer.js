import { onCurrentUser } from "/src/shared/currentUser.js";

const drawer = document.getElementById("drawer");
const appView = document.querySelector(".app-view");
const openDrawerBtn = document.getElementById("openDrawerBtn");
const navbar = document.querySelector(".navbar-bottom");
const welcomeContainer = document.querySelector(".welcome-container");

const pfp = document.getElementById("drawerPfp");
const name = document.getElementById("drawerName");

onCurrentUser(user => {
    if (!user) return;

    if (user.name && name) name.textContent = user.name;
    if (user.photo && pfp && pfp.getAttribute("src") !== user.photo) pfp.src = user.photo;
});

export let drawerOpen = false;

const INTERACTIVE = "button, input, textarea, select, a";
const DIRECTION_THRESHOLD = 2;
const DIRECTION_TOLERANCE = 0.7;
const OPEN_PROGRESS = 0.05;
const STAY_OPEN_PROGRESS = 0.95;

const gesture = {
    pointerId: null,
    startX: 0,
    startY: 0,
    startPosition: 0,
    position: 0,
    width: 0,
    direction: null,
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function setTransition(enabled) {
    const value = enabled ? "" : "none";
    if (drawer) drawer.style.transition = value;
    if (appView) appView.style.transition = value;
}

function moveTo(position) {
    gesture.position = clamp(position, -gesture.width, 0);

    if (drawer) drawer.style.transform = `translateX(${gesture.position}px)`;
    if (appView) appView.style.transform = `translateX(${gesture.position + gesture.width}px)`;
}

function getProgress() {
    return (gesture.position + gesture.width) / gesture.width;
}

function blockNextClick() {
    const block = (event) => event.stopPropagation();
    window.addEventListener("click", block, { capture: true, once: true });
    setTimeout(() => window.removeEventListener("click", block, true), 0);
}

export function setDrawer(open) {
    drawerOpen = open;

    drawer?.classList.toggle("active", open);
    appView?.classList.toggle("drawer-open", open);
    welcomeContainer?.classList.toggle("disable", open);
    navbar?.classList.toggle("disable", open);

    if (open && navbar) navbar.style.transform = "translateY(0)";

    if (drawer) drawer.style.transform = "";
    if (appView) appView.style.transform = "";
}

function endGesture() {
    gesture.pointerId = null;
    setTransition(true);
}

function onPointerDown(event) {
    if (!event.isPrimary) return;
    if (!drawerOpen && event.target.closest(INTERACTIVE)) return;

    gesture.pointerId = event.pointerId;
    gesture.startX = event.clientX;
    gesture.startY = event.clientY;
    gesture.width = drawer.offsetWidth;
    gesture.startPosition = drawerOpen ? 0 : -gesture.width;
    gesture.position = gesture.startPosition;
    gesture.direction = null;

    setTransition(false);
}

function onPointerMove(event) {
    if (event.pointerId !== gesture.pointerId) return;

    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;

    if (!gesture.direction) {
        const moved = Math.max(Math.abs(deltaX), Math.abs(deltaY));
        if (moved < DIRECTION_THRESHOLD) return;

        gesture.direction =
            Math.abs(deltaY) > Math.abs(deltaX) * DIRECTION_TOLERANCE
                ? "vertical"
                : "horizontal";
    }

    if (gesture.direction !== "horizontal") return;

    moveTo(gesture.startPosition + deltaX);

    if (gesture.position > gesture.startPosition && navbar) {
        navbar.style.transform = "translateY(0)";
    }
}

function onPointerUp(event) {
    if (event.pointerId !== gesture.pointerId) return;

    const wasHorizontal = gesture.direction === "horizontal";
    const progress = getProgress();

    endGesture();

    if (!wasHorizontal) {
        setDrawer(drawerOpen);
        return;
    }

    blockNextClick();
    setDrawer(progress > (drawerOpen ? STAY_OPEN_PROGRESS : OPEN_PROGRESS));
}

function onPointerCancel(event) {
    if (event.pointerId !== gesture.pointerId) return;

    endGesture();
    setDrawer(drawerOpen);
}

openDrawerBtn?.addEventListener("click", () => setDrawer(!drawerOpen));

if (drawer) {
    document.body.style.touchAction = "pan-y";

    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
}