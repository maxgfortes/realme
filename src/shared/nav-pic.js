import { onCurrentUser } from "/src/shared/currentUser.js";

const navPfp = document.getElementById("nav-pic");
const navPfpPc = document.getElementById("navPicPc");
const sidebarName = document.getElementById("sidebarName");

if (sidebarName) sidebarName.textContent = "";

onCurrentUser(user => {
  if (sidebarName && user?.name) sidebarName.textContent = user.name;
  if (!user?.photo) return;

  [navPfp, navPfpPc].forEach(image => {
    if (image && image.getAttribute("src") !== user.photo) image.src = user.photo;
  });
});
