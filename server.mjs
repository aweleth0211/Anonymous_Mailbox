import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readFile, stat } from "node:fs/promises";
import { createApp, MAX_BODY_BYTES } from "./src/app.mjs";
import { JsonStore } from "./src/store.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, "public");

if (process.env.MAILBOX_IGNORE_DOTENV !== "1") {
  try {
    process.loadEnvFile(path.join(ROOT, ".env"));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}

const PORT = Number(process.env.PORT || 8787);
const HOST = process.env.HOST || "127.0.0.1";
const TRUST_PROXY = process.env.TRUST_PROXY === "1" || process.env.TRUST_PROXY === "true";
const DATA_FILE = path.resolve(ROOT, process.env.DATA_FILE || "./data/mailbox.json");
const OWNER_PASSCODE_HASH = process.env.OWNER_PASSCODE_HASH || "";
const SESSION_SECRET = process.env.SESSION_SECRET || "";

if (!OWNER_PASSCODE_HASH || !SESSION_SECRET) {
  console.error("缺少 .env 中的 OWNER_PASSCODE_HASH 或 SESSION_SECRET。请先运行 npm run setup -- \"你的口令\"。");
  process.exit(1);
}

const store = await new JsonStore(DATA_FILE).init();
const app = createApp({
  store,
  passcodeHash: OWNER_PASSCODE_HASH,
  sessionSecret: SESSION_SECRET,
  trustProxy: TRUST_PROXY,
});

const MIME_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".ico", "image/x-icon"],
  [".txt", "text/plain; charset=utf-8"],
]);

const STATIC_SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy":
    "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self'; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
};

function plainText(res, status, message, extraHeaders = {}) {
  const body = Buffer.from(message, "utf8");
  res.writeHead(status, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": body.length,
    "Cache-Control": "no-store",
    ...STATIC_SECURITY_HEADERS,
    ...extraHeaders,
  });
  res.end(body);
}

async function readRequestBuffer(req) {
  const chunks = [];
  let total = 0;
  for await (const chunk of req) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) {
      const error = new Error("too_large");
      error.code = "TOO_LARGE";
      throw error;
    }
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function proxyApi(req, res) {
  let body;
  if (req.method !== "GET" && req.method !== "HEAD") {
    // 留出 JSON 包装与头像上传的余量，具体字段限制由 app 再检查。
    const contentType = req.headers["content-type"] || "";
    if (!contentType.toLowerCase().startsWith("application/json")) {
      plainText(res, 415, "Content-Type 必须是 application/json");
      return;
    }
    try {
      body = await readRequestBuffer(req);
    } catch (error) {
      if (error.code === "TOO_LARGE") {
        plainText(res, 413, JSON.stringify({ error: "too_large", message: "内容太大啦" }), {
          "Content-Type": "application/json; charset=utf-8",
        });
        return;
      }
      throw error;
    }
  }
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (value === undefined || name === "host" || name === "connection" || name === "content-length") continue;
    if (Array.isArray(value)) for (const item of value) headers.append(name, item);
    else headers.set(name, value);
  }
  headers.set("x-mailbox-remote-addr", req.socket.remoteAddress || "local");
  const origin = `http://${req.headers.host || `localhost:${PORT}`}`;
  const request = new Request(new URL(req.url || "/", origin), {
    method: req.method,
    headers,
    body: body && body.length ? body : undefined,
  });
  const response = await app.fetch(request);
  res.statusCode = response.status;
  for (const [name, value] of response.headers) {
    if (name.toLowerCase() === "set-cookie") continue;
    res.setHeader(name, value);
  }
  const cookies = typeof response.headers.getSetCookie === "function" ? response.headers.getSetCookie() : [];
  if (cookies.length) res.setHeader("Set-Cookie", cookies);
  const payload = Buffer.from(await response.arrayBuffer());
  res.setHeader("Content-Length", payload.length);
  res.end(req.method === "HEAD" ? undefined : payload);
}

async function serveStatic(req, res, pathname) {
  if (req.method !== "GET" && req.method !== "HEAD") {
    plainText(res, 405, "Method Not Allowed", { Allow: "GET, HEAD" });
    return;
  }
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    plainText(res, 400, "Bad Request");
    return;
  }
  if (decoded.split("/").some((segment) => segment.startsWith(".") && segment.length > 0)) {
    plainText(res, 404, "Not Found");
    return;
  }
  if (decoded.endsWith("/")) decoded += "index.html";
  const filePath = path.resolve(PUBLIC_DIR, `.${decoded}`);
  const publicPrefix = PUBLIC_DIR.endsWith(path.sep) ? PUBLIC_DIR : `${PUBLIC_DIR}${path.sep}`;
  if (!filePath.startsWith(publicPrefix)) {
    plainText(res, 404, "Not Found");
    return;
  }
  let info;
  try {
    info = await stat(filePath);
  } catch {
    plainText(res, 404, "Not Found");
    return;
  }
  if (!info.isFile()) {
    plainText(res, 404, "Not Found");
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES.get(ext) || "application/octet-stream";
  const etag = `"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`;
  if (req.headers["if-none-match"] === etag) {
    res.writeHead(304, { ETag: etag, "Cache-Control": "no-cache" });
    res.end();
    return;
  }
  const body = await readFile(filePath);
  res.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": body.length,
    "Cache-Control": "no-cache",
    ETag: etag,
    ...STATIC_SECURITY_HEADERS,
  });
  res.end(req.method === "HEAD" ? undefined : body);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", "http://localhost");
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      await proxyApi(req, res);
    } else {
      await serveStatic(req, res, url.pathname);
    }
  } catch (error) {
    console.error("[server] request failed:", error?.message || error);
    if (!res.headersSent) {
      plainText(res, 500, "Internal Server Error");
    } else {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  const shownHost = HOST === "0.0.0.0" || HOST === "::" ? "localhost" : HOST;
  console.log(`匿名提问箱已启动：http://${shownHost}:${PORT}`);
  console.log(`数据文件：${DATA_FILE}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 3000).unref();
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
