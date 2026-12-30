/**
 * 端到端验收：真实启动 server.mjs，用本机 Chrome 走完访客 → 主包全流程，
 * 并检查常见手机宽度没有横向溢出。运行：npm run test:e2e
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { hashPasscode } from "../src/auth.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ARTIFACTS = path.join(ROOT, "tests", ".artifacts", "e2e");
const SHOTS = path.join(ARTIFACTS, "shots");
const TEST_PASSCODE = "e2e-passcode-4826";

const DIRECT_Q = "这是第一条自由提问，想问问今天过得怎么样？";
const A4_Q = "主包能不能陪我玩？今晚有空吗？";
const HIDDEN_Q = "这是只想悄悄给主包看的烦恼";
const B1_PUBLIC_Q = "公开的烦恼也想被听见";
const A1_Q = "我打喷最近有点迷茫，想请教一下。";
const C2_Q = "想聊聊认真生活这件事。";
const D5_Q = "主播读这个：今天也要开心呀。";
const ANSWER_TEXT = "谢谢邀请，下次一定来！";
const UPDATED_ANSWER_TEXT = "谢谢邀请，下次一定来！\n记得提前叫我。";

// 独立于业务代码的第二份文案表，用来避免“同源测试”漏掉错字。
const EXPECTED_BRANCHES = [
  {
    key: "A",
    label: "当然是斯普拉遁相关",
    children: [
      ["1", "我打喷有些迷茫，想问一些问题"],
      ["2", "想认真讨论游戏理解"],
      ["3", "询问对某些武器的看法"],
      ["4", "主包能不能陪我玩？"],
      ["5", "主包你的活动办得怎么样？哎我有一计！"],
      ["6", "上面的都不是，其他方面"],
    ],
  },
  {
    key: "B",
    label: "对主包个人感兴趣",
    children: [
      ["1", "想倾诉自己目前的烦恼（可选择隐藏）"],
      ["2", "想更了解主包"],
      ["3", "其他，我有其他想问的内容"],
    ],
  },
  {
    key: "C",
    label: "或许是一些严肃的话题",
    children: [
      ["1", "想进行一些人生观价值观的碰撞"],
      ["2", "我有别的想问的（真的吗真的要为难主包这个文盲吗？但我很期待大家会问什么！）"],
    ],
  },
  {
    key: "D",
    label: "嘎达嘎达",
    children: [
      ["1", "奶龙"],
      ["2", "干嘛......"],
      ["3", "哦嘿嘿嘿嘿嘿"],
      ["4", "几个选项无差分但我就是想分了"],
      ["5", "主播读这个"],
    ],
  },
];

function log(message) {
  console.log(`• ${message}`);
}

function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error("找不到 Chrome。请设置 CHROME_PATH 后重试。");
  return found;
}

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitUntil(check, { timeout = 8000, interval = 60, label = "条件" } = {}) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeout) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(`${label}在 ${timeout}ms 内没有满足${lastError ? `：${lastError.message}` : ""}`);
}

async function getJson(url, options) {
  const response = await fetch(url, options);
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = {};
  }
  return { status: response.status, data: body, headers: response.headers };
}

async function readOptionButtons(page, containerSelector = "#branchOptions") {
  return page.locator(`${containerSelector} .option-btn`).evaluateAll((buttons) =>
    buttons.map((button) => ({
      key: button.querySelector(".option-btn__key")?.textContent || "",
      label: button.querySelector(".option-btn__text")?.textContent || "",
      current: button.classList.contains("is-current"),
      optionKey: button.dataset.optionKey || "",
    })),
  );
}

async function noHorizontalOverflow(page, label) {
  const result = await page.evaluate(() => {
    const content = document.querySelector("#boxContent");
    const landing = document.querySelector("#landingScreen");
    return {
      viewport: window.innerWidth,
      doc: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      boxContent: content && !document.querySelector("#boxScreen").hidden
        ? { scrollWidth: content.scrollWidth, clientWidth: content.clientWidth }
        : null,
      landingWidth: landing && !landing.hidden ? landing.scrollWidth : null,
    };
  });
  assert.ok(result.doc <= result.viewport + 1, `${label}: 文档横向溢出 ${JSON.stringify(result)}`);
  assert.ok(result.body <= result.viewport + 1, `${label}: body 横向溢出 ${JSON.stringify(result)}`);
  if (result.boxContent) {
    assert.ok(
      result.boxContent.scrollWidth <= result.boxContent.clientWidth + 1,
      `${label}: 提问区域横向溢出 ${JSON.stringify(result)}`,
    );
  }
  if (result.landingWidth !== null) {
    assert.ok(result.landingWidth <= result.viewport + 1, `${label}: 封面横向溢出 ${JSON.stringify(result)}`);
  }
}

async function runResponsiveChecks(browser, baseUrl) {
  log("检查 320 / 360 / 430 / 桌面宽度下的布局与可操作性");
  const viewports = [
    { name: "320", width: 320, height: 568, mobile: true },
    { name: "360", width: 360, height: 640, mobile: true },
    { name: "430", width: 430, height: 932, mobile: true },
    { name: "desktop", width: 1280, height: 900, mobile: false },
  ];

  for (const viewport of viewports) {
    const context = await browser.newContext({
      viewport: { width: viewport.width, height: viewport.height },
      isMobile: viewport.mobile,
      hasTouch: viewport.mobile,
      deviceScaleFactor: 1,
      reducedMotion: "reduce",
      locale: "zh-CN",
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(baseUrl, { waitUntil: "networkidle" });
    await noHorizontalOverflow(page, `${viewport.name} 封面`);
    const landingMetrics = await page.evaluate(() => {
      const cta = document.querySelector("#openBoxBtn").getBoundingClientRect();
      const app = document.querySelector("#app").getBoundingClientRect();
      return {
        cta: { left: cta.left, right: cta.right, top: cta.top, bottom: cta.bottom, width: cta.width, height: cta.height },
        app: { left: app.left, right: app.right, top: app.top, bottom: app.bottom, width: app.width, height: app.height },
      };
    });
    assert.ok(landingMetrics.cta.left >= landingMetrics.app.left - 1, `${viewport.name}: 按钮超出左侧`);
    assert.ok(landingMetrics.cta.right <= landingMetrics.app.right + 1, `${viewport.name}: 按钮超出右侧`);
    assert.ok(Math.abs(landingMetrics.cta.width - landingMetrics.cta.height) < 1.5, `${viewport.name}: 按钮不是圆形`);
    await page.screenshot({ path: path.join(SHOTS, `responsive-${viewport.name}-landing.png`) });

    await page.click("#openBoxBtn");
    await page.waitForSelector("#boxScreen:not([hidden])");
    await noHorizontalOverflow(page, `${viewport.name} 自主提问`);
    if (["320", "430", "desktop"].includes(viewport.name)) {
      await page.screenshot({ path: path.join(SHOTS, `responsive-${viewport.name}-direct.png`) });
    }

    await page.click("#branchTab");
    await page.click('#branchOptions .option-btn[data-option-key="D"]');
    assert.equal((await page.locator("#branchOptions .option-btn").count()), 5);
    await noHorizontalOverflow(page, `${viewport.name} 方向选项`);
    await page.click('#branchOptions .option-btn[data-option-key="D5"]');
    await page.waitForSelector("#branchForm:not([hidden])");
    await page.locator("#branchSubmit").scrollIntoViewIfNeeded();
    assert.equal(await page.locator("#branchSubmit").isVisible(), true);
    await noHorizontalOverflow(page, `${viewport.name} 分支提问框`);
    if (["320", "430"].includes(viewport.name)) {
      await page.screenshot({ path: path.join(SHOTS, `responsive-${viewport.name}-branch-composer.png`) });
    }

    await page.click("#viewToggleBtn");
    await page.waitForSelector("#listPanel:not([hidden])");
    await page.waitForSelector("#questionList .question-card");
    assert.equal(await page.locator("#questionList .question-card").count(), 6);
    await noHorizontalOverflow(page, `${viewport.name} 公开问题列表`);
    const cardOverflow = await page.evaluate(() =>
      [...document.querySelectorAll(".question-card")].map((card) => {
        const rect = card.getBoundingClientRect();
        return rect.left < -1 || rect.right > window.innerWidth + 1;
      }),
    );
    assert.equal(cardOverflow.some(Boolean), false, `${viewport.name}: 问题卡片超出屏幕`);
    if (["320", "430", "desktop"].includes(viewport.name)) {
      await page.screenshot({ path: path.join(SHOTS, `responsive-${viewport.name}-list.png`) });
    }
    await page.click("#branchViewTab");
    await page.waitForSelector("#questionList .question-group");
    await noHorizontalOverflow(page, `${viewport.name} 按分支查看列表`);
    if (["320", "430"].includes(viewport.name)) {
      await page.screenshot({ path: path.join(SHOTS, `responsive-${viewport.name}-list-branch.png`) });
    }
    assert.deepEqual(errors, [], `${viewport.name}: 页面脚本错误`);
    await context.close();
  }
}

async function main() {
  await rm(ARTIFACTS, { recursive: true, force: true });
  await mkdir(SHOTS, { recursive: true });
  const dataFile = path.join(ARTIFACTS, "mailbox.json");
  const port = await freePort();
  const baseUrl = `http://127.0.0.1:${port}`;

  const env = {
    ...process.env,
    PORT: String(port),
    HOST: "127.0.0.1",
    DATA_FILE: dataFile,
    OWNER_PASSCODE_HASH: hashPasscode(TEST_PASSCODE),
    SESSION_SECRET: `e2e-session-secret-${"z".repeat(44)}`,
    TRUST_PROXY: "0",
    MAILBOX_IGNORE_DOTENV: "1",
  };

  let serverLogs = "";
  const server = spawn(process.execPath, ["server.mjs"], {
    cwd: ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (chunk) => {
    serverLogs += chunk.toString();
  });
  server.stderr.on("data", (chunk) => {
    serverLogs += chunk.toString();
  });

  let browser;
  let page;
  const pageErrors = [];
  let context;

  try {
    await waitUntil(
      async () => {
        if (server.exitCode !== null) throw new Error("测试服务器提前退出");
        const response = await fetch(`${baseUrl}/api/health`);
        return response.ok;
      },
      { label: "本地测试服务器启动", timeout: 12000 },
    );
    log("独立测试服务器已启动，开始真实浏览器验收");

    browser = await chromium.launch({
      executablePath: findChrome(),
      headless: true,
      args: ["--no-sandbox", "--disable-crash-reporter"],
    });
    context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
      timezoneId: "Asia/Shanghai",
      reducedMotion: "reduce",
    });
    page = await context.newPage();
    page.on("pageerror", (error) => pageErrors.push(`pageerror: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error" && !/Failed to load resource: the server responded with a status of (401|423|429)/.test(message.text())) {
        pageErrors.push(`console: ${message.text()}`);
      }
    });
    page.on("requestfailed", (request) => {
      // 主动关闭页面时 Chrome 可能取消正在进行的请求，不把它算作页面错误。
      if (!request.failure()?.errorText?.includes("ERR_ABORTED")) {
        pageErrors.push(`requestfailed: ${request.url()} ${request.failure()?.errorText}`);
      }
    });

    const screenshot = async (name) => page.screenshot({ path: path.join(SHOTS, name) });
    const site = () => page.evaluate(async () => (await fetch("/api/site", { cache: "no-store" })).json());
    const guestQuestions = async () => getJson(`${baseUrl}/api/questions`);
    const waitForClosed = (selector) => page.waitForFunction((sel) => !document.querySelector(sel)?.open, selector);
    const waitForToast = (text) =>
      page.waitForFunction(
        (fragment) => {
          const toast = document.querySelector("#toast");
          return toast.classList.contains("is-visible") && toast.textContent.includes(fragment);
        },
        text,
        { timeout: 4000 },
      );
    const waitForSite = (predicate) =>
      waitUntil(async () => predicate(await site()), { label: "站点状态更新" });
    const checkGate = async (expectedTitle) => {
      await page.click("#viewToggleBtn");
      await page.waitForFunction(() => document.querySelector("#gateDialog").open);
      assert.equal((await page.locator("#gateTitle").innerText()).trim(), expectedTitle);
      assert.match(await page.locator("#gateText").innerText(), /五个问题以内暂不开放查看/);
      assert.equal(await page.locator("#listPanel").isVisible(), false, "门槛弹出时不应露出问题列表");
      await page.locator("#gateDialog [data-close-dialog]").click();
      await waitForClosed("#gateDialog");
    };
    const submitDirect = async (text) => {
      await page.click("#directTab");
      await page.fill("#directText", text);
      assert.equal(await page.locator("#directSubmit").isEnabled(), true, "填写后投递按钮应可用");
      await page.click("#directSubmit");
      await page.waitForFunction(() => document.querySelector("#directText").value === "", null, { timeout: 4000 });
    };
    const chooseBranch = async (branchKey, leafKey) => {
      if ((await page.locator("#branchTab").getAttribute("aria-selected")) !== "true") await page.click("#branchTab");
      if (await page.locator("#branchTrail .trail-step").count()) {
        // 一次或两次点击已选大方向，可确保回到大方向列表。
        while (await page.locator("#branchTrail .trail-step").count()) {
          await page.locator("#branchTrail button.trail-step").first().click();
        }
      }
      await page.click(`#branchOptions .option-btn[data-option-key="${branchKey}"]`);
      await page.waitForSelector(`#branchOptions .option-btn[data-option-key="${leafKey}"]`);
      assert.equal((await page.locator("#branchTrail .trail-step__text").allInnerTexts())[0], EXPECTED_BRANCHES.find((item) => item.key === branchKey).label);
      await page.click(`#branchOptions .option-btn[data-option-key="${leafKey}"]`);
      await page.waitForSelector("#branchForm:not([hidden])");
    };
    const submitBranch = async (branchKey, leafKey, text, { hidden = false } = {}) => {
      await chooseBranch(branchKey, leafKey);
      if (hidden) {
        await page.locator("#hideOption .check-row").click();
        assert.equal(await page.locator("#hideCheckbox").isChecked(), true);
      }
      await page.fill("#branchText", text);
      assert.equal(await page.locator("#branchSubmit").isEnabled(), true);
      await page.click("#branchSubmit");
      await page.waitForSelector('#branchOptions .option-btn[data-option-key="A"]', { timeout: 5000 });
      assert.equal(await page.locator("#branchText").inputValue(), "");
    };

    /* -------------------- 封面与第二屏初始状态 -------------------- */

    await page.goto(baseUrl, { waitUntil: "networkidle" });
    assert.equal((await page.locator("#landingTitle").innerText()).trim(), "匿名提问箱");
    assert.equal((await page.locator("#landingSubtitle").innerText()).trim(), "海落云暖暮");
    assert.equal((await page.locator("#openBoxBtn .round-cta__text").innerText()).trim(), "聊点什么");
    const landing = await page.evaluate(() => {
      const title = document.querySelector("#landingTitle");
      const subtitle = document.querySelector("#landingSubtitle");
      const button = document.querySelector("#openBoxBtn");
      const titleStyle = getComputedStyle(title);
      const subtitleStyle = getComputedStyle(subtitle);
      const buttonStyle = getComputedStyle(button);
      const rect = button.getBoundingClientRect();
      return {
        titleSize: parseFloat(titleStyle.fontSize),
        subtitleSize: parseFloat(subtitleStyle.fontSize),
        buttonWidth: rect.width,
        buttonHeight: rect.height,
        buttonCenterY: rect.top + rect.height / 2,
        buttonRadius: buttonStyle.borderRadius,
        viewportHeight: innerHeight,
        avatarCount: document.querySelectorAll("#landingScreen img").length,
      };
    });
    assert.ok(landing.titleSize >= 48, "标题应为大字");
    assert.ok(landing.subtitleSize <= 20, "副标题应为小字");
    assert.ok(landing.titleSize >= landing.subtitleSize * 3);
    assert.ok(Math.abs(landing.buttonWidth - landing.buttonHeight) < 1.1, "按钮应为正圆");
    assert.ok(landing.buttonRadius.includes("50%"));
    assert.ok(
      landing.buttonCenterY > landing.viewportHeight * 0.64 &&
        landing.buttonCenterY < landing.viewportHeight * 0.83,
      `圆形按钮应在屏幕中下方，实际中心 ${landing.buttonCenterY}/${landing.viewportHeight}`,
    );
    assert.equal(landing.avatarCount, 0, "封面不展示头像或图片");
    await noHorizontalOverflow(page, "390 封面");
    await screenshot("01-landing.png");
    log("封面：标题 / 副标题 / 圆形按钮与位置正确");

    await page.click("#openBoxBtn");
    await page.waitForSelector("#boxScreen:not([hidden])");
    assert.equal((await page.locator("#profileName").innerText()).trim(), "海落云暖暮");
    assert.equal((await page.locator("#viewToggleBtn").innerText()).trim(), "查看");
    const avatarBox = await page.locator("#avatarImage").boundingBox();
    assert.ok(avatarBox && avatarBox.width >= 40 && avatarBox.width <= 48, "头像应小巧（约 44px）");
    assert.equal(await page.locator("#avatarImage").evaluate((node) => node.complete && node.naturalWidth > 0), true);
    assert.equal((await page.locator(".mode-tab").allInnerTexts()).map((text) => text.trim()).join("|"), "自主自由提问|选择方向提问");
    assert.equal(await page.locator("#directTab").getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("#directText").isVisible(), true);
    await noHorizontalOverflow(page, "390 第二屏初始");
    await screenshot("02-ask-direct.png");
    log("第二屏：头像 + 名字、查看按钮、两种提问方式呈现正确");

    // 点击头像只能进入主包口令，不是放大图片。
    await page.click("#profileButton");
    await page.waitForFunction(() => document.querySelector("#authDialog").open);
    assert.equal(await page.locator("#authDialog img").count(), 0, "点击头像不应打开放大图片");
    assert.equal((await page.locator("#authTitle").innerText()).trim(), "主包入口");
    assert.equal(await page.locator("#authDialog .field-label").count(), 0, "口令小字已删除");
    assert.equal(await page.locator("#passcode").getAttribute("placeholder"), null, "输入框没有口令提示小字");
    assert.equal((await page.locator("body").innerText()).includes("只属于你"), false, "只属于你文案已替换");
    await page.keyboard.press("Escape");
    await waitForClosed("#authDialog");
    log("头像不可放大；头像入口显示「主包入口」标题，没有口令小字或旧文案");

    /* -------------------- 访客：门槛与全部分支文案 -------------------- */

    await checkGate("信箱还在等第一个问题");
    await screenshot("03-gate-empty.png");
    log("0 条时查看被门槛挡住，未渲染问题列表");

    await submitDirect(DIRECT_Q);
    await waitForToast("收到啦");
    await waitForSite((value) => value.visibleCount === 1);
    assert.equal(await page.locator("#directText").inputValue(), "");
    await checkGate("还差 5 个问题");

    await page.click("#branchTab");
    await page.waitForSelector("#branchOptions .option-btn");
    let options = await readOptionButtons(page);
    assert.deepEqual(options.map(({ key, label }) => ({ key, label })), EXPECTED_BRANCHES.map(({ key, label }) => ({ key, label })));

    for (const branch of EXPECTED_BRANCHES) {
      await page.click(`#branchOptions .option-btn[data-option-key="${branch.key}"]`);
      await page.waitForSelector(`#branchOptions .option-btn[data-option-key="${branch.key}${branch.children[0][0]}"]`);
      options = await readOptionButtons(page);
      assert.deepEqual(
        options.map(({ key, label }) => ({ key, label })),
        branch.children.map(([key, label]) => ({ key, label })),
        `分支 ${branch.key} 的下级文案必须逐字一致`,
      );
      assert.deepEqual(await page.locator("#branchTrail .trail-step__text").allInnerTexts(), [branch.label], "已选大方向应保留显示");
      await page.locator("#branchTrail button.trail-step").click();
      await page.waitForSelector('#branchOptions .option-btn[data-option-key="A"]');
    }
    log("A/B/C/D 全部 20 个下级选项、保留已选方向和返回重选均正常");

    await chooseBranch("A", "A4");
    assert.equal((await page.locator("#branchNotice").innerText()).trim(), "那是另外的价钱！");
    assert.deepEqual(await page.locator("#branchTrail .trail-step__text").allInnerTexts(), [
      "当然是斯普拉遁相关",
      "主包能不能陪我玩？",
    ]);
    assert.equal(await page.locator("#hideOption").isVisible(), false, "A4 不应出现隐藏选项");
    await screenshot("04-branch-a4.png");
    await page.fill("#branchText", A4_Q);
    await page.click("#branchSubmit");
    await page.waitForSelector('#branchOptions .option-btn[data-option-key="A"]');
    await waitForToast("收到啦");
    await waitForSite((value) => value.visibleCount === 2);
    log("A4 特殊文案「那是另外的价钱！」、路径保留、提问提交正常");

    await chooseBranch("B", "B1");
    assert.equal(
      (await page.locator("#branchNotice").innerText()).trim(),
      "放心吧，选择隐藏后我不会在直播里念，抱抱你，辛苦啦！",
    );
    assert.equal(await page.locator("#hideOption").isVisible(), true);
    assert.match(await page.locator("#hideOption .check-row").innerText(), /选择隐藏（不在直播里念）/);
    assert.deepEqual(await page.locator("#branchTrail .trail-step__text").allInnerTexts(), [
      "对主包个人感兴趣",
      "想倾诉自己目前的烦恼（可选择隐藏）",
    ]);
    await screenshot("05-branch-b1.png");
    await page.locator("#hideOption .check-row").click();
    await page.fill("#branchText", HIDDEN_Q);
    await page.click("#branchSubmit");
    await page.waitForSelector('#branchOptions .option-btn[data-option-key="A"]');
    await waitForToast("已经替你藏好");
    await waitForSite((value) => value.visibleCount === 2);
    assert.equal((await guestQuestions()).status, 423, "只有 2 条公开问题时访客仍看不到");
    log("B1 特殊文案、可选隐藏与悄悄话提交正常；隐藏问题不占公开名额");

    await submitBranch("B", "B1", B1_PUBLIC_Q);
    await waitForToast("收到啦");
    await waitForSite((value) => value.visibleCount === 3);
    await submitBranch("A", "A1", A1_Q);
    await waitForSite((value) => value.visibleCount === 4);
    await submitBranch("C", "C2", C2_Q);
    await waitForSite((value) => value.visibleCount === 5);
    await checkGate("还差 1 个问题");
    assert.equal((await guestQuestions()).status, 423, "恰好 5 条公开问题时仍不允许查看");
    await submitBranch("D", "D5", D5_Q);
    await waitForToast("收到啦");
    await waitForSite((value) => value.visibleCount === 6);
    assert.equal((await guestQuestions()).status, 200, "第 6 条公开问题提交后开放查看");
    log("第 1–5 条保持锁定；提交第 6 条公开问题后解锁（隐藏问题不计入）");

    /* -------------------- 访客公开列表 -------------------- */

    await page.click("#viewToggleBtn");
    await page.waitForSelector("#listPanel:not([hidden])");
    await page.waitForSelector('#questionList[aria-busy="false"] .question-card');
    assert.equal((await page.locator("#viewToggleBtn").innerText()).trim(), "去提问");
    assert.equal((await page.locator("#listCount").innerText()).trim(), "6 条");
    assert.equal(await page.locator("#questionList .question-card").count(), 6);
    let visibleTexts = await page.locator("#questionList .question-text").allInnerTexts();
    assert.equal(visibleTexts.length, 6);
    assert.equal(visibleTexts.includes(HIDDEN_Q), false, "访客列表绝不能出现隐藏问题");
    assert.equal((await page.locator("#questionList").innerText()).includes("归入方向"), false, "访客没有主包管理按钮");

    const directCardGuest = page.locator("#questionList .question-card").filter({ hasText: DIRECT_Q });
    assert.equal((await directCardGuest.locator(".tag--direct").innerText()).trim(), "自由提问");
    assert.equal(await directCardGuest.locator(".question-route").count(), 0);
    const a4CardGuest = page.locator("#questionList .question-card").filter({ hasText: A4_Q });
    assert.equal((await a4CardGuest.locator(".tag--branch").innerText()).trim(), "A 当然是斯普拉遁相关");
    assert.equal((await a4CardGuest.locator(".question-route__key").innerText()).trim(), "A4");
    assert.equal((await a4CardGuest.locator(".question-route__label").innerText()).trim(), "主包能不能陪我玩？");
    await screenshot("06-guest-list.png");
    log("访客解锁列表：6 条、无隐藏内容、无管理入口，方向标签与题目对应");

    await page.click("#viewToggleBtn");
    await page.waitForSelector("#askPanel:not([hidden])");
    assert.equal((await page.locator("#viewToggleBtn").innerText()).trim(), "查看");
    await page.click("#viewToggleBtn");
    await page.waitForSelector("#listPanel:not([hidden])");
    await page.waitForSelector('#questionList[aria-busy="false"] .question-card');
    log("提问页 ⇄ 查看页切换正常");

    assert.equal(
      (await page.locator(".view-tab").allInnerTexts()).map((text) => text.trim()).join("|"),
      "按提问顺序查看|按分支查看",
    );
    assert.equal(await page.locator("#orderViewTab").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator("#branchViewTab").getAttribute("aria-pressed"), "false");
    let guestIds = await page
      .locator("#questionList .question-card")
      .evaluateAll((cards) => cards.map((card) => Number(card.dataset.id)));
    assert.deepEqual(guestIds, [1, 2, 4, 5, 6, 7], "按提问顺序查看应为从早到晚的 #01 → #07（隐藏问题除外）");

    await page.click("#branchViewTab");
    await page.waitForSelector("#questionList .question-group");
    assert.equal(await page.locator("#orderViewTab").getAttribute("aria-pressed"), "false");
    assert.equal(await page.locator("#branchViewTab").getAttribute("aria-pressed"), "true");
    const guestGroups = await page.locator("#questionList .question-group").evaluateAll((groups) =>
      groups.map((group) => ({
        key: group.dataset.group,
        label: group.querySelector(".question-group__label").textContent.trim(),
        count: group.querySelector(".question-group__count").textContent.trim(),
        ids: [...group.querySelectorAll(".question-card")].map((card) => Number(card.dataset.id)),
      })),
    );
    assert.deepEqual(guestGroups, [
      { key: "A", label: "当然是斯普拉遁相关", count: "2 条", ids: [5, 2] },
      { key: "B", label: "对主包个人感兴趣", count: "1 条", ids: [4] },
      { key: "C", label: "或许是一些严肃的话题", count: "1 条", ids: [6] },
      { key: "D", label: "嘎达嘎达", count: "1 条", ids: [7] },
      { key: "direct", label: "自由提问", count: "1 条", ids: [1] },
    ]);
    assert.equal((await page.locator("#questionList").innerText()).includes("归入方向"), false);
    await screenshot("06b-guest-list-branch.png");

    await page.click("#orderViewTab");
    await page.waitForFunction(() => document.querySelector("#questionList .question-group") === null);
    guestIds = await page
      .locator("#questionList .question-card")
      .evaluateAll((cards) => cards.map((card) => Number(card.dataset.id)));
    assert.deepEqual(guestIds, [1, 2, 4, 5, 6, 7]);
    log("访客查看方式：按提问顺序从早到晚 / 按分支分组（A→B→C→D→自由提问，组内按小方向与编号）");

    await runResponsiveChecks(browser, baseUrl);
    // 响应式检查新建了页面/上下文，但主页面保持不变。
    assert.equal(await page.locator("#listPanel").isVisible(), true);

    /* -------------------- 主包登录与资料修改 -------------------- */

    await page.click("#profileButton");
    await page.waitForFunction(() => document.querySelector("#authDialog").open);
    await page.fill("#passcode", "definitely-wrong");
    await page.click("#authSubmit");
    await page.waitForFunction(() => document.querySelector("#authError").textContent.includes("口令不对"));
    assert.equal((await site()).owner, false);
    assert.equal(await page.locator("#authDialog").evaluate((dialog) => dialog.open), true);
    await page.fill("#passcode", TEST_PASSCODE);
    await page.click("#authSubmit");
    await page.waitForFunction(() => document.querySelector("#studioDialog").open);
    assert.equal((await page.locator("#studioTitle").innerText()).trim(), "主包设置");
    assert.equal((await page.locator("#studioDialog .eyebrow").innerText()).trim(), "主包入口");
    await screenshot("07-owner-studio.png");
    log("错误口令被拒；正确口令通过头像入口进入主包设置");

    await page.setInputFiles("#avatarInput", path.join(ROOT, "public", "assets", "apple-touch-icon.png"));
    await page.waitForFunction(() => document.querySelector("#avatarPreview").src.startsWith("data:image/"));
    assert.match(await page.locator("#avatarFileNote").innerText(), /新头像已选好/);
    await page.fill("#profileNameInput", "云暖小海");
    await page.click("#saveProfileBtn");
    await waitForClosed("#studioDialog");
    await waitForToast("已经保存好啦");
    assert.equal((await page.locator("#profileName").innerText()).trim(), "云暖小海");
    assert.match(await page.locator("#avatarImage").getAttribute("src"), /^data:image\/webp;base64,/);
    let publicSite = await getJson(`${baseUrl}/api/site`);
    assert.equal(publicSite.data.profile.name, "云暖小海");
    assert.match(publicSite.data.profile.avatar, /^data:image\/webp;base64,/);
    assert.ok(publicSite.data.profile.avatar.length < 700_000, "压缩后的头像不应过大");
    log("主包上传头像并改名成功，压缩后的头像和名字已持久化");

    await page.reload({ waitUntil: "networkidle" });
    assert.equal((await page.locator("#landingSubtitle").innerText()).trim(), "云暖小海", "改名后封面小字同步更新");
    await page.click("#openBoxBtn");
    await page.waitForSelector("#boxScreen:not([hidden])");
    assert.equal((await page.locator("#profileName").innerText()).trim(), "云暖小海");
    assert.match(await page.locator("#avatarImage").getAttribute("src"), /^data:image\/webp;base64,/);
    await page.click("#viewToggleBtn");
    await page.waitForSelector('#questionList[aria-busy="false"] .question-card');
    assert.equal(await page.locator("#questionList .question-card").count(), 7, "主包可以看到 6 条公开 + 1 条隐藏");
    log("刷新后头像与改名仍然生效；主包查看列表可看到 7 条（含隐藏）");

    /* -------------------- 主包管理：隐藏、解锁门槛、归类 -------------------- */

    const hiddenCard = page.locator("#questionList .question-card").filter({ hasText: HIDDEN_Q });
    assert.equal(await hiddenCard.locator(".tag--hidden").innerText(), "已隐藏");
    assert.equal((await hiddenCard.locator(".visibility-toggle").getAttribute("aria-checked")) === "true", true);
    assert.equal((await hiddenCard.locator(".visibility-toggle").getAttribute("role")) === "switch", true);
    const directCardOwner = page.locator("#questionList .question-card").filter({ hasText: DIRECT_Q });
    assert.match(await directCardOwner.locator('[data-action="classify"]').innerText(), /归入方向/);
    assert.equal(await page.locator("#questionList .visibility-toggle").count(), 2, "两条 B1 问题各有一个可见性开关");
    await screenshot("08-owner-list.png");
    log("主包列表：看见隐藏问题与标记，自由提问有「归入方向」，B1 有可见性开关");

    const publicB1Card = () => page.locator("#questionList .question-card").filter({ hasText: B1_PUBLIC_Q });
    await publicB1Card().locator(".visibility-toggle").click();
    await page.waitForFunction(
      (text) =>
        [...document.querySelectorAll(".question-card")].some(
          (card) => card.textContent.includes(text) && card.classList.contains("is-hidden"),
        ),
      B1_PUBLIC_Q,
    );
    await waitForToast("已经藏好啦");
    await waitForSite((value) => value.visibleCount === 5);
    assert.equal((await guestQuestions()).status, 423, "主包藏起一条后公开数量 5 条，访客重新被锁");
    assert.equal(await publicB1Card().locator(".visibility-toggle").getAttribute("aria-checked"), "true");
    assert.equal(await page.locator("#questionList .question-card").count(), 7, "主包自己仍能看见全部");
    await publicB1Card().locator(".visibility-toggle").click();
    await page.waitForFunction(
      (text) =>
        [...document.querySelectorAll(".question-card")].some(
          (card) => card.textContent.includes(text) && !card.classList.contains("is-hidden"),
        ),
      B1_PUBLIC_Q,
    );
    await waitForToast("重新公开啦");
    await waitForSite((value) => value.visibleCount === 6);
    assert.equal((await guestQuestions()).status, 200);
    log("B1 可见性开关：藏起后访客 5 条重新上锁，主包仍可见；重新公开后恢复解锁");

    await directCardOwner.locator('[data-action="classify"]').click();
    await page.waitForFunction(() => document.querySelector("#classifyDialog").open);
    assert.equal((await page.locator("#classifyTitle").innerText()).trim(), "归入哪个方向？");
    assert.equal((await page.locator("#classifyTrail .trail-step").count()), 0, "自由提问从大方向开始选择");
    let classifyOptions = await readOptionButtons(page, "#classifyOptions");
    assert.deepEqual(classifyOptions.map(({ key }) => key), ["A", "B", "C", "D"]);
    await page.click('#classifyOptions .option-btn[data-option-key="C"]');
    await page.waitForSelector('#classifyOptions .option-btn[data-option-key="C2"]');
    classifyOptions = await readOptionButtons(page, "#classifyOptions");
    assert.deepEqual(classifyOptions.map(({ key, label }) => ({ key, label })), EXPECTED_BRANCHES[2].children.map(([key, label]) => ({ key, label })));
    await screenshot("09-owner-classify.png");
    await page.click('#classifyOptions .option-btn[data-option-key="C2"]');
    await waitForClosed("#classifyDialog");
    await waitForToast("已经归好方向啦");
    await page.waitForFunction(
      (text) => {
        const card = [...document.querySelectorAll(".question-card")].find((item) => item.textContent.includes(text));
        return card?.querySelector(".tag--branch")?.textContent.includes("或许是一些严肃的话题");
      },
      DIRECT_Q,
    );
    const movedCard = page.locator("#questionList .question-card").filter({ hasText: DIRECT_Q });
    assert.equal(await movedCard.locator(".tag--direct").count(), 0);
    assert.equal((await movedCard.locator(".tag--branch").innerText()).trim(), "C 或许是一些严肃的话题");
    assert.equal((await movedCard.locator(".question-route__key").innerText()).trim(), "C2");
    assert.match(await movedCard.locator('[data-action="classify"]').innerText(), /调整方向/);
    const publicAfterMove = await guestQuestions();
    assert.equal(publicAfterMove.status, 200);
    const movedPublic = publicAfterMove.data.questions.find((question) => question.id === 1);
    assert.equal(movedPublic.mode, "branch");
    assert.deepEqual(movedPublic.path, ["C", "C2"]);
    await screenshot("10-owner-list-classified.png");
    log("主包把自由提问逐级归入 C → 2，访客公开接口立即显示归类后的方向");

    // 再打开一次归类浮层：应从当前大方向 C 开始，并可调整到别的大方向。
    await movedCard.locator('[data-action="classify"]').click();
    await page.waitForFunction(() => document.querySelector("#classifyDialog").open);
    await page.waitForSelector('#classifyOptions .option-btn.is-current[data-option-key="C2"]');
    assert.equal(await page.locator("#classifyToDirectBtn").isVisible(), true, "已归类的问题可以恢复自由提问");
    await page.click("#classifyToDirectBtn");
    await waitForClosed("#classifyDialog");
    await waitForToast("已改回自由提问");
    await page.waitForFunction(
      (text) => {
        const card = [...document.querySelectorAll(".question-card")].find((item) => item.textContent.includes(text));
        return card?.querySelector(".tag--direct")?.textContent.trim() === "自由提问";
      },
      DIRECT_Q,
    );
    assert.deepEqual(
      (await guestQuestions()).data.questions.find((question) => question.id === 1).path,
      [],
    );
    // 再归回 C2，方便截图里的最终效果与后续演示。
    await movedCard.locator('[data-action="classify"]').click();
    await page.waitForFunction(() => document.querySelector("#classifyDialog").open);
    await page.click('#classifyOptions .option-btn[data-option-key="C"]');
    await page.click('#classifyOptions .option-btn[data-option-key="C2"]');
    await waitForClosed("#classifyDialog");
    await page.waitForFunction(
      (text) => {
        const card = [...document.querySelectorAll(".question-card")].find((item) => item.textContent.includes(text));
        return card?.querySelector(".question-route__key")?.textContent.trim() === "C2";
      },
      DIRECT_Q,
    );
    log("调整方向浮层从当前分类开始，并支持恢复为自由提问");

    /* -------------------- 头像重置 / 名字恢复 / 退出主包模式 -------------------- */

    await page.click("#profileButton");
    await page.waitForFunction(() => document.querySelector("#studioDialog").open);
    assert.equal(await page.locator("#profileNameInput").inputValue(), "云暖小海");
    await page.click("#resetAvatarBtn");
    assert.equal(await page.locator("#avatarPreview").getAttribute("src"), "./assets/avatar.jpg");
    await page.fill("#profileNameInput", "海落云暖暮");
    await page.click("#saveProfileBtn");
    await waitForClosed("#studioDialog");
    await waitForToast("已经保存好啦");
    assert.equal((await page.locator("#profileName").innerText()).trim(), "海落云暖暮");
    assert.equal(await page.locator("#avatarImage").getAttribute("src"), "./assets/avatar.jpg");
    publicSite = await getJson(`${baseUrl}/api/site`);
    assert.deepEqual(publicSite.data.profile, { name: "海落云暖暮", avatar: null });
    log("主包可以换回默认头像并把名字恢复；站点默认头像仍是提供的图片");

    // 再次藏起公开 B1，使公开数回到 5；退出后应立刻回落为访客上锁状态。
    await publicB1Card().locator(".visibility-toggle").click();
    await waitForToast("已经藏好啦");
    await waitForSite((value) => value.visibleCount === 5);
    await page.click("#profileButton");
    await page.waitForFunction(() => document.querySelector("#studioDialog").open);
    await page.click("#logoutBtn");
    await waitForClosed("#studioDialog");
    await waitForToast("已退出主包模式");
    await page.waitForSelector("#askPanel:not([hidden])");
    assert.equal(await page.locator("#viewToggleBtn").innerText(), "查看");
    assert.equal(await page.locator("#questionList").innerText(), "", "退出后必须清空曾加载的含隐藏问题的列表 DOM");
    const visitorSite = await site();
    assert.equal(visitorSite.owner, false);
    assert.equal(visitorSite.visibleCount, 5);
    assert.equal(visitorSite.unlocked, false);
    assert.equal((await guestQuestions()).status, 423);
    await checkGate("还差 1 个问题");
    await screenshot("11-gate-locked-after-logout.png");
    log("退出主包模式后列表 DOM 立即清空，公开数不足 6 时访客被重新上锁");

    // 从门槛弹窗也能进入主包口令并直接查看全部问题。
    await page.click("#viewToggleBtn");
    await page.waitForFunction(() => document.querySelector("#gateDialog").open);
    await page.click("#gateOwnerBtn");
    await page.waitForFunction(() => document.querySelector("#authDialog").open);
    await page.fill("#passcode", TEST_PASSCODE);
    await page.click("#authSubmit");
    await page.waitForSelector("#listPanel:not([hidden])");
    await page.waitForSelector('#questionList[aria-busy="false"] .question-card');
    assert.equal(await page.locator("#questionList .question-card").count(), 7);
    assert.equal(await publicB1Card().locator(".visibility-toggle").getAttribute("aria-checked"), "true");
    log("门槛里的「主包入口」也可用口令直接查看全部问题（含低于 6 条时）");

    /* -------------------- 主包：回答、修改回答、删除回答 -------------------- */

    const answeredCard = () => page.locator('#questionList .question-card[data-id="2"]');
    assert.equal(await answeredCard().locator(".answer-box").count(), 0);
    assert.match(await answeredCard().locator('[data-action="answer"]').innerText(), /写回答/);
    assert.match(await answeredCard().locator('[data-action="delete-question"]').innerText(), /删除/);
    await answeredCard().locator('[data-action="answer"]').click();
    await page.waitForFunction(() => document.querySelector("#answerDialog").open);
    assert.equal((await page.locator("#answerTitle").innerText()).trim(), "写回答");
    assert.match(await page.locator("#answerQuestion").innerText(), /主包能不能陪我玩/);
    assert.equal(await page.locator("#answerSaveBtn").isDisabled(), true, "空回答不能保存");
    await page.fill("#answerText", ANSWER_TEXT);
    assert.equal((await page.locator("#answerCounter").innerText()).trim(), `${ANSWER_TEXT.length} / 1000`);
    await screenshot("13-answer-dialog.png");
    await page.click("#answerSaveBtn");
    await waitForClosed("#answerDialog");
    await waitForToast("回答已发布");
    await page.waitForFunction(
      ([id, text]) => document.querySelector(`.question-card[data-id="${id}"] .answer-box__text`)?.textContent === text,
      ["2", ANSWER_TEXT],
    );
    assert.equal((await answeredCard().locator(".answer-box__head").innerText()).trim(), "主包的回答");
    assert.match(await answeredCard().locator('[data-action="answer"]').innerText(), /改回答/);
    assert.match(await answeredCard().locator('[data-action="delete-answer"]').innerText(), /删除回答/);

    await answeredCard().locator('[data-action="answer"]').click();
    await page.waitForFunction(() => document.querySelector("#answerDialog").open);
    assert.equal((await page.locator("#answerTitle").innerText()).trim(), "改回答");
    assert.equal(await page.locator("#answerText").inputValue(), ANSWER_TEXT);
    assert.equal((await page.locator("#answerSaveBtn").innerText()).trim(), "保存修改");
    await page.fill("#answerText", UPDATED_ANSWER_TEXT);
    await page.click("#answerSaveBtn");
    await waitForClosed("#answerDialog");
    await waitForToast("回答已更新");
    await page.waitForFunction(
      ([id, text]) => document.querySelector(`.question-card[data-id="${id}"] .answer-box__text`)?.textContent === text,
      ["2", UPDATED_ANSWER_TEXT],
    );
    await screenshot("14-owner-answered.png");
    log("主包回答：写回答 → 修改回答（保留换行）→ 列表中显示「主包的回答」");

    // 暂时公开第二条 B1，让访客 API 与真实访客浏览器都看到已回答的公开问题。
    await publicB1Card().locator(".visibility-toggle").click();
    await waitForToast("重新公开啦");
    await waitForSite((value) => value.visibleCount === 6);
    const publicWithAnswer = await guestQuestions();
    assert.equal(publicWithAnswer.status, 200);
    assert.equal(
      publicWithAnswer.data.questions.find((question) => question.id === 2).answer.text,
      UPDATED_ANSWER_TEXT,
    );
    const guestContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
      locale: "zh-CN",
      reducedMotion: "reduce",
    });
    const guestPage = await guestContext.newPage();
    await guestPage.goto(baseUrl, { waitUntil: "networkidle" });
    await guestPage.click("#openBoxBtn");
    await guestPage.click("#viewToggleBtn");
    await guestPage.waitForSelector('#questionList[aria-busy="false"] .question-card');
    const guestAnsweredCard = guestPage.locator('#questionList .question-card[data-id="2"]');
    assert.equal((await guestAnsweredCard.locator(".answer-box__head").innerText()).trim(), "主包的回答");
    assert.equal(await guestAnsweredCard.locator(".answer-box__text").textContent(), UPDATED_ANSWER_TEXT);
    assert.equal(await guestPage.locator('[data-action="answer"]').count(), 0);
    assert.equal(await guestPage.locator('[data-action="delete-answer"]').count(), 0);
    assert.equal(await guestPage.locator('[data-action="delete-question"]').count(), 0);
    await guestPage.screenshot({ path: path.join(SHOTS, "15-guest-sees-answer.png") });
    await guestContext.close();
    log("访客 API 与访客浏览器都能看到公开问题的回答，且没有回答/删除管理入口");

    await publicB1Card().locator(".visibility-toggle").click();
    await waitForToast("已经藏好啦");
    await waitForSite((value) => value.visibleCount === 5);

    // 删除回答：先取消确认，确认内容仍在；再次确认后回答消失。
    await answeredCard().locator('[data-action="delete-answer"]').click();
    await page.waitForFunction(() => document.querySelector("#confirmDialog").open);
    assert.equal((await page.locator("#confirmTitle").innerText()).trim(), "删除这条回答？");
    assert.match(await page.locator("#confirmText").innerText(), /问题本身会保留/);
    await page.click("#confirmCancelBtn");
    await waitForClosed("#confirmDialog");
    assert.equal(await answeredCard().locator(".answer-box").count(), 1, "取消后回答应保留");
    await answeredCard().locator('[data-action="delete-answer"]').click();
    await page.waitForFunction(() => document.querySelector("#confirmDialog").open);
    await page.click("#confirmOkBtn");
    await waitForClosed("#confirmDialog");
    await waitForToast("回答已删除");
    await page.waitForFunction((id) => !document.querySelector(`.question-card[data-id="${id}"] .answer-box`), "2");
    assert.match(await answeredCard().locator('[data-action="answer"]').innerText(), /写回答/);
    const ownerAfterAnswerDelete = await page.evaluate(async () => (await (await fetch("/api/questions")).json()));
    assert.equal(ownerAfterAnswerDelete.questions.find((question) => question.id === 2).answer, null);
    log("删除回答：可取消、确认后回答消失，问题本身保留");

    // 删除问题：先取消一次，再确认删除 #07；问题和回答一并移除且总数减少。
    const deleteTarget = () => page.locator('#questionList .question-card[data-id="7"]');
    assert.equal(await deleteTarget().count(), 1);
    await deleteTarget().locator('[data-action="delete-question"]').click();
    await page.waitForFunction(() => document.querySelector("#confirmDialog").open);
    assert.equal((await page.locator("#confirmTitle").innerText()).trim(), "删除这个问题？");
    assert.match(await page.locator("#confirmText").innerText(), /问题和回答都会被删除/);
    await page.click("#confirmCancelBtn");
    await waitForClosed("#confirmDialog");
    assert.equal(await deleteTarget().count(), 1, "取消后问题应保留");
    await deleteTarget().locator('[data-action="delete-question"]').click();
    await page.waitForFunction(() => document.querySelector("#confirmDialog").open);
    await page.click("#confirmOkBtn");
    await waitForClosed("#confirmDialog");
    await waitForToast("问题已删除");
    await page.waitForFunction(() => !document.querySelector('.question-card[data-id="7"]'));
    assert.equal(await page.locator("#questionList .question-card").count(), 6);
    assert.equal((await site()).visibleCount, 4, "删除一条公开问题后公开数量从 5 变为 4");
    assert.equal((await guestQuestions()).status, 423);
    log("删除问题：可取消、确认后问题永久移除，数量门槛实时更新");

    // 主包同样可以在两种查看方式间切换；分组时隐藏问题也按分支显示。
    await page.click("#branchViewTab");
    await page.waitForSelector("#questionList .question-group");
    const ownerGroups = await page.locator("#questionList .question-group").evaluateAll((groups) =>
      groups.map((group) => ({
        key: group.dataset.group,
        label: group.querySelector(".question-group__label").textContent.trim(),
        count: group.querySelector(".question-group__count").textContent.trim(),
        ids: [...group.querySelectorAll(".question-card")].map((card) => Number(card.dataset.id)),
      })),
    );
    assert.deepEqual(ownerGroups, [
      { key: "A", label: "当然是斯普拉遁相关", count: "2 条", ids: [5, 2] },
      { key: "B", label: "对主包个人感兴趣", count: "2 条", ids: [3, 4] },
      { key: "C", label: "或许是一些严肃的话题", count: "2 条", ids: [1, 6] },
    ]);
    assert.equal(await page.locator("#questionList .question-card").count(), 6);
    await screenshot("16-owner-branch-view.png");
    await page.click("#orderViewTab");
    await page.waitForFunction(() => document.querySelector("#questionList .question-group") === null);
    const ownerOrderedIds = await page
      .locator("#questionList .question-card")
      .evaluateAll((cards) => cards.map((card) => Number(card.dataset.id)));
    assert.deepEqual(ownerOrderedIds, [1, 2, 3, 4, 5, 6]);
    log("主包查看方式：按分支分组包含隐藏问题，按提问顺序从早到晚排列且切换即时生效");

    // 连续 5 次输错：前 4 次是普通错误提示，第 5 次关闭口令框并弹出指定警告。
    await page.click("#profileButton");
    await page.waitForFunction(() => document.querySelector("#studioDialog").open);
    const logoutResponse = page.waitForResponse(
      (response) => response.url().endsWith("/api/auth/logout") && response.request().method() === "POST",
    );
    await page.click("#logoutBtn");
    assert.equal((await logoutResponse).status(), 200);
    await waitForClosed("#studioDialog");
    await waitForToast("已退出主包模式");
    await page.waitForSelector("#askPanel:not([hidden])");
    await page.click("#profileButton");
    await page.waitForFunction(() => document.querySelector("#authDialog").open);
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      await page.fill("#passcode", `wrong-attempt-${attempt}`);
      const wrongResponse = page.waitForResponse(
        (response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST",
      );
      await page.click("#authSubmit");
      assert.equal((await wrongResponse).status(), 401, `第 ${attempt} 次错误应返回普通 401`);
      await page.waitForFunction(
        () =>
          document.querySelector("#authDialog").open &&
          document.querySelector("#authError").textContent.includes("口令不对") &&
          document.querySelector("#authSubmit").textContent === "进入",
      );
      assert.equal(await page.locator("#warningDialog").evaluate((dialog) => dialog.open), false);
    }
    await page.fill("#passcode", "wrong-attempt-5");
    const fifthResponse = page.waitForResponse(
      (response) => response.url().endsWith("/api/auth/login") && response.request().method() === "POST",
    );
    await page.click("#authSubmit");
    assert.equal((await fifthResponse).status(), 429, "第 5 次错误直接返回警告");
    await page.waitForFunction(() => document.querySelector("#warningDialog").open);
    assert.equal(
      (await page.locator("#warningTitle").innerText()).trim(),
      "不许再试了！互不打扰是基础的礼貌。",
    );
    assert.equal(await page.locator("#authDialog").evaluate((dialog) => dialog.open), false, "警告弹出时关闭口令框");
    await page.screenshot({ path: path.join(SHOTS, "12-five-errors-warning.png") });
    await page.click("#warningOkBtn");
    await waitForClosed("#warningDialog");
    assert.equal((await guestQuestions()).status, 423, "警告测试期间未改变公开问题状态");
    log("连续五次错误口令：前四次普通提示，第五次弹出指定警告并暂时封禁，不再显示可输入的口令框");

    assert.deepEqual(pageErrors, [], `页面存在脚本或网络错误：\n${pageErrors.join("\n")}`);
    await context.close();
    context = null;
    log("全部端到端验收通过");
  } finally {
    if (context) await context.close().catch(() => {});
    if (browser) await browser.close().catch(() => {});
    if (server.exitCode === null) {
      server.kill();
      await Promise.race([
        new Promise((resolve) => server.once("exit", resolve)),
        sleep(2000),
      ]);
    }
    await writeFile(path.join(ARTIFACTS, "server.log"), serverLogs, "utf8").catch(() => {});
  }
}

main().catch((error) => {
  console.error("\n端到端验收失败：");
  console.error(error?.stack || error);
  console.error(`截图与测试数据目录：${ARTIFACTS}`);
  process.exitCode = 1;
});
