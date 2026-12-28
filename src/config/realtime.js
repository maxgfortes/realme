import { getDatabase } from "/src/http/database.js";
import { app } from "./config.js";

export const rtdb = getDatabase(app);
