# 校园跑腿平台 — 线上部署指南

本指南将帮助你把项目免费部署到线上，获得固定域名，始终可访问。

**部署架构：**
- 前端 → Netlify（免费静态托管，固定域名如 `campus-errand.netlify.app`）
- 后端 + MySQL → Railway（免费层，支持 Node.js + MySQL，固定域名）
- Netlify 通过 redirect 规则将 `/api/` 请求代理到 Railway 后端

---

## 前置准备

1. 确保项目已推送到 GitHub 仓库
2. 注册以下账号（均免费）：
   - GitHub: https://github.com
   - Railway: https://railway.app （可用 GitHub 登录）
   - Netlify: https://netlify.com （可用 GitHub 登录）

---

## Step 1: 推送项目到 GitHub

如果项目还没有 GitHub 仓库：

```bash
cd campus-errand-platform-source
git init
git add .
git commit -m "初始提交"
git remote add origin https://github.com/你的用户名/campus-errand-platform.git
git push -u origin main
```

---

## Step 2: 在 Railway 部署后端 + MySQL

### 2.1 创建 MySQL 数据库

1. 登录 https://railway.app ，点击 **"New Project"**
2. 选择 **"Deploy MySQL"** 模板
3. MySQL 服务会自动创建并启动
4. 点击 MySQL 服务 → **Variables** 标签页，记录以下信息：
   - `MYSQLHOST`（数据库主机地址）
   - `MYSQLPORT`（数据库端口）
   - `MYSQLUSER`（用户名，通常是 `root`）
   - `MYSQLPASSWORD`（密码）
   - `MYSQLDATABASE`（数据库名称，默认为 `railway`）

### 2.2 创建后端 Node.js 服务

1. 在同一项目中，点击 **"New Service"** → **"GitHub Repo"**
2. 选择你的 `campus-errand-platform` 仓库
3. 点击后端服务 → **Settings** 标签页：
   - **Root Directory**: 设为 `/`（项目根目录，因为 `server.js` 在根目录）
   - **Start Command**: 设为 `node server.js`
4. 点击后端服务 → **Variables** 标签页，添加以下环境变量：

   | 变量名 | 值（来自 MySQL 服务的 Variables） |
   |--------|------|
   | `DB_HOST` | MySQL 的 `MYSQLHOST` 值 |
   | `DB_PORT` | MySQL 的 `MYSQLPORT` 值 |
   | `DB_USER` | MySQL 的 `MYSQLUSER` 值 |
   | `DB_PASSWORD` | MySQL 的 `MYSQLPASSWORD` 值 |
   | `DB_NAME` | MySQL 的 `MYSQLDATABASE` 值 |
   | `PORT` | `3000` |

5. 等待部署完成（约 1-2 分钟）
6. 点击后端服务 → **Settings** → **Networking** → **Generate Domain**
   - 会生成一个固定域名，例如 `campus-errand-backend.up.railway.app`
   - **记下这个域名，后面要用**

### 2.3 验证后端

在浏览器中访问 `https://你的后端域名.up.railway.app/api/health`
应该返回：
```json
{"ok": true, "database": "mysql", "categories": 3, "orders": 1, ...}
```

如果首次访问需要等待约 30 秒（Railway 冷启动），后续访问会很快。

---

## Step 3: 修改 netlify.toml 中的后端域名

将项目中 `netlify.toml` 文件里的占位符替换为你在 Step 2 中获得的 Railway 后端域名：

```toml
# 修改这一行，将占位符替换为你的实际后端域名
[[redirects]]
  from = "/api/*"
  to = "https://campus-errand-backend.up.railway.app/api/:splat"   # ← 替换这里
  status = 200
  force = true
```

修改后提交并推送到 GitHub：
```bash
git add netlify.toml
git commit -m "更新后端代理域名"
git push
```

---

## Step 4: 在 Netlify 部署前端

1. 登录 https://netlify.com ，点击 **"Add new site"** → **"Import an existing project"**
2. 选择 **"Deploy with GitHub"**，授权并选择你的 `campus-errand-platform` 仓库
3. 配置构建参数：
   - **Site name**: 可自定义，如 `campus-errand`（最终域名将是 `campus-errand.netlify.app`）
   - **Branch**: `main`
   - **Build command**: 留空（不需要构建）
   - **Publish directory**: `public`
4. 点击 **"Deploy site"**
5. 等待部署完成（约 30 秒）
6. Netlify 会分配一个固定域名，如 `campus-errand.netlify.app`

### 4.1 验证前端

访问 `https://campus-errand.netlify.app`，应该能看到校园跑腿平台首页。
尝试注册、登录、下单，确认所有功能正常。

---

## Step 5: 处理跨域问题（如果需要）

如果前端直接访问后端 API 时出现 CORS 错误，需要在 Railway 后端的环境变量中添加：

| 变量名 | 值 |
|--------|------|
| `CORS_ORIGIN` | `https://campus-errand.netlify.app` |

但由于 Netlify 通过 redirect 代理 API 请求，浏览器实际上看到的是同域请求，
**通常不会触发 CORS 问题**。只有在直接访问后端域名时才需要注意 CORS。

---

## 最终访问地址

| 服务 | 地址 |
|------|------|
| 前端（用户端） | `https://campus-errand.netlify.app` |
| 后端 API | `https://campus-errand-backend.up.railway.app` |
| 后端健康检查 | `https://campus-errand-backend.up.railway.app/api/health` |

所有地址均为 HTTPS，固定域名，随时可访问。

---

## 注意事项

1. **Railway 免费层限制**：
   - 每月 $5 免费额度（对于这个 MVP 项目绰绰有余）
   - 服务长时间无人访问时会休眠，首次唤醒需要约 30 秒
   - MySQL 数据持久保存，不会因休眠而丢失

2. **Netlify 免费层限制**：
   - 100GB/月带宽（对于课程展示绰绰有余）
   - 无休眠机制，始终在线
   - 自动 HTTPS

3. **如果 Railway 服务休眠了**：
   - 用户访问 Netlify 前端时，Netlify 代理 API 请求到 Railway
   - Railway 收到请求后自动唤醒（约 30 秒）
   - 用户可能需要等一会儿才能看到数据，但不需要手动操作

4. **数据库自动初始化**：
   - 后端 `server.js` 启动时会自动创建 `users` 和 `orders` 表
   - 并插入默认账号和一条演示订单
   - 所以不需要手动建表

---

## 回退方案

如果 Railway 不方便使用，也可以将后端 + MySQL 部署到 Render：

1. 在 Render 创建 PostgreSQL 数据库（免费层，但 **30 天后过期**）
2. 在 Render 创建 Node.js Web Service（免费层）
3. 需要将 `mysql2` 改为 `pg`（PostgreSQL 驱动），需要修改较多代码
4. Render 的免费 Node.js 服务也会在 15 分钟无流量后休眠

**相比之下，Railway 支持 MySQL、不需要改代码，是更推荐的选择。**