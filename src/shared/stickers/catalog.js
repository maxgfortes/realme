import { loadStyle } from "/src/shared/loadStyle.js";

loadStyle("/src/styles/shared/stickers.css");

const PUSHEEN = [1, 2, 6, 7, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 23, 26, 27, 28, 29, 44, 47];
const SPOTTY = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 24, 48];

const numbered = list => list.map(number => String(number).padStart(3, "0"));

export const STICKER_PACKS = [
  { id: "pusheen", name: "Pusheen", format: "webp", items: numbered(PUSHEEN) },
  { id: "spotty", name: "Spotty", format: "webp", items: numbered(SPOTTY), preview: true }
];

const files = new Map(STICKER_PACKS.flatMap(pack => pack.items.map(item => {
  const folder = `/public/stickers/${pack.id}`;
  const name = `${item}.${pack.format}`;

  return [`${pack.id}/${item}`, { url: `${folder}/${name}`, preview: `${folder}/${pack.preview ? "preview/" : ""}${name}`, alt: pack.name }];
})));

function createImage(id, className, key) {
  const file = files.get(id);
  if (!file) return null;

  const image = new Image();
  image.className = `sticker ${className}`.trim();
  image.alt = file.alt;
  image.draggable = false;
  image.decoding = "async";
  if (key === "preview") image.loading = "lazy";
  image.src = file[key];
  return image;
}

export const createSticker = (id, className = "") => createImage(id, className, "url");

export const createStickerPreview = id => createImage(id, "", "preview");
