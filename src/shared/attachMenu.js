import { t } from "/src/i18n/i18n.js";
import { loadStyle } from "/src/shared/loadStyle.js";

loadStyle("/src/styles/shared/attach-menu.css");

const GAP = 10;
const PLUS = '<svg fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="M21 11h-8V3a1 1 0 1 0-2 0v8H3a1 1 0 1 0 0 2h8v8a1 1 0 1 0 2 0v-8h8a1 1 0 1 0 0-2Z"></path></svg>';
const PHOTO = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="8.6" cy="8.6" r="1.4" fill="currentColor" stroke="none"/><path d="m4 17.500 4.300-4.200a1.500 1.500 0 0 1 2.100 0L16.500 19.500M13.500 16.300l2-1.900a1.500 1.500 0 0 1 2.100 0l3 3"/></svg>'.replace(/(\.\d)00\b/g, "$1");
const STICKER = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 21H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5v5Z"/><path d="M21 13h-3a5 5 0 0 0-5 5v3"/><path d="M8.5 9.5h.01M15.5 9.5h.01M8.3 13.3c.8 1 1.9 1.6 3.2 1.7"/></svg>';

export function createAttachMenu({ photoButton, stickers }) {
  if (!photoButton || !stickers) return;

  const button = document.createElement("button");
  const menu = document.createElement("div");

  button.type = "button";
  button.className = "attach-btn";
  button.setAttribute("aria-label", t("attach.open"));
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  button.innerHTML = PLUS;
  photoButton.classList.add("attach-source");
  photoButton.before(button);

  menu.className = "attach-menu";
  menu.setAttribute("role", "menu");
  menu.inert = true;

  const close = () => {
    menu.classList.remove("active");
    menu.inert = true;
    button.setAttribute("aria-expanded", "false");
  };

  const addOption = (icon, label, run) => {
    const option = document.createElement("button");
    const text = document.createElement("span");

    option.type = "button";
    option.setAttribute("role", "menuitem");
    option.innerHTML = icon;
    text.textContent = label;
    option.append(text);
    option.addEventListener("click", () => {
      close();
      run();
    });
    menu.append(option);
  };

  addOption(PHOTO, t("attach.photo"), () => photoButton.click());
  addOption(STICKER, t("stickers.open"), stickers.open);
  document.body.append(menu);

  button.addEventListener("click", event => {
    event.preventDefault();

    if (stickers.isOpen()) {
      stickers.close();
      return;
    }

    if (menu.classList.contains("active")) {
      close();
      return;
    }

    const rect = button.getBoundingClientRect();
    menu.style.left = `${Math.max(GAP, rect.left - 4)}px`;
    menu.style.bottom = `${innerHeight - rect.top + GAP}px`;
    document.body.append(menu);
    menu.inert = false;
    void menu.offsetWidth;
    menu.classList.add("active");
    button.setAttribute("aria-expanded", "true");
  });

  stickers.onToggle(open => button.classList.toggle("open", open));

  document.addEventListener("pointerdown", event => {
    if (!menu.contains(event.target) && !button.contains(event.target)) close();
  });
  document.addEventListener("keydown", event => {
    if (event.key === "Escape") close();
  });
}
