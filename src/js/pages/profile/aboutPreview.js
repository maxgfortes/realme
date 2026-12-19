import { t } from "/src/i18n/i18n.js";
import { $ } from "./dom.js";
import { state } from "./state.js";
import { formatBirthday, formatJoinDate, translateGender } from "./format.js";

const MAX_PREVIEW_ITEMS = 3;

const ICONS = {
  heart:  '<svg aria-label="Curtir" class="x1lliihq x1n2onr6 xyb1xck" fill="currentColor" height="24" role="img" viewBox="0 0 24 24" width="24"><title>Curtir</title><path d="M16.792 3.904A4.989 4.989 0 0 1 21.5 9.122c0 3.072-2.652 4.959-5.197 7.222-2.512 2.243-3.865 3.469-4.303 3.752-.477-.309-2.143-1.823-4.303-3.752C5.141 14.072 2.5 12.167 2.5 9.122a4.989 4.989 0 0 1 4.708-5.218 4.21 4.21 0 0 1 3.675 1.941c.84 1.175.98 1.763 1.12 1.763s.278-.588 1.11-1.766a4.17 4.17 0 0 1 3.679-1.938m0-2a6.04 6.04 0 0 0-4.797 2.127 6.052 6.052 0 0 0-4.787-2.127A6.985 6.985 0 0 0 .5 9.122c0 3.61 2.55 5.827 5.015 7.97.283.246.569.494.853.747l1.027.918a44.998 44.998 0 0 0 3.518 3.018 2 2 0 0 0 2.174 0 45.263 45.263 0 0 0 3.626-3.115l.922-.824c.293-.26.59-.519.885-.774 2.334-2.025 4.98-4.32 4.98-7.94a6.985 6.985 0 0 0-6.708-7.218Z"></path></svg>',
  location: '<svg aria-label="Compartilhar" fill="currentColor" height="24" role="img" viewBox="0 0 24 24" width="24"><title>Compartilhar</title><defs><mask id="share-icon-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><g transform="translate(12 12) scale(.5 -.5) translate(-23.385 -25.642)"><path fill="white" stroke="white" stroke-width="6.5" stroke-linejoin="round" d="M 4.5546875,25.802734375 L 23.203125,25.759765625 C 23.353515625,25.759765625 23.4609375,25.65234375 23.4609375,25.501953125 L 23.50390625,6.853515625 C 23.50390625,6.14453125 23.93359375,5.5859375 24.53515625,5.5859375 C 25.072265625,5.5859375 25.4375,5.951171875 25.673828125,6.48828125 L 43.248046875,43.720703125 C 43.3984375,44.064453125 43.484375,44.38671875 43.484375,44.666015625 C 43.484375,45.138671875 43.09765625,45.697265625 42.388671875,45.697265625 C 42.15234375,45.697265625 41.80859375,45.654296875 41.443359375,45.482421875 L 4.189453125,27.97265625 C 3.673828125,27.736328125 3.287109375,27.328125 3.287109375,26.833984375 C 3.287109375,26.25390625 3.78125,25.802734375 4.5546875,25.802734375 Z"></path><path fill="black" d="M 4.833984375,26.791015625 C 4.640625,26.791015625 4.640625,27.02734375 4.8125,27.091796875 L 41.787109375,44.537109375 C 42.302734375,44.794921875 42.560546875,44.6015625 42.28125,44.021484375 L 24.8359375,7.111328125 C 24.728515625,6.896484375 24.4921875,6.982421875 24.4921875,7.1328125 L 24.53515625,25.953125 C 24.53515625,26.490234375 24.27734375,26.833984375 23.568359375,26.833984375 Z"></path></g></mask></defs><rect width="24" height="24" mask="url(#share-icon-mask)"></rect></svg>',
  search: '<svg aria-label="Pesquisa" class="x1lliihq x1n2onr6 x5n08af" fill="currentColor" height="24" role="img" viewBox="0 0 24 24" width="24"><title>Pesquisa</title><path d="M19 10.5A8.5 8.5 0 1 1 10.5 2a8.5 8.5 0 0 1 8.5 8.5Z" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"></path><line fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" x1="16.511" x2="22" y1="16.511" y2="22"></line></svg>',
  birthday: '<svg aria-label="Ícone" class="x1lliihq x1n2onr6 xyb1xck" fill="currentColor" height="24" role="img" viewBox="5 4 43 42" width="24"><title>Ícone</title><g fill-rule="nonzero" transform="scale(1,-1) translate(0,-50.251953125)"><path fill="currentColor" stroke="currentColor" fill-opacity="1" stroke-width="1.6" d="M26.619 4.297C26.705 4.297 26.791 4.297 26.855 4.318H39.016C41.83 4.318 43.592 6.059 43.592 8.895V26.125H44.365C46.127 26.125 47.223 27.328 47.223 29.09V32.398C47.223 34.16 46.127 35.363 44.365 35.363H34.676C37.533 36.395 39.102 38.393 39.102 40.477C39.102 43.742 36.76 45.955 33.258 45.955C29.756 45.955 27.264 43.721 26.34 39.896C25.438 43.721 22.924 45.955 19.443 45.955C15.941 45.955 13.6 43.742 13.6 40.477C13.6 38.393 15.039 36.395 17.896 35.363H8.336C6.574 35.363 5.479 34.16 5.479 32.398V29.09C5.479 27.328 6.574 26.125 8.336 26.125H9.109V8.895C9.109 6.059 10.85 4.318 13.686 4.318H25.846C25.91 4.297 25.996 4.297 26.082 4.297ZM22.924 35.363C18.24 35.363 16.049 38.285 16.049 40.756C16.049 42.561 17.574 43.85 19.422 43.85C22.945 43.85 25.158 40.82 25.158 35.814V35.363H22.924ZM29.777 35.363H27.543V35.814C27.543 40.82 29.734 43.85 33.258 43.85C35.127 43.85 36.652 42.561 36.652 40.756C36.652 38.285 34.182 35.363 29.777 35.363ZM8.314 34.311H24.986V27.178H8.314C7.197 27.178 6.531 27.951 6.531 29.09V32.398C6.531 33.537 7.197 34.311 8.314 34.311ZM44.365 34.311C45.504 34.311 46.17 33.537 46.17 32.398V29.09C46.17 27.951 45.504 27.178 44.365 27.178H27.715V34.311H44.365ZM10.162 26.104H24.986V5.307H13.75C11.43 5.307 10.162 6.574 10.162 8.895V26.104ZM42.539 26.104V8.895C42.539 6.574 41.271 5.307 38.951 5.307H27.715V26.104H42.539Z"/></g></svg>',
  joinedAt: '<svg aria-label="Conteúdo programado" class="x1lliihq x1n2onr6 x5n08af" fill="currentColor" height="18" role="img" viewBox="0 0 24 24" width="18"><title>Conteúdo programado</title><rect fill="none" height="18.669" rx="2" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" width="20" x="2" y="3.331"></rect><line fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" x1="2" x2="22" y1="7.778" y2="7.778"></line><line fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" x1="6.666" x2="6.666" y1="2" y2="4.665"></line><line fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" x1="17.555" x2="17.555" y1="2" y2="4.667"></line><circle cx="12" cy="12.666" r="1.001"></circle><circle cx="12" cy="17.112" r="1.001"></circle><circle cx="17" cy="12.666" r="1.001"></circle><circle cx="17" cy="17.112" r="1.001"></circle><circle cx="7" cy="12.666" r="1.001"></circle><circle cx="7" cy="17.112" r="1.001"></circle></svg>',
  gender: '<svg aria-label="Ícone" class="x1lliihq x1n2onr6 xyb1xck" fill="currentColor" height="24" role="img" viewBox="3 2 63 41" width="24"><title>Ícone</title><g fill-rule="nonzero" transform="scale(1,-1) translate(0,-45.1171875)"><path fill="currentColor" stroke="currentColor" fill-opacity="1" stroke-width="1.6" d="M45.740 23.053C50.445 23.053 54.033 27.070 54.033 32.313C54.033 37.211 50.359 41.379 45.740 41.379C41.100 41.379 37.361 37.211 37.426 32.313C37.426 27.070 41.014 23.053 45.740 23.053ZM20.990 22.580C25.115 22.580 28.230 26.061 28.230 30.637C28.230 34.912 25.029 38.521 20.990 38.521C16.973 38.521 13.729 34.912 13.793 30.637C13.793 26.061 16.887 22.580 20.990 22.580ZM8.250 3.738H27.371C24.986 5.006 26.469 11.494 31.303 15.684C28.939 17.746 25.566 19.293 20.947 19.293C11.408 19.293 5.479 12.461 5.479 6.338C5.479 4.447 6.488 3.738 8.250 3.738ZM31.066 3.738H60.285C62.283 3.738 63.465 4.340 63.465 6.188C63.465 11.645 56.633 19.186 45.676 19.186C34.719 19.186 27.887 11.645 27.887 6.188C27.887 4.340 29.068 3.738 31.066 3.738Z"/></g></svg>',
};

function getPreviewCandidates() {
  const { user = {}, about = {} } = state.profileData;

  const birthday = user.birthDate || user.nascimento || user.birthday || user.aniversario;
  const joinedAt = user.createdAt || user.criadoem;
  const gender = user.gender || about.gender;

  return [
    { icon: "heart",    label: t("profile.preview.relationship"), value: about.maritalStatus },
    { icon: "location", label: t("profile.preview.location"),     value: about.location || user.location },
    { icon: "search",   label: t("profile.preview.searching"),    value: about.searching },
    { icon: "birthday", label: t("profile.preview.birthday"),     value: birthday && formatBirthday(birthday) },
    { icon: "joinedAt", label: t("profile.preview.joinedAt"),     value: joinedAt && formatJoinDate(joinedAt) },
    { icon: "gender",   label: t("profile.preview.gender"),       value: gender && translateGender(gender) },
  ];
}

function createPreviewItem({ icon, label, value }) {
  const item = document.createElement("div");
  item.className = "about-preview-item";
  item.insertAdjacentHTML("beforeend", ICONS[icon]);

  const text = document.createElement("p");
  text.append(`${label} `);

  const span = document.createElement("span");
  span.textContent = value;
  text.append(span);

  item.append(text);
  return item;
}

export function renderAboutPreview() {
  const container = document.querySelector(".user-about-container");
  const moreBtn = $("openViewMoreBtn");

  container.querySelectorAll(".about-preview-item:not(.more)").forEach(el => el.remove());

  getPreviewCandidates()
    .filter(item => item.value)
    .slice(0, MAX_PREVIEW_ITEMS)
    .forEach(item => container.insertBefore(createPreviewItem(item), moreBtn));
}