import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { createInitialState, normalizeState } from "./state.mjs";

export { createInitialState, normalizeState } from "./state.mjs";

/**
 * 单进程、低并发的 JSON 存储：读取 → 修改副本 → 原子替换文件。
 * 邮箱通常只有一个人在管理，这套方案足够稳，也方便以后迁移到云数据库。
 */
export class JsonStore {
  #file;
  #state = null;
  #tail = Promise.resolve();

  constructor(file) {
    this.#file = path.resolve(file);
  }

  async init() {
    await mkdir(path.dirname(this.#file), { recursive: true });
    try {
      const raw = await readFile(this.#file, "utf8");
      const parsed = JSON.parse(raw);
      this.#state = normalizeState(parsed);
      // 旧版本默认名字带「O 」前缀、旧问题没有 answer 字段；读到时顺手迁移并写回。
      if (JSON.stringify(parsed) !== JSON.stringify(this.#state)) {
        await this.#persist(this.#state);
      }
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw new Error(`无法读取数据文件 ${this.#file}：${error.message}`);
      }
      this.#state = createInitialState();
      await this.#persist(this.#state);
    }
    return this;
  }

  #enqueue(task) {
    const run = this.#tail.then(task);
    this.#tail = run.catch(() => {});
    return run;
  }

  async read() {
    return this.#enqueue(() => structuredClone(this.#state));
  }

  async update(mutator) {
    return this.#enqueue(async () => {
      const draft = structuredClone(this.#state);
      const result = await mutator(draft);
      await this.#persist(draft);
      this.#state = draft;
      return result;
    });
  }

  async #persist(state) {
    const tempFile = `${this.#file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    await writeFile(tempFile, `${JSON.stringify(state, null, 2)}\n`, "utf8");
    await rename(tempFile, this.#file);
  }
}

export class MemoryStore {
  #state;
  #tail = Promise.resolve();

  constructor(initial = createInitialState()) {
    this.#state = normalizeState(structuredClone(initial));
  }

  #enqueue(task) {
    const run = this.#tail.then(task);
    this.#tail = run.catch(() => {});
    return run;
  }

  async init() {
    return this;
  }

  async read() {
    return this.#enqueue(() => structuredClone(this.#state));
  }

  async update(mutator) {
    return this.#enqueue(async () => {
      const draft = structuredClone(this.#state);
      const result = await mutator(draft);
      this.#state = draft;
      return result;
    });
  }
}
