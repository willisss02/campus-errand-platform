const state = {
  user: JSON.parse(localStorage.getItem("campus-rider-user") || "null")
};

const els = {
  currentUser: document.querySelector("#currentUser"),
  loginLink: document.querySelector("#loginLink"),
  logoutBtn: document.querySelector("#logoutBtn"),
  riderAuth: document.querySelector("#riderAuth"),
  riderApp: document.querySelector("#riderApp"),
  profileName: document.querySelector("#profileName"),
  profilePhone: document.querySelector("#profilePhone"),
  saveProfileBtn: document.querySelector("#saveProfileBtn"),
  refreshOrders: document.querySelector("#refreshOrders"),
  riderOrders: document.querySelector("#riderOrders"),
  toast: document.querySelector("#toast")
};

const acceptingOrders = new Set();

function money(value) {
  return `¥${Number(value).toFixed(2).replace(/\.00$/, "")}`;
}

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => els.toast.classList.remove("show"), 2200);
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (state.user) headers["x-user-id"] = state.user.id;
  const response = await fetch(path, { ...options, headers });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || "请求失败");
  }
  return data;
}

function saveSession() {
  localStorage.setItem("campus-rider-user", JSON.stringify(state.user));
}

function renderUser() {
  if (!state.user || state.user.role !== "rider") {
    els.currentUser.textContent = "未登录";
    els.loginLink.classList.remove("hidden");
    els.logoutBtn.classList.add("hidden");
    els.riderAuth.classList.remove("hidden");
    els.riderApp.classList.add("hidden");
    return;
  }
  els.currentUser.textContent = `${state.user.name}（骑手）${state.user.phone ? ` ${state.user.phone}` : ""}`;
  els.loginLink.classList.add("hidden");
  els.logoutBtn.classList.remove("hidden");
  els.riderAuth.classList.add("hidden");
  els.riderApp.classList.remove("hidden");
  fillProfile();
}

function logout() {
  state.user = null;
  localStorage.removeItem("campus-rider-user");
  renderUser();
  renderOrders([]);
  toast("已退出登录");
}

function fillProfile() {
  if (!state.user) return;
  els.profileName.value = state.user.name || "";
  els.profilePhone.value = state.user.phone || "";
}

async function loadProfile() {
  const data = await api("/api/profile");
  state.user = data.user;
  saveSession();
  renderUser();
}

async function saveProfile() {
  if (!state.user || state.user.role !== "rider") {
    toast("请先使用骑手账号登录");
    return;
  }
  const data = await api("/api/profile", {
    method: "PATCH",
    body: JSON.stringify({
      name: els.profileName.value.trim(),
      phone: els.profilePhone.value.trim()
    })
  });
  state.user = data.user;
  saveSession();
  renderUser();
  await refreshOrders();
  toast("个人信息已保存");
}

async function refreshOrders() {
  if (!state.user || state.user.role !== "rider") {
    renderOrders([]);
    return;
  }
  const data = await api("/api/orders");
  renderOrders(data.orders);
}

function renderOrders(orders) {
  if (!orders.length) {
    els.riderOrders.innerHTML = `<div class="empty">暂无可显示订单</div>`;
    return;
  }

  const pendingOrders = orders.filter(order => order.status === "pending");
  const myOrders = orders.filter(order => order.status !== "pending");

  const renderOrderCards = groupOrders => groupOrders.map(order => {
    const canAccept = order.status === "pending";
    const riderText = order.riderName
      ? `<p>骑手：${order.riderName}${order.riderPhone ? `，${order.riderPhone}` : ""}</p>`
      : "";
    return `
      <article class="order-card">
        <h3>#${order.id} ${order.category} <span class="badge">${order.statusName}</span></h3>
        <div class="task-summary">
          <p><strong>货品：</strong>${order.itemContent}</p>
          <p><strong>取货：</strong>${order.pickupAddress}</p>
          <p><strong>送达：</strong>${order.deliveryAddress}</p>
        </div>
        <p>联系人：${order.contact.name}，${order.contact.phone}</p>
        ${riderText}
        <p>金额：<strong class="price">${money(order.total)}</strong></p>
        <div class="order-actions">
          ${canAccept ? `<button data-rider-accept="${order.id}">接单</button>` : ""}
        </div>
      </article>
    `;
  }).join("");

  els.riderOrders.innerHTML = `
    <section class="order-group">
      <div class="order-group-title">
        <h3>待接订单</h3>
        <span>${pendingOrders.length} 单</span>
      </div>
      ${pendingOrders.length ? renderOrderCards(pendingOrders) : `<div class="empty compact-empty">暂无待接订单</div>`}
    </section>
    <section class="order-group">
      <div class="order-group-title">
        <h3>我已接的订单</h3>
        <span>${myOrders.length} 单</span>
      </div>
      ${myOrders.length ? renderOrderCards(myOrders) : `<div class="empty compact-empty">暂无已接订单</div>`}
    </section>
  `;
}

async function acceptOrder(orderId) {
  if (acceptingOrders.has(orderId)) {
    toast("正在接单，请稍候");
    return;
  }
  acceptingOrders.add(orderId);
  try {
    const data = await api(`/api/orders/${orderId}/rider-accept`, { method: "POST" });
    await refreshOrders();
    toast(`订单 #${data.order.id} 已接单`);
  } finally {
    acceptingOrders.delete(orderId);
  }
}

function bindEvents() {
  els.logoutBtn.addEventListener("click", logout);
  els.saveProfileBtn.addEventListener("click", () => saveProfile().catch(error => toast(error.message)));
  els.refreshOrders.addEventListener("click", () => refreshOrders().catch(error => toast(error.message)));
  document.body.addEventListener("click", event => {
    const button = event.target.closest("[data-rider-accept]");
    if (button) {
      acceptOrder(Number(button.dataset.riderAccept)).catch(error => toast(error.message));
    }
  });
}

async function init() {
  bindEvents();
  renderUser();
  if (!state.user || state.user.role !== "rider") {
    return;
  }
  await loadProfile();
  await refreshOrders();
}

init().catch(error => toast(error.message));
