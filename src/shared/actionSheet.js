import { t } from "/src/i18n/i18n.js";

const STYLE_HREF = "/src/styles/shared/action-sheet.css";
const CLOSE_MS = 320;

let closeCurrent = null;

if (!document.querySelector(`link[href="${STYLE_HREF}"]`)) {
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = STYLE_HREF;
  document.head.append(link);
}

function createButton(label, className, onClick) {
  const button = document.createElement("button");

  button.type = "button";
  button.className = className;
  button.textContent = label;
  button.addEventListener("click", onClick);

  return button;
}

export function openActionSheet(actions) {
  closeCurrent?.(null);

  return new Promise(resolve => {
    const area = document.createElement("div");
    const sheet = document.createElement("div");
    const group = document.createElement("div");
    const previousFocus = document.activeElement;

    const close = result => {
      if (closeCurrent !== close) return;

      closeCurrent = null;
      document.removeEventListener("keydown", onKey);
      area.classList.remove("active");
      setTimeout(() => area.remove(), CLOSE_MS);
      previousFocus?.focus?.({ preventScroll: true });
      resolve(result);
    };

    const onKey = event => {
      if (event.key === "Escape") close(null);
    };

    area.className = "action-sheet-area";
    sheet.className = "action-sheet";
    sheet.setAttribute("role", "dialog");
    sheet.setAttribute("aria-modal", "true");
    group.className = "action-sheet-group";

    actions.forEach(({ id, label, critical }) => {
      group.append(createButton(label, `action-sheet-btn${critical ? " critical" : ""}`, () => close(id)));
    });

    sheet.append(group, createButton(t("common.cancel"), "action-sheet-btn cancel", () => close(null)));
    area.append(sheet);
    area.addEventListener("click", event => {
      if (event.target === area) close(null);
    });

    document.body.append(area);
    document.addEventListener("keydown", onKey);
    closeCurrent = close;

    void area.offsetWidth;
    area.classList.add("active");
    group.firstElementChild?.focus({ preventScroll: true });
  });
}
