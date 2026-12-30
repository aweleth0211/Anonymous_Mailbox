import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashPasscode } from "../src/auth.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const envPath = path.join(root, ".env");
const force = process.argv.includes("--force");
const args = process.argv.slice(2).filter((arg) => arg !== "--force");
const passcode = args[0] ?? process.env.MAILBOX_PASSCODE;

if (!force && existsSync(envPath)) {
  console.error(".env 已经存在。若确实要重新生成，请加 --force（会替换本地口令与会话密钥）。");
  process.exit(1);
}
if (typeof passcode !== "string" || passcode.length < 6) {
  console.error('用法：npm run setup -- "你的口令"');
  process.exit(1);
}

const env = [
  "# 本地私密配置：不要提交、不要发给别人。",
  "PORT=8787",
  "HOST=127.0.0.1",
  "DATA_FILE=./data/mailbox.json",
  `OWNER_PASSCODE_HASH=${hashPasscode(passcode)}`,
  `SESSION_SECRET=${randomBytes(48).toString("base64url")}`,
  "TRUST_PROXY=0",
  "",
].join("\n");

await writeFile(envPath, env, { encoding: "utf8", mode: 0o600 });
console.log("已生成 .env（口令仅保存为不可逆哈希，.env 已被 Git 忽略）。");
