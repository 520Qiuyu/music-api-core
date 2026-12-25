"use strict";

const DEFAULT_API_PREFIX = "/api/v1";
const API_PREFIX = DEFAULT_API_PREFIX.replace(/\/+$/, "");
const POLL_MS = 1500;
const LOCAL_SESSION_KEY = "music-api-core:qishui:sessions";

const PLATFORMS = {
  qishui: {
    mark: "汽",
    name: "汽水音乐",
    tagline: "使用汽水音乐 App 或抖音扫码",
  },
  netease: {
    mark: "网",
    name: "网易云音乐",
    tagline: "红心歌单与每日推荐，即将接入",
    title: "网易云音乐，正在调音。",
    description: "登录入口已经预留。后续会在这里接入网易云音乐二维码登录、登录态检测与账号管理。",
    features: ["二维码登录", "登录态检测", "红心歌单"],
  },
  qq: {
    mark: "Q",
    name: "QQ 音乐",
    tagline: "QQ 扫码与账号体系，即将接入",
    title: "QQ 音乐，正在排队上线。",
    description: "后续会在这里接入 QQ 音乐扫码登录与账号状态管理，页面交互会和汽水音乐保持一致。",
    features: ["QQ 扫码", "登录态检测", "会员信息"],
  },
  kugou: {
    mark: "酷",
    name: "酷狗音乐",
    tagline: "酷狗扫码登录，即将接入",
    title: "酷狗音乐，正在准备登场。",
    description: "后续会在这里接入酷狗音乐二维码登录、登录态检测与退出登录。",
    features: ["二维码登录", "登录态检测", "账号切换"],
  },
};

const $ = id => document.getElementById(id);
const tabs = Array.from(document.querySelectorAll(".platform-tab"));
const steps = [1, 2, 3].map(index => $("step-" + index));

let platform = "qishui";
let initialized = false;
let generation = 0;
let pollTimer = null;
let countdownTimer = null;
let activeController = null;
let busy = false;
let logoutNotice = "";
let qr = {
  status: "idle",
  qrcode: null,
  unikey: null,
  expiresAt: 0,
  profile: null,
  error: null,
};

const VIEW = {
  idle: {
    badge: "未连接",
    badgeState: "idle",
    kicker: "STEP 01 / PREPARE",
    step: 0,
    title: "等待生成二维码",
    detail: "点击下方按钮获取汽水音乐登录二维码。",
  },
  loading: {
    badge: "连接中",
    badgeState: "loading",
    kicker: "STEP 01 / PREPARE",
    step: 0,
    title: "正在准备扫码登录",
    detail: "服务端正在向汽水音乐申请二维码，请稍候片刻。",
  },
  waiting: {
    badge: "等待扫码",
    badgeState: "waiting",
    kicker: "STEP 01 / SCAN",
    step: 1,
    title: "请用汽水音乐 App 扫码",
    detail: "打开汽水音乐 App，点击右上角扫一扫，对准左侧二维码。",
  },
  scanned: {
    badge: "待确认",
    badgeState: "scanned",
    kicker: "STEP 02 / CONFIRM",
    step: 2,
    title: "已扫码，请在手机上确认",
    detail: "二维码已被识别，请在手机端点击确认登录，页面会自动继续。",
  },
  success: {
    badge: "已连接",
    badgeState: "success",
    kicker: "CONNECTED / READY",
    step: 3,
    title: "登录成功，账号已连接",
    detail: "当前账号已完成扫码与登录态校验，可以继续使用音乐服务。",
  },
  expired: {
    badge: "已失效",
    badgeState: "expired",
    kicker: "QR EXPIRED",
    step: 0,
    title: "二维码已失效",
    detail: "请刷新二维码后，重新使用汽水音乐 App 扫码。",
  },
  error: {
    badge: "连接失败",
    badgeState: "error",
    kicker: "CONNECTION ERROR",
    step: 0,
    title: "二维码登录未完成",
    detail: "请查看下方原因，然后刷新二维码再试一次。",
  },
};

function readApiKey() {
  try {
    return localStorage.getItem("music-api-key") || "";
  } catch {
    return "";
  }
}

async function apiRequest(endpoint, options = {}) {
  const method = options.method || "GET";
  const headers = { Accept: "application/json" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  const apiKey = readApiKey();
  if (apiKey) headers["X-API-Key"] = apiKey;

  let response;
  try {
    response = await fetch(API_PREFIX + endpoint, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: options.signal,
      cache: "no-store",
    });
  } catch (error) {
    if (error && error.name === "AbortError") throw error;
    throw new Error("登录服务暂时连接不上，请确认 music-api-core 已启动。");
  }

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("登录服务返回了异常响应（HTTP " + response.status + "）。");
  }
  if (!response.ok || !payload || payload.code !== 0) {
    const message =
      payload && typeof payload.message === "string"
        ? payload.message
        : "请求未完成（HTTP " + response.status + "）。";
    const error = new Error(message);
    error.status = response.status;
    error.code = payload && payload.code;
    throw error;
  }
  return payload.data;
}

function clearPollTimer() {
  if (pollTimer !== null) clearTimeout(pollTimer);
  pollTimer = null;
}

function clearCountdown() {
  if (countdownTimer !== null) clearInterval(countdownTimer);
  countdownTimer = null;
}

function clearTimers() {
  clearPollTimer();
  clearCountdown();
}

function cancelPending() {
  generation++;
  clearTimers();
  if (activeController) activeController.abort();
  activeController = new AbortController();
  return { gen: generation, signal: activeController.signal };
}

function isCurrent(gen) {
  return gen === generation && platform === "qishui";
}

function resetQr(status) {
  qr = { status, qrcode: null, unikey: null, expiresAt: 0, profile: null, error: null };
}

function normalizeProfile(value) {
  const source = value && typeof value === "object" ? value : {};
  const id = typeof source.id === "string" && source.id.trim() ? source.id.trim() : "qishui-user";
  const nickname =
    typeof source.nickname === "string" && source.nickname.trim()
      ? source.nickname.trim().slice(0, 120)
      : "汽水音乐用户";
  const avatarUrl =
    typeof source.avatarUrl === "string" && /^https?:\/\//i.test(source.avatarUrl)
      ? source.avatarUrl
      : undefined;
  return { id, nickname, avatarUrl };
}

function readLocalSessions() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_SESSION_KEY) || "null");
    if (parsed && parsed.version === 1 && Array.isArray(parsed.accounts)) {
      return { version: 1, activeId: parsed.activeId || null, accounts: parsed.accounts };
    }
  } catch {
    // 损坏或不可用的本地副本按空集合处理
  }
  return { version: 1, activeId: null, accounts: [] };
}

function persistFrontendSession(profile, session) {
  if (!profile || !profile.id || !session || typeof session.cookie !== "string" || !session.cookie) return false;
  try {
    const snapshot = readLocalSessions();
    const account = {
      platform: "qishui",
      accountId: profile.id,
      cookie: session.cookie,
      expiresAt: Number.isFinite(Number(session.expiresAt)) ? Number(session.expiresAt) : null,
      profile: {
        id: profile.id,
        nickname: profile.nickname,
        ...(profile.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
        platform: "qishui",
      },
      savedAt: Date.now(),
    };
    const accounts = [
      account,
      ...snapshot.accounts.filter((item) => item && item.platform === "qishui" && item.accountId !== profile.id),
    ];
    localStorage.setItem(LOCAL_SESSION_KEY, JSON.stringify({ version: 1, activeId: profile.id, accounts }));
    return true;
  } catch {
    return false;
  }
}

function removeFrontendSession(accountId) {
  if (!accountId) return;
  try {
    const snapshot = readLocalSessions();
    const accounts = snapshot.accounts.filter((item) => item && item.accountId !== accountId);
    localStorage.setItem(
      LOCAL_SESSION_KEY,
      JSON.stringify({
        version: 1,
        activeId: snapshot.activeId === accountId ? null : snapshot.activeId,
        accounts,
      }),
    );
  } catch {
    // localStorage 不可用时忽略浏览器副本清理
  }
}

function isQrImage(value) {
  return typeof value === "string" && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value);
}

function formatCountdown(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  return (
    String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0")
  );
}

function updateCountdown() {
  $("qr-countdown").textContent = formatCountdown(qr.expiresAt - Date.now());
}

function expireQr() {
  clearTimers();
  qr.status = "expired";
  qr.qrcode = null;
  qr.unikey = null;
  qr.expiresAt = 0;
  qr.error = null;
}

function paint() {
  const view = VIEW[qr.status] || VIEW.error;
  const authenticated = qr.status === "success" && Boolean(qr.profile);
  const nickname = authenticated ? qr.profile.nickname : "";
  const showImage = (qr.status === "waiting" || qr.status === "scanned") && Boolean(qr.qrcode);
  const polling = qr.status === "waiting" || qr.status === "scanned";

  $("account-badge").dataset.state = view.badgeState;
  $("account-badge-text").textContent = view.badge;
  $("status-kicker").textContent = view.kicker;
  $("status-title").textContent = view.title;
  $("status-detail").textContent = authenticated
    ? "欢迎回来，" + nickname + "。当前登录态已校验并保存在服务端。"
    : view.detail;

  for (let index = 0; index < steps.length; index++) {
    steps[index].dataset.active = String(index + 1 <= view.step);
  }

  const error = $("error-message");
  const message = qr.error || logoutNotice;
  error.hidden = !message;
  error.textContent = message;

  $("qr-stage").dataset.state = qr.status;
  const image = $("qr-image");
  image.hidden = !showImage;
  if (showImage) {
    if (image.getAttribute("src") !== qr.qrcode) image.src = qr.qrcode;
    image.alt = qr.status === "scanned" ? "已扫码，等待手机确认" : "汽水音乐扫码登录二维码";
  } else if (image.hasAttribute("src")) {
    image.removeAttribute("src");
  }
  $("scan-overlay").hidden = qr.status !== "scanned";
  $("qr-placeholder").hidden = showImage;

  const placeholderIcon = $("placeholder-icon");
  const placeholderTitle = $("placeholder-title");
  const placeholderSubtitle = $("placeholder-subtitle");
  if (qr.status === "loading") {
    placeholderIcon.textContent = "";
    placeholderTitle.textContent = "正在生成二维码";
    placeholderSubtitle.textContent = "正在请求新的登录凭证";
  } else if (qr.status === "success") {
    placeholderIcon.textContent = "✓";
    placeholderTitle.textContent = "扫码登录成功";
    placeholderSubtitle.textContent = nickname ? "欢迎，" + nickname : "当前账号已连接";
  } else if (qr.status === "expired") {
    placeholderIcon.textContent = "↻";
    placeholderTitle.textContent = "二维码已过期";
    placeholderSubtitle.textContent = "点击刷新按钮重新获取";
  } else if (qr.status === "error") {
    placeholderIcon.textContent = "!";
    placeholderTitle.textContent = "本次登录未完成";
    placeholderSubtitle.textContent = "请查看提示后重试";
  } else {
    placeholderIcon.textContent = "·";
    placeholderTitle.textContent = "等待生成二维码";
    placeholderSubtitle.textContent = "点击刷新按钮开始";
  }

  $("qr-timer").hidden = !polling;
  if (polling) {
    updateCountdown();
    if (countdownTimer === null) {
      countdownTimer = setInterval(() => {
        if (platform !== "qishui" || !["waiting", "scanned"].includes(qr.status)) {
          clearCountdown();
          return;
        }
        if (Date.now() >= qr.expiresAt) {
          expireQr();
          paint();
          return;
        }
        updateCountdown();
      }, 500);
    }
  } else {
    clearCountdown();
  }

  const accountRow = $("account-row");
  accountRow.dataset.state = authenticated ? "success" : "idle";
  $("account-name").textContent = authenticated ? nickname : "尚未登录";
  $("account-avatar").textContent = authenticated ? Array.from(nickname)[0] || "♪" : "♫";

  const refresh = $("refresh-button");
  refresh.disabled = busy || authenticated;
  refresh.hidden = authenticated;
  refresh.setAttribute("aria-busy", String(busy));
  $("refresh-label").textContent = busy
    ? "正在获取二维码…"
    : qr.status === "expired" || qr.status === "error"
      ? "重新获取二维码"
      : "刷新二维码";
  const logout = $("logout-button");
  logout.hidden = !authenticated;
  logout.disabled = busy;
}

function schedulePoll(gen, delay) {
  if (!isCurrent(gen) || !["waiting", "scanned"].includes(qr.status)) return;
  clearPollTimer();
  pollTimer = setTimeout(() => {
    pollTimer = null;
    void pollQr(gen);
  }, delay);
}

function applyAuthenticated(profile, session) {
  clearTimers();
  logoutNotice = "";
  persistFrontendSession(profile, session);
  qr.status = "success";
  qr.profile = profile;
  qr.qrcode = null;
  qr.unikey = null;
  qr.expiresAt = 0;
  qr.error = null;
  busy = false;
  paint();
}

async function pollQr(gen) {
  if (!isCurrent(gen) || !["waiting", "scanned"].includes(qr.status) || !qr.unikey) return;
  if (Date.now() >= qr.expiresAt) {
    expireQr();
    paint();
    return;
  }

  const unikey = qr.unikey;
  try {
    const result = await apiRequest(
      "/auth/login/qrcode/" + encodeURIComponent(unikey) + "?platform=qishui",
      { signal: activeController ? activeController.signal : undefined },
    );
    if (!isCurrent(gen) || qr.unikey !== unikey) return;
    if (!result || typeof result.status !== "string") {
      throw new Error("登录服务返回的轮询结果不完整。");
    }

    if (result.status === "waiting") {
      qr.status = "waiting";
      qr.error = null;
      paint();
      schedulePoll(gen, POLL_MS);
      return;
    }
    if (result.status === "scanned") {
      qr.status = "scanned";
      qr.error = null;
      paint();
      schedulePoll(gen, POLL_MS);
      return;
    }
    if (result.status === "confirmed") {
      if (!result.profile) throw new Error("登录已确认，但账号资料未返回，请刷新二维码再试。");
      const responseSession = result.session
        ? { ...result.session, cookie: result.cookie || result.session.cookie }
        : result.cookie ? { cookie: result.cookie } : null;
      applyAuthenticated(normalizeProfile(result.profile), responseSession);
      return;
    }
    if (result.status === "expired") {
      expireQr();
      paint();
      return;
    }
    throw new Error("登录服务返回了未知的扫码状态，请刷新二维码再试。");
  } catch (error) {
    if (error && error.name === "AbortError") return;
    if (!isCurrent(gen) || qr.unikey !== unikey) return;
    clearTimers();
    qr.status = "error";
    qr.qrcode = null;
    qr.unikey = null;
    qr.expiresAt = 0;
    qr.error = error && error.message ? error.message : "轮询登录状态失败，请重试。";
    paint();
  }
}

async function startQr() {
  if (platform !== "qishui" || busy) return;
  const { gen, signal } = cancelPending();
  busy = true;
  logoutNotice = "";
  resetQr("loading");
  paint();

  try {
    const data = await apiRequest("/auth/login/qrcode", {
      method: "POST",
      body: { platform: "qishui" },
      signal,
    });
    if (!isCurrent(gen)) return;
    const image =
      data &&
      (isQrImage(data.imageUrl) ? data.imageUrl : isQrImage(data.qrcode) ? data.qrcode : "");
    if (!data || typeof data.unikey !== "string" || !data.unikey || !image) {
      throw new Error("登录服务返回的二维码数据不完整，请刷新重试。");
    }
    resetQr("waiting");
    qr.qrcode = image;
    qr.unikey = data.unikey;
    qr.expiresAt =
      Number.isFinite(Number(data.expiresAt)) && Number(data.expiresAt) > 0
        ? Number(data.expiresAt)
        : Date.now() + 5 * 60 * 1000;
    busy = false;
    paint();
    schedulePoll(gen, 0);
  } catch (error) {
    if ((error && error.name === "AbortError") || !isCurrent(gen)) return;
    busy = false;
    resetQr("error");
    qr.error = error && error.message ? error.message : "获取二维码失败，请稍后重试。";
    paint();
  }
}

async function initQishui() {
  const { gen, signal } = cancelPending();
  busy = true;
  resetQr("loading");
  paint();
  try {
    const auth = await apiRequest("/auth/state?platform=qishui", { signal });
    if (!isCurrent(gen)) return;
    if (auth && auth.loggedIn && auth.profile) {
      busy = false;
      applyAuthenticated(normalizeProfile(auth.profile), auth.session || null);
      return;
    }
    busy = false;
    await startQr();
  } catch (error) {
    if ((error && error.name === "AbortError") || !isCurrent(gen)) return;
    busy = false;
    resetQr("error");
    qr.error = error && error.message ? error.message : "读取登录状态失败，请重试。";
    paint();
  }
}

async function logoutQishui() {
  if (platform !== "qishui" || busy) return;
  const { gen, signal } = cancelPending();
  const previousProfile = qr.profile;
  logoutNotice = "";
  busy = true;
  paint();
  try {
    const logoutResult = await apiRequest("/auth/logout", {
      method: "POST",
      body: { platform: "qishui" },
      signal,
    });
    if (!isCurrent(gen)) return;
    if (previousProfile && previousProfile.id) removeFrontendSession(previousProfile.id);
    busy = false;
    resetQr("idle");
    paint();
    await startQr();
    if (
      logoutResult &&
      logoutResult.attempted &&
      !logoutResult.succeeded &&
      platform === "qishui"
    ) {
      logoutNotice = "本地登录态已清除，但上游注销请求未确认。";
      paint();
    }
  } catch (error) {
    if ((error && error.name === "AbortError") || !isCurrent(gen)) return;
    busy = false;
    if (previousProfile) {
      qr.status = "success";
      qr.profile = previousProfile;
    } else {
      qr.status = "error";
    }
    qr.error = error && error.message ? error.message : "退出登录失败，请稍后重试。";
    paint();
  }
}

function updateTabs(next) {
  for (const tab of tabs) {
    const selected = tab.dataset.platform === next;
    tab.setAttribute("aria-selected", String(selected));
    tab.tabIndex = selected ? 0 : -1;
  }
}

function showComing(meta, next) {
  $("qishui-panel").hidden = true;
  $("coming-panel").hidden = false;
  $("coming-icon").textContent = meta.mark;
  $("coming-art-mark").textContent = meta.mark;
  $("coming-name").textContent = meta.name;
  $("coming-tagline").textContent = meta.tagline;
  $("coming-title").textContent = meta.title;
  $("coming-description").textContent = meta.description;
  meta.features.forEach((feature, index) => {
    $("coming-feature-" + (index + 1)).textContent = feature;
  });
  $("platform-card").setAttribute("aria-labelledby", "tab-" + next);
}

function showQishui(next) {
  $("coming-panel").hidden = true;
  $("qishui-panel").hidden = false;
  $("platform-card").setAttribute("aria-labelledby", "tab-" + next);
}

function activatePlatform(next) {
  const key = Object.prototype.hasOwnProperty.call(PLATFORMS, next) ? next : "qishui";
  if (initialized && platform === key) return;

  platform = key;
  initialized = true;
  busy = false;
  cancelPending();
  document.body.dataset.platform = key;
  $("platform-card").dataset.platform = key;
  updateTabs(key);
  try {
    history.replaceState(null, "", location.pathname + location.search + "#" + key);
  } catch {
    // 某些内嵌环境不允许修改地址栏，页面切换本身仍然有效。
  }

  if (key === "qishui") {
    showQishui(key);
    void initQishui();
  } else {
    showComing(PLATFORMS[key], key);
  }
}

for (const tab of tabs) {
  tab.addEventListener("click", () => activatePlatform(tab.dataset.platform));
  tab.addEventListener("keydown", event => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const currentIndex = tabs.indexOf(tab);
    const direction = event.key === "ArrowRight" ? 1 : -1;
    const target = tabs[(currentIndex + direction + tabs.length) % tabs.length];
    target.focus();
    activatePlatform(target.dataset.platform);
  });
}

$("refresh-button").addEventListener("click", () => {
  void startQr();
});
$("logout-button").addEventListener("click", () => {
  void logoutQishui();
});
$("back-to-qishui").addEventListener("click", () => {
  activatePlatform("qishui");
});
window.addEventListener("hashchange", () => {
  const key = location.hash.replace(/^#/, "");
  if (Object.prototype.hasOwnProperty.call(PLATFORMS, key) && key !== platform)
    activatePlatform(key);
});

const initialPlatform = location.hash.replace(/^#/, "");
activatePlatform(
  Object.prototype.hasOwnProperty.call(PLATFORMS, initialPlatform) ? initialPlatform : "qishui",
);
