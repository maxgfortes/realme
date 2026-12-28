import { currentToken } from "./auth.js";
import { FIRESTORE } from "./hosts.js";

const SILENCE_MS = 75 * 1000;
const FIRST_BYTE_MS = 10 * 1000;
const noise = () => Math.random().toString(36).slice(2, 14);

let buffered = false;

function reader(onItems) {
  let text = "";
  return chunk => {
    text += chunk;
    while (true) {
      const split = text.indexOf("\n");
      if (split < 0) return;
      const size = Number(text.slice(0, split));
      if (!Number.isFinite(size)) throw new Error("resposta inesperada do canal");
      if (text.length < split + 1 + size) return;
      const items = JSON.parse(text.slice(split + 1, split + 1 + size));
      text = text.slice(split + 1 + size);
      onItems(items);
    }
  };
}

export class Channel {
  constructor(database, { onOpen, onMessage, onClose }) {
    this.database = database;
    this.handlers = { onOpen, onMessage, onClose };
    this.url = `${FIRESTORE}/google.firestore.v1.Firestore/Listen/channel`;
    this.rid = Math.floor(Math.random() * 80000) + 10000;
    this.outbox = [];
    this.sent = 0;
    this.last = 0;
    this.closed = false;
    this.posting = false;
    this.abort = new AbortController();
  }

  params(extra) {
    return new URLSearchParams({ VER: "8", database: this.database, ...extra, zx: noise(), t: "1" });
  }

  session(extra) {
    return this.params({ ...(this.group ? { gsessionid: this.group } : {}), SID: this.sid, AID: String(this.last), ...extra });
  }

  body(messages) {
    const form = new URLSearchParams({ count: String(messages.length), ofs: String(this.sent) });
    messages.forEach((message, index) => form.set(`req${index}___data__`, JSON.stringify(message)));
    this.sent += messages.length;
    return form;
  }

  post(url, body) {
    return fetch(url, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body, signal: this.abort.signal });
  }

  async open() {
    try {
      const token = await currentToken(this.renew);
      if (this.closed) return;
      const first = this.outbox.splice(0);
      const form = this.body(first);
      const headers = [`google-cloud-resource-prefix:${this.database}`, ...(token ? [`Authorization:Bearer ${token}`] : [])];
      form.set("headers", `${headers.join("\r\n")}\r\n`);
      const response = await this.post(`${this.url}?${this.params({ RID: String(this.rid++), CVER: "22", "X-HTTP-Session-Id": "gsessionid" })}`, form);
      if (!response.ok) throw Object.assign(new Error(`canal ${response.status}`), { status: response.status });
      this.group = response.headers.get("x-http-session-id");
      reader(items => items.forEach(item => this.receive(item)))(await response.text());
      if (!this.sid) throw new Error("canal sem sessão");
      this.handlers.onOpen();
      this.flush();
      this.listen();
    } catch (error) {
      this.close(error);
    }
  }

  send(message) {
    this.outbox.push(message);
    this.flush();
  }

  async flush() {
    if (!this.sid || this.posting || this.closed || !this.outbox.length) return;
    this.posting = true;
    try {
      const response = await this.post(`${this.url}?${this.session({ RID: String(this.rid++) })}`, this.body(this.outbox.splice(0)));
      if (!response.ok) throw new Error(`canal ${response.status}`);
      await response.text();
      this.posting = false;
      this.flush();
    } catch (error) {
      this.close(error);
    }
  }

  async listen() {
    while (!this.closed) {
      const pull = new AbortController();
      const stop = () => pull.abort();
      let timer = null;
      let heard = false;
      const arm = ms => {
        clearTimeout(timer);
        timer = setTimeout(stop, ms);
      };
      this.abort.signal.addEventListener("abort", stop, { once: true });

      try {
        arm(buffered ? SILENCE_MS : FIRST_BYTE_MS + SILENCE_MS);
        const response = await fetch(`${this.url}?${this.session({ RID: "rpc", CI: buffered ? "1" : "0", TYPE: "xmlhttp" })}`, { signal: pull.signal });
        if (!response.ok) throw new Error(`canal ${response.status}`);
        const read = reader(items => items.forEach(item => this.receive(item)));

        if (!response.body?.getReader) {
          read(await response.text());
        } else {
          const stream = response.body.pipeThrough(new TextDecoderStream()).getReader();
          while (!this.closed) {
            const { value, done } = await stream.read();
            if (done) break;
            heard = true;
            arm(SILENCE_MS);
            read(value);
          }
        }
      } catch (error) {
        if (this.closed) return;
        if (!heard && !buffered && pull.signal.aborted) {
          buffered = true;
          continue;
        }
        this.close(error);
      } finally {
        clearTimeout(timer);
        this.abort.signal.removeEventListener("abort", stop);
      }
    }
  }

  receive([id, payload]) {
    if (this.closed || (id && id <= this.last)) return;
    this.last = id;
    if (!Array.isArray(payload)) {
      const status = [payload?.__sm__?.status, payload].flat(3).find(item => item?.error)?.error;
      if (status) this.close(Object.assign(new Error(status.message || "canal encerrado"), { status: status.code, reason: status.status }));
      return;
    }
    if (payload[0] === "c") this.sid = payload[1];
    else if (payload[0] === "stop" || payload[0] === "close") this.close(new Error("canal encerrado"));
    else if (payload[0] !== "noop") {
      payload.forEach(message => {
        const error = message?.error;
        if (error) this.close(Object.assign(new Error(error.message), { status: error.code, reason: error.status }));
        else this.handlers.onMessage(message);
      });
    }
  }

  close(error = null) {
    if (this.closed) return;
    this.closed = true;
    if (this.sid) {
      const url = `${this.url}?${this.session({ RID: String(this.rid++), TYPE: "terminate" })}`;
      if (!navigator.sendBeacon?.(url)) fetch(url, { method: "POST", keepalive: true }).catch(() => {});
    }
    this.abort.abort();
    this.handlers.onClose(error);
  }
}
