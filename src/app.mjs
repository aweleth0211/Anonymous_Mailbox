import {
  DEFAULT_PROFILE,
  HIDE_ELIGIBLE_LEAF,
  UNLOCK_THRESHOLD,
  isLeafKey,
  isValidBranchPath,
  leafForPath,
} from "../public/js/catalog.js";
import {
  SESSION_COOKIE,
  clearedSessionCookie,
  createSessionToken as createNodeSessionToken,
  parseCookieHeader,
  sessionCookie,
  verifyPasscode as verifyNodePasscode,
  verifySessionToken as verifyNodeSessionToken,
} from "./auth.mjs";

const NODE_AUTH = Object.freeze({
  verifyPasscode: verifyNodePasscode,
  createSessionToken: createNodeSessionToken,
  verifySessionToken: verifyNodeSessionToken,
});

export const MAX_QUESTION_LENGTH = 500;
export const MAX_ANSWER_LENGTH = 1000;
export const MAX_NAME_LENGTH = 24;
export const MAX_AVATAR_BYTES = 500_000;
export const MAX_BODY_BYTES = 1_500_000;
export const LOGIN_ATTEMPTS_WARNING = "不许再试了！互不打扰是基础的礼貌。";

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};

function json(body, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

function apiError(status, code, message, extra = {}, extraHeaders = {}) {
  return json({ error: code, message, ...extra }, status, extraHeaders);
}

function cleanQuestionText(value) {
  if (typeof value !== "string") return null;
  return value
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim();
}

function cleanProfileName(value) {
  if (typeof value !== "string") return null;
  const clean = value
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean || Array.from(clean).length > MAX_NAME_LENGTH) return null;
  return clean;
}

function decodeAvatarDataUrl(value) {
  if (typeof value !== "string") return null;
  const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value);
  if (!match) return null;
  let buffer;
  try {
    buffer = Buffer.from(match[2], "base64");
  } catch {
    return null;
  }
  if (!buffer.length || buffer.length > MAX_AVATAR_BYTES) return null;
  const kind = match[1];
  const validMagic =
    (kind === "png" && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) ||
    (kind === "jpeg" && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
    (kind === "webp" &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP");
  return validMagic ? { dataUrl: value, byteLength: buffer.length, kind } : null;
}

function isSecureRequest(request) {
  const forwarded = request.headers.get("x-forwarded-proto");
  if (forwarded) return forwarded.split(",")[0].trim() === "https";
  return new URL(request.url).protocol === "https:";
}

function clientAddress(request, trustProxy) {
  if (trustProxy) {
    const platformIp = request.headers.get("x-nf-client-connection-ip");
    if (platformIp) return platformIp.trim();
    const forwarded = request.headers.get("x-forwarded-for");
    if (forwarded) return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-mailbox-remote-addr") || "local";
}

function createLimiter({ limit, windowMs }) {
  const buckets = new Map();

  function cleanup(now) {
    if (buckets.size < 1000) return;
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }

  return {
    check(key, now = Date.now()) {
      cleanup(now);
      const bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) return { allowed: true, remaining: limit };
      return {
        allowed: bucket.count < limit,
        remaining: Math.max(0, limit - bucket.count),
        retryAfter: Math.ceil((bucket.resetAt - now) / 1000),
      };
    },
    consume(key, now = Date.now()) {
      cleanup(now);
      let bucket = buckets.get(key);
      if (!bucket || bucket.resetAt <= now) {
        bucket = { count: 0, resetAt: now + windowMs };
        buckets.set(key, bucket);
      }
      bucket.count += 1;
      return bucket.count;
    },
    reset(key) {
      buckets.delete(key);
    },
  };
}

async function readJson(request) {
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > MAX_BODY_BYTES) {
    return { error: apiError(413, "too_large", "内容太大啦") };
  }
  let raw;
  try {
    raw = await request.text();
  } catch {
    return { error: apiError(400, "invalid_body", "请求内容无效") };
  }
  if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
    return { error: apiError(413, "too_large", "内容太大啦") };
  }
  try {
    const data = JSON.parse(raw);
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("not an object");
    return { data };
  } catch {
    return { error: apiError(400, "invalid_json", "请求内容无效") };
  }
}

function publicQuestion(question) {
  return {
    id: question.id,
    text: question.text,
    mode: question.mode,
    path: [...question.path],
    answer: question.answer
      ? { text: question.answer.text, createdAt: question.answer.createdAt ?? null, updatedAt: question.answer.updatedAt ?? null }
      : null,
  };
}

function fullQuestion(question) {
  return {
    id: question.id,
    text: question.text,
    mode: question.mode,
    path: [...question.path],
    hidden: Boolean(question.hidden),
    answer: question.answer
      ? { text: question.answer.text, createdAt: question.answer.createdAt ?? null, updatedAt: question.answer.updatedAt ?? null }
      : null,
    createdAt: question.createdAt,
    updatedAt: question.updatedAt ?? null,
  };
}

function visibleCount(state) {
  return state.questions.filter((question) => !question.hidden).length;
}

/**
 * 创建与运行时无关的 Node/Web Fetch 应用。server.mjs 负责静态文件与端口，
 * 以后搬到 Netlify Functions、Deno Deploy 等平台时可以直接复用 fetch。
 */
export function createApp({
  store,
  passcodeHash,
  sessionSecret,
  trustProxy = false,
  now = () => Date.now(),
  limits = {},
  auth = NODE_AUTH,
}) {
  if (!store) throw new Error("createApp 需要 store");
  if (
    typeof passcodeHash !== "string" ||
    (!passcodeHash.startsWith("scrypt$") && !passcodeHash.startsWith("pbkdf2_sha256$"))
  ) {
    throw new Error("OWNER_PASSCODE_HASH 缺失或格式错误");
  }
  if (typeof sessionSecret !== "string" || sessionSecret.length < 32) {
    throw new Error("SESSION_SECRET 至少需要 32 个字符");
  }

  const loginLimiter = createLimiter({
    limit: limits.loginFailures ?? 5,
    windowMs: limits.loginWindowMs ?? 15 * 60 * 1000,
  });
  const submitLimiter = createLimiter({
    limit: limits.submissions ?? 30,
    windowMs: limits.submitWindowMs ?? 10 * 60 * 1000,
  });

  async function isOwner(request) {
    const cookies = parseCookieHeader(request.headers.get("cookie"));
    return Boolean(await auth.verifySessionToken(cookies[SESSION_COOKIE], sessionSecret, now()));
  }

  async function route(request) {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    const method = request.method.toUpperCase();
    const owner = await isOwner(request);
    const ip = clientAddress(request, trustProxy);

    if (method === "GET" && pathname === "/api/health") {
      return json({ ok: true });
    }

    if (pathname === "/api/site" && method === "GET") {
      const state = await store.read();
      const count = visibleCount(state);
      return json({
        profile: {
          name: state.profile?.name || DEFAULT_PROFILE.name,
          avatar: state.profile?.avatar ?? null,
        },
        visibleCount: count,
        threshold: UNLOCK_THRESHOLD,
        unlocked: owner || count >= UNLOCK_THRESHOLD,
        owner,
      });
    }

    if (pathname === "/api/auth/login" && method === "POST") {
      const allowed = loginLimiter.check(ip, now());
      if (!allowed.allowed) {
        return apiError(
          429,
          "too_many_attempts",
          LOGIN_ATTEMPTS_WARNING,
          { retryAfter: allowed.retryAfter },
          { "Retry-After": String(allowed.retryAfter || 1) },
        );
      }
      const parsed = await readJson(request);
      if (parsed.error) return parsed.error;
      const passcode = parsed.data.passcode;
      if (typeof passcode !== "string" || passcode.length === 0 || passcode.length > 128) {
        return apiError(400, "invalid_passcode", "请输入口令");
      }
      if (!(await auth.verifyPasscode(passcode, passcodeHash))) {
        loginLimiter.consume(ip, now());
        await new Promise((resolve) => setTimeout(resolve, 180));
        const afterFailure = loginLimiter.check(ip, now());
        if (!afterFailure.allowed) {
          return apiError(
            429,
            "too_many_attempts",
            LOGIN_ATTEMPTS_WARNING,
            { retryAfter: afterFailure.retryAfter },
            { "Retry-After": String(afterFailure.retryAfter || 1) },
          );
        }
        return apiError(401, "wrong_passcode", "口令不对，再想想");
      }
      loginLimiter.reset(ip);
      const token = await auth.createSessionToken(sessionSecret, now());
      const response = json({ owner: true });
      response.headers.set(
        "Set-Cookie",
        sessionCookie(token, { secure: isSecureRequest(request), ttlSeconds: 7 * 24 * 60 * 60 }),
      );
      return response;
    }

    if (pathname === "/api/auth/logout" && method === "POST") {
      const response = json({ ok: true, owner: false });
      response.headers.set("Set-Cookie", clearedSessionCookie({ secure: isSecureRequest(request) }));
      return response;
    }

    if (pathname === "/api/questions" && method === "GET") {
      const state = await store.read();
      const count = visibleCount(state);
      if (owner) {
        return json({
          owner: true,
          threshold: UNLOCK_THRESHOLD,
          visibleCount: count,
          questions: state.questions.map(fullQuestion),
        });
      }
      if (count < UNLOCK_THRESHOLD) {
        return apiError(423, "locked", "问题攒到 6 个，就能查看啦", {
          visibleCount: count,
          threshold: UNLOCK_THRESHOLD,
          remaining: UNLOCK_THRESHOLD - count,
        });
      }
      return json({
        owner: false,
        threshold: UNLOCK_THRESHOLD,
        visibleCount: count,
        questions: state.questions.filter((question) => !question.hidden).map(publicQuestion),
      });
    }

    if (pathname === "/api/questions" && method === "POST") {
      const allowed = submitLimiter.check(ip, now());
      if (!allowed.allowed) {
        return apiError(
          429,
          "too_many_questions",
          "一下子写太多啦，歇一会儿再投吧",
          { retryAfter: allowed.retryAfter },
          { "Retry-After": String(allowed.retryAfter || 1) },
        );
      }
      const parsed = await readJson(request);
      if (parsed.error) return parsed.error;
      const { data } = parsed;
      const text = cleanQuestionText(data.text);
      if (!text) return apiError(400, "empty_question", "还没有写下问题哦");
      if (text.length > MAX_QUESTION_LENGTH) {
        return apiError(400, "question_too_long", `问题最多 ${MAX_QUESTION_LENGTH} 个字`);
      }
      if (data.mode !== "direct" && data.mode !== "branch") {
        return apiError(400, "invalid_mode", "提问方式无效");
      }

      let branchPath = [];
      let hidden = false;
      if (data.mode === "branch") {
        if (!isValidBranchPath(data.path)) return apiError(400, "invalid_path", "请选择一个方向");
        branchPath = [...data.path];
        if (data.hidden === true && data.path[1] !== HIDE_ELIGIBLE_LEAF) {
          return apiError(400, "hidden_not_allowed", "这个方向暂时不能选择隐藏");
        }
        hidden = data.hidden === true && data.path[1] === HIDE_ELIGIBLE_LEAF;
      } else if (data.hidden === true) {
        return apiError(400, "hidden_not_allowed", "这个方向暂时不能选择隐藏");
      }

      submitLimiter.consume(ip, now());
      const timestamp = new Date(now()).toISOString();
      const result = await store.update((draft) => {
        const question = {
          id: draft.nextQuestionId,
          text,
          mode: data.mode,
          path: branchPath,
          hidden,
          answer: null,
          createdAt: timestamp,
          updatedAt: null,
        };
        draft.nextQuestionId += 1;
        draft.questions.push(question);
        return { question: fullQuestion(question), count: visibleCount(draft) };
      });
      return json(
        {
          ok: true,
          id: result.question.id,
          hidden: result.question.hidden,
          visibleCount: result.count,
          threshold: UNLOCK_THRESHOLD,
          unlocked: result.count >= UNLOCK_THRESHOLD,
        },
        201,
      );
    }

    const adminAnswerMatch = /^\/api\/admin\/questions\/(\d+)\/answer$/.exec(pathname);
    if (adminAnswerMatch && (method === "PUT" || method === "DELETE")) {
      if (!owner) return apiError(401, "owner_required", "需要主包口令");
      const id = Number(adminAnswerMatch[1]);

      if (method === "DELETE") {
        const result = await store.update((draft) => {
          const question = draft.questions.find((item) => item.id === id);
          if (!question) return { notFound: true };
          if (question.answer) {
            question.answer = null;
            question.updatedAt = new Date(now()).toISOString();
          }
          return { question: fullQuestion(question), count: visibleCount(draft) };
        });
        if (result.notFound) return apiError(404, "question_not_found", "这条问题不见了");
        return json({
          ok: true,
          question: result.question,
          visibleCount: result.count,
          threshold: UNLOCK_THRESHOLD,
          unlocked: result.count >= UNLOCK_THRESHOLD,
        });
      }

      const parsed = await readJson(request);
      if (parsed.error) return parsed.error;
      const text = cleanQuestionText(parsed.data.text);
      if (!text) return apiError(400, "empty_answer", "还没有写下回答哦");
      if (text.length > MAX_ANSWER_LENGTH) {
        return apiError(400, "answer_too_long", `回答最多 ${MAX_ANSWER_LENGTH} 个字`);
      }
      const timestamp = new Date(now()).toISOString();
      const result = await store.update((draft) => {
        const question = draft.questions.find((item) => item.id === id);
        if (!question) return { notFound: true };
        if (question.answer) {
          question.answer = { ...question.answer, text, updatedAt: timestamp };
        } else {
          question.answer = { text, createdAt: timestamp, updatedAt: null };
        }
        question.updatedAt = timestamp;
        return { question: fullQuestion(question), count: visibleCount(draft) };
      });
      if (result.notFound) return apiError(404, "question_not_found", "这条问题不见了");
      return json({
        ok: true,
        question: result.question,
        visibleCount: result.count,
        threshold: UNLOCK_THRESHOLD,
        unlocked: result.count >= UNLOCK_THRESHOLD,
      });
    }

    const adminQuestionMatch = /^\/api\/admin\/questions\/(\d+)$/.exec(pathname);
    if (adminQuestionMatch && method === "DELETE") {
      if (!owner) return apiError(401, "owner_required", "需要主包口令");
      const id = Number(adminQuestionMatch[1]);
      const result = await store.update((draft) => {
        const index = draft.questions.findIndex((item) => item.id === id);
        if (index < 0) return { notFound: true };
        draft.questions.splice(index, 1);
        return { deletedId: id, count: visibleCount(draft) };
      });
      if (result.notFound) return apiError(404, "question_not_found", "这条问题不见了");
      return json({
        ok: true,
        deletedId: result.deletedId,
        visibleCount: result.count,
        threshold: UNLOCK_THRESHOLD,
        unlocked: result.count >= UNLOCK_THRESHOLD,
      });
    }

    if (adminQuestionMatch && method === "PATCH") {
      if (!owner) return apiError(401, "owner_required", "需要主包口令");
      const id = Number(adminQuestionMatch[1]);
      const parsed = await readJson(request);
      if (parsed.error) return parsed.error;
      const { data } = parsed;
      const hasPath = Object.hasOwn(data, "path") || Object.hasOwn(data, "mode");
      const hasHidden = Object.hasOwn(data, "hidden");
      if (!hasPath && !hasHidden) return apiError(400, "nothing_to_change", "没有要修改的内容");
      if (hasHidden && typeof data.hidden !== "boolean") {
        return apiError(400, "invalid_hidden", "隐藏状态无效");
      }
      if (hasPath && data.mode !== "direct" && data.mode !== "branch") {
        return apiError(400, "invalid_mode", "问题方向无效");
      }

      const result = await store.update((draft) => {
        const question = draft.questions.find((item) => item.id === id);
        if (!question) return { notFound: true };
        const previousLeaf = question.path?.[1] ?? null;
        let nextPath = question.path ?? [];
        let nextMode = question.mode;
        if (hasPath) {
          if (data.mode === "direct") {
            nextPath = [];
            nextMode = "direct";
          } else {
            if (!isValidBranchPath(data.path)) return { invalidPath: true };
            nextPath = [...data.path];
            nextMode = "branch";
          }
        }
        const nextLeaf = nextPath[1] ?? null;
        let nextHidden = Boolean(question.hidden);
        if (nextMode === "direct") {
          nextHidden = false;
        } else if (nextLeaf !== HIDE_ELIGIBLE_LEAF) {
          nextHidden = false;
        } else if (previousLeaf !== nextLeaf) {
          nextHidden = false;
        }
        if (hasHidden) {
          if (data.hidden && nextLeaf !== HIDE_ELIGIBLE_LEAF) return { hiddenNotAllowed: true };
          nextHidden = data.hidden;
        }
        question.mode = nextMode;
        question.path = nextPath;
        question.hidden = nextHidden;
        question.updatedAt = new Date(now()).toISOString();
        return { question: fullQuestion(question), count: visibleCount(draft) };
      });
      if (result.notFound) return apiError(404, "question_not_found", "这条问题不见了");
      if (result.invalidPath) return apiError(400, "invalid_path", "请选择一个方向");
      if (result.hiddenNotAllowed) return apiError(400, "hidden_not_allowed", "这个方向暂时不能选择隐藏");
      return json({
        ok: true,
        question: result.question,
        visibleCount: result.count,
        threshold: UNLOCK_THRESHOLD,
        unlocked: result.count >= UNLOCK_THRESHOLD,
      });
    }

    if (pathname === "/api/admin/profile" && method === "PATCH") {
      if (!owner) return apiError(401, "owner_required", "需要主包口令");
      const parsed = await readJson(request);
      if (parsed.error) return parsed.error;
      const { data } = parsed;
      const hasName = Object.hasOwn(data, "name");
      const hasAvatar = Object.hasOwn(data, "avatar");
      if (!hasName && !hasAvatar) return apiError(400, "nothing_to_change", "没有要修改的内容");

      let nextName;
      if (hasName) {
        nextName = cleanProfileName(data.name);
        if (!nextName) {
          return apiError(400, "invalid_name", `名字保持 1–${MAX_NAME_LENGTH} 个字`);
        }
      }
      let nextAvatar;
      if (hasAvatar) {
        if (data.avatar === null) {
          nextAvatar = null;
        } else {
          const decoded = decodeAvatarDataUrl(data.avatar);
          if (!decoded) return apiError(400, "invalid_avatar", "请选择 JPG、PNG 或 WebP 图片");
          nextAvatar = decoded.dataUrl;
        }
      }

      const result = await store.update((draft) => {
        if (hasName) draft.profile.name = nextName;
        if (hasAvatar) draft.profile.avatar = nextAvatar;
        return { ...draft.profile };
      });
      return json({ ok: true, profile: result });
    }

    if (pathname.startsWith("/api/")) {
      return apiError(404, "not_found", "这里什么也没有");
    }
    return apiError(404, "not_found", "这里什么也没有");
  }

  return {
    async fetch(request) {
      try {
        const response = await route(request);
        response.headers.set("X-Content-Type-Options", "nosniff");
        response.headers.set("Referrer-Policy", "no-referrer");
        return response;
      } catch (error) {
        console.error("[api] unexpected error:", error?.message || error);
        return apiError(500, "server_error", "服务打了个盹，请稍后再试");
      }
    },
    // 仅测试和优雅退出时使用，不属于 HTTP API。
    _test: { loginLimiter, submitLimiter, isLeafKey, leafForPath },
  };
}
