/**
 * 生成一份只用于本地预览 / 截图的演示数据，不会碰正式数据 data/mailbox.json。
 * 用法：npm run seed:demo [-- --force]
 * 然后用 DATA_FILE=./data/demo-mailbox.json npm start 启动预览。
 */
import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_PROFILE, isValidBranchPath } from "../public/js/catalog.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const force = args.includes("--force");
const outIndex = args.indexOf("--out");
const outArg = outIndex >= 0 ? args[outIndex + 1] : undefined;
const target = path.resolve(root, outArg || "data/demo-mailbox.json");

if (!force && existsSync(target)) {
  console.error(`${path.relative(root, target)} 已经存在。若要覆盖演示数据，请加 --force。`);
  process.exit(1);
}

const baseTime = Date.now() - 7 * 60 * 60 * 1000;
const samples = [
  {
    text: "最近在准备新的直播内容，有点好奇大家最想看我做什么？",
    mode: "direct",
    path: [],
    hidden: false,
  },
  {
    text: "下次联机请务必留个位置给我！",
    mode: "branch",
    path: ["A", "A4"],
    hidden: false,
  },
  {
    text: "刚入坑不久，打工总是手忙脚乱，想问问怎么才能不拖队友后腿？",
    mode: "branch",
    path: ["A", "A1"],
    hidden: false,
  },
  {
    text: "有时候会觉得自己不够好，想听听主包怎么看这种情绪。",
    mode: "branch",
    path: ["B", "B1"],
    hidden: false,
  },
  {
    text: "你觉得人应该更在意当下的快乐，还是长远的目标？",
    mode: "branch",
    path: ["C", "C1"],
    hidden: false,
  },
  {
    text: "干嘛......",
    mode: "branch",
    path: ["D", "D2"],
    hidden: false,
  },
  {
    text: "这周真的有点撑不住，只想找个地方悄悄说出来。",
    mode: "branch",
    path: ["B", "B1"],
    hidden: true,
  },
];

for (const sample of samples) {
  if (sample.mode === "branch" && !isValidBranchPath(sample.path)) {
    throw new Error(`演示数据方向无效：${sample.path}`);
  }
  if (sample.hidden && sample.path[1] !== "B1") throw new Error("演示数据只有 B1 可以隐藏");
}

const state = {
  version: 1,
  nextQuestionId: samples.length + 1,
  profile: { ...DEFAULT_PROFILE },
  questions: samples.map((sample, index) => ({
    id: index + 1,
    ...sample,
    createdAt: new Date(baseTime + index * 11 * 60 * 1000).toISOString(),
    updatedAt: null,
  })),
};

await mkdir(path.dirname(target), { recursive: true });
await writeFile(target, `${JSON.stringify(state, null, 2)}\n`, "utf8");
console.log(`已生成演示数据：${target}`);
console.log("公开问题 6 条、隐藏 1 条，默认名字与头像不变。");
