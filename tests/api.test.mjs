import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import { createApp } from "../src/app.mjs";
import { hashPasscode } from "../src/auth.mjs";
import { JsonStore, MemoryStore } from "../src/store.mjs";
import {
  WEB_CRYPTO_AUTH,
  hashPasscodeWeb,
  verifyPasscodeWeb,
  createSessionTokenWeb,
  verifySessionTokenWeb,
} from "../src/webauth.mjs";

const PASSCODE = "test-passcode-7731";
const PASSCODE_HASH = hashPasscode(PASSCODE);
const SECRET = "test-session-secret-".padEnd(56, "x");

const DIRECT = "我有一个自由提问：最近还好吗？";
const HIDDEN_TEXT = "这是只想悄悄给主包看的烦恼";

function createTestApp({ store = new MemoryStore(), limits, clock, ...rest } = {}) {
  const time = clock || { value: Date.now() };
  const app = createApp({
    store,
    passcodeHash: PASSCODE_HASH,
    sessionSecret: SECRET,
    now: () => time.value,
    limits,
    ...rest,
  });
  return { app, store, clock: time };
}

async function call(app, endpoint, { method = "GET", body, cookie, ip = "127.0.0.1", headers = {} } = {}) {
  const requestHeaders = new Headers(headers);
  requestHeaders.set("x-mailbox-remote-addr", ip);
  let payload;
  if (body !== undefined) {
    requestHeaders.set("content-type", "application/json");
    payload = typeof body === "string" ? body : JSON.stringify(body);
  }
  if (cookie) requestHeaders.set("cookie", cookie);
  return app.fetch(new Request(`http://localhost${endpoint}`, { method, headers: requestHeaders, body: payload }));
}

async function json(response) {
  return response.json();
}

function questionBody(text, path, hidden) {
  if (path) return { text, mode: "branch", path, hidden };
  return { text, mode: "direct", hidden };
}

async function submit(app, text, path, hidden, ip = "127.0.0.1") {
  return call(app, "/api/questions", {
    method: "POST",
    body: questionBody(text, path, hidden),
    ip,
  });
}

async function login(app, passcode = PASSCODE, ip = "127.0.0.1") {
  const response = await call(app, "/api/auth/login", {
    method: "POST",
    body: { passcode },
    ip,
  });
  const setCookie = response.headers.get("set-cookie") || "";
  return { response, cookie: setCookie.split(";")[0], setCookie };
}

async function loginCookie(app) {
  const { response, cookie, setCookie } = await login(app);
  assert.equal(response.status, 200);
  assert.match(setCookie, /HttpOnly/);
  assert.match(setCookie, /SameSite=Strict/);
  return cookie;
}

test("初始站点是空的，访客在前 5 条以内看不到任何问题", async () => {
  const { app } = createTestApp();

  const siteResponse = await call(app, "/api/site");
  assert.equal(siteResponse.status, 200);
  assert.deepEqual(await json(siteResponse), {
    profile: { name: "海落云暖暮", avatar: null },
    visibleCount: 0,
    threshold: 6,
    unlocked: false,
    owner: false,
  });

  const questionsResponse = await call(app, "/api/questions");
  assert.equal(questionsResponse.status, 423);
  const locked = await json(questionsResponse);
  assert.equal(locked.error, "locked");
  assert.equal(locked.visibleCount, 0);
  assert.equal("questions" in locked, false);
});

test("自由提问和分支提问会保存；恰好第 6 条公开问题时才对访客解锁", async () => {
  const { app, store } = createTestApp();

  assert.equal((await submit(app, "   \n ", undefined)).status, 400);
  assert.equal((await submit(app, "x".repeat(501), undefined)).status, 400);
  assert.equal((await submit(app, "路径不存在的提问", ["A", "A9"])).status, 400);
  assert.equal((await submit(app, "B1 以外的隐藏请求", ["A", "A1"], true)).status, 400);
  assert.equal((await submit(app, "直接提问不能隐藏", undefined, true)).status, 400);

  let response = await submit(app, DIRECT);
  assert.equal(response.status, 201);
  let data = await json(response);
  assert.equal(data.visibleCount, 1);
  assert.equal(data.unlocked, false);
  assert.equal(data.hidden, false);

  response = await submit(app, "A4 的提问", ["A", "A4"]);
  assert.equal(response.status, 201);

  response = await submit(app, HIDDEN_TEXT, ["B", "B1"], true);
  assert.equal(response.status, 201);
  data = await json(response);
  assert.equal(data.hidden, true);
  assert.equal(data.visibleCount, 2, "悄悄话不占公开问题的名额");

  response = await submit(app, "公开的 B1 提问", ["B", "B1"]);
  assert.equal((await json(response)).visibleCount, 3);

  response = await submit(app, "A1 的提问", ["A", "A1"]);
  assert.equal((await json(response)).visibleCount, 4);

  response = await submit(app, "C2 的提问", ["C", "C2"]);
  assert.equal((await json(response)).visibleCount, 5);
  assert.equal((await call(app, "/api/questions")).status, 423, "第 5 条仍不能查看");

  response = await submit(app, "D5 的提问", ["D", "D5"]);
  assert.equal(response.status, 201);
  data = await json(response);
  assert.equal(data.visibleCount, 6);
  assert.equal(data.unlocked, true);

  const publicResponse = await call(app, "/api/questions");
  assert.equal(publicResponse.status, 200);
  const publicData = await json(publicResponse);
  assert.equal(publicData.owner, false);
  assert.equal(publicData.questions.length, 6);
  const publicTexts = publicData.questions.map((question) => question.text);
  assert.equal(publicTexts.includes(HIDDEN_TEXT), false, "公开接口绝不能返回隐藏问题");
  assert.equal(publicData.questions.every((question) => !("hidden" in question)), true);
  assert.deepEqual(publicData.questions.find((question) => question.id === 1).path, []);
  assert.deepEqual(publicData.questions.find((question) => question.id === 2).path, ["A", "A4"]);

  const state = await store.read();
  assert.equal(state.nextQuestionId, 8);
  assert.equal(state.questions.length, 7);
  assert.equal(state.questions.filter((question) => question.hidden).length, 1);
  assert.equal(state.questions[0].text, DIRECT);
});

test("主包口令：错误被拒绝，正确后 HttpOnly 会话可查看隐藏问题与未解锁问题", async () => {
  const { app } = createTestApp();
  await submit(app, DIRECT);
  await submit(app, HIDDEN_TEXT, ["B", "B1"], true);

  const bad = await login(app, "wrong-passcode");
  assert.equal(bad.response.status, 401);
  assert.equal(bad.setCookie, "");
  assert.equal((await json(bad.response)).error, "wrong_passcode");

  const good = await login(app);
  assert.equal(good.response.status, 200);
  assert.match(good.setCookie, /^mailbox_session=.+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=604800/);
  assert.equal((await json(good.response)).owner, true);

  const site = await json(await call(app, "/api/site", { cookie: good.cookie }));
  assert.equal(site.owner, true);
  assert.equal(site.unlocked, true);
  assert.equal(site.visibleCount, 1);

  const ownerQuestions = await json(await call(app, "/api/questions", { cookie: good.cookie }));
  assert.equal(ownerQuestions.owner, true);
  assert.equal(ownerQuestions.questions.length, 2);
  assert.equal(ownerQuestions.questions[1].hidden, true);
  assert.equal(ownerQuestions.questions[1].text, HIDDEN_TEXT);
  assert.equal(ownerQuestions.questions[0].id, 1);
});

test("会话签名、过期与退出", async () => {
  const clock = { value: Date.now() };
  const { app } = createTestApp({ clock });
  const { cookie } = await login(app);

  assert.equal((await json(await call(app, "/api/site", { cookie }))).owner, true);
  const signatureStart = cookie.indexOf(".") + 1;
  const tampered = `${cookie.slice(0, signatureStart)}${cookie[signatureStart] === "A" ? "B" : "A"}${cookie.slice(signatureStart + 1)}`;
  assert.equal((await json(await call(app, "/api/site", { cookie: tampered }))).owner, false);
  assert.equal((await json(await call(app, "/api/site", { cookie: "mailbox_session=garbage.value" }))).owner, false);

  clock.value += 7 * 24 * 60 * 60 * 1000 + 1000;
  assert.equal((await json(await call(app, "/api/site", { cookie }))).owner, false);
  assert.equal((await call(app, "/api/questions", { cookie })).status, 423);

  const fresh = await login(app);
  const logout = await call(app, "/api/auth/logout", { method: "POST", cookie: fresh.cookie });
  assert.equal(logout.status, 200);
  assert.match(logout.headers.get("set-cookie"), /mailbox_session=; Path=\/; HttpOnly; SameSite=Strict; Max-Age=0/);
  assert.equal((await json(await call(app, "/api/site", { cookie: fresh.cookie }))).owner, true, "无状态令牌只在过期前有效");
});

test("仅主包可修改头像与名字；校验数据后持久化", async () => {
  const { app, store } = createTestApp();
  const guest = await call(app, "/api/admin/profile", { method: "PATCH", body: { name: "路人甲" } });
  assert.equal(guest.status, 401);

  const cookie = await loginCookie(app);
  const pngBytes = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from("small-test-avatar")]);
  const avatar = `data:image/png;base64,${pngBytes.toString("base64")}`;

  let response = await call(app, "/api/admin/profile", {
    method: "PATCH",
    cookie,
    body: { name: "  O   新名字  ", avatar },
  });
  assert.equal(response.status, 200);
  const saved = await json(response);
  assert.equal(saved.profile.name, "O 新名字");
  assert.equal(saved.profile.avatar, avatar);

  const publicSite = await json(await call(app, "/api/site"));
  assert.equal(publicSite.profile.name, "O 新名字");
  assert.equal(publicSite.profile.avatar, avatar);
  assert.equal(publicSite.owner, false);

  for (const invalid of [
    { name: "   " },
    { name: "一".repeat(25) },
    { avatar: "data:image/svg+xml;base64,PHN2Zz4=" },
    { avatar: "https://example.com/a.png" },
    { avatar: "data:image/png;base64,AAAA" },
    {},
  ]) {
    response = await call(app, "/api/admin/profile", { method: "PATCH", cookie, body: invalid });
    assert.equal(response.status, 400, JSON.stringify(invalid));
  }
  assert.equal((await store.read()).profile.name, "O 新名字");

  response = await call(app, "/api/admin/profile", {
    method: "PATCH",
    cookie,
    body: { avatar: null },
  });
  assert.equal(response.status, 200);
  assert.equal((await json(response)).profile.avatar, null);
  assert.equal((await store.read()).profile.avatar, null);
});

test("仅主包可把自由提问归入分支、换方向、隐藏或恢复公开", async () => {
  const { app, store } = createTestApp();
  for (const text of [DIRECT, "二", "三", "四", "五"]) await submit(app, text);
  await submit(app, HIDDEN_TEXT, ["B", "B1"], true);
  assert.equal((await call(app, "/api/questions")).status, 423);

  assert.equal(
    (
      await call(app, "/api/admin/questions/1", {
        method: "PATCH",
        body: { mode: "branch", path: ["A", "A3"] },
      })
    ).status,
    401,
  );
  assert.equal((await store.read()).questions[0].mode, "direct");

  const cookie = await loginCookie(app);
  let response = await call(app, "/api/admin/questions/1", {
    method: "PATCH",
    cookie,
    body: { mode: "branch", path: ["A", "A3"] },
  });
  assert.equal(response.status, 200);
  let data = await json(response);
  assert.equal(data.question.mode, "branch");
  assert.deepEqual(data.question.path, ["A", "A3"]);
  assert.equal(data.question.hidden, false);
  assert.equal(data.visibleCount, 5);

  response = await call(app, "/api/admin/questions/1", {
    method: "PATCH",
    cookie,
    body: { mode: "branch", path: ["B", "B1"], hidden: true },
  });
  assert.equal(response.status, 200);
  data = await json(response);
  assert.deepEqual(data.question.path, ["B", "B1"]);
  assert.equal(data.question.hidden, true);
  assert.equal(data.visibleCount, 4);
  assert.equal(data.unlocked, false);
  assert.equal((await call(app, "/api/questions")).status, 423, "隐藏后公开数量不足 6 条时重新上锁");

  response = await call(app, "/api/admin/questions/1", { method: "PATCH", cookie, body: { hidden: false } });
  data = await json(response);
  assert.equal(data.question.hidden, false);
  assert.equal(data.visibleCount, 5);

  response = await call(app, "/api/admin/questions/1", {
    method: "PATCH",
    cookie,
    body: { mode: "branch", path: ["A", "A1"] },
  });
  assert.equal(response.status, 200);
  assert.deepEqual((await json(response)).question.path, ["A", "A1"]);

  // 改去其他方向时，旧的隐藏状态自动撤销。
  await call(app, "/api/admin/questions/2", {
    method: "PATCH",
    cookie,
    body: { path: ["B", "B1"], hidden: true },
  });
  response = await call(app, "/api/admin/questions/2", {
    method: "PATCH",
    cookie,
    body: { mode: "branch", path: ["C", "C2"] },
  });
  data = await json(response);
  assert.equal(data.question.hidden, false);
  assert.deepEqual(data.question.path, ["C", "C2"]);

  response = await call(app, "/api/admin/questions/1", { method: "PATCH", cookie, body: { mode: "direct" } });
  data = await json(response);
  assert.equal(data.question.mode, "direct");
  assert.deepEqual(data.question.path, []);
  assert.equal(data.question.hidden, false);

  for (const [endpoint, body, expected] of [
    ["/api/admin/questions/1", { mode: "branch", path: ["X", "X1"] }, 400],
    ["/api/admin/questions/1", { mode: "branch" }, 400],
    ["/api/admin/questions/1", { hidden: true }, 400],
    ["/api/admin/questions/1", { mode: "branch", path: ["A", "A2"], hidden: true }, 400],
    ["/api/admin/questions/999", { mode: "branch", path: ["A", "A2"] }, 404],
    ["/api/admin/questions/1", {}, 400],
  ]) {
    response = await call(app, endpoint, { method: "PATCH", cookie, body });
    assert.equal(response.status, expected, JSON.stringify(body));
  }
  assert.deepEqual((await store.read()).questions[0].path, []);
});

test("公开问题达到 6 条后，主包归类结果会立即反映在访客问题列表", async () => {
  const { app } = createTestApp();
  for (let i = 0; i < 6; i += 1) {
    if (i === 0) await submit(app, DIRECT);
    else await submit(app, `公开问题 ${i + 1}`, ["D", "D1"]);
  }
  assert.equal((await call(app, "/api/questions")).status, 200);
  const cookie = await loginCookie(app);
  await call(app, "/api/admin/questions/1", {
    method: "PATCH",
    cookie,
    body: { mode: "branch", path: ["C", "C2"] },
  });
  const publicData = await json(await call(app, "/api/questions"));
  const moved = publicData.questions.find((question) => question.id === 1);
  assert.equal(moved.mode, "branch");
  assert.deepEqual(moved.path, ["C", "C2"]);
  assert.equal(publicData.questions.length, 6);
});

test("仅主包可回答问题、修改回答、删除回答和删除问题；访客能看到公开回答但看不到隐藏回答", async () => {
  const { app, store } = createTestApp();
  for (let index = 1; index <= 6; index += 1) {
    await submit(app, `等待回答的公开问题 ${index}`, ["A", "A1"]);
  }
  await submit(app, HIDDEN_TEXT, ["B", "B1"], true);

  // 未登录访客不能回答、删除回答或删除问题。
  for (const [endpoint, method, body] of [
    ["/api/admin/questions/1/answer", "PUT", { text: "路人乱答" }],
    ["/api/admin/questions/1/answer", "DELETE", undefined],
    ["/api/admin/questions/1", "DELETE", undefined],
  ]) {
    assert.equal((await call(app, endpoint, { method, body })).status, 401);
  }

  const cookie = await loginCookie(app);
  assert.equal((await call(app, "/api/questions")).status, 200);

  let response = await call(app, "/api/admin/questions/1/answer", {
    method: "PUT",
    cookie,
    body: { text: "  第一条来自主包的回答。  " },
  });
  assert.equal(response.status, 200);
  let data = await json(response);
  assert.equal(data.question.answer.text, "第一条来自主包的回答。");
  assert.ok(data.question.answer.createdAt);
  assert.equal(data.question.answer.updatedAt, null);
  const answerCreatedAt = data.question.answer.createdAt;

  let publicData = await json(await call(app, "/api/questions"));
  assert.equal(publicData.questions.find((question) => question.id === 1).answer.text, "第一条来自主包的回答。");
  assert.equal(publicData.questions.find((question) => question.id === 2).answer, null);

  response = await call(app, "/api/admin/questions/1/answer", {
    method: "PUT",
    cookie,
    body: { text: "修改后的回答。\n第二行也保留。" },
  });
  data = await json(response);
  assert.equal(data.question.answer.createdAt, answerCreatedAt, "修改回答保留原发布时间");
  assert.ok(data.question.answer.updatedAt);
  assert.match(data.question.answer.text, /第二行也保留/);

  // 给隐藏的 B1 问题写回答：主包能看到，访客的公开接口仍然完全看不到。
  response = await call(app, "/api/admin/questions/7/answer", {
    method: "PUT",
    cookie,
    body: { text: "给悄悄话的私密回答" },
  });
  assert.equal(response.status, 200);
  assert.equal((await json(response)).question.answer.text, "给悄悄话的私密回答");
  publicData = await json(await call(app, "/api/questions"));
  assert.equal(JSON.stringify(publicData).includes("给悄悄话的私密回答"), false);
  const ownerData = await json(await call(app, "/api/questions", { cookie }));
  assert.equal(ownerData.questions.find((question) => question.id === 7).answer.text, "给悄悄话的私密回答");

  for (const [endpoint, method, body, expected] of [
    ["/api/admin/questions/1/answer", "PUT", { text: "   " }, 400],
    ["/api/admin/questions/1/answer", "PUT", { text: "回".repeat(1001) }, 400],
    ["/api/admin/questions/999/answer", "PUT", { text: "找不到的问题" }, 404],
    ["/api/admin/questions/999/answer", "DELETE", undefined, 404],
  ]) {
    response = await call(app, endpoint, { method, cookie, body });
    assert.equal(response.status, expected, JSON.stringify(body));
  }

  response = await call(app, "/api/admin/questions/1/answer", { method: "DELETE", cookie });
  assert.equal(response.status, 200);
  assert.equal((await json(response)).question.answer, null);
  publicData = await json(await call(app, "/api/questions"));
  assert.equal(publicData.questions.find((question) => question.id === 1).answer, null);

  // 删除公开问题：公开数量从 6 变 5，访客重新上锁；隐藏问题不受影响。
  response = await call(app, "/api/admin/questions/1", { method: "DELETE", cookie });
  assert.equal(response.status, 200);
  data = await json(response);
  assert.equal(data.deletedId, 1);
  assert.equal(data.visibleCount, 5);
  assert.equal(data.unlocked, false);
  assert.equal((await call(app, "/api/questions")).status, 423);

  // 删除隐藏问题不改变公开数量；删除不存在的或重复删除返回 404。
  response = await call(app, "/api/admin/questions/7", { method: "DELETE", cookie });
  data = await json(response);
  assert.equal(data.visibleCount, 5);
  assert.equal((await call(app, "/api/admin/questions/7", { method: "DELETE", cookie })).status, 404);
  assert.equal((await call(app, "/api/admin/questions/999", { method: "DELETE", cookie })).status, 404);

  const state = await store.read();
  assert.equal(state.questions.length, 5);
  assert.equal(state.nextQuestionId, 8, "删除问题不会复用旧编号");
  assert.equal(state.questions.some((question) => question.id === 1 || question.id === 7), false);
});

test("登录暴力尝试与匿名投稿都有频率限制", async () => {
  const clock = { value: Date.now() };
  const limited = createTestApp({
    clock,
    limits: { loginFailures: 2, loginWindowMs: 60_000, submissions: 2, submitWindowMs: 60_000 },
  });
  assert.equal((await login(limited.app, "wrong")).response.status, 401);
  let blocked = await login(limited.app, "wrong");
  assert.equal(blocked.response.status, 429);
  assert.equal((await json(blocked.response)).message, "不许再试了！互不打扰是基础的礼貌。");
  assert.ok(Number(blocked.response.headers.get("retry-after")) > 0);
  blocked = await login(limited.app, PASSCODE);
  assert.equal(blocked.response.status, 429, "被限流期间即使口令正确也先等待");

  clock.value += 61_000;
  assert.equal((await login(limited.app)).response.status, 200);

  assert.equal((await submit(limited.app, "第一条")).status, 201);
  assert.equal((await submit(limited.app, "第二条")).status, 201);
  const tooMany = await submit(limited.app, "第三条");
  assert.equal(tooMany.status, 429);
  assert.ok(Number(tooMany.headers.get("retry-after")) > 0);
});

test("连续输入五次错误口令会返回指定警告并暂时不能再试", async () => {
  const clock = { value: Date.now() };
  const { app } = createTestApp({ clock });
  const warning = "不许再试了！互不打扰是基础的礼貌。";

  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const result = await login(app, `wrong-${attempt}`);
    assert.equal(result.response.status, 401, `第 ${attempt} 次错误仍是普通提示`);
    assert.equal((await json(result.response)).error, "wrong_passcode");
  }
  const fifth = await login(app, "wrong-5");
  assert.equal(fifth.response.status, 429);
  const fifthBody = await json(fifth.response);
  assert.equal(fifthBody.error, "too_many_attempts");
  assert.equal(fifthBody.message, warning);
  assert.ok(fifthBody.retryAfter > 0);
  assert.ok(Number(fifth.response.headers.get("retry-after")) > 0);
  assert.equal(fifth.setCookie, "");

  const sixth = await login(app, PASSCODE);
  assert.equal(sixth.response.status, 429, "警告期间即使输入正确也先等待");
  assert.equal((await json(sixth.response)).message, warning);

  clock.value += 15 * 60 * 1000 + 1000;
  const afterWait = await login(app);
  assert.equal(afterWait.response.status, 200);
  assert.equal((await json(afterWait.response)).owner, true);
});

test("非法 JSON、错误类型、过大请求与未知接口都有稳妥的错误响应", async () => {
  const { app } = createTestApp();
  let response = await call(app, "/api/questions", {
    method: "POST",
    body: "{not-json",
  });
  assert.equal(response.status, 400);
  assert.equal((await json(response)).error, "invalid_json");

  response = await call(app, "/api/questions", { method: "POST", body: { text: 123, mode: "direct" } });
  assert.equal(response.status, 400);
  assert.equal((await json(response)).error, "empty_question");

  response = await call(app, "/api/questions", {
    method: "POST",
    body: { text: "有效文本", mode: "branch", path: "A1" },
  });
  assert.equal(response.status, 400);
  assert.equal((await json(response)).error, "invalid_path");

  response = await call(app, "/api/questions", {
    method: "POST",
    headers: { "content-length": "2000000" },
    body: { text: "太大" },
  });
  assert.equal(response.status, 413);

  response = await call(app, "/api/nope");
  assert.equal(response.status, 404);
  assert.equal((await json(response)).error, "not_found");
});

test("信任代理时，https 登录 Cookie 带 Secure", async () => {
  const { app } = createTestApp({ trustProxy: true });
  const response = await call(app, "/api/auth/login", {
    method: "POST",
    body: { passcode: PASSCODE },
    headers: { "x-forwarded-proto": "https" },
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("set-cookie"), /; Secure$/);
});

test("Worker 用 Web Crypto 的 PBKDF2 口令哈希与 HMAC 会话可用且会拒绝错误输入", async () => {
  const hash = await hashPasscodeWeb(PASSCODE);
  assert.match(hash, /^pbkdf2_sha256\$5000\$/);
  assert.equal(await verifyPasscodeWeb(PASSCODE, hash), true);
  assert.equal(await verifyPasscodeWeb("wrong-passcode", hash), false);
  assert.equal(await verifyPasscodeWeb(PASSCODE, `${hash}x`), false);

  const token = await createSessionTokenWeb(SECRET, 2_000_000_000_000);
  assert.equal((await verifySessionTokenWeb(token, SECRET, 2_000_000_000_500)).sub, "owner");
  assert.equal(await verifySessionTokenWeb(token, SECRET, 2_000_000_000_000 + 7 * 24 * 60 * 60 * 1000 + 1000), null);
  assert.equal(await verifySessionTokenWeb(token, `${SECRET}different`, 2_000_000_000_500), null);
  assert.equal(await verifySessionTokenWeb(`${token}A`, SECRET, 2_000_000_000_500), null);
  assert.equal((await WEB_CRYPTO_AUTH.verifyPasscode(PASSCODE, hash)), true);
});

test("JSON 存储可重启恢复，并按顺序处理并发更新", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "mailbox-store-"));
  const file = path.join(dir, "mailbox.json");
  try {
    const first = await new JsonStore(file).init();
    await Promise.all(
      Array.from({ length: 12 }, (_, index) =>
        first.update((draft) => {
          draft.questions.push({ id: draft.nextQuestionId, text: `并发 ${index}`, mode: "direct", path: [], hidden: false });
          draft.nextQuestionId += 1;
        }),
      ),
    );
    const reopened = await new JsonStore(file).init();
    const state = await reopened.read();
    assert.equal(state.questions.length, 12);
    assert.equal(state.nextQuestionId, 13);
    assert.equal(new Set(state.questions.map((question) => question.id)).size, 12);
    const raw = JSON.parse(await readFile(file, "utf8"));
    assert.equal(raw.questions.length, 12);
    assert.equal(raw.profile.name, "海落云暖暮");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("旧数据里的默认名字「O 海落云暖暮」会自动迁移为「海落云暖暮」", async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), "mailbox-name-migration-"));
  const file = path.join(dir, "mailbox.json");
  try {
    const legacy = {
      version: 1,
      nextQuestionId: 2,
      profile: { name: "O 海落云暖暮", avatar: null },
      questions: [
        {
          id: 1,
          text: "没有 answer 字段的旧问题",
          mode: "direct",
          path: [],
          hidden: false,
          createdAt: "2026-12-30T09:33:56.827Z",
          updatedAt: null,
        },
      ],
    };
    await writeFile(file, JSON.stringify(legacy), "utf8");
    const store = await new JsonStore(file).init();
    assert.equal((await store.read()).profile.name, "海落云暖暮");
    const persisted = JSON.parse(await readFile(file, "utf8"));
    assert.equal(persisted.profile.name, "海落云暖暮", "迁移会同时写回数据文件");
    assert.equal(persisted.questions[0].answer, null, "旧问题会自动补上 answer: null");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
