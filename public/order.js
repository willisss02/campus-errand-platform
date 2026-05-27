const state = {
  user: JSON.parse(localStorage.getItem("campus-user") || localStorage.getItem("campus-rider-user") || "null")
};

const els = {
  currentUser: document.querySelector("#currentUser"),
  detail: document.querySelector("#orderDetail"),
  toast: document.querySelector("#toast")
};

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

function renderUser() {
  if (!state.user) {
    els.currentUser.textContent = "未登录";
    return;
  }
  els.currentUser.textContent = `${state.user.name}（${state.user.role === "rider" ? "骑手" : "用户"}）`;
}

function renderDetail(order) {
  const riderText = order.riderName
    ? `${order.riderName}${order.riderPhone ? `，${order.riderPhone}` : ""}`
    : "暂未接单";
  const canComplete = state.user && state.user.role === "student" && order.studentId === state.user.id && order.status === "riderAccepted";
  els.detail.innerHTML = `
    <div class="detail-head">
      <div>
        <h2>订单 #${order.id}</h2>
        <p>${order.category}</p>
      </div>
      <span class="badge">${order.statusName}</span>
    </div>

    <div class="detail-block">
      <h3>任务信息</h3>
      <div class="detail-list">
        <div class="detail-row">
          <span>货品内容</span>
          <strong>${order.itemContent}</strong>
        </div>
        <div class="detail-row">
          <span>取货地址</span>
          <strong>${order.pickupAddress}</strong>
        </div>
        <div class="detail-row">
          <span>送货地址</span>
          <strong>${order.deliveryAddress}</strong>
        </div>
      </div>
    </div>

    <div class="detail-block">
      <h3>联系信息</h3>
      <p>联系人：${order.contact.name}</p>
      <p>手机号：${order.contact.phone}</p>
      <p>骑手：${riderText}</p>
    </div>

    <div class="detail-block">
      <h3>订单金额</h3>
      <div class="detail-total">
        <span>跑腿金额</span>
        <strong>${money(order.total)}</strong>
      </div>
    </div>

    ${canComplete ? `
      <div class="order-actions">
        <button data-order-complete="${order.id}">确认完成</button>
      </div>
    ` : ""}
  `;
}

async function completeOrder(id) {
  const data = await api(`/api/orders/${id}/complete`, { method: "POST" });
  renderDetail(data.order);
  toast(`订单 #${data.order.id} 已更新为 ${data.order.statusName}`);
}

async function init() {
  renderUser();
  if (!state.user) {
    els.detail.innerHTML = `<div class="empty">请先登录账号</div>`;
    return;
  }
  const id = new URLSearchParams(window.location.search).get("id");
  if (!id) {
    els.detail.innerHTML = `<div class="empty">缺少订单编号</div>`;
    return;
  }
  const data = await api(`/api/orders/${id}`);
  renderDetail(data.order);

  document.body.addEventListener("click", event => {
    const button = event.target.closest("[data-order-complete]");
    if (button) {
      completeOrder(Number(button.dataset.orderComplete)).catch(error => toast(error.message));
    }
  });
}

init().catch(error => {
  els.detail.innerHTML = `<div class="empty">${error.message}</div>`;
  toast(error.message);
});
