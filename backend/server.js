const http = require("http");
const mysql = require("mysql2/promise");

const PORT = Number(process.env.PORT) || 3000;
const DB_HOST = process.env.DB_HOST || "127.0.0.1";
const DB_PORT = Number(process.env.DB_PORT) || 3306;
const DB_USER = process.env.DB_USER || "root";
const DB_PASSWORD = process.env.DB_PASSWORD || "";
const DB_NAME = process.env.DB_NAME || "campus_errand";

const categories = ["代取外卖", "快递", "其他"];

const statusText = {
  pending: "待骑手接单",
  riderAccepted: "骑手已接单",
  completed: "已完成",
  canceled: "已取消"
};

let pool;

function defaultUsers() {
  return [
    { id: 1, role: "student", username: "user", password: "123456", name: "用户账号", phone: "13610001000" },
    { id: 3, role: "rider", username: "rider", password: "123456", name: "骑手用户", phone: "13910001000" }
  ];
}

function defaultOrders() {
  return [
    {
      id: 1,
      studentId: 1,
      studentName: "用户账号",
      riderId: 3,
      riderName: "骑手用户",
      riderPhone: "13910001000",
      category: "快递",
      itemContent: "一个小号快递包裹",
      pickupAddress: "菜鸟驿站 3 号架",
      deliveryAddress: "5 栋 305",
      contact: { name: "陈同学", phone: "13610001000" },
      total: 5,
      status: "riderAccepted",
      createdAt: "2026-05-25T00:00:00.000Z",
      updatedAt: "2026-05-25T00:10:00.000Z"
    }
  ];
}

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type, x-user-id",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS"
  });
  res.end(JSON.stringify(data));
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", chunk => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error("请求体过大"));
        req.destroy();
      }
    });
    req.on("end", () => {
      if (!body) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(body));
      } catch (error) {
        reject(error);
      }
    });
  });
}

function publicUser(user) {
  return {
    id: Number(user.id),
    role: user.role,
    name: user.name,
    phone: user.phone || ""
  };
}

function toIso(value) {
  if (!value) return "";
  if (value instanceof Date) return value.toISOString();
  return new Date(value).toISOString();
}

function rowToOrder(row) {
  return {
    id: Number(row.id),
    studentId: Number(row.student_id),
    studentName: row.student_name,
    riderId: row.rider_id === null ? null : Number(row.rider_id),
    riderName: row.rider_name || "",
    riderPhone: row.rider_phone || "",
    category: row.category,
    itemContent: row.item_content,
    pickupAddress: row.pickup_address,
    deliveryAddress: row.delivery_address,
    contact: {
      name: row.contact_name,
      phone: row.contact_phone
    },
    total: Number(row.total),
    status: row.status,
    idempotencyKey: row.idempotency_key || "",
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
    statusName: statusText[row.status] || row.status
  };
}

function validateAccountPayload(body) {
  const role = typeof body.role === "string" ? body.role.trim() : "";
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const phone = typeof body.phone === "string" ? body.phone.trim() : "";

  if (role !== "student" && role !== "rider") {
    return { error: "请选择正确的注册角色" };
  }
  if (!username || !password || !name || !phone) {
    return { error: "请填写账号、密码、姓名和手机号" };
  }
  if (username.length < 3 || username.length > 24) {
    return { error: "账号长度需为 3 到 24 位" };
  }
  if (password.length < 6 || password.length > 50) {
    return { error: "密码长度需为 6 到 50 位" };
  }
  if (name.length > 24 || phone.length > 20) {
    return { error: "姓名或手机号过长" };
  }

  return { role, username, password, name, phone };
}

async function wait(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function connectWithRetry() {
  const deadline = Date.now() + 60_000;
  let lastError;
  while (Date.now() < deadline) {
    try {
      if (!/^[a-zA-Z0-9_]+$/.test(DB_NAME)) {
        throw new Error("数据库名称只能包含字母、数字和下划线");
      }
      try {
        const admin = await mysql.createConnection({
          host: DB_HOST,
          port: DB_PORT,
          user: DB_USER,
          password: DB_PASSWORD,
          multipleStatements: false
        });
        await admin.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
        await admin.end();
      } catch {
        // Docker's MYSQL_USER normally owns the existing MYSQL_DATABASE but cannot create new databases.
      }

      pool = mysql.createPool({
        host: DB_HOST,
        port: DB_PORT,
        user: DB_USER,
        password: DB_PASSWORD,
        database: DB_NAME,
        waitForConnections: true,
        connectionLimit: 10,
        namedPlaceholders: true,
        timezone: "Z"
      });
      await pool.query("SELECT 1");
      return;
    } catch (error) {
      lastError = error;
      await wait(1500);
    }
  }
  throw lastError;
}

async function initDatabase() {
  await connectWithRetry();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      role VARCHAR(20) NOT NULL,
      username VARCHAR(50) NOT NULL UNIQUE,
      password VARCHAR(100) NOT NULL,
      name VARCHAR(50) NOT NULL,
      phone VARCHAR(30) NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS orders (
      id INT AUTO_INCREMENT PRIMARY KEY,
      student_id INT NOT NULL,
      student_name VARCHAR(50) NOT NULL,
      rider_id INT NULL,
      rider_name VARCHAR(50) NULL,
      rider_phone VARCHAR(30) NULL,
      category VARCHAR(30) NOT NULL,
      item_content VARCHAR(255) NOT NULL,
      pickup_address VARCHAR(255) NOT NULL,
      delivery_address VARCHAR(255) NOT NULL,
      contact_name VARCHAR(50) NOT NULL,
      contact_phone VARCHAR(30) NOT NULL,
      total DECIMAL(10, 2) NOT NULL,
      status VARCHAR(30) NOT NULL,
      idempotency_key VARCHAR(128) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_orders_student (student_id),
      INDEX idx_orders_rider (rider_id),
      INDEX idx_orders_status (status),
      UNIQUE KEY uk_student_idempotency (student_id, idempotency_key),
      CONSTRAINT fk_orders_student FOREIGN KEY (student_id) REFERENCES users(id),
      CONSTRAINT fk_orders_rider FOREIGN KEY (rider_id) REFERENCES users(id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
  `);

  const [[userCount]] = await pool.query("SELECT COUNT(*) AS count FROM users");
  if (Number(userCount.count) === 0) {
    for (const user of defaultUsers()) {
      await pool.query(
        "INSERT INTO users (id, role, username, password, name, phone) VALUES (?, ?, ?, ?, ?, ?)",
        [user.id, user.role, user.username, user.password, user.name, user.phone]
      );
    }
  }

  const [[orderCount]] = await pool.query("SELECT COUNT(*) AS count FROM orders");
  if (Number(orderCount.count) === 0) {
    for (const order of defaultOrders()) {
      await pool.query(
        `INSERT INTO orders
          (id, student_id, student_name, rider_id, rider_name, rider_phone, category, item_content,
           pickup_address, delivery_address, contact_name, contact_phone, total, status, idempotency_key, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          order.id,
          order.studentId,
          order.studentName,
          order.riderId,
          order.riderName,
          order.riderPhone,
          order.category,
          order.itemContent,
          order.pickupAddress,
          order.deliveryAddress,
          order.contact.name,
          order.contact.phone,
          order.total,
          order.status,
          order.idempotencyKey || null,
          new Date(order.createdAt),
          new Date(order.updatedAt)
        ]
      );
    }
  }
}

async function getUser(req) {
  const userId = Number(req.headers["x-user-id"]);
  if (!userId) return null;
  const [rows] = await pool.query("SELECT * FROM users WHERE id = ?", [userId]);
  return rows[0] || null;
}

async function requireUser(req, res, role) {
  const user = await getUser(req);
  if (!user) {
    sendJson(res, 401, { message: "请先登录" });
    return null;
  }
  if (role && user.role !== role) {
    sendJson(res, 403, { message: "无权操作" });
    return null;
  }
  return user;
}

async function findOrderById(orderId) {
  const [rows] = await pool.query("SELECT * FROM orders WHERE id = ?", [orderId]);
  return rows[0] || null;
}

async function handleApi(req, res, pathname) {
  if (req.method === "OPTIONS") {
    sendJson(res, 204, {});
    return;
  }

  if (req.method === "GET" && pathname === "/api/health") {
    const [[orderCount]] = await pool.query("SELECT COUNT(*) AS count FROM orders");
    const [[nextOrder]] = await pool.query("SELECT AUTO_INCREMENT AS nextId FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = 'orders'", [DB_NAME]);
    sendJson(res, 200, {
      ok: true,
      database: "mysql",
      categories: categories.length,
      orders: Number(orderCount.count),
      nextOrderId: Number(nextOrder.nextId || 1)
    });
    return;
  }

  if (req.method === "POST" && pathname === "/api/login") {
    const body = await parseBody(req);
    const username = typeof body.username === "string" ? body.username.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const role = typeof body.role === "string" ? body.role.trim() : "";
    const [accounts] = await pool.query("SELECT * FROM users WHERE username = ?", [username]);
    if (!accounts.length) {
      sendJson(res, 400, { code: "ACCOUNT_NOT_FOUND", message: "账号未注册，请先注册" });
      return;
    }
    const [users] = await pool.query("SELECT * FROM users WHERE username = ? AND password = ? AND role = ?", [username, password, role]);
    if (!users.length) {
      sendJson(res, 400, { message: "账号、密码或角色不正确" });
      return;
    }
    sendJson(res, 200, { user: publicUser(users[0]) });
    return;
  }

  if (req.method === "POST" && pathname === "/api/register") {
    const body = await parseBody(req);
    const account = validateAccountPayload(body);
    if (account.error) {
      sendJson(res, 400, { message: account.error });
      return;
    }
    const [existing] = await pool.query("SELECT id FROM users WHERE username = ?", [account.username]);
    if (existing.length) {
      sendJson(res, 400, { message: "账号已存在，请更换账号" });
      return;
    }
    const [result] = await pool.query(
      "INSERT INTO users (role, username, password, name, phone) VALUES (?, ?, ?, ?, ?)",
      [account.role, account.username, account.password, account.name, account.phone]
    );
    const [users] = await pool.query("SELECT * FROM users WHERE id = ?", [result.insertId]);
    sendJson(res, 201, { user: publicUser(users[0]) });
    return;
  }

  if (req.method === "GET" && pathname === "/api/profile") {
    const user = await requireUser(req, res);
    if (!user) return;
    sendJson(res, 200, { user: publicUser(user) });
    return;
  }

  if (req.method === "PATCH" && pathname === "/api/profile") {
    const user = await requireUser(req, res);
    if (!user) return;
    const body = await parseBody(req);
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!name || !phone) {
      sendJson(res, 400, { message: "请填写姓名和手机号" });
      return;
    }
    if (name.length > 24 || phone.length > 20) {
      sendJson(res, 400, { message: "姓名或手机号过长" });
      return;
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query("UPDATE users SET name = ?, phone = ? WHERE id = ?", [name, phone, user.id]);
      if (user.role === "rider") {
        await connection.query(
          "UPDATE orders SET rider_name = ?, rider_phone = ? WHERE rider_id = ?",
          [name, phone, user.id]
        );
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const [users] = await pool.query("SELECT * FROM users WHERE id = ?", [user.id]);
    sendJson(res, 200, { user: publicUser(users[0]) });
    return;
  }

  if (req.method === "POST" && pathname === "/api/orders") {
    const user = await requireUser(req, res, "student");
    if (!user) return;

    const body = await parseBody(req);
    const contact = body.contact || {};
    const category = typeof body.category === "string" ? body.category.trim() : "";
    const itemContent = typeof body.itemContent === "string" ? body.itemContent.trim() : "";
    const pickupAddress = typeof body.pickupAddress === "string" ? body.pickupAddress.trim() : "";
    const deliveryAddress = typeof body.deliveryAddress === "string" ? body.deliveryAddress.trim() : "";
    const total = Number(body.total);
    const idempotencyKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim().slice(0, 128) : "";

    if (idempotencyKey) {
      const [existing] = await pool.query("SELECT * FROM orders WHERE student_id = ? AND idempotency_key = ?", [user.id, idempotencyKey]);
      if (existing.length) {
        sendJson(res, 200, { order: rowToOrder(existing[0]), reused: true });
        return;
      }
    }

    if (!categories.includes(category)) {
      sendJson(res, 400, { message: "请选择正确的跑腿类别" });
      return;
    }
    if (!itemContent || !pickupAddress || !deliveryAddress) {
      sendJson(res, 400, { message: "请填写货品内容、取货地址和送货地址" });
      return;
    }
    if (!contact.name || !contact.phone) {
      sendJson(res, 400, { message: "请填写联系人和手机号" });
      return;
    }
    if (!Number.isFinite(total) || total <= 0 || total > 9999) {
      sendJson(res, 400, { message: "金额需大于 0 且不超过 9999" });
      return;
    }

    const [result] = await pool.query(
      `INSERT INTO orders
        (student_id, student_name, rider_id, rider_name, rider_phone, category, item_content,
         pickup_address, delivery_address, contact_name, contact_phone, total, status, idempotency_key)
       VALUES (?, ?, NULL, '', '', ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
      [
        user.id,
        user.name,
        category,
        itemContent,
        pickupAddress,
        deliveryAddress,
        String(contact.name).trim(),
        String(contact.phone).trim(),
        Math.round(total * 100) / 100,
        idempotencyKey || null
      ]
    );
    const order = await findOrderById(result.insertId);
    sendJson(res, 201, { order: rowToOrder(order) });
    return;
  }

  if (req.method === "GET" && pathname === "/api/orders") {
    const user = await requireUser(req, res);
    if (!user) return;
    if (user.role !== "student" && user.role !== "rider") {
      sendJson(res, 403, { message: "无权查看订单" });
      return;
    }

    const sql = user.role === "student"
      ? "SELECT * FROM orders WHERE student_id = ? ORDER BY id DESC"
      : "SELECT * FROM orders WHERE status = 'pending' OR rider_id = ? ORDER BY id DESC";
    const [rows] = await pool.query(sql, [user.id]);
    sendJson(res, 200, { orders: rows.map(rowToOrder) });
    return;
  }

  const orderDetailMatch = pathname.match(/^\/api\/orders\/(\d+)$/);
  if (req.method === "GET" && orderDetailMatch) {
    const user = await requireUser(req, res);
    if (!user) return;
    const order = await findOrderById(Number(orderDetailMatch[1]));
    if (!order) {
      sendJson(res, 404, { message: "订单不存在" });
      return;
    }
    if (user.role === "student" && Number(order.student_id) !== Number(user.id)) {
      sendJson(res, 403, { message: "只能查看自己的订单" });
      return;
    }
    if (user.role !== "student" && user.role !== "rider") {
      sendJson(res, 403, { message: "无权查看订单详情" });
      return;
    }
    if (user.role === "rider" && order.status !== "pending" && Number(order.rider_id) !== Number(user.id)) {
      sendJson(res, 403, { message: "骑手只能查看待接订单或自己接到的订单" });
      return;
    }
    sendJson(res, 200, { order: rowToOrder(order) });
    return;
  }

  const riderAcceptMatch = pathname.match(/^\/api\/orders\/(\d+)\/rider-accept$/);
  if (req.method === "POST" && riderAcceptMatch) {
    const user = await requireUser(req, res, "rider");
    if (!user) return;
    const orderId = Number(riderAcceptMatch[1]);

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [orders] = await connection.query("SELECT * FROM orders WHERE id = ? FOR UPDATE", [orderId]);
      const order = orders[0];
      if (!order) {
        await connection.rollback();
        sendJson(res, 404, { message: "订单不存在" });
        return;
      }
      if (order.status !== "pending") {
        await connection.rollback();
        sendJson(res, 400, { message: "该订单已被接单" });
        return;
      }
      await connection.query(
        "UPDATE orders SET status = 'riderAccepted', rider_id = ?, rider_name = ?, rider_phone = ? WHERE id = ?",
        [user.id, user.name, user.phone || "", orderId]
      );
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    const order = await findOrderById(orderId);
    sendJson(res, 200, { order: rowToOrder(order) });
    return;
  }

  const actionMatch = pathname.match(/^\/api\/orders\/(\d+)\/(cancel|complete)$/);
  if (req.method === "POST" && actionMatch) {
    const orderId = Number(actionMatch[1]);
    const action = actionMatch[2];
    const user = await requireUser(req, res, "student");
    if (!user) return;

    const order = await findOrderById(orderId);
    if (!order) {
      sendJson(res, 404, { message: "订单不存在" });
      return;
    }
    if (Number(order.student_id) !== Number(user.id)) {
      sendJson(res, 403, { message: action === "cancel" ? "只能取消自己的订单" : "只能确认完成自己的订单" });
      return;
    }
    if (action === "cancel" && order.status !== "pending") {
      sendJson(res, 400, { message: "只有待骑手接单订单可以取消" });
      return;
    }
    if (action === "complete" && order.status !== "riderAccepted") {
      sendJson(res, 400, { message: "只有骑手已接单订单可以确认完成" });
      return;
    }
    const nextStatus = action === "cancel" ? "canceled" : "completed";
    await pool.query("UPDATE orders SET status = ? WHERE id = ?", [nextStatus, orderId]);
    const updated = await findOrderById(orderId);
    sendJson(res, 200, { order: rowToOrder(updated) });
    return;
  }

  sendJson(res, 404, { message: "接口不存在" });
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (!url.pathname.startsWith("/api/")) {
      sendJson(res, 404, { message: "后端只提供 API 服务" });
      return;
    }
    await handleApi(req, res, url.pathname);
  } catch (error) {
    sendJson(res, 500, { message: error.message || "服务器错误" });
  }
});

initDatabase()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Campus errand API is running at http://localhost:${PORT}`);
    });
  })
  .catch(error => {
    console.error("Failed to initialize MySQL database:", error);
    process.exit(1);
  });
