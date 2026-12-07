import { db } from "../../../../config/config.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

const logo = document.getElementById("logo");

async function checkServerEvents() {
    const docRef = doc(db, "specialEvents", "christmas");
    const docSnap = await getDoc(docRef);

    if (!docSnap.exists()) return;

    const data = docSnap.data();
    const now = new Date();

    const startDate = data.startDate.toDate();
    const endDate = data.endDate.toDate();

    if (now >= startDate && now <= endDate) {
        renderCustomLogo();
    }
}

function renderCustomLogo() {
    logo.classList.add("xmas");
}

checkServerEvents();
