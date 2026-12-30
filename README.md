# Anonymous_Mailbox · 匿名提问箱

给「海落云暖暮」做的移动端匿名提问箱。淡绿与浅粉的轻信纸风格，无需注册、无需验证；访客可以直接提问，主包用口令查看全部问题、改头像名字、调整问题和隐藏悄悄话。

**在线访问：** <https://preview-eca1b1225976f531.up.railway.app>  
**GitHub 仓库：** <https://github.com/aweleth0211/Anonymous_Mailbox>  
**源代码部署：** Railway 云主机（Node.js 22+ 与持久化磁盘 `data/mailbox.json`），并附可选的 Cloudflare Worker + Durable Object 部署目标。

<p align="center">
  <img src="docs/screenshots/01-landing.png" width="250" alt="封面：匿名提问箱 / 海落云暖暮 / 聊点什么">
  <img src="docs/screenshots/02-ask-direct.png" width="250" alt="自主自由提问">
  <img src="docs/screenshots/03-branch-b1.png" width="250" alt="选择方向提问：B 分支与隐藏选项">
</p>
<p align="center">
  <img src="docs/screenshots/04-guest-list.png" width="250" alt="访客在 6 条后查看已存在的问题">
  <img src="docs/screenshots/06-owner-list.png" width="250" alt="主包列表：隐藏问题、调整方向、仅自己可见开关">
  <img src="docs/screenshots/07-owner-classify.png" width="250" alt="主包把自由提问归入方向">
</p>
<p align="center">
  <img src="docs/screenshots/08-owner-entry.png" width="250" alt="主包入口：只有标题、输入框与进入按钮">
  <img src="docs/screenshots/05-owner-settings.png" width="250" alt="主包设置：头像和显示名字">
  <img src="docs/screenshots/09-five-errors-warning.png" width="250" alt="连续五次错误后的警告弹窗">
</p>
<p align="center">
  <img src="docs/screenshots/04b-guest-list-branch.png" width="250" alt="按分支查看：A/B/C/D 分组与小方向排序">
  <img src="docs/screenshots/10-answer-dialog.png" width="250" alt="主包回答弹窗">
  <img src="docs/screenshots/11-owner-answered.png" width="250" alt="已回答问题：回答展示、改回答、删除回答、调整方向与删除问题">
</p>

> 截图使用 `data/demo-mailbox.json` 演示数据，默认头像为提供的原图裁切压缩；正式数据独立保存在线上 `data/mailbox.json`。

## 已实现的功能

- **开场与提问方式**：首屏大字「匿名提问箱」、小字「海落云暖暮」、中下方正圆按钮「聊点什么」；第二屏左上为小头像 +「海落云暖暮」，右上为「查看」，下方一行两栏：「自主自由提问」「选择方向提问」。
- **完整分支文案**：A / B / C / D 四个大方向和全部 20 个下级选项逐字录入。每次选择都留在路径中，可点已选大方向重选；「A4」显示「那是另外的价钱！」，「B1」显示「放心吧，选择隐藏后我不会在直播里念，抱抱你，辛苦啦！」并出现可选隐藏开关。
- **浏览门槛**：公开问题 **1–5 条时访客不能查看**，恰好 6 条公开问题时自动解锁；隐藏的悄悄话不占公开名额。主包口令可以绕过门槛查看全部。
- **查看方式**：查看页顶部有「按提问顺序查看 / 按分支查看」两栏，访客和主包都可以随时切换。按提问顺序按 `#01 → #N` 从早到晚排列；按分支查看按 A → B → C → D → 自由提问分组，组内按小方向（如 A1 → A6）再按编号排列，并显示每组条数。主包的分组里同样包含隐藏问题。
- **主包回答**：每条问题的工具栏有「写回答」；已有回答时显示「主包的回答」区块，并有「改回答 / 删除回答」。公开问题的回答所有访客可见，隐藏问题的回答只有主包可见；公开问题被重新隐藏时其回答也随之不对外。回答最多 1000 字、支持换行。
- **删除问题**：每条问题有「删除」，经确认弹窗后才调用主包接口；问题与其回答一并永久移除，公开数量门槛实时重新计算，编号不复用。取消确认不会改动数据。
- **访客查看页**：只返回公开问题与公开回答，不包含任何管理按钮，不泄露隐藏问题及其回答。
- **主包专属权限**（全部在服务端校验，不只是隐藏前端按钮）：
  - 口令弹窗只显示「主包入口」标题与输入框、进入按钮，没有「只属于你」、口令小字或口令占位提示；点击左上头像 / 名字进入「主包设置」；
  - 连续输错 5 次口令立即关闭输入框并弹出警告「不许再试了！互不打扰是基础的礼貌。」，15 分钟内不能再试；中途输入正确会重新计数；
  - 更换头像（浏览器内裁成方形、缩至 384px、压成 WebP 后上传）、修改显示名字、换回默认头像；
  - 查看隐藏问题和未满 6 条时的全部问题；
  - 把「自由提问」逐级归入分支（`归入方向`），也可对已归类问题继续改方向（`调整方向`）或恢复为自由提问；
  - 回答 / 修改回答 / 删除回答；删除问题（含其回答）；
  - B1 问题可随时切换「仅自己可见」；归到其他方向时自动取消隐藏。
- **手机优先**：390×844 设计基准，兼容 320×568、360×640、430×932；小屏内部滚动，无横向溢出、无页面级滚动条；桌面端显示为居中圆角信纸卡片。
- **头像不放大**：头像只作 44px 小图展示并禁用图片拖拽 / 选中；点击头像是主包入口，不会打开大图预览。
- **细节**：原生 `dialog` 弹窗、键盘可操作、焦点管理、`aria` 标签、减少动态效果偏好、无任何外部字体 / CDN 依赖。

## 快速开始

要求 **Node.js 22+**（推荐 24，本项目在 24.22.3 验证）。运行时零依赖，`npm install` 仅用于安装浏览器验收所需的开发依赖。

```bash
npm install
npm run setup -- "你的口令"
npm start
```

打开 <http://127.0.0.1:8787>。`npm run setup` 只把口令存成不可逆的 scrypt 哈希并生成随机会话密钥，写入已被 Git 忽略的 `.env`；不会把明文口令保存进仓库或前端。

想先看有内容的界面，可生成一份独立的演示数据（不会碰正式数据）：

```powershell
npm run seed:demo
$env:DATA_FILE = "./data/demo-mailbox.json"
npm start
```

恢复正式数据只需关掉服务后去掉 `DATA_FILE` 环境变量再 `npm start`。正式数据在 `data/mailbox.json`，清空它即可从空信箱开始（先停服务并备份）。

## 主包怎么用

1. **进入**：点击左上头像 / 名字，或点「查看」在门槛弹窗里点「主包入口」，弹窗标题为「主包入口」。
2. **改头像和名字**：输入口令后进入「主包设置」，选择图片 → 保存；「用回默认头像」会恢复原图。「退出主包模式」立即清除会话并撤下页面里已加载的主包间列表。
3. **查看**：主包身份下点「查看」即可看到全部问题，隐藏问题带「已隐藏」标记；在列表页右上角点「去提问」回到提问页。
4. **归类**：自由提问卡片下有「归入方向」，依次点大方向 → 具体方向即保存；已归类卡片显示「调整方向」，可改到其他分支或「改为自由提问」。
5. **隐藏**：B1 问题卡片右下有「仅自己可见」开关；访客永远收不到被隐藏的问题。
6. **回答**：问题卡片点「写回答」写内容并保存；回答会显示「主包的回答」区块，可点「改回答」修订或「删除回答」移除回答（问题保留）。
7. **删除问题**：卡片点「删除」→ 确认弹窗点「删除问题」；问题和回答一起永久删除。
8. **切换查看方式**：查看页点「按提问顺序查看」或「按分支查看」；选项会保留到下次切换/离开查看页。

口令、`.env` 与 `data/mailbox.json` 都不要提交或发给别人。

## 配置

`.env` 字段（示例见 `.env.example`）：

| 字段 | 说明 |
| --- | --- |
| `PORT` | 监听端口，默认 `8787` |
| `HOST` | 监听地址，本地默认 `127.0.0.1`；容器 / 平台可用 `0.0.0.0` |
| `DATA_FILE` | 数据文件，默认 `./data/mailbox.json` |
| `OWNER_PASSCODE_HASH` | `npm run setup` 或 `npm run hash-passcode -- "口令"` 生成 |
| `SESSION_SECRET` | 至少 32 字符随机密钥，用于签名 7 天有效的会话 Cookie |
| `TRUST_PROXY` | 在可信反向代理 / 云平台后设为 `1`，从转发头读取真实 IP 与 HTTPS 协议 |

界面文案、选项文字和阈值在 `public/js/catalog.js`；主题色、字号、圆角、阴影集中在 `public/styles.css` 顶部变量与各段落。改文案或 key 时记得同步 `tests/e2e.mjs` 的独立文案表。

## 安全与数据

- **口令**：只存 scrypt（N=16384, r=8, p=1，随机盐）哈希在服务端环境变量；校验使用恒定时间比较；连续错误 5 次会收到警告「不许再试了！互不打扰是基础的礼貌。」并被限流 15 分钟，成功进入后计数清零。
- **会话**：HMAC-SHA256 签名的 `HttpOnly; SameSite=Strict; Path=/` Cookie，有效期 7 天，HTTPS 下自动带 `Secure`。前端 JS 读不到令牌。
- **权限在服务端**：`/api/questions` 在公开问题不足 6 条时对访客返回 `423`；访客响应逐字段白名单，隐藏问题永远不会出现在 JSON 里；所有主包写接口都验证会话。
- **退出清理**：退出时先清空列表 DOM 再刷新公开状态，避免共享设备上残留悄悄话文本。
- **输入校验**：问题 1–500 字、去控制字符、方向必须命中固定目录；头像只接受 PNG / JPEG / WebP 的真实魔数数据，≤ 500 KB；请求体有上限；投稿 30 条 / 10 分钟 / IP 的轻量限流。
- **存储**：`data/mailbox.json` 采用串行化「读取 → 修改副本 → 临时文件 → 原子替换」，普通单进程部署足够；备份 `data/` 和 `.env` 即可迁移。
- 限流计数在进程内存里，重启会清零；如果要应对大规模恶意流量，建议在部署平台再加一层 WAF / 全局限流。

## 测试

```bash
npm test          # 15 组 API / 权限 / 回答 / 删除 / 持久化测试，无外部依赖
npm run test:e2e  # 真实启动服务 + 本机 Chrome 走完访客和主包全流程，并检查 320/360/430/桌面布局
```

`test:e2e` 默认自动寻找本机 Chrome；也可设置 `CHROME_PATH`。测试只使用 `tests/.artifacts/` 下的临时数据与端口，不会改正式数据。它覆盖：

1. 封面文案 / 圆形按钮位置 / 44px 头像不可放大；
2. A/B/C/D 全部 20 个下级文案逐字比对、路径保留与重选；
3. A4 / B1 特殊文字、B1 隐藏与提交，1–5 条锁定、第 6 条解锁；
4. 访客 / 主包口令、头像上传与压缩、改名同步封面、刷新持久化；
5. 主包隐藏 / 恢复、自由提问 → 分支归类、恢复自由提问、门槛入口；
6. 退出后列表 DOM 清空并重新上锁；
7. 320 / 360 / 430 / 1280 宽度无横向溢出，主要按钮可见可点。
8. 连续五次错误口令：前四次普通提示，第五次弹出指定警告并关闭口令框。
9. 两种查看方式：默认按提问顺序从早到晚；按分支按 A→B→C→D→自由提问分组，组内按小方向 + 编号，访客与主包（含隐藏问题）分别校验。
10. 主包回答：写回答、修改、换行与计数，访客 API 与真实访客浏览器看到公开回答，隐藏/删除回答与确认弹窗；取消删除回答、取消删除问题、确认删除问题、编号不复用与数量/门槛联动。

结果：`tests/api.test.mjs` 15/15 通过；`tests/e2e.mjs` 全流程通过；页面无脚本错误。线上 Railway 正式站也已用同一组新增 API 用例与真实浏览器流程复验。

## 目录

```text
Anonymous_Mailbox/
├─ public/                 # 纯静态前端（可直接被任何静态服务器托管）
│  ├─ index.html
│  ├─ styles.css
│  ├─ js/app.js            # 交互与渲染（原生 ES Module）
│  ├─ js/catalog.js        # 前后端共用的方向文案与阈值
│  └─ assets/              # 裁切头像、原始头像、favicon、apple-touch-icon
├─ src/
│  ├─ app.mjs              # Web Fetch 风格 API 应用
│  ├─ auth.mjs             # scrypt 口令哈希、HMAC 会话、Cookie
│  ├─ webauth.mjs          # Worker 用 Web Crypto PBKDF2 / HMAC 实现
│  ├─ state.mjs            # 数据结构与旧默认名字迁移
│  └─ store.mjs            # JSON 持久化与内存测试存储
├─ worker/index.mjs        # Cloudflare Worker + Durable Object 适配
├─ wrangler.jsonc          # Worker 静态资源、Durable Object 绑定
├─ scripts/                # 生成 .env、口令哈希、演示数据
├─ tests/                  # 接口验收 + 真实浏览器端到端验收
├─ server.mjs              # 零依赖 Node HTTP 服务（静态文件 + API）
├─ docs/screenshots/       # README 截图
├─ .github/workflows/      # 从 GitHub 公网出口探测线上可用性
├─ .env.example
├─ package.json
└─ README.md
```

## 上线说明

### 在线部署（当前使用）

正式站运行在 Railway 云主机上：把仓库源码放到云主机，在项目目录写入含 `PORT=8080`、`HOST=0.0.0.0`、`OWNER_PASSCODE_HASH`、`SESSION_SECRET`、`TRUST_PROXY=0` 的 `.env`，运行 `node server.mjs` 即可；数据持久化在云主机的 `data/mailbox.json`，重启进程不会丢。现有的 1 条公开问题已从本地数据一起迁移过去。

**GitHub Pages 不够用**：它只能托管静态文件，不能接 `POST /api/questions`、不能保存新问题，也无法在服务端保管口令校验。所以 GitHub 保存完整源码，在线服务必须运行在带 Node.js 22+ 与持久化磁盘的平台上；申请自定义域名后也可以把当前 Railway 服务绑定过去。

### 可选：Cloudflare Worker 部署

仓库自带 `worker/index.mjs` + `wrangler.jsonc`：静态前端由 Workers Static Assets 提供，API 路由到唯一 Durable Object（`MAILBOX`），状态存在 Durable Object 的 SQLite 持久化存储；Worker 用 Web Crypto 的 PBKDF2-SHA256 + HMAC，不依赖 Node 的 `fs`。

```bash
npm install
npm run hash-passcode -- --web "你的口令"       # 生成 PBKDF2 哈希填入 .dev.vars
# .dev.vars 两行：OWNER_PASSCODE_HASH=...  SESSION_SECRET=...
npx wrangler dev                              # 本机 workerd 验证
npx wrangler deploy --temporary               # 临时账户 + 60 分钟内认领
# 认领并 wrangler login 之后：npx wrangler deploy
```

临时 Worker 由 Wrangler 输出 `workers.dev` 地址与认领链接；认领后资源才会长期保留。注意部分网络（包括当前开发网络）会污染 `workers.dev` 的 DNS，所以正式对外地址使用已验证可从本地网络直接访问的 Railway 云主机。

### 线上检查

可以用仓库的 GitHub Actions 手动触发 [Online availability check](.github/workflows/online-check.yml)，从 GitHub 的公网出口请求正式站的首页、`/api/health`、`/api/site`，确认不是只在本机或同 IP 能打开。
