const ROOM_NAME = "live-room-main";
const ADMIN_PRESET_COMMENTS = ["学到了", "111", "222"];
const AUTO_SEND_INTERVAL_MS = 3000;
const COMMENT_MAX_LENGTH = 100;

const state = {
  socket: null,
  admin: null,
  comments: [],
  commentIds: new Set(),
  autoTimer: null,
  liveStatus: "offline",
  onlineCount: 0
};

const elements = {
  loginView: document.getElementById("loginView"),
  dashboardView: document.getElementById("dashboardView"),
  loginForm: document.getElementById("loginForm"),
  usernameInput: document.getElementById("usernameInput"),
  passwordInput: document.getElementById("passwordInput"),
  loginError: document.getElementById("loginError"),
  adminIdentity: document.getElementById("adminIdentity"),
  onlineCount: document.getElementById("onlineCount"),
  liveStatusValue: document.getElementById("liveStatusValue"),
  logoutButton: document.getElementById("logoutButton"),
  statusButtons: document.querySelectorAll(".status-button"),
  statusMessage: document.getElementById("statusMessage"),
  quickButtons: document.querySelectorAll(".quick-button[data-preset]"),
  randomButton: document.getElementById("randomButton"),
  startAutoButton: document.getElementById("startAutoButton"),
  stopAutoButton: document.getElementById("stopAutoButton"),
  customCommentInput: document.getElementById("customCommentInput"),
  sendCustomButton: document.getElementById("sendCustomButton"),
  commentMessage: document.getElementById("commentMessage"),
  commentList: document.getElementById("commentList")
};

async function initAdminPage() {
  bindEvents();
  await refreshAdminSession();
  connectSocket();
}

function bindEvents() {
  elements.loginForm.addEventListener("submit", handleAdminLogin);
  elements.logoutButton.addEventListener("click", handleAdminLogout);

  elements.statusButtons.forEach((button) => {
    button.addEventListener("click", () => {
      updateLiveStatus(button.dataset.status);
    });
  });

  elements.quickButtons.forEach((button) => {
    button.addEventListener("click", () => {
      sendAdminComment(button.dataset.preset, true);
    });
  });

  elements.randomButton.addEventListener("click", () => {
    sendAdminComment(pickRandom(ADMIN_PRESET_COMMENTS), true);
  });

  elements.startAutoButton.addEventListener("click", startAutoSend);
  elements.stopAutoButton.addEventListener("click", stopAutoSend);
  elements.sendCustomButton.addEventListener("click", sendCustomComment);
  elements.customCommentInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      sendCustomComment();
    }
  });
}

async function refreshAdminSession() {
  try {
    const response = await fetch("/api/admin/me", {
      credentials: "include"
    });

    if (!response.ok) {
      showLoginView();
      return;
    }

    const data = await response.json();
    state.admin = data;
    showDashboard();
    await Promise.all([fetchLiveStatus(), fetchAdminComments()]);
  } catch (error) {
    showLoginView();
  }
}

function showLoginView() {
  stopAutoSend();
  state.admin = null;
  elements.loginView.classList.remove("hidden");
  elements.dashboardView.classList.add("hidden");
}

function showDashboard() {
  elements.loginView.classList.add("hidden");
  elements.dashboardView.classList.remove("hidden");
  elements.adminIdentity.textContent = `当前登录管理员：${state.admin.username}`;
}

async function handleAdminLogin(event) {
  event.preventDefault();
  hideLoginError();

  const username = elements.usernameInput.value.trim();
  const password = elements.passwordInput.value;

  if (!username || !password) {
    showLoginError("请输入账号和密码");
    return;
  }

  try {
    const response = await fetch("/api/admin/login", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ username, password })
    });
    const data = await response.json();

    if (!response.ok) {
      showLoginError(data.message || "管理员登录失败");
      return;
    }

    state.admin = data;
    elements.passwordInput.value = "";
    showDashboard();
    await Promise.all([fetchLiveStatus(), fetchAdminComments()]);
  } catch (error) {
    showLoginError("管理员登录失败，请稍后重试。");
  }
}

async function handleAdminLogout() {
  try {
    await fetch("/api/admin/logout", {
      method: "POST",
      credentials: "include"
    });
  } finally {
    showLoginView();
  }
}

async function fetchLiveStatus() {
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
  elements.liveStatusValue.textContent = formatLiveStatus(status);
  elements.statusButtons.forEach((button) => {
    button.classList.toggle("is-active", button.dataset.status === status);
  });
}

async function updateLiveStatus(status) {
  try {
    const response = await fetch("/api/admin/live/status", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ status })
    });
    const data = await response.json();

    if (!response.ok) {
      showStatusMessage(data.message || "直播状态设置失败", true);
      return;
    }

    applyLiveStatus(data.status);
    showStatusMessage(`直播状态已切换为：${formatLiveStatus(data.status)}`, false);
  } catch (error) {
    showStatusMessage("直播状态设置失败，请稍后重试。", true);
  }
}

async function fetchAdminComments() {
  try {
    const response = await fetch("/api/admin/comments", {
      credentials: "include"
    });

    if (!response.ok) {
      showLoginView();
      return;
    }

    const data = await response.json();
    replaceComments(Array.isArray(data.comments) ? data.comments : []);
  } catch (error) {
    showCommentMessage("评论列表加载失败，请稍后重试。", true);
  }
}

async function sendAdminComment(content, preset = false) {
  try {
    const response = await fetch("/api/admin/comments", {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ content, preset })
    });
    const data = await response.json();

    if (!response.ok) {
      showCommentMessage(data.message || "管理员评论发送失败", true);
      return;
    }

    showCommentMessage(`已发送评论：${content}`, false);
    if (!state.socket || !state.socket.connected) {
      appendComment(data.comment);
    }
  } catch (error) {
    showCommentMessage("管理员评论发送失败，请稍后重试。", true);
  }
}

function startAutoSend() {
  stopAutoSend();
  state.autoTimer = window.setInterval(() => {
    sendAdminComment(pickRandom(ADMIN_PRESET_COMMENTS), true);
  }, AUTO_SEND_INTERVAL_MS);
  showCommentMessage("已开启连续自动发送，每 3 秒随机发送一条。", false);
}

function stopAutoSend() {
  if (state.autoTimer) {
    window.clearInterval(state.autoTimer);
    state.autoTimer = null;
  }
}

function sendCustomComment() {
  const content = elements.customCommentInput.value.trim();
  if (!content) {
    showCommentMessage("自定义评论不能为空", true);
    return;
  }

  if (content.length > COMMENT_MAX_LENGTH) {
    showCommentMessage(`自定义评论最多 ${COMMENT_MAX_LENGTH} 字`, true);
    return;
  }

  sendAdminComment(content, false);
  elements.customCommentInput.value = "";
}

async function deleteComment(id) {
  try {
    const response = await fetch(`/api/admin/comments/${encodeURIComponent(id)}`, {
      method: "DELETE",
      credentials: "include"
    });
    const data = await response.json();

    if (!response.ok) {
      showCommentMessage(data.message || "删除评论失败", true);
      return;
    }

    removeComment(id);
    showCommentMessage("评论已删除，并已同步给所有在线用户。", false);
  } catch (error) {
    showCommentMessage("删除评论失败，请稍后重试。", true);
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
    state.socket.emit("live:join", { room: ROOM_NAME, role: "admin-dashboard" });
  });

  state.socket.on("comment:new", (comment) => {
    appendComment(comment);
  });

  state.socket.on("comment:delete", ({ id }) => {
    removeComment(id);
  });

  state.socket.on("live:status", ({ status }) => {
    applyLiveStatus(status || "offline");
  });

  state.socket.on("online:update", ({ count }) => {
    state.onlineCount = Number(count) || 0;
    elements.onlineCount.textContent = String(state.onlineCount);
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

  if (state.comments.length > 200) {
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

function renderComments() {
  const fragment = document.createDocumentFragment();

  state.comments
    .slice()
    .reverse()
    .forEach((comment) => {
      const item = document.createElement("article");
      item.className = "admin-comment-item";

      const avatar = document.createElement("img");
      avatar.className = "admin-comment-avatar";
      avatar.src = sanitizeAvatarUrl(comment.avatar);
      avatar.alt = `${comment.nickname} 的头像`;

      const main = document.createElement("div");
      main.className = "admin-comment-main";

      const meta = document.createElement("div");
      meta.className = "admin-comment-meta";

      const left = document.createElement("div");
      const name = document.createElement("strong");
      name.className = "admin-comment-name";
      name.textContent = comment.nickname;

      const openid = document.createElement("div");
      openid.className = "admin-comment-openid";
      openid.textContent = maskIdentifier(comment.openid || "unknown");

      left.append(name, openid);

      const time = document.createElement("span");
      time.textContent = formatDisplayTime(comment.createdAt);

      meta.append(left, time);

      const content = document.createElement("p");
      content.className = "admin-comment-content";
      content.textContent = comment.content;

      main.append(meta, content);

      const deleteButton = document.createElement("button");
      deleteButton.className = "delete-button";
      deleteButton.type = "button";
      deleteButton.textContent = "删除";
      deleteButton.addEventListener("click", () => deleteComment(comment.id));

      item.append(avatar, main, deleteButton);
      fragment.appendChild(item);
    });

  elements.commentList.replaceChildren(fragment);
}

function showLoginError(message) {
  elements.loginError.textContent = message;
  elements.loginError.classList.remove("hidden");
}

function hideLoginError() {
  elements.loginError.classList.add("hidden");
}

function showStatusMessage(message, isError) {
  elements.statusMessage.textContent = message;
  elements.statusMessage.style.color = isError ? "#ff9f9f" : "";
}

function showCommentMessage(message, isError) {
  elements.commentMessage.textContent = message;
  elements.commentMessage.style.color = isError ? "#ff9f9f" : "";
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

function formatLiveStatus(status) {
  if (status === "live") {
    return "直播中";
  }
  if (status === "ended") {
    return "直播已结束";
  }
  return "未开播";
}

function formatDisplayTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "刚刚";
  }
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${month}-${day} ${hours}:${minutes}`;
}

function sanitizeAvatarUrl(url) {
  if (!url) {
    return "";
  }
  try {
    const parsed = new URL(url, window.location.origin);
    if (parsed.protocol === "http:" || parsed.protocol === "https:" || parsed.protocol === "data:") {
      return parsed.toString();
    }
  } catch (error) {
    return "";
  }
  return "";
}

function maskIdentifier(value) {
  if (!value) {
    return "ID：未知";
  }
  if (value.length <= 10) {
    return `ID：${value.slice(0, 2)}***${value.slice(-2)}`;
  }
  return `ID：${value.slice(0, 6)}***${value.slice(-4)}`;
}

function pickRandom(list) {
  return list[Math.floor(Math.random() * list.length)];
}

window.addEventListener("beforeunload", () => {
  stopAutoSend();
  if (state.socket) {
    state.socket.disconnect();
  }
});

document.addEventListener("DOMContentLoaded", initAdminPage);
