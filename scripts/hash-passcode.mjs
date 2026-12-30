import { hashPasscode } from "../src/auth.mjs";
import { hashPasscodeWeb } from "../src/webauth.mjs";

const args = process.argv.slice(2);
const web = args.includes("--web");
const passcode = args.find((arg) => arg !== "--web") ?? process.env.MAILBOX_PASSCODE;
if (typeof passcode !== "string" || passcode.length < 6) {
  console.error('用法：npm run hash-passcode -- "你的口令"（可加 --web 生成 Cloudflare Worker 用的 PBKDF2 哈希）');
  process.exit(1);
}
console.log(web ? await hashPasscodeWeb(passcode) : hashPasscode(passcode));
