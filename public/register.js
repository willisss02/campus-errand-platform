const params = new URLSearchParams(window.location.search);
let selectedRole = params.get("role") || "student";

const roleConfig = {
  student: {
    label: "用户",
    storageKey: "campus-user",
    next: "/",
    hint: "注册用户账号后，可以发布跑腿订单并查看自己的订单。"
  },
  rider: {
    label: "骑手",
    storageKey: "campus-rider-user",
    next: "/rider.html",
    hint: "注册骑手账号后，可以查看待接跑腿订单并接单。"
  }
};

const els = {
  tabs: document.querySelectorAll(".role-tab"),
  form: document.querySelector("#registerForm"),
  username: document.querySelector("#username"),
  password: document.querySelector("#password"),
  name: document.querySelector("#name"),
  phone: document.querySelector("#phone"),
  loginLink: document.querySelector("#loginLink"),
  hint: document.querySelector("#loginHint"),
  toast: document.querySelector("#toast")
};

function toast(message) {
  els.toast.textContent = message;
  els.toast.classList.add("show");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => els.toast.classList.remove("show"), 2200);
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || "请求失败");
  }
  return data;
}

function getNextUrl() {
  const next = params.get("next") || roleConfig[selectedRole].next;
  if (!next.startsWith("/") || next.startsWith("//")) {
    return roleConfig[selectedRole].next;
  }
  return selectedRole === "student" ? "/" : roleConfig[selectedRole].next;
}

function updateLoginLink() {
  const loginParams = new URLSearchParams({
    role: selectedRole,
    next: getNextUrl()
  });
  const username = els.username.value.trim();
  if (username) {
    loginParams.set("username", username);
  }
  els.loginLink.href = `/login.html?${loginParams.toString()}`;
}

function applyRole(role) {
  selectedRole = roleConfig[role] ? role : "student";
  els.tabs.forEach(tab => tab.classList.toggle("active", tab.dataset.role === selectedRole));
  els.hint.textContent = roleConfig[selectedRole].hint;
  updateLoginLink();
}

async function submitRegister(event) {
  event.preventDefault();
  const config = roleConfig[selectedRole];
  const data = await api("/api/register", {
    method: "POST",
    body: JSON.stringify({
      role: selectedRole,
      username: els.username.value.trim(),
      password: els.password.value,
      name: els.name.value.trim(),
      phone: els.phone.value.trim()
    })
  });

  localStorage.setItem(config.storageKey, JSON.stringify(data.user));
  if (selectedRole === "student") {
    localStorage.removeItem("campus-rider-user");
  }
  if (selectedRole === "rider") {
    localStorage.removeItem("campus-user");
  }
  toast(`${config.label}注册成功`);
  window.setTimeout(() => {
    window.location.href = getNextUrl();
  }, 350);
}

els.tabs.forEach(tab => {
  tab.addEventListener("click", () => applyRole(tab.dataset.role));
});
els.username.addEventListener("input", updateLoginLink);
els.form.addEventListener("submit", event => {
  submitRegister(event).catch(error => toast(error.message));
});

if (params.get("username")) {
  els.username.value = params.get("username");
}
applyRole(selectedRole);
