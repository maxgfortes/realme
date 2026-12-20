import { t } from "/src/i18n/i18n.js";
import { db } from "./firebase.js";
import {
  collection,
  getDocs,
  getCountFromServer,
  query,
  limit
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

import { getUserName } from "/src/js/pages/feed/render/postCard.js";

const GOING_SAMPLE_SIZE = 30;

export const EVENT_ICON_SVG = `<svg aria-label="Conteúdo programado" class="x1lliihq x1n2onr6 x5n08af" fill="currentColor" height="18" role="img" viewBox="0 0 24 24" width="18"><title>Conteúdo programado</title><path fill-rule="evenodd" clip-rule="evenodd" d="M19 2.5H18V2C18 1.44727 17.5523 1 17 1C16.4477 1 16 1.44727 16 2V2.5H8V2C8 1.44727 7.55225 1 7 1C6.44775 1 6 1.44727 6 2V2.5H5C2.79443 2.5 1 4.28223 1 6.47266V19.0273C1 21.2178 2.79443 23 5 23H19C21.2056 23 23 21.2178 23 19.0273V6.47266C23 4.28223 21.2056 2.5 19 2.5ZM5 4.5H6V5C6 5.55273 6.44775 6 7 6C7.55225 6 8 5.55273 8 5V4.5H16V5C16 5.55273 16.4477 6 17 6C17.5523 6 18 5.55273 18 5V4.5H19C20.103 4.5 21 5.38477 21 6.47266V7H3V6.47266C3 5.38477 3.89697 4.5 5 4.5ZM19 21H5C3.89697 21 3 20.1152 3 19.0273V9H21V19.0273C21 20.1152 20.103 21 19 21ZM13 12.5C13 13.0523 12.5523 13.5 12 13.5C11.4477 13.5 11 13.0523 11 12.5C11 11.9477 11.4477 11.5 12 11.5C12.5523 11.5 13 11.9477 13 12.5ZM13 17C13 17.5523 12.5523 18 12 18C11.4477 18 11 17.5523 11 17C11 16.4477 11.4477 16 12 16C12.5523 16 13 16.4477 13 17ZM18 12.5C18 13.0523 17.5523 13.5 17 13.5C16.4477 13.5 16 13.0523 16 12.5C16 11.9477 16.4477 11.5 17 11.5C17.5523 11.5 18 11.9477 18 12.5ZM18 17C18 17.5523 17.5523 18 17 18C16.4477 18 16 17.5523 16 17C16 16.4477 16.4477 16 17 16C17.5523 16 18 16.4477 18 17ZM8 12.5C8 13.0523 7.55231 13.5 7 13.5C6.44775 13.5 6 13.0523 6 12.5C6 11.9477 6.44775 11.5 7 11.5C7.55231 11.5 8 11.9477 8 12.5ZM8 17C8 17.5523 7.55231 18 7 18C6.44775 18 6 17.5523 6 17C6 16.4477 6.44775 16 7 16C7.55231 16 8 16.4477 8 17Z"></path></svg>`;

function escapeHTML(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function joinNames(parts) {
  if (parts.length <= 1) return parts.join("");
  if (parts.length === 2) return `${parts[0]} e ${parts[1]}`;
  return `${parts.slice(0, -1).join(", ")} e ${parts[parts.length - 1]}`;
}

function shuffle(list) {
  const array = [...list];
  for (let i = array.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [array[i], array[j]] = [array[j], array[i]];
  }
  return array;
}

export function eventCardHTML({ eventId, title }) {
  return `
    <div class="event-card-area" data-event-id="${escapeHTML(eventId)}">
      <div class="event-card">
        <div class="event-card-top">
          <div class="event-card-icon-area">${EVENT_ICON_SVG}</div>
          <div class="event-card-info">
            <div class="event-card-label">${t("events.label")}</div>
            <div class="event-card-title">${escapeHTML(title)}</div>
          </div>
        </div>
        <div class="event-card-bottom">
          <div class="event-card-graph"></div>
        </div>
      </div>
    </div>`;
}

export async function loadEventGoing(eventId, graph) {
  if (!graph) return;

  try {
    const goingRef = collection(db, "events", eventId, "going");

    const [countSnap, sampleSnap] = await Promise.all([
      getCountFromServer(goingRef),
      getDocs(query(goingRef, limit(GOING_SAMPLE_SIZE)))
    ]);

    const total = countSnap.data().count;

    if (total === 0) {
      graph.textContent = t("events.nobodyGoing");
      return;
    }

    const picked = shuffle(sampleSnap.docs).slice(0, 2);

    const names = await Promise.all(
      picked.map(d => getUserName(d.data().uid || d.id))
    );

    const parts = names.map(name => `<span>${escapeHTML(name)}</span>`);
    const others = total - names.length;

    if (others > 0) {
      const text = t("common.otherPeople", { count: others });
      parts.push(`<span>${text}</span>`);
    }

    graph.innerHTML = `${joinNames(parts)} ${t("events.goingVerb", { count: total })}`;
  } catch (error) {
    console.error("Erro ao carregar quem vai:", error);
  }
}
