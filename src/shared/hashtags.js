const HASHTAG = /(^|[^\p{L}\p{N}_&/])#([\p{L}\p{N}_]{1,50})/gu;

export const tagUrl = tag => `/feed.html?tag=${encodeURIComponent(tag.toLowerCase())}`;

export function hashtagFragment(text) {
  const fragment = document.createDocumentFragment();
  const source = String(text ?? "");
  let index = 0;

  for (const match of source.matchAll(HASHTAG)) {
    const start = match.index + match[1].length;
    const link = document.createElement("a");

    link.className = "hashtag";
    link.href = tagUrl(match[2]);
    link.dataset.hashtag = match[2].toLowerCase();
    link.textContent = `#${match[2]}`;

    fragment.append(source.slice(index, start), link);
    index = start + match[2].length + 1;
  }

  fragment.append(source.slice(index));
  return fragment;
}

export function hashtagHTML(text) {
  const holder = document.createElement("div");
  holder.append(hashtagFragment(text));
  return holder.innerHTML;
}
