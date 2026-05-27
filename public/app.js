const state = {
  user: JSON.parse(localStorage.getItem("campus-user") || "null")
};

const els = {
  currentUser: document.querySelector("#currentUser"),
  loginLink: document.querySelector("#loginLink"),
  logoutBtn: document.querySelector("#logoutBtn"),
  studentAuth: document.querySelector("#studentAuth"),
  studentTabs: document.querySelector("#studentTabs"),
  tabs: document.querySelectorAll(".student-tab"),
  ordersView: document.querySelector("#ordersView"),
  mineView: document.querySelector("#mineView"),
  profileView: document.querySelector("#profileView"),
  category: document.querySelector("#category"),
  itemContent: document.querySelector("#itemContent"),
  pickupAddress: document.querySelector("#pickupAddress"),
  deliveryAddress: document.querySelector("#deliveryAddress"),
  total: document.querySelector("#total"),
  contactName: document.querySelector("#contactName"),
  contactPhone: document.querySelector("#contactPhone"),
  profileName: document.querySelector("#profileName"),
  profilePhone: document.querySelector("#profilePhone"),
  saveProfileBtn: document.querySelector("#saveProfileBtn"),
  submitOrderBtn: document.querySelector("#submitOrderBtn"),
  studentOrders: document.querySelector("#studentOrders"),
  refreshStudentOrders: document.querySelector("#refreshStudentOrders"),
  toast: document.querySelector("#toast")
};

let isSubmittingOrder = false;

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
  localStorage.setItem("campus-user", JSON.stringify(state.user));
}

function createRequestKey() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function renderUser() {
  if (!state.user || state.user.role !== "student") {
    els.currentUser.textContent = "未登录";
    els.loginLink.classList.remove("hidden");
    els.logoutBtn.classList.add("hidden");
    els.studentAuth.classList.remove("hidden");
    els.studentTabs.classList.add("hidden");
    els.ordersView.classList.add("hidden");
    els.mineView.classList.add("hidden");
    els.profileView.classList.add("hidden");
    return;
  }
  els.currentUser.textContent = `${state.user.name}（用户）${state.user.phone ? ` ${state.user.phone}` : ""}`;
  els.loginLink.classList.add("hidden");
  els.logoutBtn.classList.remove("hidden");
  els.studentAuth.classList.add("hidden");
  els.studentTabs.classList.remove("hidden");
  fillProfile();
}

function logout() {
  state.user = null;
  localStorage.removeItem("campus-user");
  renderUser();
  renderOrders(els.studentOrders, []);
  toast("已退出登录");
}

function switchView(view) {
  const isMine = view === "mine";
  const isProfile = view === "profile";
  els.ordersView.classList.toggle("hidden", isMine || isProfile);
  els.mineView.classList.toggle("hidden", !isMine);
  els.profileView.classList.toggle("hidden", !isProfile);
  els.tabs.forEach(tab => tab.classList.toggle("active", tab.dataset.view === view));
  if (isMine) {
    refreshOrders().catch(error => toast(error.message));
  }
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
  if (!state.user || state.user.role !== "student") {
    toast("请先使用用户账号登录");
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
  toast("个人信息已保存");
}

function clearForm() {
  els.category.value = "快递";
  els.itemContent.value = "";
  els.pickupAddress.value = "";
  els.deliveryAddress.value = "";
  els.total.value = "";
  els.contactName.value = "";
  els.contactPhone.value = "";
}

async function submitOrder() {
  if (isSubmittingOrder) {
    toast("订单正在提交，请稍候");
    return;
  }
  if (!state.user || state.user.role !== "student") {
    toast("请先使用用户账号登录");
    return;
  }

  const payload = {
    category: els.category.value,
    itemContent: els.itemContent.value.trim(),
    pickupAddress: els.pickupAddress.value.trim(),
    deliveryAddress: els.deliveryAddress.value.trim(),
    total: Number(els.total.value),
    contact: {
      name: els.contactName.value.trim(),
      phone: els.contactPhone.value.trim()
    },
    idempotencyKey: sessionStorage.getItem("campus-pending-order-key") || createRequestKey()
  };

  isSubmittingOrder = true;
  els.submitOrderBtn.disabled = true;
  els.submitOrderBtn.textContent = "提交中";
  sessionStorage.setItem("campus-pending-order-key", payload.idempotencyKey);

  try {
    const data = await api("/api/orders", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    sessionStorage.removeItem("campus-pending-order-key");
    clearForm();
    await refreshOrders();
    toast(data.reused ? `订单 #${data.order.id} 已存在，已为你恢复` : `订单 #${data.order.id} 提交成功`);
    window.setTimeout(() => {
      window.location.href = `/order.html?id=${data.order.id}`;
    }, 450);
  } finally {
    isSubmittingOrder = false;
    els.submitOrderBtn.disabled = false;
    els.submitOrderBtn.textContent = "提交订单";
  }
}

async function refreshOrders() {
  if (!state.user) return;
  if (state.user.role !== "student") {
    renderOrders(els.studentOrders, []);
    toast("请使用用户账号查看我的订单");
    return;
  }
  const data = await api("/api/orders");
  renderOrders(els.studentOrders, data.orders, "student");
}

function renderOrders(container, orders, mode) {
  if (!orders.length) {
    container.innerHTML = `<div class="empty">暂无订单</div>`;
    return;
  }

  container.innerHTML = orders.map(order => {
    const actions = [];
    if (mode === "student" && order.status === "pending") {
      actions.push(`<button class="ghost" data-order-action="cancel" data-order-id="${order.id}">取消订单</button>`);
    }
    if (mode === "student" && order.status === "riderAccepted") {
      actions.push(`<button data-order-action="complete" data-order-id="${order.id}">确认完成</button>`);
    }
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
          <a class="nav-link" href="/order.html?id=${order.id}">查看详情</a>
          ${actions.join("")}
        </div>
      </article>
    `;
  }).join("");
}

async function orderAction(orderId, action) {
  const data = await api(`/api/orders/${orderId}/${action}`, { method: "POST" });
  await refreshOrders();
  toast(`订单 #${data.order.id} 已更新为 ${data.order.statusName}`);
}

function bindEvents() {
  els.logoutBtn.addEventListener("click", logout);
  els.submitOrderBtn.addEventListener("click", () => submitOrder().catch(error => toast(error.message)));
  els.saveProfileBtn.addEventListener("click", () => saveProfile().catch(error => toast(error.message)));
  els.refreshStudentOrders.addEventListener("click", () => refreshOrders().catch(error => toast(error.message)));
  els.tabs.forEach(tab => {
    tab.addEventListener("click", () => switchView(tab.dataset.view));
  });

  document.body.addEventListener("click", event => {
    const button = event.target.closest("[data-order-action]");
    if (button) {
      orderAction(Number(button.dataset.orderId), button.dataset.orderAction).catch(error => toast(error.message));
    }
  });
}

async function init() {
  bindEvents();
  renderUser();
  if (!state.user || state.user.role !== "student") {
    return;
  }
  await loadProfile();
  switchView("orders");
  await refreshOrders();
}

init().catch(error => toast(error.message));
