const ROOM_CONFIG = {
  title: "夜谈直播间",
  anchorName: "小明"
};

const ROOM_NAME = "live-room-main";
const COMMENT_MAX_LENGTH = 100;
const WATERMARK_MOVE_INTERVAL_MS = 9000;
const WATERMARK_TIME_INTERVAL_MS = 1000;
const FOCUS_WARNING_DURATION_MS = 2400;

const STATUS_TEXT = {
  offline: "未开播",
  loading: "加载中",
  live: "直播中",
  ended: "直播已结束",
  error: "加载失败"
};

const FALLBACK_AVATAR =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='96' height='96' viewBox='0 0 96 96'%3E%3Cdefs%3E%3ClinearGradient id='g' x1='0' y1='0' x2='1' y2='1'%3E%3Cstop stop-color='%2347c2ff'/%3E%3Cstop offset='1' stop-color='%234f8cff'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='96' height='96' rx='48' fill='url(%23g)'/%3E%3Ccircle cx='48' cy='35' r='17' fill='rgba(255,255,255,0.92)'/%3E%3Cpath d='M22 80c6-14 17-21 26-21s20 7 26 21' fill='rgba(255,255,255,0.92)'/%3E%3C/svg%3E";

const state = {
  hls: null,
  socket: null,
  currentUser: null,
  comments: [],
  commentIds: new Set(),
  playUrl: "",
  playExpireAt: 0,
  watermarkMoveTimer: null,
  watermarkClockTimer: null,
  focusWarningTimer: null,
  liveStatus: "offline",
  onlineCount: 0,
  isDevelopment: false,
  isWechatBrowser: false,
  wechatAppId: "",
  miniProgram: {
    enabled: false,
    username: "",
    path: "",
    launchButtonText: "",
    card: null
  },
  wechatJsSdkReady: false,
  wechatJsSdkError: ""
};

const elements = {
  roomTitle: document.getElementById("roomTitle"),
  anchorName: document.getElementById("anchorName"),
  liveStatusText: document.getElementById("liveStatusText"),
  statusChip: document.getElementById("statusChip"),
  viewerCount: document.getElementById("viewerCount"),
  logoutButton: document.getElementById("logoutButton"),
  liveVideo: document.getElementById("liveVideo"),
  chatOverlay: document.getElementById("chatOverlay"),
  chatList: document.getElementById("chatList"),
  chatInput: document.getElementById("chatInput"),
  sendButton: document.getElementById("sendButton"),
  retryButton: document.getElementById("retryButton"),
  errorPanel: document.getElementById("errorPanel"),
  errorMessage: document.getElementById("errorMessage"),
  authCard: document.getElementById("authCard"),
  wechatLoginButton: document.getElementById("wechatLoginButton"),
  mockLoginButton: document.getElementById("mockLoginButton"),
  gateLoginButton: document.getElementById("gateLoginButton"),
  gateMockLoginButton: document.getElementById("gateMockLoginButton"),
  userProfile: document.getElementById("userProfile"),
  profileAvatar: document.getElementById("profileAvatar"),
  profileNickname: document.getElementById("profileNickname"),
  profileOpenId: document.getElementById("profileOpenId"),
  loginStatusText: document.getElementById("loginStatusText"),
  watermarkLayer: document.getElementById("watermarkLayer"),
  focusWarning: document.getElementById("focusWarning"),
  viewerGate: document.getElementById("viewerGate"),
  courseEntryButton: document.getElementById("courseEntryButton"),
  courseModal: document.getElementById("courseModal"),
  courseModalBackdrop: document.getElementById("courseModalBackdrop"),
  courseModalClose: document.getElementById("courseModalClose"),
  courseCardTag: document.getElementById("courseCardTag"),
  courseCardTitle: document.getElementById("courseCardTitle"),
  courseCardSubtitle: document.getElementById("courseCardSubtitle"),
  courseCardDescription: document.getElementById("courseCardDescription"),
  courseCardHighlights: document.getElementById("courseCardHighlights"),
  courseCardPrice: document.getElementById("courseCardPrice"),
  courseLaunchHint: document.getElementById("courseLaunchHint"),
  miniProgramLaunchWrap: document.getElementById("miniProgramLaunchWrap"),
  miniProgramFallbackButton: document.getElementById("miniProgramFallbackButton")
};

async function initPage() {
  state.isWechatBrowser = /micromessenger/i.test(window.navigator.userAgent);
  bindRoomMeta();
  bindSecurityGuards();
  bindEvents();
  handleAuthResultHint();
  await refreshAppConfig();
  await initWechatLaunchSupport();
  await Promise.all([refreshLiveStatus(), refreshAuthState(), fetchInitialComments()]);
  connectSocket();
}

function bindRoomMeta() {
  elements.roomTitle.textContent = ROOM_CONFIG.title;
  elements.anchorName.textContent = `主播：${ROOM_CONFIG.anchorName}`;
  updateOnlineCount(0);
  setStatus("loading");
}

function bindEvents() {
  elements.wechatLoginButton.addEventListener("click", redirectToWechatLogin);
  elements.gateLoginButton.addEventListener("click", redirectToWechatLogin);
  elements.mockLoginButton.addEventListener("click", handleMockLogin);
  elements.gateMockLoginButton.addEventListener("click", handleMockLogin);
  elements.logoutButton.addEventListener("click", handleUserLogout);
  elements.sendButton.addEventListener("click", handleSendMessage);
  elements.retryButton.addEventListener("click", () => loadLiveStream(true));
  elements.courseEntryButton.addEventListener("click", openCourseModal);
  elements.courseModalClose.addEventListener("click", closeCourseModal);
  elements.courseModalBackdrop.addEventListener("click", closeCourseModal);
  elements.miniProgramFallbackButton.addEventListener("click", handleMiniProgramFallback);
  elements.chatInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSendMessage();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.courseModal.classList.contains("hidden")) {
      closeCourseModal();
    }
  });

  elements.liveVideo.addEventListener("playing", () => {
    if (state.liveStatus === "live") {
      setStatus("live");
    }
    hideError();
  });

  elements.liveVideo.addEventListener("waiting", () => {
    if (state.currentUser && state.liveStatus === "live") {
      setStatus("loading");
    }
  });

  elements.liveVideo.addEventListener("ended", () => {
    if (state.liveStatus === "ended") {
      setStatus("ended");
    }
  });

  elements.liveVideo.addEventListener("error", () => {
    showError("视频播放失败，请稍后重试。");
  });
}

function bindSecurityGuards() {
  document.addEventListener("contextmenu", (event) => {
    event.preventDefault();
  });

  document.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    const blocked =
      key === "f12" ||
      (event.ctrlKey && event.shiftKey && (key === "i" || key === "j" || key === "c")) ||
      (event.ctrlKey && key === "s");

    if (blocked) {
      event.preventDefault();
      showSecurityNotice("请勿导出、调试或传播直播内容");
    }
  });

  window.addEventListener("blur", () => {
    showSecurityNotice("请勿录屏或传播直播内容");
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      showSecurityNotice("请勿录屏或传播直播内容");
    }
  });
}

function handleAuthResultHint() {
  const url = new URL(window.location.href);
  const auth = url.searchParams.get("auth");

  if (auth === "error") {
    window.alert("微信授权失败，请稍后重试。");
  } else if (auth === "denied") {
    window.alert("你取消了微信授权，暂时无法观看和评论。");
  }

  if (auth) {
    url.searchParams.delete("auth");
    history.replaceState({}, "", url.toString());
  }
}

async function refreshAppConfig() {
  try {
    const response = await fetch("/api/app-config", {
      credentials: "include"
    });
    const data = await response.json();
    state.isDevelopment = Boolean(data.isDevelopment);
    state.wechatAppId = data.wechat?.appId || "";
    state.miniProgram = {
      enabled: Boolean(data.miniProgram?.enabled),
      username: data.miniProgram?.username || "",
      path: data.miniProgram?.path || "",
      launchButtonText: data.miniProgram?.launchButtonText || "打开小程序查看课程",
      card: data.miniProgram?.card || null
    };
  } catch (error) {
    state.isDevelopment = false;
    state.wechatAppId = "";
    state.miniProgram = {
      enabled: false,
      username: "",
      path: "",
      launchButtonText: "打开小程序查看课程",
      card: null
    };
  }
  syncDevLoginButtons();
  syncCourseEntry();
}

function syncDevLoginButtons() {
  const show = state.isDevelopment && !state.currentUser;
  elements.mockLoginButton.classList.toggle("hidden", !show);
  elements.gateMockLoginButton.classList.toggle("hidden", !show);
}

function syncCourseEntry() {
  const enabled = Boolean(state.miniProgram.enabled && state.miniProgram.card);
  elements.courseEntryButton.classList.toggle("hidden", !enabled);

  if (!enabled) {
    closeCourseModal();
    return;
  }

  renderCourseCard();
}

function redirectToWechatLogin() {
  window.location.href = "/api/auth/wechat";
}

async function handleMockLogin() {
  try {
    const response = await fetch("/api/dev/mock-login", {
      method: "POST",
      credentials: "include"
    });
    const data = await response.json();

    if (!response.ok) {
      window.alert(data.message || "本地测试登录失败");
      return;
    }

    await refreshAuthState();
  } catch (error) {
    window.alert("本地测试登录失败，请稍后重试。");
  }
}

async function handleUserLogout() {
  try {
    await fetch("/api/auth/logout", {
      method: "POST",
      credentials: "include"
    });
  } finally {
    state.currentUser = null;
    renderCurrentUser();
    updateViewerGate();
    syncDevLoginButtons();
    resetPlayer();
  }
}

async function refreshAuthState() {
  elements.loginStatusText.textContent = "登录状态检测中";

  try {
    const response = await fetch("/api/auth/me", {
      credentials: "include"
    });
    const data = await response.json();

    if (!data.loggedIn) {
      state.currentUser = null;
      renderCurrentUser();
      resetPlayer();
      updateViewerGate();
      syncDevLoginButtons();
      elements.loginStatusText.textContent = "未登录";
      return;
    }

    state.currentUser = {
      openid: data.openid,
      nickname: data.nickname,
      avatar: data.avatar
    };

    renderCurrentUser();
    updateViewerGate();
    syncDevLoginButtons();
    initWatermarks();
    await loadLiveStream(true);
    elements.loginStatusText.textContent = "已完成登录";
  } catch (error) {
    state.currentUser = null;
    renderCurrentUser();
    resetPlayer();
    updateViewerGate();
    syncDevLoginButtons();
    elements.loginStatusText.textContent = "登录状态获取失败";
    window.alert("登录状态获取失败，请刷新页面后重试。");
  }
}

function renderCurrentUser() {
  if (!state.currentUser) {
    elements.authCard.classList.remove("hidden");
    elements.userProfile.classList.add("hidden");
    elements.logoutButton.classList.add("hidden");
    elements.chatInput.placeholder = "请先微信授权登录";
    return;
  }

  elements.authCard.classList.add("hidden");
  elements.userProfile.classList.remove("hidden");
  elements.logoutButton.classList.remove("hidden");
  elements.profileAvatar.src = sanitizeAvatarUrl(state.currentUser.avatar);
  elements.profileAvatar.alt = `${state.currentUser.nickname} 的头像`;
  elements.profileNickname.textContent = state.currentUser.nickname;
  elements.profileOpenId.textContent = `用户ID：${maskIdentifier(state.currentUser.openid)}`;
  elements.chatInput.placeholder = `以 ${state.currentUser.nickname} 的身份发送评论`;
}

function updateViewerGate() {
  elements.viewerGate.classList.toggle("hidden", Boolean(state.currentUser));
}

async function initWechatLaunchSupport() {
  renderMiniProgramLaunchState();

  if (!state.miniProgram.enabled || !state.isWechatBrowser || !state.wechatAppId || !window.wx) {
    return;
  }

  try {
    const pageUrl = window.location.href.split("#")[0];
    const response = await fetch(`/api/wechat/js-sdk-config?url=${encodeURIComponent(pageUrl)}`, {
      credentials: "include"
    });
    const data = await response.json();

    if (!response.ok || !data.success) {
      throw new Error(data.message || "微信 JS-SDK 配置失败");
    }

    await setupWechatOpenTag(data);
  } catch (error) {
    state.wechatJsSdkReady = false;
    state.wechatJsSdkError = error.message || "微信 JS-SDK 初始化失败";
    renderMiniProgramLaunchState();
  }
}

async function refreshLiveStatus() {
  try {
    const response = await fetch("/api/live/status", {
      credentials: "include"
    });
    const data = await response.json();
    applyLiveStatus(data.status || "offline");
  } catch (error) {
    applyLiveStatus("offline");
  }
}

function applyLiveStatus(status) {
  state.liveStatus = status;
  if (!state.currentUser) {
    setStatus(status === "live" ? "loading" : status);
    return;
  }

  if (status === "live") {
    setStatus(state.playUrl ? "live" : "loading");
  } else {
    setStatus(status);
  }
}

async function loadLiveStream(forceRefresh = false) {
  if (!state.currentUser) {
    return;
  }

  if (state.liveStatus !== "live") {
    resetPlayer(false);
    applyLiveStatus(state.liveStatus);
    return;
  }

  hideError();
  setStatus("loading");

  if (forceRefresh || !state.playUrl || isPlayUrlExpired()) {
    const playInfo = await fetchPlayUrl();
    if (!playInfo) {
      return;
    }
    state.playUrl = playInfo.url;
    state.playExpireAt = playInfo.expiresAt || 0;
  }

  destroyHlsInstance();
  elements.liveVideo.pause();
  elements.liveVideo.removeAttribute("src");
  elements.liveVideo.load();

  if (elements.liveVideo.canPlayType("application/vnd.apple.mpegurl")) {
    attachNativeHls(state.playUrl);
  } else if (window.Hls && window.Hls.isSupported()) {
    attachHlsJs(state.playUrl);
  } else {
    showError("当前浏览器不支持 HLS 播放，请使用较新的微信、Safari 或 Chrome。");
  }
}

function isPlayUrlExpired() {
  if (!state.playExpireAt) {
    return true;
  }
  return Date.now() >= state.playExpireAt - 30 * 1000;
}

async function fetchPlayUrl() {
  try {
    const response = await fetch("/api/live/play-url", {
      credentials: "include"
    });
    const data = await response.json();

    if (!response.ok) {
      if (response.status === 401) {
        state.currentUser = null;
        renderCurrentUser();
        updateViewerGate();
        syncDevLoginButtons();
      }
      showError(data.message || "播放地址获取失败");
      return null;
    }

    return {
      url: data.url,
      expiresAt: data.expiresAt
    };
  } catch (error) {
    showError("播放地址获取失败，请检查网络后重试。");
    return null;
  }
}

function attachNativeHls(url) {
  elements.liveVideo.src = url;
  elements.liveVideo.addEventListener(
    "loadedmetadata",
    () => {
      tryAutoPlay();
    },
    { once: true }
  );
}

function attachHlsJs(url) {
  const hls = new window.Hls({
    enableWorker: true,
    lowLatencyMode: true
  });

  state.hls = hls;
  hls.loadSource(url);
  hls.attachMedia(elements.liveVideo);

  hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
    tryAutoPlay();
  });

  hls.on(window.Hls.Events.ERROR, (_, data) => {
    if (!data.fatal) {
      return;
    }

    switch (data.type) {
      case window.Hls.ErrorTypes.NETWORK_ERROR:
        showError("直播流加载失败，请稍后点击重试。");
        break;
      case window.Hls.ErrorTypes.MEDIA_ERROR:
        hls.recoverMediaError();
        showError("视频解码异常，正在尝试恢复。");
        break;
      default:
        showError("直播播放失败，请稍后点击重试。");
        destroyHlsInstance();
        break;
    }
  });
}

function destroyHlsInstance() {
  if (state.hls) {
    state.hls.destroy();
    state.hls = null;
  }
}

function resetPlayer(clearStatus = true) {
  destroyHlsInstance();
  state.playUrl = "";
  state.playExpireAt = 0;
  elements.liveVideo.pause();
  elements.liveVideo.removeAttribute("src");
  elements.liveVideo.load();
  stopWatermarks();
  if (clearStatus) {
    setStatus("offline");
  }
}

function tryAutoPlay() {
  const promise = elements.liveVideo.play();
  if (promise && typeof promise.catch === "function") {
    promise.catch(() => {
      if (state.liveStatus === "live") {
        setStatus("live");
      }
    });
  }
}

async function fetchInitialComments() {
  try {
    const response = await fetch("/api/comments", {
      credentials: "include"
    });
    const data = await response.json();
    replaceComments(Array.isArray(data.comments) ? data.comments : []);
  } catch (error) {
    window.alert("评论加载失败，请稍后刷新页面重试。");
  }
}

function connectSocket() {
  if (typeof io !== "function") {
    return;
  }

  state.socket = io({
    transports: ["websocket", "polling"]
  });

  state.socket.on("connect", () => {
    state.socket.emit("live:join", { room: ROOM_NAME, role: "viewer" });
  });

  state.socket.on("comment:new", (comment) => {
    appendComment(comment);
  });

  state.socket.on("comment:delete", ({ id }) => {
    removeComment(id);
  });

  state.socket.on("live:status", ({ status }) => {
    applyLiveStatus(status || "offline");
    if (status === "live" && state.currentUser) {
      loadLiveStream(true);
    } else if (status !== "live") {
      resetPlayer(false);
      setStatus(status || "offline");
    }
  });

  state.socket.on("online:update", ({ count }) => {
    updateOnlineCount(count);
  });
}

function replaceComments(comments) {
  state.comments = [];
  state.commentIds = new Set();

  comments.forEach((comment) => {
    if (isValidComment(comment)) {
      state.comments.push(comment);
      state.commentIds.add(comment.id);
    }
  });

  renderComments();
}

function appendComment(comment) {
  if (!isValidComment(comment) || state.commentIds.has(comment.id)) {
    return;
  }

  state.comments.push(comment);
  state.commentIds.add(comment.id);

  if (state.comments.length > 100) {
    const removed = state.comments.shift();
    if (removed) {
      state.commentIds.delete(removed.id);
    }
  }

  renderComments();
}

function removeComment(id) {
  if (!id || !state.commentIds.has(id)) {
    return;
  }

  state.comments = state.comments.filter((comment) => comment.id !== id);
  state.commentIds.delete(id);
  renderComments();
}

function isValidComment(comment) {
  return Boolean(
    comment &&
      typeof comment.id === "string" &&
      typeof comment.nickname === "string" &&
      typeof comment.avatar === "string" &&
      typeof comment.content === "string" &&
      typeof comment.createdAt === "string"
  );
}

function renderComments() {
  const fragment = document.createDocumentFragment();

  state.comments.forEach((comment) => {
    const item = document.createElement("article");
    item.className = "chat-item";

    const avatar = document.createElement("img");
    avatar.className = "chat-avatar";
    avatar.src = sanitizeAvatarUrl(comment.avatar);
    avatar.alt = `${comment.nickname} 的头像`;

    const main = document.createElement("div");
    main.className = "chat-main";

    const header = document.createElement("div");
    header.className = "chat-item-header";

    const name = document.createElement("span");
    name.className = "chat-item-name";
    name.textContent = comment.nickname;

    const time = document.createElement("span");
    time.textContent = formatDisplayTime(comment.createdAt);

    const content = document.createElement("p");
    content.className = "chat-item-content";
    content.textContent = comment.content;

    header.append(name, time);
    main.append(header, content);
    item.append(avatar, main);
    fragment.appendChild(item);
  });

  elements.chatList.replaceChildren(fragment);
  elements.chatList.scrollTop = elements.chatList.scrollHeight;
  renderOverlayComments();
}

function renderOverlayComments() {
  const fragment = document.createDocumentFragment();

  state.comments.slice(-3).forEach((comment) => {
    const item = document.createElement("div");
    item.className = "overlay-message";

    const avatar = document.createElement("img");
    avatar.className = "overlay-avatar";
    avatar.src = sanitizeAvatarUrl(comment.avatar);
    avatar.alt = `${comment.nickname} 的头像`;

    const body = document.createElement("div");
    body.className = "overlay-body";

    const author = document.createElement("span");
    author.className = "overlay-author";
    author.textContent = comment.nickname;

    const text = document.createElement("span");
    text.className = "overlay-text";
    text.textContent = comment.content;

    body.append(author, text);
    item.append(avatar, body);
    fragment.appendChild(item);
  });

  elements.chatOverlay.replaceChildren(fragment);
}

async function handleSendMessage() {
  const content = elements.chatInput.value.trim();

  if (!content) {
    window.alert("评论不能为空");
    return;
  }

  if (content.length > COMMENT_MAX_LENGTH) {
    window.alert(`评论最多 ${COMMENT_MAX_LENGTH} 字`);
    return;
  }

  if (!state.currentUser) {
    window.alert("请先微信授权登录");
    return;
  }

  try {
    const response = await fetch("/api/comments", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ content })
    });
    const data = await response.json();

    if (!response.ok) {
      window.alert(data.message || "评论发送失败");
      return;
    }

    elements.chatInput.value = "";
    if (!state.socket || !state.socket.connected) {
      appendComment(data.comment);
    }
  } catch (error) {
    window.alert("评论发送失败，请稍后重试。");
  }
}

function initWatermarks() {
  if (!state.currentUser) {
    stopWatermarks();
    elements.watermarkLayer.classList.add("hidden");
    return;
  }

  elements.watermarkLayer.classList.remove("hidden");
  elements.watermarkLayer.replaceChildren();

  const items = [];
  for (let index = 0; index < 3; index += 1) {
    const item = document.createElement("div");
    item.className = "watermark-item";

    const line1 = document.createElement("span");
    line1.className = "watermark-line";
    line1.textContent = `昵称：${state.currentUser.nickname}`;

    const line2 = document.createElement("span");
    line2.className = "watermark-line";
    line2.textContent = `ID：${maskIdentifier(state.currentUser.openid)}`;

    const line3 = document.createElement("span");
    line3.className = "watermark-line";
    line3.dataset.role = "time";
    line3.textContent = `时间：${formatNow()}`;

    item.append(line1, line2, line3);
    elements.watermarkLayer.appendChild(item);
    items.push(item);
  }

  moveWatermarks(items, true);
  stopWatermarks();

  state.watermarkMoveTimer = window.setInterval(() => {
    moveWatermarks(items, false);
  }, WATERMARK_MOVE_INTERVAL_MS);

  state.watermarkClockTimer = window.setInterval(() => {
    items.forEach((item) => {
      const timeNode = item.querySelector('[data-role="time"]');
      if (timeNode) {
        timeNode.textContent = `时间：${formatNow()}`;
      }
    });
  }, WATERMARK_TIME_INTERVAL_MS);
}

function moveWatermarks(items, initial) {
  items.forEach((item) => {
    const maxX = Math.max(elements.watermarkLayer.clientWidth - item.offsetWidth - 12, 12);
    const maxY = Math.max(elements.watermarkLayer.clientHeight - item.offsetHeight - 12, 12);
    const x = randomBetween(12, maxX);
    const y = randomBetween(12, maxY);

    if (initial) {
      item.style.transition = "none";
      item.style.transform = `translate(${x}px, ${y}px)`;
      requestAnimationFrame(() => {
        item.style.transition = "transform 12s linear";
      });
      return;
    }

    item.style.transform = `translate(${x}px, ${y}px)`;
  });
}

function stopWatermarks() {
  if (state.watermarkMoveTimer) {
    window.clearInterval(state.watermarkMoveTimer);
    state.watermarkMoveTimer = null;
  }
  if (state.watermarkClockTimer) {
    window.clearInterval(state.watermarkClockTimer);
    state.watermarkClockTimer = null;
  }
}

function showSecurityNotice(message) {
  elements.focusWarning.textContent = message;
  elements.focusWarning.classList.remove("hidden");

  if (state.focusWarningTimer) {
    window.clearTimeout(state.focusWarningTimer);
  }

  state.focusWarningTimer = window.setTimeout(() => {
    elements.focusWarning.classList.add("hidden");
  }, FOCUS_WARNING_DURATION_MS);
}

function setStatus(status) {
  const text = STATUS_TEXT[status] || STATUS_TEXT.offline;
  elements.statusChip.textContent = text;
  elements.liveStatusText.textContent = text;

  if (status === "live") {
    elements.statusChip.style.background = "rgba(24, 210, 110, 0.22)";
  } else if (status === "loading") {
    elements.statusChip.style.background = "rgba(255, 184, 77, 0.2)";
  } else if (status === "error" || status === "ended") {
    elements.statusChip.style.background = "rgba(255, 107, 107, 0.2)";
  } else {
    elements.statusChip.style.background = "rgba(255, 255, 255, 0.14)";
  }
}

function updateOnlineCount(count) {
  state.onlineCount = Number(count) || 0;
  elements.viewerCount.textContent = `${state.onlineCount} 人在线`;
}

function showError(message) {
  setStatus("error");
  elements.errorMessage.textContent = message;
  elements.errorPanel.classList.remove("hidden");
}

function hideError() {
  elements.errorPanel.classList.add("hidden");
}

function renderCourseCard() {
  const card = state.miniProgram.card;
  if (!card) {
    return;
  }

  elements.courseCardTag.textContent = card.tag || "升格课程";
  elements.courseCardTitle.textContent = card.title || "升格课程介绍";
  elements.courseCardSubtitle.textContent =
    card.subtitle || "把直播间里的兴趣，顺滑带到你的小程序课程页";
  elements.courseCardDescription.textContent = card.description || "";
  elements.courseCardPrice.textContent = card.priceLabel || "";
  elements.miniProgramFallbackButton.textContent =
    state.miniProgram.launchButtonText || "打开小程序查看课程";

  const fragment = document.createDocumentFragment();
  (Array.isArray(card.highlights) ? card.highlights : []).forEach((item) => {
    const badge = document.createElement("span");
    badge.className = "course-highlight-badge";
    badge.textContent = item;
    fragment.appendChild(badge);
  });
  elements.courseCardHighlights.replaceChildren(fragment);

  renderMiniProgramLaunchState();
}

function renderMiniProgramLaunchState() {
  const isEnabled = Boolean(state.miniProgram.enabled);
  const launchReady = Boolean(state.wechatJsSdkReady && state.isWechatBrowser && isEnabled);

  elements.miniProgramLaunchWrap.classList.toggle("hidden", !launchReady);
  elements.miniProgramFallbackButton.classList.toggle("hidden", launchReady);

  if (!isEnabled) {
    elements.courseLaunchHint.textContent = "请先在服务端 .env 中补全小程序原始 ID 和页面路径。";
    return;
  }

  if (!state.isWechatBrowser) {
    elements.courseLaunchHint.textContent = "当前不是微信内置浏览器，请用手机微信打开此页面后再测试。";
    return;
  }

  if (state.wechatJsSdkReady) {
    elements.courseLaunchHint.textContent = "当前已接入微信跳转能力，点击下方按钮可直接打开小程序课程页。";
    return;
  }

  elements.courseLaunchHint.textContent =
    state.wechatJsSdkError || "微信环境检测中，请稍候再试；如果始终失败，请确认当前域名已启用 HTTPS。";
}

function openCourseModal() {
  elements.courseModal.classList.remove("hidden");
  elements.courseModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeCourseModal() {
  elements.courseModal.classList.add("hidden");
  elements.courseModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
}

function handleMiniProgramFallback() {
  if (!state.miniProgram.enabled) {
    window.alert("小程序跳转信息尚未配置完成，请先补全配置。");
    return;
  }

  if (!state.isWechatBrowser) {
    window.alert("请使用手机微信打开当前页面，再点击按钮跳转到小程序。");
    return;
  }

  window.alert("微信跳转按钮初始化尚未完成，请确认 HTTPS 域名、JS-SDK 签名和公众号配置。");
}

async function setupWechatOpenTag(config) {
  await new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback) => {
      if (settled) {
        return;
      }
      settled = true;
      callback();
    };

    window.wx.config({
      debug: false,
      appId: config.appId,
      timestamp: config.timestamp,
      nonceStr: config.nonceStr,
      signature: config.signature,
      jsApiList: [],
      openTagList: ["wx-open-launch-weapp"]
    });

    window.wx.ready(() => {
      finish(resolve);
    });

    window.wx.error((error) => {
      finish(() => reject(new Error(error?.errMsg || "wx.config 校验失败")));
    });
  });

  state.wechatJsSdkReady = true;
  state.wechatJsSdkError = "";
  injectMiniProgramLaunchTag();
  renderMiniProgramLaunchState();
}

function injectMiniProgramLaunchTag() {
  if (!state.miniProgram.enabled) {
    return;
  }

  const buttonText = escapeHtml(state.miniProgram.launchButtonText || "打开小程序查看课程");
  const username = escapeHtml(state.miniProgram.username);
  const path = escapeHtml(state.miniProgram.path);

  elements.miniProgramLaunchWrap.innerHTML = `
    <wx-open-launch-weapp id="launchWeappTag" username="${username}" path="${path}">
      <script type="text/wxtag-template">
        <style>
          .launch-btn {
            width: 100%;
            height: 52px;
            border: 0;
            border-radius: 18px;
            color: #1c1300;
            font-size: 16px;
            font-weight: 700;
            background: linear-gradient(135deg, #ffd54f, #ffb300);
            box-shadow: 0 16px 28px rgba(255, 191, 0, 0.28);
          }
        </style>
        <button class="launch-btn">${buttonText}</button>
      </script>
    </wx-open-launch-weapp>
  `;

  const launchTag = document.getElementById("launchWeappTag");
  if (!launchTag) {
    return;
  }

  launchTag.addEventListener("error", () => {
    state.wechatJsSdkReady = false;
    state.wechatJsSdkError = "微信开放标签加载失败，请检查公众号与小程序是否已关联。";
    renderMiniProgramLaunchState();
  });

  launchTag.addEventListener("launch", () => {
    closeCourseModal();
  });
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeAvatarUrl(url) {
  if (!url) {
    return FALLBACK_AVATAR;
  }

  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "data:") {
      return parsed.toString();
    }
  } catch (error) {
    return FALLBACK_AVATAR;
  }

  return FALLBACK_AVATAR;
}

function maskIdentifier(value) {
  if (!value) {
    return "未知";
  }
  if (value.length <= 10) {
    return `${value.slice(0, 2)}***${value.slice(-2)}`;
  }
  return `${value.slice(0, 6)}***${value.slice(-4)}`;
}

function formatDisplayTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "刚刚";
  }
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${hours}:${minutes}`;
}

function formatNow() {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

function randomBetween(min, max) {
  if (max <= min) {
    return min;
  }
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

window.addEventListener("beforeunload", () => {
  destroyHlsInstance();
  stopWatermarks();
  if (state.socket) {
    state.socket.disconnect();
  }
});

document.addEventListener("DOMContentLoaded", initPage);
