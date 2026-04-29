const path = require("path");
const http = require("http");
const crypto = require("crypto");
const express = require("express");
const session = require("express-session");
const { Server } = require("socket.io");
const dotenv = require("dotenv");

dotenv.config({ path: path.join(__dirname, ".env") });

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  transports: ["websocket", "polling"]
});

const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const isDevelopment = !isProduction;
const host = isProduction ? "127.0.0.1" : "0.0.0.0";
const frontendDir = path.join(__dirname, "..", "frontend");
const roomName = "live-room-main";

const {
  SESSION_SECRET,
  FRONTEND_URL,
  WECHAT_APP_ID,
  WECHAT_APP_SECRET,
  WECHAT_REDIRECT_URI,
  LIVE_STREAM_URL,
  LIVE_STREAM_SIGN_SECRET,
  ADMIN_USERNAME,
  ADMIN_PASSWORD,
  MINI_PROGRAM_USERNAME,
  MINI_PROGRAM_PATH,
  COURSE_CARD_TITLE,
  COURSE_CARD_SUBTITLE,
  COURSE_CARD_DESCRIPTION,
  COURSE_CARD_HIGHLIGHTS,
  COURSE_CARD_PRICE_LABEL,
  COURSE_CARD_BUTTON_TEXT,
  COURSE_CARD_TAG
} = process.env;

const comments = [];
const userCommentRateMap = new Map();
const adminCommentRateMap = new Map();
const adminLoginRateMap = new Map();
const viewerSocketIds = new Set();
let liveStatus = "offline";
let lastVirtualNickname = "";

const MAX_COMMENTS = 500;
const MAX_COMMENT_LENGTH = 100;
const USER_COMMENT_INTERVAL_MS = 1000;
const ADMIN_COMMENT_INTERVAL_MS = 500;
const ADMIN_LOGIN_WINDOW_MS = 10 * 60 * 1000;
const ADMIN_LOGIN_LIMIT = 5;
const ADMIN_ALLOWED_PRESET_COMMENTS = ["学到了", "111", "222"];
const LIVE_STATUS_SET = new Set(["offline", "live", "ended"]);

const DEFAULT_COURSE_CARD = {
  tag: "升格课程",
  title: "升格课程介绍",
  subtitle: "把直播间里的兴趣，顺滑带到你的小程序课程页",
  description:
    "这里可以展示你的课程定位、适合人群、学习成果和购买引导。配置完成后，用户在微信内点击按钮即可直接跳转到你的小程序指定页面。",
  highlights: ["适合课程卖点展示", "支持跳到指定课程页", "适合微信内 H5 场景转化"],
  priceLabel: "建议在这里填写课程价格、限时福利或报名提示",
  buttonText: "打开小程序查看课程"
};

const DEV_AVATAR =
  "data:image/svg+xml;charset=UTF-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%2347c2ff'/%3E%3Cstop offset='1' stop-color='%234f8cff'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='96' height='96' rx='48' fill='url(%23g)'/%3E%3Ctext x='48' y='56' font-size='28' text-anchor='middle' fill='%23fff' font-family='Arial, sans-serif'%3EDEV%3C/text%3E%3C/svg%3E";

const virtualAccounts = buildVirtualAccounts();
const wechatApiCache = {
  accessToken: "",
  accessTokenExpireAt: 0,
  jsapiTicket: "",
  jsapiTicketExpireAt: 0
};

app.set("trust proxy", 1);

const sessionMiddleware = session({
  name: "live-h5.sid",
  secret: SESSION_SECRET || "replace-this-session-secret",
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: "lax",
    secure: isProduction,
    maxAge: 1000 * 60 * 60 * 24 * 7
  }
});

app.use(express.json({ limit: "1mb" }));
app.use(sessionMiddleware);

app.use("/admin", express.static(path.join(frontendDir, "admin")));
app.use(express.static(frontendDir));

io.engine.use(sessionMiddleware);

io.on("connection", (socket) => {
  socket.on("live:join", (payload = {}) => {
    socket.join(roomName);

    // 只统计普通直播观看端，不把管理员后台算入观看人数。
    if (payload.role === "viewer") {
      viewerSocketIds.add(socket.id);
      broadcastOnlineCount();
    } else {
      socket.emit("online:update", {
        count: viewerSocketIds.size
      });
    }

    socket.emit("live:status", { status: liveStatus });
  });

  socket.on("disconnect", () => {
    if (viewerSocketIds.delete(socket.id)) {
      broadcastOnlineCount();
    }
  });
});

app.get("/api/app-config", (_req, res) => {
  const courseCard = buildCourseCardConfig();
  const miniProgramPath = normalizeMiniProgramPath(MINI_PROGRAM_PATH);
  const miniProgramEnabled = Boolean(WECHAT_APP_ID && MINI_PROGRAM_USERNAME && miniProgramPath);

  res.json({
    success: true,
    isDevelopment,
    wechat: {
      appId: WECHAT_APP_ID || "",
      miniProgramEnabled
    },
    miniProgram: {
      enabled: miniProgramEnabled,
      username: MINI_PROGRAM_USERNAME || "",
      path: miniProgramPath,
      launchButtonText: courseCard.buttonText,
      card: courseCard
    }
  });
});

app.get("/api/wechat/js-sdk-config", async (req, res) => {
  if (!hasWechatJsSdkConfig()) {
    res.status(500).json({
      success: false,
      message: "微信 JS-SDK 配置不完整，请检查 server/.env。"
    });
    return;
  }

  const targetUrl = safeString(req.query.url).trim();
  if (!targetUrl) {
    res.status(400).json({
      success: false,
      message: "缺少当前页面 URL"
    });
    return;
  }

  if (!isSafeHttpUrl(targetUrl)) {
    res.status(400).json({
      success: false,
      message: "页面 URL 不合法"
    });
    return;
  }

  try {
    const config = await buildWechatJsSdkConfig(targetUrl);
    res.json({
      success: true,
      ...config
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      success: false,
      message: "微信 JS-SDK 签名生成失败"
    });
  }
});

app.get("/api/auth/wechat", (req, res) => {
  if (!hasWechatConfig()) {
    res.status(500).json({
      success: false,
      message: "微信授权配置不完整，请检查 server/.env。"
    });
    return;
  }

  const state = crypto.randomBytes(16).toString("hex");
  req.session.oauthState = state;

  const authorizeUrl = new URL("https://open.weixin.qq.com/connect/oauth2/authorize");
  authorizeUrl.searchParams.set("appid", WECHAT_APP_ID);
  authorizeUrl.searchParams.set("redirect_uri", WECHAT_REDIRECT_URI);
  authorizeUrl.searchParams.set("response_type", "code");
  authorizeUrl.searchParams.set("scope", "snsapi_userinfo");
  authorizeUrl.searchParams.set("state", state);

  res.redirect(`${authorizeUrl.toString()}#wechat_redirect`);
});

app.get("/api/auth/wechat/callback", async (req, res) => {
  const { code, state, error } = req.query;

  if (error) {
    res.redirect(buildFrontendRedirect("/", "auth=denied"));
    return;
  }

  if (!code || !state || state !== req.session.oauthState) {
    res.redirect(buildFrontendRedirect("/", "auth=invalid_state"));
    return;
  }

  try {
    const tokenUrl = new URL("https://api.weixin.qq.com/sns/oauth2/access_token");
    tokenUrl.searchParams.set("appid", WECHAT_APP_ID);
    tokenUrl.searchParams.set("secret", WECHAT_APP_SECRET);
    tokenUrl.searchParams.set("code", code);
    tokenUrl.searchParams.set("grant_type", "authorization_code");

    const tokenResult = await fetchJson(tokenUrl);
    if (tokenResult.errcode) {
      throw new Error(`微信 access_token 获取失败: ${tokenResult.errmsg || tokenResult.errcode}`);
    }

    const userInfoUrl = new URL("https://api.weixin.qq.com/sns/userinfo");
    userInfoUrl.searchParams.set("access_token", tokenResult.access_token);
    userInfoUrl.searchParams.set("openid", tokenResult.openid);
    userInfoUrl.searchParams.set("lang", "zh_CN");

    const userInfoResult = await fetchJson(userInfoUrl);
    if (userInfoResult.errcode) {
      throw new Error(`微信 userinfo 获取失败: ${userInfoResult.errmsg || userInfoResult.errcode}`);
    }

    req.session.user = {
      openid: safeString(userInfoResult.openid),
      nickname: safeString(userInfoResult.nickname) || "微信用户",
      avatar: sanitizeHttpUrl(userInfoResult.headimgurl)
    };

    delete req.session.oauthState;
    res.redirect(buildFrontendRedirect("/", "auth=success"));
  } catch (error) {
    console.error(error);
    delete req.session.oauthState;
    res.redirect(buildFrontendRedirect("/", "auth=error"));
  }
});

app.get("/api/auth/me", (req, res) => {
  const user = req.session.user;

  if (!user) {
    res.json({ success: true, loggedIn: false });
    return;
  }

  res.json({
    success: true,
    loggedIn: true,
    openid: user.openid,
    nickname: user.nickname,
    avatar: user.avatar
  });
});

app.post("/api/auth/logout", requireLogin, (req, res) => {
  delete req.session.user;
  res.json({
    success: true,
    message: "已退出登录"
  });
});

app.post("/api/dev/mock-login", (req, res) => {
  if (!isDevelopment) {
    res.status(403).json({
      success: false,
      message: "生产环境不允许使用本地模拟登录"
    });
    return;
  }

  req.session.user = {
    openid: "dev_user_001",
    nickname: "本地测试用户",
    avatar: DEV_AVATAR
  };

  res.json({
    success: true,
    message: "本地测试登录成功"
  });
});

app.post("/api/admin/login", adminLoginRateLimiter, (req, res) => {
  const username = safeString(req.body.username).trim();
  const password = safeString(req.body.password);

  if (!ADMIN_USERNAME || !ADMIN_PASSWORD) {
    res.status(500).json({
      success: false,
      message: "管理员账号未配置，请检查 server/.env。"
    });
    return;
  }

  if (username !== ADMIN_USERNAME || password !== ADMIN_PASSWORD) {
    res.status(401).json({
      success: false,
      message: "管理员账号或密码错误"
    });
    return;
  }

  req.session.isAdmin = true;
  req.session.adminUsername = username;
  res.json({
    success: true,
    username
  });
});

app.get("/api/admin/me", requireAdmin, (req, res) => {
  res.json({
    success: true,
    isAdmin: true,
    username: req.session.adminUsername
  });
});

app.post("/api/admin/logout", requireAdmin, (req, res) => {
  req.session.isAdmin = false;
  delete req.session.adminUsername;
  res.json({
    success: true,
    message: "已退出管理员登录"
  });
});

app.get("/api/live/status", (_req, res) => {
  res.json({
    success: true,
    status: liveStatus
  });
});

app.get("/api/live/play-url", requireLogin, (req, res) => {
  if (!LIVE_STREAM_URL) {
    res.status(500).json({
      success: false,
      message: "直播播放地址未配置，请在 server/.env 中设置 LIVE_STREAM_URL。"
    });
    return;
  }

  if (liveStatus !== "live") {
    res.status(400).json({
      success: false,
      message: "当前未开播，暂时无法获取播放地址。"
    });
    return;
  }

  const expiresAt = Date.now() + 10 * 60 * 1000;
  const url = buildSignedPlayUrl(LIVE_STREAM_URL, req.session.user.openid, expiresAt);

  res.json({
    success: true,
    url,
    expiresAt
  });
});

app.get("/api/comments", (_req, res) => {
  res.json({
    success: true,
    comments: comments.slice(-100)
  });
});

app.post("/api/comments", requireLogin, (req, res) => {
  const user = req.session.user;
  const rateResult = checkRateLimit(userCommentRateMap, user.openid, USER_COMMENT_INTERVAL_MS);

  if (!rateResult.allowed) {
    res.status(429).json({
      success: false,
      message: "发送过快，请 1 秒后再试"
    });
    return;
  }

  const content = normalizeCommentContent(req.body.content);
  if (!content) {
    res.status(400).json({
      success: false,
      message: "评论不能为空"
    });
    return;
  }

  if (content.length > MAX_COMMENT_LENGTH) {
    res.status(400).json({
      success: false,
      message: `评论最多 ${MAX_COMMENT_LENGTH} 字`
    });
    return;
  }

  const comment = {
    id: crypto.randomUUID(),
    openid: user.openid,
    nickname: user.nickname,
    avatar: user.avatar,
    content,
    createdAt: new Date().toISOString(),
    source: "wechat_user"
  };

  pushComment(comment);
  broadcastComment(comment);

  // 这里预留数据库持久化位置，正式上线建议改为 Redis / MySQL / MongoDB。
  res.status(201).json({
    success: true,
    message: "评论发送成功",
    comment
  });
});

app.get("/api/admin/comments", requireAdmin, (_req, res) => {
  res.json({
    success: true,
    comments: comments.slice(-200)
  });
});

app.post("/api/admin/comments", requireAdmin, (req, res) => {
  const content = normalizeCommentContent(req.body.content);
  const preset = Boolean(req.body.preset);

  if (!content) {
    res.status(400).json({
      success: false,
      message: "评论不能为空"
    });
    return;
  }

  if (preset && !ADMIN_ALLOWED_PRESET_COMMENTS.includes(content)) {
    res.status(400).json({
      success: false,
      message: "预设评论内容不在允许范围内"
    });
    return;
  }

  if (content.length > MAX_COMMENT_LENGTH) {
    res.status(400).json({
      success: false,
      message: `评论最多 ${MAX_COMMENT_LENGTH} 字`
    });
    return;
  }

  const sessionKey = req.sessionID || "admin-session";
  const rateResult = checkRateLimit(adminCommentRateMap, sessionKey, ADMIN_COMMENT_INTERVAL_MS);
  if (!rateResult.allowed) {
    res.status(429).json({
      success: false,
      message: "管理员发送过快，请稍后再试"
    });
    return;
  }

  const virtualAccount = pickVirtualAccount();
  const comment = {
    id: crypto.randomUUID(),
    openid: `admin_virtual_${crypto.randomUUID().slice(0, 8)}`,
    nickname: virtualAccount.nickname,
    avatar: virtualAccount.avatar,
    content,
    createdAt: new Date().toISOString(),
    source: "admin_virtual"
  };

  pushComment(comment);
  broadcastComment(comment);

  res.status(201).json({
    success: true,
    message: "管理员评论发送成功",
    comment
  });
});

app.delete("/api/admin/comments/:id", requireAdmin, (req, res) => {
  const id = safeString(req.params.id).trim();
  const index = comments.findIndex((comment) => comment.id === id);

  if (index < 0) {
    res.status(404).json({
      success: false,
      message: "评论不存在"
    });
    return;
  }

  comments.splice(index, 1);
  io.to(roomName).emit("comment:delete", { id });

  res.json({
    success: true,
    id
  });
});

app.post("/api/admin/live/status", requireAdmin, (req, res) => {
  const status = safeString(req.body.status).trim();

  if (!LIVE_STATUS_SET.has(status)) {
    res.status(400).json({
      success: false,
      message: "直播状态不合法"
    });
    return;
  }

  liveStatus = status;
  io.to(roomName).emit("live:status", { status });

  res.json({
    success: true,
    status
  });
});

app.get("/admin", (_req, res) => {
  res.redirect("/admin/");
});

app.get("/admin/*", (_req, res) => {
  res.sendFile(path.join(frontendDir, "admin", "index.html"));
});

app.get("*", (_req, res) => {
  res.sendFile(path.join(frontendDir, "index.html"));
});

server.listen(port, host, () => {
  console.log(`Live H5 server running at http://${host}:${port}`);
});

function requireLogin(req, res, next) {
  if (!req.session.user) {
    res.status(401).json({
      success: false,
      message: "请先微信授权登录"
    });
    return;
  }
  next();
}

function requireAdmin(req, res, next) {
  if (!req.session.isAdmin) {
    res.status(401).json({
      success: false,
      message: "请先登录管理员后台"
    });
    return;
  }
  next();
}

function adminLoginRateLimiter(req, res, next) {
  const ip = req.ip || req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown";
  const now = Date.now();
  const record = adminLoginRateMap.get(ip) || { count: 0, resetAt: now + ADMIN_LOGIN_WINDOW_MS };

  if (now > record.resetAt) {
    record.count = 0;
    record.resetAt = now + ADMIN_LOGIN_WINDOW_MS;
  }

  if (record.count >= ADMIN_LOGIN_LIMIT) {
    res.status(429).json({
      success: false,
      message: "管理员登录尝试过多，请稍后再试"
    });
    return;
  }

  record.count += 1;
  adminLoginRateMap.set(ip, record);
  next();
}

function hasWechatConfig() {
  return Boolean(WECHAT_APP_ID && WECHAT_APP_SECRET && WECHAT_REDIRECT_URI && FRONTEND_URL);
}

function hasWechatJsSdkConfig() {
  return Boolean(WECHAT_APP_ID && WECHAT_APP_SECRET);
}

async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`请求微信接口失败: ${response.status}`);
  }
  return response.json();
}

function buildFrontendRedirect(pathname = "/", query = "") {
  const baseUrl = FRONTEND_URL || `http://127.0.0.1:${port}`;
  const url = new URL(baseUrl);
  url.pathname = pathname;
  if (query) {
    const [key, value] = query.split("=");
    url.searchParams.set(key, value);
  }
  return url.toString();
}

function safeString(value) {
  return typeof value === "string" ? value : "";
}

function sanitizeHttpUrl(value) {
  if (!value) {
    return "";
  }

  try {
    const parsed = new URL(value);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch (error) {
    return "";
  }

  return "";
}

function isSafeHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch (error) {
    return false;
  }
}

function normalizeCommentContent(value) {
  return safeString(value)
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeMiniProgramPath(value) {
  return safeString(value).trim().replace(/^\/+/, "");
}

function parseDelimitedList(value) {
  return safeString(value)
    .split("|")
    .map((item) => item.trim())
    .filter(Boolean);
}

function buildCourseCardConfig() {
  const highlights = parseDelimitedList(COURSE_CARD_HIGHLIGHTS);

  return {
    tag: safeString(COURSE_CARD_TAG).trim() || DEFAULT_COURSE_CARD.tag,
    title: safeString(COURSE_CARD_TITLE).trim() || DEFAULT_COURSE_CARD.title,
    subtitle: safeString(COURSE_CARD_SUBTITLE).trim() || DEFAULT_COURSE_CARD.subtitle,
    description: safeString(COURSE_CARD_DESCRIPTION).trim() || DEFAULT_COURSE_CARD.description,
    highlights: highlights.length ? highlights.slice(0, 6) : DEFAULT_COURSE_CARD.highlights,
    priceLabel: safeString(COURSE_CARD_PRICE_LABEL).trim() || DEFAULT_COURSE_CARD.priceLabel,
    buttonText: safeString(COURSE_CARD_BUTTON_TEXT).trim() || DEFAULT_COURSE_CARD.buttonText
  };
}

function pushComment(comment) {
  comments.push(comment);
  if (comments.length > MAX_COMMENTS) {
    comments.splice(0, comments.length - MAX_COMMENTS);
  }
}

function broadcastComment(comment) {
  io.to(roomName).emit("comment:new", comment);
}

function broadcastOnlineCount() {
  io.to(roomName).emit("online:update", {
    count: viewerSocketIds.size
  });
}

function checkRateLimit(map, key, intervalMs) {
  const now = Date.now();
  const lastTime = map.get(key) || 0;

  if (now - lastTime < intervalMs) {
    return { allowed: false };
  }

  map.set(key, now);
  return { allowed: true };
}

function buildSignedPlayUrl(baseUrl, userId, expiresAt) {
  const url = new URL(baseUrl);
  const signature = signPlayUrl(userId, expiresAt);

  // 这里预留腾讯云直播防盗链签名逻辑。
  // 正式上线建议由后端按用户和过期时间动态生成短期有效播放地址。
  url.searchParams.set("uid", userId);
  url.searchParams.set("expiresAt", String(expiresAt));
  url.searchParams.set("sign", signature);
  return url.toString();
}

function signPlayUrl(userId, expiresAt) {
  const secret = LIVE_STREAM_SIGN_SECRET || SESSION_SECRET || "replace-this-live-sign-secret";
  return crypto
    .createHash("sha256")
    .update(`${userId}:${expiresAt}:${secret}`)
    .digest("hex");
}

async function buildWechatJsSdkConfig(pageUrl) {
  const jsapiTicket = await getWechatJsapiTicket();
  const nonceStr = crypto.randomBytes(8).toString("hex");
  const timestamp = Math.floor(Date.now() / 1000);
  const normalizedUrl = normalizeSignatureUrl(pageUrl);
  const rawString = `jsapi_ticket=${jsapiTicket}&noncestr=${nonceStr}&timestamp=${timestamp}&url=${normalizedUrl}`;
  const signature = crypto.createHash("sha1").update(rawString).digest("hex");

  return {
    appId: WECHAT_APP_ID,
    timestamp,
    nonceStr,
    signature
  };
}

async function getWechatJsapiTicket() {
  const now = Date.now();
  if (wechatApiCache.jsapiTicket && now < wechatApiCache.jsapiTicketExpireAt - 60 * 1000) {
    return wechatApiCache.jsapiTicket;
  }

  const accessToken = await getWechatAccessToken();
  const ticketUrl = new URL("https://api.weixin.qq.com/cgi-bin/ticket/getticket");
  ticketUrl.searchParams.set("access_token", accessToken);
  ticketUrl.searchParams.set("type", "jsapi");

  const result = await fetchJson(ticketUrl);
  if (result.errcode) {
    throw new Error(`微信 jsapi_ticket 获取失败: ${result.errmsg || result.errcode}`);
  }

  const expiresIn = Number(result.expires_in) || 7200;
  wechatApiCache.jsapiTicket = safeString(result.ticket);
  wechatApiCache.jsapiTicketExpireAt = now + expiresIn * 1000;
  return wechatApiCache.jsapiTicket;
}

async function getWechatAccessToken() {
  const now = Date.now();
  if (wechatApiCache.accessToken && now < wechatApiCache.accessTokenExpireAt - 60 * 1000) {
    return wechatApiCache.accessToken;
  }

  const tokenUrl = new URL("https://api.weixin.qq.com/cgi-bin/token");
  tokenUrl.searchParams.set("grant_type", "client_credential");
  tokenUrl.searchParams.set("appid", WECHAT_APP_ID);
  tokenUrl.searchParams.set("secret", WECHAT_APP_SECRET);

  const result = await fetchJson(tokenUrl);
  if (result.errcode) {
    throw new Error(`微信 access_token 获取失败: ${result.errmsg || result.errcode}`);
  }

  const expiresIn = Number(result.expires_in) || 7200;
  wechatApiCache.accessToken = safeString(result.access_token);
  wechatApiCache.accessTokenExpireAt = now + expiresIn * 1000;
  return wechatApiCache.accessToken;
}

function normalizeSignatureUrl(value) {
  const url = new URL(value);
  url.hash = "";
  return url.toString();
}

function pickVirtualAccount() {
  const available = virtualAccounts.filter((account) => account.nickname !== lastVirtualNickname);
  const picked = available[Math.floor(Math.random() * available.length)] || virtualAccounts[0];
  lastVirtualNickname = picked.nickname;
  return picked;
}

function buildVirtualAccounts() {
  const nicknames = [
    "爱学习的小陈",
    "今天也在进步",
    "认真听课中",
    "阿林同学",
    "小雨",
    "努力变强",
    "直播间同学",
    "刚进来的朋友",
    "学习打卡",
    "认真做笔记",
    "边听边记",
    "今晚也来学习",
    "爱做摘抄的小吴",
    "学习中的阿宁",
    "不想错过重点",
    "云端自习生",
    "认真复盘的人",
    "今晚也没迟到",
    "边听边总结",
    "再听一遍更懂",
    "晚间进步计划",
    "直播间小伙伴01",
    "学习节奏组",
    "认真跟上的猫",
    "课堂笔记员",
    "小白努力学",
    "今天状态不错",
    "认真整理思路",
    "继续补课中",
    "先把重点记下",
    "边喝水边听课",
    "今晚继续加油",
    "知识点收藏家",
    "低调做笔记",
    "想把框架理清",
    "认真吸收中",
    "慢慢理解中",
    "学到了同学",
    "今晚来打卡",
    "跟着节奏走",
    "先把作业做好",
    "继续认真听",
    "小伙伴08",
    "晚间听课生",
    "边看边记的人",
    "课代表预备队",
    "再学一点点",
    "认真听讲的鱼",
    "听课中的阿禾",
    "边总结边吸收",
    "不熬夜学习",
    "爱记录的小周",
    "认真上课中",
    "直播间同学17",
    "今天先听懂",
    "边学边想",
    "再记一条重点",
    "正在认真旁听",
    "今晚继续努力",
    "刚来就坐好",
    "安静做笔记",
    "今天也来旁听",
    "慢慢跟上节奏"
  ];

  const emojiPool = ["📘", "📝", "🌙", "⭐", "🍀", "🐱", "🐼", "🐳", "🧠", "📗", "💡", "🎯"];
  const gradients = [
    ["#47c2ff", "#4f8cff"],
    ["#ff8a65", "#ff5d8f"],
    ["#7e57c2", "#5c6bc0"],
    ["#26c6da", "#00acc1"],
    ["#66bb6a", "#43a047"],
    ["#ffca28", "#fb8c00"],
    ["#ec407a", "#ab47bc"],
    ["#29b6f6", "#5c6bc0"],
    ["#26a69a", "#66bb6a"],
    ["#ef5350", "#ff7043"]
  ];

  return nicknames.map((nickname, index) => {
    const emoji = emojiPool[index % emojiPool.length];
    const gradient = gradients[index % gradients.length];
    return {
      nickname,
      avatar: buildAvatarSvgDataUrl(emoji, gradient[0], gradient[1])
    };
  });
}

function buildAvatarSvgDataUrl(label, startColor, endColor) {
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${startColor}" />
          <stop offset="100%" stop-color="${endColor}" />
        </linearGradient>
      </defs>
      <rect width="96" height="96" rx="48" fill="url(#g)" />
      <circle cx="48" cy="48" r="34" fill="rgba(255,255,255,0.16)" />
      <text x="48" y="56" font-size="30" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif">${escapeXml(
        label
      )}</text>
    </svg>
  `;

  return `data:image/svg+xml;charset=UTF-8,${encodeURIComponent(svg)}`;
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}
