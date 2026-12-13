# 教学数据看板 — Vercel 搭建与部署流程

本项目已完整适配 **Vercel**（Vite 前端静态构建 + `api/**/*.ts` Serverless 云函数代理），无需额外配置服务器或必填环境变量，即可在 2 分钟内上线使用。

## 部署前确认（项目已自动预置）

- **`vercel.json`**：已配置 `framework: "vite"`、`buildCommand: "npm run build"`、`outputDirectory: "dist"`，并将 `api/**/*.ts` 设置为 30 秒超时云函数，同时配置 SPA 路由重写。
- **Serverless API**：
  - `GET /api/health` — 健康检查接口，用于验证线上云函数是否正常响应。
  - `POST /api/htoj/training-status` — 核桃 OJ 题单实时拉取代理接口（供「OJ 训练追踪」和「比赛考级追踪」调用）。
- **环境变量**：当前版本所有教学数据与跟进备注均本地持久化于浏览器，**无必填环境变量**，直接部署即可运行。

---

## 方式一：GitHub + Vercel 控制台零代码部署（推荐）

### 第 1 步：将项目推送到 GitHub 仓库

在 GitHub 新建一个仓库（建议设为 Private 私有仓库），然后在项目根目录运行：

```bash
git init
git add .
git commit -m "init: teaching analytics dashboard"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

### 第 2 步：导入项目到 Vercel

1. 打开 [https://vercel.com](https://vercel.com) 并使用 GitHub 账号登录。
2. 点击右上角 **Add New… → Project**。
3. 在仓库列表中找到刚推送的仓库，点击 **Import**。

### 第 3 步：核对构建配置

Vercel 会自动读取 `vercel.json`，确认以下参数一致即可：

| 配置项 | 推荐值 |
| --- | --- |
| Framework Preset | `Vite` |
| Build Command | `npm run build` |
| Output Directory | `dist` |
| Install Command | `npm install`（默认） |

### 第 4 步：点击 Deploy 上线

点击 **Deploy** 后等待约 30–60 秒完成构建，即可获得 HTTPS 访问地址。后续每次向 `main` 分支 `git push` 都会自动重新部署。

### 第 5 步：验证接口与迁移数据

1. 访问 `https://<你的域名>/api/health`，若返回 `{"ok": true, ...}` 表示云函数代理已生效。
2. 由于浏览器本地存储按域名隔离，迁移到新域名时请先在旧页面点击 **数据管理与备份 → 导出完整 JSON 备份**，再在新域名上传该 JSON 即可无损恢复全部完课数据、OJ 题单及比赛考级跟进台账。

---

## 方式二：Vercel CLI 命令行一键部署

若不想创建 GitHub 仓库，可在本地安装 Node.js 18+ 后于项目根目录执行：

```bash
npm i -g vercel
vercel login
vercel --prod
```

首次部署按回车确认默认选项即可，构建完成后终端将输出正式访问链接。

---

## 自定义域名建议

Vercel 默认的 `.vercel.app` 域名在部分国内网络环境下可能不稳定。建议在 Vercel 项目 **Settings → Domains** 绑定自己的自定义二级域名（例如 `teach.yourdomain.com`），按页面指引添加 CNAME 解析记录即可。

## 使用浏览器登录同步核桃 OJ

1. 在 Chrome 或 Edge 打开扩展管理页（`chrome://extensions` 或 `edge://extensions`），打开开发者模式，选择「加载已解压的扩展程序」，选择仓库中的 `htoj-browser-extension` 文件夹。
2. 在同一浏览器登录核桃 OJ，并保留题单成绩页标签（地址带 `tid`）。
3. 回到教学看板。在 OJ 实时同步，或在比赛考级的「上传 / 管理等级题单」中打开核桃 OJ 同步。比赛考级先选归属项目。点击「使用当前浏览器登录」，再打开工具栏扩展，选择题单并点击「拉取并同步」。

扩展使用题单页自身的登录客户端，每页读取 100 条成绩，并按核桃 OJ 的成绩行编号核对总条数。核对通过后才更新教学看板。扩展传给看板的是成绩和题目数据。已安装旧扩展时，请更新仓库文件后，在扩展管理页点击该扩展的「重新加载」。也可以在核桃 OJ 导出成绩 Excel 后导入看板。

## 比赛考级模板

进入「比赛考级追踪」，点击「下载 Excel 模板」。学生 ID 和比赛或考级名称必填，同一学生参加多个项目时，每个项目填一行。上传填好的文件并确认导入后，学员详情可切换查看各项目进度，也可手动添加要追踪的项目。备考状态、考期和提醒继续按该学生的主备考项目显示。

## 比赛项目与数据源

在「比赛考级追踪」选择项目，点击「绑定 OJ 题单」。可以保存多条题单链接，上传每行一个链接或 TID 的 TXT、CSV，也可以直接导入 OJ 训练中的已有成绩。链接按项目保存在当前浏览器，导入已有成绩后需单独刷新比赛数据。

浏览器扩展逐份同步。在 OJ 代理配置中保存有效的 Authorization 后，可按当前选中的项目或数据源批量拉取。全部项目模式会拉取所有项目中已绑定的在线题单。同一项目下相同 TID 再次拉取会更新原成绩，失败的题单保留上次结果。

Excel 中的「比赛/考级名称」列可将同一名学生的多行成绩分配到不同项目。没有项目列时请在导入前核对项目。按学生 ID 与完课表匹配，未匹配的账号进入表外审计。合并时各份题单独立计题，同一题出现在两份题单会分别计入。学员不在某份题单内时，该份不计入其总题数。概览按主备考项目展示，选择项目后统计、卡点和考级导出按所选范围计算。考期、跟进和手动备考状态仍按学生维护。
