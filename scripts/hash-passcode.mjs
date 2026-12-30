import { hashPasscode } from "../src/auth.mjs";

const passcode = process.argv[2] ?? process.env.MAILBOX_PASSCODE;
if (typeof passcode !== "string" || passcode.length < 6) {
  console.error('用法：npm run hash-passcode -- "你的口令"（至少 6 个字符）');
  process.exit(1);
}
console.log(hashPasscode(passcode));
