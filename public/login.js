const params = new URLSearchParams(window.location.search);
let selectedRole = params.get("role") || "student";

const roleConfig = {
  student: {
    label: "用户",
    username: "user",
    password: "123456",
    storageKey: "campus-user",
    next: "/",
    hint: "用户可填写跑腿任务、提交订单、查看自己的订单。"
  },
  rider: {
    label: "骑手",
    username: "rider",
    password: "123456",
    storageKey: "campus-rider-user",
    next: "/rider.html",
    hint: "骑手可查看待接跑腿订单，并选择订单接单。"
  }
};

const els = {
  tabs: document.querySelectorAll(".role-tab"),
  form: document.querySelector("#loginForm"),
  username: document.querySelector("#username"),
  password: document.querySelector("#password"),
  registerLink: document.querySelector("#registerLink"),
  hint: document.querySelector("#loginHint"),
  toast: document.querySelector("#toast")
};

if (params.get("mode") === "register") {
  params.delete("mode");
  window.location.replace(`/register.html?${params.toString()}`);
}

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
    const error = new Error(data.message || "请求失败");
    error.code = data.code || "";
    throw error;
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

function updateRegisterLink() {
  const registerParams = new URLSearchParams({
    role: selectedRole,
    next: getNextUrl()
  });
  const username = els.username.value.trim();
  if (username && username !== roleConfig[selectedRole].username) {
    registerParams.set("username", username);
  }
  els.registerLink.href = `/register.html?${registerParams.toString()}`;
}

function applyRole(role) {
  selectedRole = roleConfig[role] ? role : "student";
  const config = roleConfig[selectedRole];
  els.tabs.forEach(tab => tab.classList.toggle("active", tab.dataset.role === selectedRole));
  els.username.value = config.username;
  els.password.value = config.password;
  els.hint.textContent = config.hint;
  updateRegisterLink();
}

async function submitLogin(event) {
  event.preventDefault();
  const config = roleConfig[selectedRole];
  const payload = {
    role: selectedRole,
    username: els.username.value.trim(),
    password: els.password.value
  };

  const data = await api("/api/login", {
    method: "POST",
    body: JSON.stringify(payload)
  });

  localStorage.setItem(config.storageKey, JSON.stringify(data.user));
  if (selectedRole === "student") {
    localStorage.removeItem("campus-rider-user");
  }
  if (selectedRole === "rider") {
    localStorage.removeItem("campus-user");
  }
  toast(`${config.label}登录成功`);
  window.setTimeout(() => {
    window.location.href = getNextUrl();
  }, 350);
}

function handleAuthError(error) {
  if (error.code === "ACCOUNT_NOT_FOUND") {
    const registerParams = new URLSearchParams({
      role: selectedRole,
      next: getNextUrl(),
      username: els.username.value.trim()
    });
    toast("账号未注册，请先注册");
    window.setTimeout(() => {
      window.location.href = `/register.html?${registerParams.toString()}`;
    }, 500);
    return;
  }
  toast(error.message);
}

els.tabs.forEach(tab => {
  tab.addEventListener("click", () => applyRole(tab.dataset.role));
});
els.username.addEventListener("input", updateRegisterLink);
els.form.addEventListener("submit", event => {
  submitLogin(event).catch(handleAuthError);
});

applyRole(selectedRole);
if (params.get("username")) {
  els.username.value = params.get("username");
  updateRegisterLink();
}
