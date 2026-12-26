import { t } from "/src/i18n/i18n.js";
import { createPhoto } from "./photo.js";
import { closeSendList, openSendList } from "./sendList.js";

const openBtn = document.getElementById("openQuickShare");
const closeBtn = document.getElementById("closeQuickShare");
const quickShareArea = document.getElementById("quickShareArea");
const listPage = document.getElementById("listPage");
const quickPreview = document.getElementById("quickSharePreview");
const flashBtn = document.getElementById("flashQuickShare");
const photoBtn = document.getElementById("takeQuickShare");
const switchBtn = document.getElementById("camQuickShare");
const blocked = document.getElementById("quickShareBlocked");
const fallbackInput = document.getElementById("quickShareFile");

const STOP_DELAY_MS = 300;

let stream = null;
let currentCamera = "environment";
let flashEnabled = false;
let session = 0;
let taking = false;

const isOpen = () => quickShareArea.classList.contains("active");

function stopCamera() {
    stream?.getTracks().forEach(track => track.stop());
    stream = null;
    quickPreview.srcObject = null;
    flashEnabled = false;
    flashBtn.classList.remove("active");
}

async function startCamera() {
    const current = ++session;

    stopCamera();
    blocked.hidden = true;
    photoBtn.disabled = true;
    flashBtn.disabled = true;

    try {
        const next = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: currentCamera, width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false
        });

        if (current !== session || !isOpen()) {
            next.getTracks().forEach(track => track.stop());
            return;
        }

        stream = next;
        quickPreview.classList.toggle("mirrored", currentCamera === "user");
        quickPreview.srcObject = stream;
        await quickPreview.play();

        flashBtn.disabled = !stream?.getVideoTracks()[0]?.getCapabilities?.().torch;
        photoBtn.disabled = false;
    } catch (error) {
        if (current !== session) return;

        console.error("[relance] câmera", error);
        blocked.hidden = false;
    }
}

async function toggleFlash() {
    const track = stream?.getVideoTracks()[0];
    if (!track) return;

    try {
        await track.applyConstraints({ advanced: [{ torch: !flashEnabled }] });
        flashEnabled = !flashEnabled;
        flashBtn.classList.toggle("active", flashEnabled);
    } catch (error) {
        console.error("[relance] flash", error);
    }
}

function openCamera() {
    listPage.classList.add("quick-share-open");
    quickShareArea.classList.add("active");
    quickShareArea.inert = false;
    startCamera();
}

function closeCamera() {
    session++;
    listPage.classList.remove("quick-share-open");
    quickShareArea.classList.remove("active");
    quickShareArea.inert = true;
    closeSendList();
    setTimeout(() => {
        if (!isOpen()) stopCamera();
    }, STOP_DELAY_MS);
}

async function takePhoto() {
    if (taking || !stream || !quickPreview.videoWidth) return;
    taking = true;

    try {
        const photo = await createPhoto(quickPreview, quickPreview.videoWidth, quickPreview.videoHeight, currentCamera === "user");
        openSendList(photo, closeCamera);
    } catch (error) {
        console.error("[relance] foto", error);
    } finally {
        taking = false;
    }
}

fallbackInput.addEventListener("change", async () => {
    const file = fallbackInput.files[0];
    fallbackInput.value = "";
    if (!file) return;

    const image = new Image();
    const url = URL.createObjectURL(file);

    try {
        image.src = url;
        await image.decode();
        openSendList(await createPhoto(image, image.naturalWidth, image.naturalHeight, false), closeCamera);
    } catch (error) {
        console.error("[relance] foto", error);
        blocked.querySelector("p").textContent = t("quickShare.photoError");
    } finally {
        URL.revokeObjectURL(url);
    }
});

document.addEventListener("visibilitychange", () => {
    if (!isOpen()) return;

    if (document.hidden) {
        session++;
        stopCamera();
    } else {
        startCamera();
    }
});

blocked.querySelector("button").addEventListener("click", () => fallbackInput.click());
openBtn.addEventListener("click", openCamera);
closeBtn.addEventListener("click", closeCamera);
flashBtn.addEventListener("click", toggleFlash);
photoBtn.addEventListener("click", takePhoto);
switchBtn.addEventListener("click", () => {
    currentCamera = currentCamera === "environment" ? "user" : "environment";
    startCamera();
});
