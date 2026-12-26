import { t } from "/src/i18n/i18n.js";

const LABELS = { image: "common.image", post: "dm.post", sticker: "dm.sticker", quickshare: "quickShare.name" };

export function messageLabel(message) {
  const type = message?.content?.startsWith?.("https://i.ibb.co/") ? "image" : message?.type;
  return LABELS[type] ? t(LABELS[type]) : message?.content || "";
}
