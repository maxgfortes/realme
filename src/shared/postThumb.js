import { getPostMedia } from "/src/js/pages/profile/postImages.js";
import { loadStyle } from "/src/shared/loadStyle.js";

loadStyle("/src/styles/shared/post-share.css");

const VIDEO_ICON = '<svg class="post-thumb-video" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.8v10.4c0 .6.66.97 1.17.65l8.2-5.2a.77.77 0 0 0 0-1.3l-8.2-5.2C4.66 1.83 4 2.2 4 2.8Z" fill="#fff"/></svg>';

function textTile(post) {
  const text = document.createElement("span");
  text.textContent = post.content || "";
  return text;
}

export function createPostThumb(post) {
  const thumb = document.createElement("div");
  const [first] = getPostMedia(post);

  thumb.className = "post-thumb";

  if (!first) {
    thumb.classList.add("text");
    thumb.append(textTile(post));
    return thumb;
  }

  if (first.video && !first.poster) {
    const video = document.createElement("video");
    video.src = `${first.src}#t=0.1`;
    video.muted = true;
    video.playsInline = true;
    video.preload = "metadata";
    thumb.append(video);
  } else {
    const image = new Image();
    image.alt = "";
    image.loading = "lazy";
    image.src = first.video ? first.poster : first.src;
    image.addEventListener("error", () => {
      thumb.classList.add("text");
      image.replaceWith(textTile(post));
    }, { once: true });
    thumb.append(image);
  }

  if (first.video) thumb.insertAdjacentHTML("beforeend", VIDEO_ICON);
  return thumb;
}
