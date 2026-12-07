
import { db } from "../../../../config/config.js";

import {
    doc,
    getDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const logo = document.getElementById("logo");

const specialEvent = "specialEvents_christmas";
const cacheDuration= 1000 * 60 * 120;

function applyEvent(data) {
    const now = Date.now();

    const startDate = new Date(data.startDate);
    const endDate = new Date(data.endDate);

    if (now >= startDate && now <= endDate) {
        logo.classList.add("xmas");
    } else {
        logo.classList.remove("xmas");
    }
}


function loadCache() {
    try {
        const cached = localStorage.getItem(specialEvent);

        if (!cached) return;

        const { data } = JSON.parse(cached);

        applyEvent(data);
    } catch (error) {
        console.warn(error);
    }
}

async function updateEvents() {
    try {
        const docRef = doc(db, "specialEvents", "christmas");
        const docSnap = await getDoc(docRef);

        if (!docSnap.exists()) return;

        const data = docSnap.data();

        const formattedData = {
            startDate: data.startDate.toDate().toISOString(),
            endDate: data.endDate.toDate().toISOString()
        };

        localStorage.setItem(specialEvent, JSON.stringify({
            data: formattedData,
            updatedAt: Date.now()
        }));

        applyEvent(formattedData);

    } catch (error) {
        console.warn("Não foi possível atualizar os eventos:", error);
    }
}

loadCache();
updateEvents();
