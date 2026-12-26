import { STICKER_PACKS, createStickerPreview } from "./catalog.js";

const RECENT_KEY = "realme.stickerPack";

function readPack() {
  try {
    const saved = localStorage.getItem(RECENT_KEY);
    return STICKER_PACKS.find(pack => pack.id === saved) || STICKER_PACKS[0];
  } catch {
    return STICKER_PACKS[0];
  }
}

export function createStickerPicker({ before, input, onPick }) {
  if (!before) return null;

  const listeners = new Set();
  const panel = document.createElement("div");
  const content = document.createElement("div");
  const tabs = document.createElement("div");
  const grid = document.createElement("div");

  panel.className = "sticker-panel";
  panel.inert = true;
  content.className = "sticker-content";
  tabs.className = "sticker-tabs";
  grid.className = "sticker-grid";
  content.append(tabs, grid);
  panel.append(content);
  before.before(panel);

  const showPack = pack => {
    tabs.replaceChildren(...STICKER_PACKS.map(entry => {
      const tab = document.createElement("button");
      tab.type = "button";
      tab.append(createStickerPreview(`${entry.id}/${entry.items[0]}`), entry.name);
      tab.setAttribute("aria-pressed", String(entry === pack));
      tab.addEventListener("click", () => {
        try {
          localStorage.setItem(RECENT_KEY, entry.id);
        } catch {}
        showPack(entry);
      });
      return tab;
    }));
    grid.scrollTop = 0;
    grid.replaceChildren(...pack.items.map(item => {
      const choice = document.createElement("button");
      choice.type = "button";
      choice.append(createStickerPreview(`${pack.id}/${item}`));
      choice.addEventListener("click", () => {
        close();
        onPick(`${pack.id}/${item}`);
      });
      return choice;
    }));
  };

  const isOpen = () => panel.classList.contains("open");

  const show = open => {
    if (isOpen() === open) return;
    panel.classList.toggle("open", open);
    panel.inert = !open;
    listeners.forEach(listener => listener(open));
  };

  function close() {
    show(false);
  }

  function open() {
    input?.blur();
    if (!grid.childElementCount) showPack(readPack());
    show(true);
  }

  input?.addEventListener("focus", close);
  document.addEventListener("pointerdown", event => {
    if (isOpen() && !panel.contains(event.target) && !event.target.closest(".attach-btn")) close();
  });

  return { open, close, isOpen, onToggle: listener => listeners.add(listener) };
}
