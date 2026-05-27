const assert = require("assert");
const childProcess = require("child_process");
const mysql = require("mysql2/promise");

const PORT = 3200 + Math.floor(Math.random() * 1000);
const BASE_URL = `http://localhost:${PORT}`;
const TEST_DB_HOST = process.env.TEST_DB_HOST || process.env.DB_HOST || "127.0.0.1";
const TEST_DB_PORT = Number(process.env.TEST_DB_PORT || process.env.DB_PORT || 3307);
const TEST_DB_USER = process.env.TEST_DB_USER || process.env.DB_USER || "root";
const TEST_DB_PASSWORD = process.env.TEST_DB_PASSWORD || process.env.DB_PASSWORD || "root123456";
const TEST_DB_NAME = `campus_errand_test_${Date.now()}_${Math.floor(Math.random() * 10000)}`;

let server;

async function request(pathname, options = {}) {
  const response = await fetch(`${BASE_URL}${pathname}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) }
  });
  const body = await response.json();
  return { response, body };
}

async function waitForServer() {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const { response } = await request("/api/health");
      if (response.ok) return;
    } catch {
      await new Promise(resolve => setTimeout(resolve, 150));
    }
  }
  throw new Error("server did not become ready");
}

async function getConnection(database) {
  return mysql.createConnection({
    host: TEST_DB_HOST,
    port: TEST_DB_PORT,
    user: TEST_DB_USER,
    password: TEST_DB_PASSWORD,
    database
  });
}

async function main() {
  const admin = await getConnection();
  await admin.query(`CREATE DATABASE \`${TEST_DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await admin.end();

  server = childProcess.spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(PORT),
      DB_HOST: TEST_DB_HOST,
      DB_PORT: String(TEST_DB_PORT),
      DB_USER: TEST_DB_USER,
      DB_PASSWORD: TEST_DB_PASSWORD,
      DB_NAME: TEST_DB_NAME
    },
    stdio: ["ignore", "pipe", "pipe"]
  });

  await waitForServer();

  const health = await request("/api/health");
  assert.equal(health.response.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal(health.body.database, "mysql");
  assert.equal(health.body.orders, 1);

  const studentLogin = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ role: "student", username: "user", password: "123456" })
  });
  assert.equal(studentLogin.response.status, 200);
  assert.equal(studentLogin.body.user.id, 1);
  assert.equal(studentLogin.body.user.phone, "13610001000");

  const missingLogin = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ role: "student", username: "missing-account", password: "123456" })
  });
  assert.equal(missingLogin.response.status, 400);
  assert.equal(missingLogin.body.code, "ACCOUNT_NOT_FOUND");

  const invalidRegister = await request("/api/register", {
    method: "POST",
    body: JSON.stringify({ role: "merchant", username: "bad", password: "123456", name: "错误角色", phone: "13000000001" })
  });
  assert.equal(invalidRegister.response.status, 400);

  const duplicateRegister = await request("/api/register", {
    method: "POST",
    body: JSON.stringify({ role: "student", username: "user", password: "123456", name: "重复账号", phone: "13000000002" })
  });
  assert.equal(duplicateRegister.response.status, 400);

  const newStudentRegister = await request("/api/register", {
    method: "POST",
    body: JSON.stringify({ role: "student", username: "newuser", password: "123456", name: "新用户", phone: "13100000000" })
  });
  assert.equal(newStudentRegister.response.status, 201);
  assert.equal(newStudentRegister.body.user.role, "student");
  assert.equal(newStudentRegister.body.user.phone, "13100000000");

  const newRiderRegister = await request("/api/register", {
    method: "POST",
    body: JSON.stringify({ role: "rider", username: "newrider", password: "123456", name: "新骑手", phone: "13200000000" })
  });
  assert.equal(newRiderRegister.response.status, 201);
  assert.equal(newRiderRegister.body.user.role, "rider");

  const newRiderLogin = await request("/api/login", {
    method: "POST",
    body: JSON.stringify({ role: "rider", username: "newrider", password: "123456" })
  });
  assert.equal(newRiderLogin.response.status, 200);
  assert.equal(newRiderLogin.body.user.phone, "13200000000");

  const updateStudentProfile = await request("/api/profile", {
    method: "PATCH",
    headers: { "x-user-id": "1" },
    body: JSON.stringify({ name: "测试用户", phone: "13000000000" })
  });
  assert.equal(updateStudentProfile.response.status, 200);
  assert.equal(updateStudentProfile.body.user.phone, "13000000000");

  const updateRiderProfile = await request("/api/profile", {
    method: "PATCH",
    headers: { "x-user-id": "3" },
    body: JSON.stringify({ name: "骑手用户", phone: "13900001111" })
  });
  assert.equal(updateRiderProfile.response.status, 200);
  assert.equal(updateRiderProfile.body.user.phone, "13900001111");

  const riderCannotSubmit = await request("/api/orders", {
    method: "POST",
    headers: { "x-user-id": "3" },
    body: JSON.stringify({})
  });
  assert.equal(riderCannotSubmit.response.status, 403);

  const invalidPayload = await request("/api/orders", {
    method: "POST",
    headers: { "x-user-id": "1" },
    body: JSON.stringify({ category: "图书代借", total: 5 })
  });
  assert.equal(invalidPayload.response.status, 400);

  const payload = {
    category: "代取外卖",
    itemContent: "资料袋一份",
    pickupAddress: "校门口外卖柜 A12",
    deliveryAddress: "图书馆一楼服务台",
    contact: { name: "测试用户", phone: "13000000000" },
    total: 6,
    idempotencyKey: "same-network-retry-key"
  };
  const firstOrder = await request("/api/orders", {
    method: "POST",
    headers: { "x-user-id": "1" },
    body: JSON.stringify(payload)
  });
  assert.equal(firstOrder.response.status, 201);
  assert.equal(firstOrder.body.order.category, "代取外卖");
  assert.equal(firstOrder.body.order.pickupAddress, "校门口外卖柜 A12");

  const retriedOrder = await request("/api/orders", {
    method: "POST",
    headers: { "x-user-id": "1" },
    body: JSON.stringify(payload)
  });
  assert.equal(retriedOrder.response.status, 200);
  assert.equal(retriedOrder.body.reused, true);
  assert.equal(retriedOrder.body.order.id, firstOrder.body.order.id);

  const db = await getConnection(TEST_DB_NAME);
  const [[afterRetry]] = await db.query("SELECT COUNT(*) AS count FROM orders");
  assert.equal(Number(afterRetry.count), 2);

  const accept = await request(`/api/orders/${firstOrder.body.order.id}/rider-accept`, {
    method: "POST",
    headers: { "x-user-id": "3" }
  });
  assert.equal(accept.response.status, 200);
  assert.equal(accept.body.order.status, "riderAccepted");
  assert.equal(accept.body.order.riderName, "骑手用户");
  assert.equal(accept.body.order.riderPhone, "13900001111");

  const riderCannotComplete = await request(`/api/orders/${firstOrder.body.order.id}/complete`, {
    method: "POST",
    headers: { "x-user-id": "3" }
  });
  assert.equal(riderCannotComplete.response.status, 403);

  const complete = await request(`/api/orders/${firstOrder.body.order.id}/complete`, {
    method: "POST",
    headers: { "x-user-id": "1" }
  });
  assert.equal(complete.response.status, 200);
  assert.equal(complete.body.order.status, "completed");

  const acceptAgain = await request(`/api/orders/${firstOrder.body.order.id}/rider-accept`, {
    method: "POST",
    headers: { "x-user-id": "3" }
  });
  assert.equal(acceptAgain.response.status, 400);

  const [[finalOrderCount]] = await db.query("SELECT COUNT(*) AS count FROM orders");
  const [users] = await db.query("SELECT * FROM users");
  const [orders] = await db.query("SELECT * FROM orders ORDER BY id DESC");
  assert.equal(Number(finalOrderCount.count), 2);
  assert.equal(Number(orders[0].rider_id), 3);
  assert.equal(orders[0].rider_phone, "13900001111");
  assert.equal(users.find(user => user.id === 1).phone, "13000000000");
  assert.equal(users.some(user => user.username === "newuser"), true);
  assert.equal(users.some(user => user.username === "newrider"), true);
  await db.end();

  console.log("smoke tests passed");
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (server) server.kill();
    try {
      const admin = await getConnection();
      await admin.query(`DROP DATABASE IF EXISTS \`${TEST_DB_NAME}\``);
      await admin.end();
    } catch {
      // Test cleanup should not hide the real failure.
    }
  });
