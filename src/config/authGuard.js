import { auth } from "./config.js";
import "/src/shared/appGuard.js";
import "/src/shared/presence.js";
import "/src/shared/reconnect.js";
import { onAuthStateChanged } from "/src/http/auth.js";

onAuthStateChanged(auth, (user) => {
  if (!user) {
    window.location.replace("/welcome.html");
  }
});