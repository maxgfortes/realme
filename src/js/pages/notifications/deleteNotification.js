import { db } from "../../../config/config.js";

import {
    doc,
    updateDoc
} from "/src/http/firestore.js";

export function deleteNotification(notificationId) {

    const notificationReference =
        doc(db, "notifications", notificationId);

    updateDoc(notificationReference, {
        visible: false
    });
}