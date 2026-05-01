const COMMENT_MAX_LENGTH = 100;
const FOCUS_WARNING_DURATION_MS = 2400;
const VIEWER_BASE_COUNT = 230;
const COURSE_TITLE = "从0到1的转变";

const STATUS_TEXT = {
  offline: "未开播",
  preheat: "即将开播",
  loading: "加载中",
  live: "直播中",
  ended: "直播已结束",
  error: "加载失败"
};

const ROOM_PATH_MAP = {
  "/day1": 1,
  "/day2": 2,
  "/day3": 3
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
  suppressPauseRecovery: false,
  liveStatus: "offline",
  onlineCount: 0,
  isFullscreen: false,
  isPseudoFullscreen: false,
  isLandscapeVideo: false,
  liveStartedAt: 0,
  preheatStartAt: 0,
  liveStartAt: 0,
  liveDurationMs: 0,
  serverTimeOffsetMs: 0,
  scheduleTimer: null,
  isDevelopment: false,
  isWechatBrowser: false,
  wechatAppId: "",
  currentDay: getDayFromPath(),
  currentRoom: null,
  miniProgram: {
    enabled: false,
    username: "",
    path: "",
    launchButtonText: "",
    card: null
  },
  purchaseUrl: "",
  courseAccess: {
    loggedIn: false,
    allowed: false,
    bound: false,
    needPhoneVerify: false,
    message: "",
    boundPhoneMasked: ""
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
  playerContainer: document.getElementById("playerContainer"),
  liveVideo: document.getElementById("liveVideo"),
  chatOverlay: document.getElementById("chatOverlay"),
  chatList: document.getElementById("chatList"),
  chatInput: document.getElementById("chatInput"),
  sendButton: document.getElementById("sendButton"),
  retryButton: document.getElementById("retryButton"),
  errorPanel: document.getElementById("errorPanel"),
  errorMessage: document.getElementById("errorMessage"),
  soundToggleButton: document.getElementById("soundToggleButton"),
  fullscreenToggleButton: document.getElementById("fullscreenToggleButton"),
  scheduleOverlay: document.getElementById("scheduleOverlay"),
  scheduleLogo: document.getElementById("scheduleLogo"),
  scheduleLabel: document.getElementById("scheduleLabel"),
  scheduleCountdown: document.getElementById("scheduleCountdown"),
  authCard: document.getElementById("authCard"),
  gateTitle: document.getElementById("gateTitle"),
  gateDescription: document.getElementById("gateDescription"),
  wechatLoginButton: document.getElementById("wechatLoginButton"),
  mockLoginButton: document.getElementById("mockLoginButton"),
  gateLoginButton: document.getElementById("gateLoginButton"),
  gateMockLoginButton: document.getElementById("gateMockLoginButton"),
  gateVerifyCard: document.getElementById("gateVerifyCard"),
  gatePhoneInput: document.getElementById("gatePhoneInput"),
  gateVerifyButton: document.getElementById("gateVerifyButton"),
  gateVerifyMessage: document.getElementById("gateVerifyMessage"),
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
  courseCardCover: document.getElementById("courseCardCover"),
  courseCardDetailImages: document.getElementById("courseCardDetailImages"),
  courseCardPrice: document.getElementById("courseCardPrice"),
  courseLaunchHint: document.getElementById("courseLaunchHint"),
  purchaseButton: document.getElementById("purchaseButton")
};

async function initPage() {
  state.isWechatBrowser = /micromessenger/i.test(window.navigator.userAgent);
  bindSecurityGuards();
  bindEvents();
  syncFullscreenState();
  handleAuthResultHint();
  await refreshAppConfig();
  bindRoomMeta();
  await initWechatLaunchSupport();
  await refreshLiveStatus();
  startScheduleTicker();
  await refreshAuthState();
  connectSocket();
}

function getDayFromPath() {
  return ROOM_PATH_MAP[window.location.pathname] || 1;
}

function bindRoomMeta() {
  const title = COURSE_TITLE;
  elements.roomTitle.textContent = title;
  elements.anchorName.textContent = `当前课程日：${formatDayLabel(state.currentDay)}`;
  document.title = `${title} · ${formatDayLabel(state.currentDay)}`;
  updateOnlineCount(0);
  setStatus("loading");
}

function formatDayLabel(day) {
  switch (Number(day)) {
    case 1:
      return "第一天";
    case 2:
      return "第二天";
    case 3:
      return "第三天";
    default:
      return `第 ${day} 天`;
  }
}

function bindEvents() {
  elements.wechatLoginButton.addEventListener("click", redirectToWechatLogin);
  elements.gateLoginButton.addEventListener("click", redirectToWechatLogin);
  elements.mockLoginButton.addEventListener("click", handleMockLogin);
  elements.gateMockLoginButton.addEventListener("click", handleMockLogin);
  elements.gateVerifyButton.addEventListener("click", handlePhoneBind);
  elements.soundToggleButton.addEventListener("click", handleSoundToggle);
  elements.fullscreenToggleButton.addEventListener("click", handleFullscreenToggle);
  elements.gatePhoneInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handlePhoneBind();
    }
  });
  elements.logoutButton.addEventListener("click", handleUserLogout);
  elements.sendButton.addEventListener("click", handleSendMessage);
  elements.retryButton.addEventListener("click", () => loadLiveStream(true));
  elements.courseEntryButton?.addEventListener("click", handleCourseEntryClick);
  elements.courseModalClose?.addEventListener("click", closeCourseModal);
  elements.courseModalBackdrop?.addEventListener("click", closeCourseModal);
  elements.purchaseButton?.addEventListener("click", handlePurchaseClick);
  elements.chatInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      handleSendMessage();
    }
  });

  elements.liveVideo.addEventListener("click", () => {
    if (elements.liveVideo.paused && state.liveStatus === "live") {
      syncPseudoLiveProgress();
      tryAutoPlay();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !elements.courseModal.classList.contains("hidden")) {
      closeCourseModal();
    }
  });

  elements.liveVideo.addEventListener("playing", () => {
    if (state.liveStatus === "live") {
      syncPseudoLiveProgress();
      setStatus("live");
    }
    syncSoundToggleButton();
    hideError();
  });

  elements.liveVideo.addEventListener("volumechange", () => {
    syncSoundToggleButton();
  });

  elements.liveVideo.addEventListener("loadedmetadata", syncVideoPresentation);

  elements.liveVideo.addEventListener("waiting", () => {
    if (state.currentUser && state.courseAccess.allowed && state.liveStatus === "live") {
      setStatus("loading");
    }
  });

  elements.liveVideo.addEventListener("pause", () => {
    if (state.suppressPauseRecovery || state.liveStatus !== "live" || !state.currentUser || !state.courseAccess.allowed) {
      return;
    }
    window.setTimeout(() => {
      if (!state.suppressPauseRecovery && elements.liveVideo.paused && state.liveStatus === "live") {
        syncPseudoLiveProgress();
        tryAutoPlay();
      }
    }, 120);
  });

  elements.liveVideo.addEventListener("ended", () => {
    handleLiveEnded();
  });

  elements.liveVideo.addEventListener("error", () => {
    showError("视频播放失败，请稍后重试。");
  });

  [
    "fullscreenchange",
    "webkitfullscreenchange",
    "mozfullscreenchange",
    "MSFullscreenChange"
  ].forEach((eventName) => {
    document.addEventListener(eventName, syncFullscreenState);
  });

  window.addEventListener("orientationchange", syncVideoPresentation);
  window.addEventListener("resize", syncVideoPresentation);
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
    state.purchaseUrl = data.coursePurchase?.url || "";
    const rooms = Array.isArray(data.courseRooms) ? data.courseRooms : [];
    state.currentRoom = rooms.find((room) => Number(room.day) === state.currentDay) || null;
  } catch (error) {
    state.isDevelopment = false;
    state.wechatAppId = "";
    state.currentRoom = null;
    state.miniProgram = {
      enabled: false,
      username: "",
      path: "",
      launchButtonText: "打开小程序查看课程",
      card: null
    };
    state.purchaseUrl = "";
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
  if (!elements.courseEntryButton) {
    return;
  }
  const enabled = Boolean(state.currentUser);
  elements.courseEntryButton.classList.toggle("hidden", !enabled);
}

function handleCourseEntryClick() {
  console.log("cart clicked");
  window.alert("点击了小黄车");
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
    state.courseAccess = getDefaultCourseAccessState();
    renderCurrentUser();
    renderCourseAccessState();
    updateViewerGate();
    syncDevLoginButtons();
    resetPlayer();
    replaceComments([]);
    disconnectSocket();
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
      state.courseAccess = getDefaultCourseAccessState();
      renderCurrentUser();
      renderCourseAccessState();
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
    await refreshCourseAccess();
    elements.loginStatusText.textContent = state.courseAccess.allowed ? "已完成登录" : "已登录待验证";
  } catch (error) {
    state.currentUser = null;
    state.courseAccess = getDefaultCourseAccessState();
    renderCurrentUser();
    renderCourseAccessState();
    resetPlayer();
    updateViewerGate();
    syncDevLoginButtons();
    elements.loginStatusText.textContent = "登录状态获取失败";
    window.alert("登录状态获取失败，请刷新页面后重试。");
  }
}

function getDefaultCourseAccessState() {
  return {
    loggedIn: false,
    allowed: false,
    bound: false,
    needPhoneVerify: false,
    message: "",
    boundPhoneMasked: ""
  };
}

async function refreshCourseAccess() {
  try {
    const response = await fetch("/api/course/access", {
      credentials: "include"
    });
    const data = await response.json();
    state.courseAccess = {
      loggedIn: Boolean(data.loggedIn),
      allowed: Boolean(data.allowed),
      bound: Boolean(data.bound),
      needPhoneVerify: Boolean(data.needPhoneVerify),
      message: data.message || "",
      boundPhoneMasked: data.boundPhoneMasked || ""
    };

    renderCourseAccessState();
    updateViewerGate();

    if (state.courseAccess.allowed) {
      await Promise.all([loadLiveStream(true), fetchInitialComments()]);
      if (!state.socket) {
        connectSocket();
      } else if (state.socket.connected) {
        joinViewerRoom();
      }
      return;
    }

    replaceComments([]);
    resetPlayer(false);
    disconnectSocket();
  } catch (error) {
    state.courseAccess = getDefaultCourseAccessState();
    renderCourseAccessState();
    replaceComments([]);
    resetPlayer(false);
  }
}

function renderCurrentUser() {
  if (!state.currentUser) {
    elements.authCard.classList.remove("hidden");
    elements.userProfile.classList.add("hidden");
    elements.chatInput.placeholder = "请先微信授权登录";
    syncCourseEntry();
    return;
  }

  elements.authCard.classList.add("hidden");
  elements.userProfile.classList.remove("hidden");
  elements.profileAvatar.src = sanitizeAvatarUrl(state.currentUser.avatar);
  elements.profileAvatar.alt = `${state.currentUser.nickname} 的头像`;
  elements.profileNickname.textContent = state.currentUser.nickname;
  elements.profileOpenId.textContent = `用户ID：${maskIdentifier(state.currentUser.openid)}`;
  syncCourseEntry();
}

function renderCourseAccessState() {
  if (!state.currentUser) {
    setCourseVerifyMessage("", false);
    return;
  }

  if (state.courseAccess.allowed) {
    setCourseVerifyMessage("", false);
    elements.chatInput.placeholder = `以 ${state.currentUser.nickname} 的身份发送评论`;
    return;
  }

  if (state.courseAccess.needPhoneVerify) {
    elements.chatInput.placeholder = "请先验证报名手机号";
  }
}

async function handlePhoneBind() {
  const phone = elements.gatePhoneInput.value.trim();
  if (!/^1\d{10}$/.test(phone)) {
    setCourseVerifyMessage("请输入正确的手机号", true);
    return;
  }

  elements.gateVerifyButton.disabled = true;
  setCourseVerifyMessage("正在验证手机号，请稍候...", false);

  try {
    const response = await fetch("/api/course/bind-phone", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ phone })
    });
    const data = await response.json();

    if (!response.ok) {
      setCourseVerifyMessage(data.message || "手机号验证失败", true);
      return;
    }

    elements.gatePhoneInput.value = "";
    setCourseVerifyMessage(data.message || "手机号验证成功", false);
    await refreshCourseAccess();
    elements.loginStatusText.textContent = "已完成登录";
  } catch (error) {
    setCourseVerifyMessage("手机号验证失败，请稍后重试。", true);
  } finally {
    elements.gateVerifyButton.disabled = false;
  }
}

function setCourseVerifyMessage(message, isError) {
  elements.gateVerifyMessage.textContent = message;
  elements.gateVerifyMessage.style.color = isError ? "#e95757" : "#dfe9ff";
}

function updateViewerGate() {
  const shouldShow = !state.currentUser || !state.courseAccess.allowed;
  elements.viewerGate.classList.toggle("hidden", !shouldShow);

  if (!state.currentUser) {
    elements.gateTitle.textContent = "需要登录后观看直播";
    elements.gateDescription.textContent = "登录后才能获取播放地址、观看直播并发送评论。";
    elements.gateLoginButton.classList.remove("hidden");
    elements.gateMockLoginButton.classList.toggle("hidden", !state.isDevelopment);
    elements.gateVerifyCard.classList.add("hidden");
    return;
  }

  elements.gateTitle.textContent = "请先验证报名手机号";
  elements.gateDescription.textContent = "完成手机号白名单验证后，才可进入课程并参与互动。";
  elements.gateLoginButton.classList.add("hidden");
  elements.gateMockLoginButton.classList.add("hidden");
  elements.gateVerifyCard.classList.remove("hidden");
}

async function initWechatLaunchSupport() {
  renderMiniProgramLaunchState();
}

async function refreshLiveStatus() {
  if (!state.currentRoom?.roomId) {
    applyRoomRuntime({
      status: "offline",
      startedAt: 0,
      preheatStartAt: 0,
      liveStartAt: 0,
      serverNow: Date.now()
    });
    return;
  }

  try {
    const response = await fetch(`/api/live/status?roomId=${encodeURIComponent(state.currentRoom.roomId)}`, {
      credentials: "include"
    });
    const data = await response.json();
    applyRoomRuntime(data);
  } catch (error) {
    applyRoomRuntime({
      status: "offline",
      startedAt: 0,
      preheatStartAt: 0,
      liveStartAt: 0,
      serverNow: Date.now()
    });
  }
}

function applyRoomRuntime(runtime = {}) {
  applyServerTime(runtime.serverNow);
  state.liveStartedAt = Number(runtime.startedAt) || 0;
  state.preheatStartAt = Number(runtime.preheatStartAt) || 0;
  state.liveStartAt = Number(runtime.liveStartAt) || 0;
  applyLiveStatus(runtime.status || "offline");
}

function applyLiveStatus(status) {
  state.liveStatus = status;
  syncSoundToggleButton();
  updateScheduleOverlay();
  if (!state.currentUser || !state.courseAccess.allowed) {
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
  if (!state.currentUser || !state.courseAccess.allowed || !state.currentRoom?.roomId) {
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
      state.liveStartedAt = Number(playInfo.startedAt) || state.liveStartedAt;
      state.preheatStartAt = Number(playInfo.preheatStartAt) || state.preheatStartAt;
      state.liveStartAt = Number(playInfo.liveStartAt) || state.liveStartAt;
      applyServerTime(playInfo.serverNow);
    }

  destroyHlsInstance();
  state.suppressPauseRecovery = true;
  elements.liveVideo.pause();
  elements.liveVideo.removeAttribute("src");
  elements.liveVideo.muted = true;
  elements.liveVideo.defaultMuted = true;
  elements.liveVideo.load();

  if (isDirectVideoFile(state.playUrl)) {
    attachDirectVideo(state.playUrl);
  } else if (elements.liveVideo.canPlayType("application/vnd.apple.mpegurl")) {
    attachNativeHls(state.playUrl);
  } else if (window.Hls && window.Hls.isSupported()) {
    attachHlsJs(state.playUrl);
  } else {
    showError("当前浏览器不支持 HLS 播放，请使用较新的微信、Safari 或 Chrome。");
  }

  window.setTimeout(() => {
    state.suppressPauseRecovery = false;
    syncSoundToggleButton();
  }, 120);
}

function isDirectVideoFile(url) {
  try {
    const pathname = new URL(url, window.location.origin).pathname.toLowerCase();
    return [".mp4", ".mov", ".m4v", ".webm", ".ogg"].some((ext) => pathname.endsWith(ext));
  } catch (error) {
    return /\.(mp4|mov|m4v|webm|ogg)(\?.*)?$/i.test(url);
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
    const response = await fetch(`/api/live/play-url?roomId=${encodeURIComponent(state.currentRoom.roomId)}`, {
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
      expiresAt: data.expiresAt,
      startedAt: data.startedAt,
      preheatStartAt: data.preheatStartAt,
      liveStartAt: data.liveStartAt,
      serverNow: data.serverNow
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
    handleVideoMetadataReady,
    { once: true }
  );
}

function attachDirectVideo(url) {
  elements.liveVideo.src = url;
  elements.liveVideo.addEventListener(
    "loadedmetadata",
    handleVideoMetadataReady,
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
  state.liveDurationMs = 0;
  state.suppressPauseRecovery = true;
  elements.liveVideo.pause();
  elements.liveVideo.removeAttribute("src");
  elements.liveVideo.load();
  state.isLandscapeVideo = false;
  syncVideoPresentation();
  syncSoundToggleButton();
  stopWatermarks();
  if (clearStatus) {
    setStatus("offline");
  }
  window.setTimeout(() => {
    state.suppressPauseRecovery = false;
  }, 120);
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
  syncSoundToggleButton();
}

function syncSoundToggleButton() {
  const show =
    Boolean(state.currentUser && state.courseAccess.allowed && state.liveStatus === "live") &&
    elements.liveVideo.muted;
  elements.soundToggleButton.classList.toggle("hidden", !show);
}

function handleSoundToggle() {
  if (!state.currentUser || !state.courseAccess.allowed || state.liveStatus !== "live") {
    return;
  }
  elements.liveVideo.muted = false;
  elements.liveVideo.defaultMuted = false;
  syncPseudoLiveProgress();
  tryAutoPlay();
}

async function handleFullscreenToggle() {
  if (state.isFullscreen || state.isPseudoFullscreen) {
    exitPlayerFullscreen();
    return;
  }

  const container = elements.playerContainer;
  if (!container) {
    return;
  }

  const requestFullscreen =
    container.requestFullscreen ||
    container.webkitRequestFullscreen ||
    container.mozRequestFullScreen ||
    container.msRequestFullscreen;

  if (typeof requestFullscreen === "function") {
    try {
      await requestFullscreen.call(container);
    } catch (error) {
      enablePseudoFullscreen();
      showSecurityNotice("当前环境限制网页全屏，已切换到页面内全屏模式");
    }
    return;
  }

  enablePseudoFullscreen();
  if (state.isWechatBrowser) {
    showSecurityNotice("iOS 微信可能不支持网页全屏，已尽量切换到页面内全屏模式");
  } else {
    showSecurityNotice("当前浏览器不支持 Fullscreen API，已切换到页面内全屏模式");
  }
}

function exitPlayerFullscreen() {
  if (state.isPseudoFullscreen) {
    disablePseudoFullscreen();
    return;
  }

  const exitFullscreen =
    document.exitFullscreen ||
    document.webkitExitFullscreen ||
    document.mozCancelFullScreen ||
    document.msExitFullscreen;

  if (typeof exitFullscreen === "function") {
    exitFullscreen.call(document).catch?.(() => {
      disablePseudoFullscreen();
    });
    return;
  }

  disablePseudoFullscreen();
}

function enablePseudoFullscreen() {
  state.isPseudoFullscreen = true;
  syncFullscreenState();
}

function disablePseudoFullscreen() {
  state.isPseudoFullscreen = false;
  syncFullscreenState();
}

function getFullscreenElement() {
  return (
    document.fullscreenElement ||
    document.webkitFullscreenElement ||
    document.mozFullScreenElement ||
    document.msFullscreenElement ||
    null
  );
}

function syncFullscreenState() {
  if (!elements.playerContainer) {
    state.isFullscreen = false;
    state.isPseudoFullscreen = false;
    syncFullscreenButton();
    return;
  }

  const fullscreenElement = getFullscreenElement();
  state.isFullscreen = fullscreenElement === elements.playerContainer;

  const fullscreenActive = state.isFullscreen || state.isPseudoFullscreen;
  elements.playerContainer.classList.toggle("fullscreen-active", fullscreenActive);
  elements.playerContainer.classList.toggle("pseudo-fullscreen", state.isPseudoFullscreen);
  syncVideoPresentation();
  syncFullscreenButton();
}

function syncFullscreenButton() {
  if (!elements.fullscreenToggleButton) {
    return;
  }

  const isActive = state.isFullscreen || state.isPseudoFullscreen;
  elements.fullscreenToggleButton.textContent = isActive ? "退出全屏" : "全屏";
  elements.fullscreenToggleButton.setAttribute("aria-pressed", String(isActive));
}

function syncVideoPresentation() {
  const videoWidth = Number(elements.liveVideo.videoWidth) || 0;
  const videoHeight = Number(elements.liveVideo.videoHeight) || 0;
  state.isLandscapeVideo = videoWidth > videoHeight;

  elements.playerContainer?.classList.toggle("video-landscape", state.isLandscapeVideo);
}

function applyServerTime(serverNow) {
  if (!serverNow) {
    return;
  }
  state.serverTimeOffsetMs = Date.now() - Number(serverNow);
}

function getServerNow() {
  return Date.now() - state.serverTimeOffsetMs;
}

function startScheduleTicker() {
  stopScheduleTicker();
  state.scheduleTimer = window.setInterval(runScheduleTick, 1000);
  runScheduleTick();
}

function stopScheduleTicker() {
  if (!state.scheduleTimer) {
    return;
  }

  window.clearInterval(state.scheduleTimer);
  state.scheduleTimer = null;
}

function runScheduleTick() {
  updateScheduledPhase();
  updateScheduleOverlay();

  if (state.liveStatus === "live" && state.liveDurationMs > 0) {
    syncPseudoLiveProgress();
  }
}

function updateScheduledPhase() {
  const now = getServerNow();
  let nextStatus = "offline";

  if (state.liveStatus === "ended") {
    return;
  }

  if (state.liveStartAt && now >= state.liveStartAt) {
    nextStatus = "live";
  } else if (state.preheatStartAt && now >= state.preheatStartAt) {
    nextStatus = "preheat";
  }

  if (nextStatus === state.liveStatus) {
    return;
  }

  applyLiveStatus(nextStatus);

  if (nextStatus === "live" && state.currentUser && state.courseAccess.allowed) {
    loadLiveStream(true);
    return;
  }

  if (nextStatus !== "live") {
    resetPlayer(false);
    setStatus(nextStatus);
  }
}

function updateScheduleOverlay() {
  if (!elements.scheduleOverlay) {
    return;
  }

  if (state.liveStatus === "preheat" && state.liveStartAt) {
    const remainingMs = Math.max(state.liveStartAt - getServerNow(), 0);
    elements.scheduleOverlay.classList.remove("hidden", "ended-mode");
    elements.scheduleLogo.classList.remove("hidden");
    elements.scheduleLabel.textContent = "距离直播开始还有";
    elements.scheduleCountdown.textContent = formatCountdown(remainingMs);
    return;
  }

  if (state.liveStatus === "ended") {
    elements.scheduleOverlay.classList.remove("hidden");
    elements.scheduleOverlay.classList.add("ended-mode");
    elements.scheduleLogo.classList.add("hidden");
    elements.scheduleLabel.textContent = "本场直播已结束";
    elements.scheduleCountdown.textContent = "";
    return;
  }

  elements.scheduleOverlay.classList.add("hidden");
  elements.scheduleOverlay.classList.remove("ended-mode");
  elements.scheduleLogo.classList.remove("hidden");
}

function formatCountdown(remainingMs) {
  const totalSeconds = Math.max(Math.ceil(remainingMs / 1000), 0);
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function handleVideoMetadataReady() {
  syncVideoPresentation();
  const durationSeconds = Number(elements.liveVideo.duration);
  state.liveDurationMs =
    Number.isFinite(durationSeconds) && durationSeconds > 0 ? Math.floor(durationSeconds * 1000) : 0;

  if (state.liveStatus === "live") {
    const canContinue = syncPseudoLiveProgress();
    if (!canContinue) {
      return;
    }
  }

  tryAutoPlay();
}

function syncPseudoLiveProgress() {
  if (state.liveStatus !== "live" || !state.liveStartedAt) {
    return true;
  }

  const elapsedSeconds = Math.max(Math.floor((getServerNow() - state.liveStartedAt) / 1000), 0);

  if (state.liveDurationMs > 0) {
    const durationSeconds = state.liveDurationMs / 1000;
    if (elapsedSeconds >= durationSeconds) {
      handleLiveEnded();
      return false;
    }

    const safeTarget = Math.min(elapsedSeconds, Math.max(durationSeconds - 0.25, 0));
    if (Number.isFinite(safeTarget) && Math.abs((elements.liveVideo.currentTime || 0) - safeTarget) > 1) {
      elements.liveVideo.currentTime = safeTarget;
    }
    return true;
  }

  if (Math.abs((elements.liveVideo.currentTime || 0) - elapsedSeconds) > 1) {
    elements.liveVideo.currentTime = elapsedSeconds;
  }
  return true;
}

function handleLiveEnded() {
  state.liveStatus = "ended";
  state.suppressPauseRecovery = true;
  if (state.liveDurationMs > 0) {
    elements.liveVideo.currentTime = Math.max(state.liveDurationMs / 1000 - 0.1, 0);
  }
  elements.liveVideo.pause();
  setStatus("ended");
  syncSoundToggleButton();
  updateScheduleOverlay();
  window.setTimeout(() => {
    state.suppressPauseRecovery = false;
  }, 120);
}

async function fetchInitialComments() {
  if (!state.currentRoom?.roomId || !state.courseAccess.allowed) {
    replaceComments([]);
    return;
  }

  try {
    const response = await fetch(`/api/comments?roomId=${encodeURIComponent(state.currentRoom.roomId)}`, {
      credentials: "include"
    });
    const data = await response.json();
    replaceComments(Array.isArray(data.comments) ? data.comments : []);
  } catch (error) {
    window.alert("评论加载失败，请稍后刷新页面重试。");
  }
}

function connectSocket() {
  if (typeof io !== "function" || !state.currentRoom?.roomId || state.socket) {
    return;
  }

  state.socket = io({
    transports: ["websocket", "polling"]
  });

  state.socket.on("connect", () => {
    joinViewerRoom();
  });

  state.socket.on("join:error", ({ message }) => {
    if (message) {
      setCourseVerifyMessage(message, true);
    }
  });

  state.socket.on("comment:new", (comment) => {
    if (comment?.roomId !== state.currentRoom.roomId) {
      return;
    }
    appendComment(comment);
  });

  state.socket.on("comment:delete", ({ id, roomId }) => {
    if (roomId !== state.currentRoom.roomId) {
      return;
    }
    removeComment(id);
  });

  state.socket.on("live:status", (payload = {}) => {
    const { roomId, status, startedAt, preheatStartAt, liveStartAt, serverNow } = payload;
    if (roomId !== state.currentRoom.roomId) {
      return;
    }

    applyRoomRuntime({
      roomId,
      status,
      startedAt,
      preheatStartAt,
      liveStartAt,
      serverNow
    });
    if (status === "live" && state.currentUser && state.courseAccess.allowed) {
      loadLiveStream(true);
    } else if (status !== "live") {
      resetPlayer(false);
      setStatus(status || "offline");
    }
  });

  state.socket.on("online:update", ({ roomId, count }) => {
    if (roomId !== state.currentRoom.roomId) {
      return;
    }
    updateOnlineCount(count);
  });
}

function joinViewerRoom() {
  if (!state.socket || !state.socket.connected || !state.currentRoom?.roomId || !state.courseAccess.allowed) {
    return;
  }

  state.socket.emit("live:join", {
    roomId: state.currentRoom.roomId,
    role: "viewer"
  });
}

function disconnectSocket() {
  if (state.socket) {
    state.socket.disconnect();
    state.socket = null;
  }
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
      comment.roomId === state.currentRoom?.roomId &&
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
  elements.chatOverlay.replaceChildren();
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

  if (!state.courseAccess.allowed) {
    window.alert("请先完成报名手机号验证");
    return;
  }

  try {
    const response = await fetch("/api/comments", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        roomId: state.currentRoom.roomId,
        content
      })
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
  stopWatermarks();
  elements.watermarkLayer.classList.add("hidden");
  elements.watermarkLayer.replaceChildren();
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
  elements.liveStatusText.textContent = text;
}

function updateOnlineCount(count) {
  state.onlineCount = Math.max(Number(count) || 0, 0);
  elements.viewerCount.textContent = `${state.onlineCount + VIEWER_BASE_COUNT} 人在线`;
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
  if (
    !card ||
    !elements.courseCardTag ||
    !elements.courseCardTitle ||
    !elements.courseCardSubtitle ||
    !elements.courseCardDescription ||
    !elements.courseCardHighlights ||
    !elements.courseCardPrice ||
    !elements.courseLaunchHint ||
    !elements.purchaseButton
  ) {
    return;
  }

  elements.courseCardTag.textContent = card.tag || "升格课程";
  elements.courseCardTitle.textContent = card.title || "升格课程";
  elements.courseCardSubtitle.textContent = card.subtitle || "系统课程进阶内容展示区";
  elements.courseCardDescription.textContent =
    card.description || "这里将补充课程简介、适合人群与学习收获。";
  elements.courseCardPrice.textContent = card.priceLabel || "课程价格与权益待补充";
  elements.purchaseButton.textContent = card.buttonText || "立即购买";

  const fragment = document.createDocumentFragment();
  (Array.isArray(card.highlights) ? card.highlights : []).forEach((item) => {
    const badge = document.createElement("article");
    badge.className = "course-highlight-card";
    badge.textContent = item;
    fragment.appendChild(badge);
  });
  elements.courseCardHighlights.replaceChildren(fragment);

  renderCourseCardImages(card);
  renderPurchaseState(card);
}

function renderCourseCardImages(card) {
  if (!elements.courseCardDetailImages) {
    return;
  }

  renderImageSlot(elements.courseCardCover, card.coverImage, "课程主图待补充");

  const detailImages = Array.isArray(card.detailImages) ? card.detailImages : [];
  if (!detailImages.length) {
    const placeholder = document.createElement("div");
    placeholder.className = "course-image-slot course-image-slot--detail";
    placeholder.innerHTML = "<span>详情图片待补充</span>";
    elements.courseCardDetailImages.replaceChildren(placeholder);
    return;
  }

  const fragment = document.createDocumentFragment();
  detailImages.forEach((imageUrl) => {
    const slot = document.createElement("div");
    slot.className = "course-image-slot course-image-slot--detail";
    renderImageSlot(slot, imageUrl, "详情图片待补充");
    fragment.appendChild(slot);
  });
  elements.courseCardDetailImages.replaceChildren(fragment);
}

function renderImageSlot(container, imageUrl, placeholderText) {
  if (!container) {
    return;
  }

  const safeUrl = sanitizeHttpUrl(imageUrl);
  if (!safeUrl) {
    container.classList.add("is-placeholder");
    container.innerHTML = `<span>${escapeHtml(placeholderText)}</span>`;
    return;
  }

  container.classList.remove("is-placeholder");
  container.innerHTML = "";
  const image = document.createElement("img");
  image.src = safeUrl;
  image.alt = placeholderText;
  image.loading = "lazy";
  container.appendChild(image);
}

function renderPurchaseState(card) {
  if (!elements.courseLaunchHint || !elements.purchaseButton) {
    return;
  }
  elements.courseLaunchHint.textContent =
    card.noticeText || "课程价格、购买权益和详情图片可在后续继续补充。";
  elements.purchaseButton.disabled = false;
}

function renderMiniProgramLaunchState() {
  renderPurchaseState(state.miniProgram.card || {});
}

function openCourseModal() {
  if (!elements.courseModal) {
    return;
  }
  elements.courseModal.classList.remove("hidden");
  elements.courseModal.setAttribute("aria-hidden", "false");
  document.body.classList.add("modal-open");
}

function closeCourseModal() {
  if (!elements.courseModal) {
    return;
  }
  elements.courseModal.classList.add("hidden");
  elements.courseModal.setAttribute("aria-hidden", "true");
  document.body.classList.remove("modal-open");
}

async function handlePurchaseClick() {
  if (!elements.purchaseButton) {
    return;
  }
  elements.purchaseButton.disabled = true;
  const originalText = elements.purchaseButton.textContent;
  elements.purchaseButton.textContent = "加载中...";

  try {
    const response = await fetch("/api/course/purchase-link", {
      credentials: "include"
    });
    const data = await response.json();

    if (!response.ok || !data.success || !data.url) {
      window.alert(data.message || "购买通道暂未配置完成，请稍后再试。");
      return;
    }

    window.location.href = data.url;
  } catch (error) {
    window.alert("购买通道暂未配置完成，请稍后再试。");
  } finally {
    elements.purchaseButton.disabled = false;
    elements.purchaseButton.textContent = originalText;
  }
}

async function setupWechatOpenTag(config) {
  state.wechatJsSdkReady = false;
  state.wechatJsSdkError = "";
  renderMiniProgramLaunchState();
}

function injectMiniProgramLaunchTag() {
  return undefined;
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
  stopScheduleTicker();
  disconnectSocket();
});

document.addEventListener("DOMContentLoaded", initPage);
