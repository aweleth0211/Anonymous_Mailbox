import { createApp } from "../src/app.mjs";
import { createInitialState, normalizeState } from "../src/state.mjs";
import { WEB_CRYPTO_AUTH } from "../src/webauth.mjs";

/**
 * 把整份信箱状态存进单个 Durable Object 的持久化存储。
 * 同一个对象实例天然串行处理请求，和本地 JsonStore 的读写队列语义一致。
 */
class DurableObjectStore {
  #storage;
  #state = null;
  #tail = Promise.resolve();

  constructor(storage) {
    this.#storage = storage;
  }

  #enqueue(task) {
    const run = this.#tail.then(task);
    this.#tail = run.catch(() => {});
    return run;
  }

  async #load() {
    if (this.#state) return this.#state;
    const saved = await this.#storage.get("mailbox");
    this.#state = saved ? normalizeState(saved) : createInitialState();
    if (!saved) await this.#storage.put("mailbox", this.#state);
    return this.#state;
  }

  async read() {
    return this.#enqueue(async () => structuredClone(await this.#load()));
  }

  async update(mutator) {
    return this.#enqueue(async () => {
      const current = await this.#load();
      const draft = structuredClone(current);
      const result = await mutator(draft);
      await this.#storage.put("mailbox", draft);
      this.#state = draft;
      return result;
    });
  }
}

/**
 * 全站唯一的 Durable Object。所有 API 请求都进同一个实例，
 * 因此登录限流、投稿限流和问题数据都在同一个强一致状态里。
 */
export class Mailbox {
  constructor(ctx, env) {
    this.store = new DurableObjectStore(ctx.storage);
    this.app = createApp({
      store: this.store,
      passcodeHash: env.OWNER_PASSCODE_HASH,
      sessionSecret: env.SESSION_SECRET,
      auth: WEB_CRYPTO_AUTH,
    });
  }

  async fetch(request) {
    return this.app.fetch(request);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      // 把 Cloudflare 提供的真实访客 IP 固定到内部头里，避免客户端伪造限流键。
      const headers = new Headers(request.headers);
      headers.set("x-mailbox-remote-addr", request.headers.get("cf-connecting-ip") || "cloudflare");
      const forwarded = new Request(request, { headers });
      const id = env.MAILBOX.idFromName("anonymous-mailbox-main");
      return env.MAILBOX.get(id).fetch(forwarded);
    }
    return env.ASSETS.fetch(request);
  },
};
