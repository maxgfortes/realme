import { auth, db } from "/src/config/config.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const link = document.getElementById("adminPanelLink");

onAuthStateChanged(auth, async user => {
  if (!link) return;
  link.hidden = true;
  if (!user) return;

  const snapshot = await getDoc(doc(db, "admin", user.uid)).catch(() => null);
  link.hidden = !snapshot?.exists() || (snapshot.data().role || "owner") !== "owner";
});
