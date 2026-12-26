import { auth, db } from "/src/config/config.js";
import {
  addDoc, collection, doc, getDoc, serverTimestamp, setDoc, updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

export async function ensureChat(targetId) {
  const participants = [auth.currentUser.uid, targetId].sort();
  const chatId = `chat-${participants.join("-")}`;
  const chatRef = doc(db, "chats", chatId);

  if (!(await getDoc(chatRef)).exists()) {
    await setDoc(chatRef, { participants, createdAt: new Date(), lastMessage: "", lastMessageTime: null });
  }

  return chatId;
}

export async function sendToChat(chatId, message, lastMessage) {
  const sender = auth.currentUser.uid;

  await addDoc(collection(db, "chats", chatId, "messages"), {
    content: "",
    ...message,
    sender,
    read: false,
    timestamp: serverTimestamp()
  });

  await updateDoc(doc(db, "chats", chatId), {
    lastMessage,
    lastMessageTime: serverTimestamp(),
    lastSender: sender
  });
}
