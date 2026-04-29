# 微信直播 H5 项目

这是一个可上传到 GitHub、并部署到腾讯云服务器的微信直播 H5 项目。

项目包含两套独立入口：

- 普通直播间地址：`/`
- 管理员后台地址：`/admin/`

普通用户通过微信授权登录后，可以观看 OBS 推流到云直播服务后的 HLS `m3u8` 直播，并发送真实评论。管理员通过独立后台登录后，可以发送一键评论、发送自定义评论、删除评论、查看在线人数、设置直播状态。

GitHub 只用于存放代码，不是数据库。  
`server/.env` 不能提交到 GitHub，服务器部署时需要手动创建 `server/.env`。

## 项目介绍

项目技术栈：

- 前端：HTML + CSS + JavaScript
- 后端：Node.js + Express
- 实时评论：Socket.IO
- 播放协议：HLS / `m3u8`
- 进程管理：PM2
- 反向代理：Nginx

## 目录结构

```text
live-h5/
├── frontend/
│   ├── index.html
│   ├── style.css
│   ├── app.js
│   └── admin/
│       ├── index.html
│       ├── admin.css
│       └── admin.js
├── server/
│   ├── server.js
│   ├── package.json
│   ├── .env.example
│   └── ecosystem.config.js
├── deploy/
│   ├── nginx.conf.example
│   ├── deploy.sh
│   └── README-deploy.md
├── README.md
└── .gitignore
```

## 普通直播间 `/`

- 不显示任何管理员入口
- 不读取 `adminSecret` 或 `?adminSecret=xxx`
- 用户必须登录后才能观看直播和发送评论
- 页面会显示直播状态、在线人数、评论区、评论输入框
- 评论只显示头像、昵称、内容、时间，不显示 `source`
- 页面底部只保留评论输入框和发送按钮
- 不包含点赞按钮、点赞数量、点赞动画、分享按钮、分享提示和微信分享代码

## 独立管理员后台 `/admin/`

- 独立登录页与独立控制台 UI
- 通过账号密码登录
- 登录后可查看在线人数和直播状态
- 可发送预设评论：
  - 学到了
  - 111
  - 222
- 可随机发送一条
- 可连续自动发送
- 可发送自定义评论
- 可删除评论
- 可设置直播状态：
  - `offline`
  - `live`
  - `ended`

管理员一键评论使用的是“虚拟互动账号池”，仅用于营造直播间互动氛围，不应声称这些评论来自真实微信用户。

## 本地启动方式

### 1. 安装依赖

```bash
cd server
npm install
```

### 2. 创建本地环境变量

不要提交真实 `.env` 到 GitHub。  
先复制示例文件：

```bash
cp .env.example .env
```

Windows 可手动复制 `server\\.env.example` 为 `server\\.env`。

### 3. 启动项目

```bash
npm run dev
```

启动后访问：

- 普通直播间：[http://localhost:3000/](http://localhost:3000/)
- 管理员后台：[http://localhost:3000/admin/](http://localhost:3000/admin/)

本地测试不要双击 `index.html`。  
不要通过 `file://` 打开页面，应该运行 Node 服务后访问 `http://localhost:3000`。

## 本地开发模拟登录说明

为了方便本地调试，项目提供了开发模式模拟登录功能：

- 仅在 `NODE_ENV=development` 时启用
- 接口：`POST /api/dev/mock-login`
- 模拟用户：
  - `openid: dev_user_001`
  - `nickname: 本地测试用户`
  - `avatar: 本地生成 SVG 头像`

普通用户页面在开发环境且未登录时，会显示“本地测试登录”按钮。  
生产环境会自动隐藏，且访问该接口会返回 `403`。

该功能只用于本地测试，正式上线不能使用。

## `.env` 配置说明

[server/.env.example](D:\123\server\.env.example) 只包含示例值，不能放真实密钥。

示例：

```env
PORT=3000
NODE_ENV=development
SESSION_SECRET=replace_with_random_session_secret
FRONTEND_URL=https://your-domain.com
WECHAT_APP_ID=your_wechat_app_id
WECHAT_APP_SECRET=your_wechat_app_secret
WECHAT_REDIRECT_URI=https://your-domain.com/api/auth/wechat/callback
LIVE_STREAM_URL=https://your-live-domain.com/live/stream.m3u8
LIVE_STREAM_SIGN_SECRET=replace_with_live_sign_secret
MINI_PROGRAM_USERNAME=gh_xxxxxxxxxxxx
MINI_PROGRAM_PATH=pages/course/detail?id=123
COURSE_CARD_TAG=升格课程
COURSE_CARD_TITLE=你的升格课程标题
COURSE_CARD_SUBTITLE=这里填写一句吸引用户点击的小标题
COURSE_CARD_DESCRIPTION=这里填写课程介绍文案，说明适合谁、能学到什么、为什么值得现在去看。
COURSE_CARD_HIGHLIGHTS=核心模块拆解|适合新手入门|直播回放与案例演示
COURSE_CARD_PRICE_LABEL=限时福利：原价 999 元，直播间用户可先进入小程序查看最新活动
COURSE_CARD_BUTTON_TEXT=打开小程序查看课程
ADMIN_USERNAME=admin
ADMIN_PASSWORD=replace_with_strong_password
```

说明：

- `PORT` 使用 `process.env.PORT || 3000`
- `SESSION_SECRET` 必须从 `.env` 读取
- `WECHAT_APP_SECRET` 只能存在于后端 `.env`
- `ADMIN_PASSWORD` 只能存在于后端 `.env`
- `MINI_PROGRAM_USERNAME` 必须填写小程序原始 ID，也就是 `gh_` 开头
- `MINI_PROGRAM_PATH` 不能以 `/` 开头，例如：`pages/course/detail?id=123`
- `COURSE_CARD_HIGHLIGHTS` 使用 `|` 分隔多个卖点
- 不要把真实 `m3u8` 私密播放地址、防盗链密钥、数据库密码提交到 GitHub

## GitHub 上传步骤

### 1. 初始化仓库

```bash
git init
git add .
git commit -m "feat: init live h5 project"
```

### 2. 创建 GitHub 仓库并推送

```bash
git branch -M main
git remote add origin https://github.com/你的用户名/你的仓库名.git
git push -u origin main
```

### 3. GitHub 注意事项

- GitHub 只保存代码，不保存数据库数据
- 评论和直播状态如果仍使用内存数组，推送代码不会保存这些运行数据
- `.env` 不要提交到 GitHub
- 服务器部署时需要手动创建 `server/.env`

## 腾讯云服务器初始化

推荐系统：Ubuntu 22.04。

### 1. 安装 Node.js

```bash
sudo apt update
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
```

### 2. 安装 PM2

```bash
sudo npm install -g pm2
```

### 3. 安装 Nginx

```bash
sudo apt install -y nginx
```

### 4. 安装 Git

```bash
sudo apt install -y git
```

## 腾讯云安全组

请在腾讯云安全组中至少开放：

- `22`
- `80`
- `443`

不建议开放 `3000` 端口到公网。  
Node.js 服务只需要监听本机 `127.0.0.1:3000`，由 Nginx 统一反向代理。

## 配置域名解析

把你的域名 A 记录解析到腾讯云服务器公网 IP。  
确保：

- `FRONTEND_URL`
- 微信授权回调域名
- Nginx `server_name`

三者保持一致。

## 配置 SSL / HTTPS

生产环境必须使用 HTTPS，否则微信授权、Cookie 和部分浏览器功能可能异常。

Nginx 示例证书路径使用占位符：

- `/etc/nginx/ssl/your-domain.com/your-domain.com_bundle.crt`
- `/etc/nginx/ssl/your-domain.com/your-domain.com.key`

安装 SSL 证书前，请先确认腾讯云安全组已开放 `443` 端口。

## Nginx 反向代理说明

项目使用 Nginx 反向代理到 Node.js：

- `/` 代理到 `http://127.0.0.1:3000`
- `/api/` 代理到 `http://127.0.0.1:3000`
- `/socket.io/` 代理到 `http://127.0.0.1:3000`
- `/admin/` 代理到 `http://127.0.0.1:3000/admin/`

参考配置见：[deploy/nginx.conf.example](D:\123\deploy\nginx.conf.example)

修改 Nginx 配置后务必执行：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

如果需要也可以：

```bash
sudo systemctl restart nginx
```

## Socket.IO WebSocket 反代说明

`/socket.io/` 必须支持 WebSocket Upgrade，Nginx 里至少要配置：

- `proxy_http_version 1.1`
- `proxy_set_header Upgrade $http_upgrade`
- `proxy_set_header Connection "upgrade"`
- `proxy_read_timeout`
- `proxy_send_timeout`

否则实时评论和在线人数同步可能异常。

## PM2 启动和日志查看

进入服务端目录：

```bash
cd /www/live-h5-project/server
```

启动生产环境：

```bash
pm2 start ecosystem.config.js --env production
pm2 save
pm2 startup
```

常用命令：

```bash
pm2 status
pm2 logs live-h5-server
pm2 restart live-h5-server
```

PM2 会把日志写入：

- `../logs/out.log`
- `../logs/error.log`

## 微信公众号网页授权域名配置

项目使用微信官方网页授权：

- 登录入口：`GET /api/auth/wechat`
- 回调入口：`GET /api/auth/wechat/callback`
- scope：`snsapi_userinfo`

后端会用 `code` 获取：

- `access_token`
- `openid`
- `nickname`
- `headimgurl`

然后把用户信息写入 `session`。

微信公众号后台“网页授权域名”只填写域名本身，不填写 `https://` 和路径。  
例如填写：

```text
your-domain.com
```

不要填写：

```text
https://your-domain.com/api/auth/wechat/callback
```

本地测试微信授权通常需要：

- HTTPS 测试域名
- 内网穿透
- 并且已在公众号后台配置网页授权域名

## 小程序原始 ID 和页面路径获取方法

如果你要在 H5 页面中通过 `wx-open-launch-weapp` 跳转到微信小程序，请先区分“小程序原始 ID”和“小程序 AppID”，这两个值不是同一个东西。

### 1. 小程序原始 ID 查看路径

查看路径：

```text
微信公众平台 → 小程序后台 → 设置与开发 → 基本设置 → 账号信息 → 原始 ID
```

原始 ID 通常是：

```text
gh_xxxxxxxxxxxx
```

特别说明：

- H5 跳小程序时，`wx-open-launch-weapp` 的 `username` 应填写小程序原始 ID
- 这里填写的不是小程序 AppID
- `MINI_PROGRAM_USERNAME` 应填写 `gh_` 开头的原始 ID

### 2. 小程序 AppID 查看路径

查看路径：

```text
微信公众平台 → 小程序后台 → 设置与开发 → 开发管理 → 开发设置 → AppID
```

AppID 通常是：

```text
wxxxxxxxxxxxxxxxxx
```

说明：

- AppID 一般用于小程序开发配置、接口配置或服务端对接
- H5 跳转小程序时，不要把 AppID 误填到 `MINI_PROGRAM_USERNAME`

### 3. 页面路径获取方式

小程序页面 path 可以通过以下方式获取：

- 如果是自己开发的小程序，可在 `app.json` 的 `pages` 字段中查看页面路径
- 如果需要跳到具体商品页、课程页等详情页，通常要携带参数，例如：`pages/product/detail?id=123`
- 如果小程序已经上线，可以通过微信内“复制页面路径”功能获取目标页面路径
- 也可以直接向小程序开发者索要目标页面 `path`

特别注意：

- `MINI_PROGRAM_PATH` 不要以 `/` 开头
- 正确示例：`pages/product/detail?id=123`
- 错误示例：`/pages/product/detail?id=123`

### 4. 测试提醒

- 电脑浏览器无法完整测试 H5 跳小程序
- 需要使用微信内置浏览器进行测试
- 测试域名必须是 HTTPS 域名，否则微信环境下很多能力无法正常工作

## 用户登录与退出

- 前端未登录时会显示“微信授权登录”
- 开发环境下还会显示“本地测试登录”
- 用户信息通过 `GET /api/auth/me` 获取
- 用户退出登录接口：`POST /api/auth/logout`

## OBS 推流到云直播服务说明

OBS 不能直接推给 H5 页面。  
正确流程是：

1. 用 OBS 推流到腾讯云直播或其他云直播服务
2. 云直播服务生成 `m3u8 / HLS` 播放地址
3. 把这个地址填入 `server/.env` 的 `LIVE_STREAM_URL`
4. 前端通过 `GET /api/live/play-url` 获取播放地址

如果启用播放防盗链，固定 `m3u8` 地址可能过期。  
正式上线建议由后端动态生成短期有效播放地址。

## m3u8 播放地址配置说明

后端接口：

- `GET /api/live/play-url`

特点：

- 前端不写死直播地址
- 只有登录用户才可获取
- 未登录返回 `401`
- 从 `.env` 中读取 `LIVE_STREAM_URL`

返回格式：

```json
{
  "success": true,
  "url": "https://your-live-domain.com/live/stream.m3u8",
  "expiresAt": 1234567890
}
```

播放器逻辑：

- iOS / Safari / 部分微信环境优先走原生 HLS
- 其他浏览器使用 `hls.js`
- 加载失败时显示错误提示和重试按钮

## 普通用户评论系统

- 用户必须登录后才能发送评论
- 历史评论接口：`GET /api/comments`
- 发送评论接口：`POST /api/comments`
- `GET /api/comments` 返回最近 100 条
- 单个用户 1 秒最多发送 1 条
- 评论对象包含：
  - `id`
  - `openid`
  - `nickname`
  - `avatar`
  - `content`
  - `createdAt`
  - `source`
- 发送成功后通过 Socket.IO 广播 `comment:new`
- 所有在线普通用户会实时收到新评论

前端渲染评论时使用 DOM + `textContent`，不使用 `innerHTML`，避免 XSS。

## 管理员后台登录说明

管理员后台地址：

```text
/admin/
```

管理员登录接口：

- `POST /api/admin/login`
- `GET /api/admin/me`
- `POST /api/admin/logout`

管理员账号密码从 `.env` 读取：

- `ADMIN_USERNAME`
- `ADMIN_PASSWORD`

登录成功后，后端会设置：

```js
req.session.isAdmin = true;
req.session.adminUsername = username;
```

所有管理员接口都通过 `requireAdmin` 中间件校验。

## 管理员一键评论说明

管理员后台支持：

- 发送“学到了”
- 发送“111”
- 发送“222”
- 随机发送一条
- 自定义发送
- 连续自动发送

管理员评论必须走后端：

- `POST /api/admin/comments`

后端会：

1. 校验管理员 session
2. 校验预设评论是否只来自允许列表
3. 校验自定义评论不超过 100 字
4. 从虚拟互动账号池随机选一个账号
5. 生成 `source: admin_virtual` 的评论
6. 通过 Socket.IO 广播 `comment:new`

虚拟账号头像由本地 SVG / 渐变 / emoji 生成，不使用外部真人头像链接。  
普通用户页面不会显示 `source` 字段，也不会显示“管理员评论”字样。

## 评论删除说明

管理员后台可以查看最近 200 条评论：

- `GET /api/admin/comments`

可删除指定评论：

- `DELETE /api/admin/comments/:id`

删除成功后后端会广播：

- `comment:delete`

普通用户页面会监听 `comment:delete` 并移除对应评论。  
普通用户页面不会显示删除按钮。

如果后续接入数据库，建议使用软删除，不建议直接物理删除。

## 直播状态设置说明

支持状态：

- `offline`
- `live`
- `ended`

接口：

- 普通用户和管理员获取状态：`GET /api/live/status`
- 管理员设置状态：`POST /api/admin/live/status`

设置成功后会通过 Socket.IO 广播：

- `live:status`

普通用户页面收到后会实时更新直播状态展示。

## 在线人数说明

- 所有普通观看端连接后加入 `live-room-main`
- 后端维护普通观看端在线连接数量
- 在线人数变化时广播 `online:update`
- 普通直播页显示在线人数
- 管理员后台也显示在线人数
- 管理员后台连接不会计入普通观看在线人数

## HTTPS、Session 与 Cookie

服务端已配置：

- `app.set("trust proxy", 1)`
- `httpOnly: true`
- `sameSite: "lax"`
- `secure: true` 仅在生产环境启用

说明：

- 生产环境 `NODE_ENV=production` 时，Session Cookie 会走 `secure: true`
- 本地开发 `http://localhost:3000` 下仍可正常使用 Session

## 防录屏 / 防盗录说明

H5 网页无法真正禁止系统录屏。  
当前项目做的是“降低盗录风险”，不是“完全禁止录屏”。

已实现：

- 登录鉴权后才可观看
- 播放地址由后端下发
- 动态水印显示：
  - 用户昵称
  - 用户 ID
  - 当前时间
- 水印半透明并缓慢移动
- 禁止右键菜单
- 禁止常见快捷键：
  - `F12`
  - `Ctrl+Shift+I`
  - `Ctrl+S`
- 页面失去焦点时提示：
  - `请勿录屏或传播直播内容`

正式上线建议结合：

- 动态水印
- 登录鉴权
- 短期播放地址
- 防盗链
- 用户追责

## 数据库升级建议

当前版本评论和直播状态使用内存数组 / 内存变量保存，只适合测试。

风险：

- 服务器重启后评论会丢失
- 服务器重启后直播状态会丢失

正式上线建议替换为：

- MySQL
- Redis
- MongoDB

代码中已经预留了数据库替换注释位置。

如果未来接入 MySQL，建议至少包含：

- `users` 表：保存 `openid`、`nickname`、`avatar`
- `comments` 表：保存 `source`、软删除字段
- `live_status` 表：保存当前直播状态

数据库连接信息必须从 `.env` 读取，不能写死密码。

## 部署脚本说明

部署脚本：`deploy/deploy.sh`

赋予权限：

```bash
chmod +x deploy/deploy.sh
```

执行：

```bash
./deploy/deploy.sh
```

脚本流程：

1. `cd /www/live-h5-project`
2. `git pull`
3. `cd server`
4. `npm install --production`
5. `pm2 restart live-h5-server`

脚本中没有写死服务器密码，也没有写死 GitHub Token。

## 常见问题排查

### 1. 页面 502

- 检查 `pm2 status`
- 检查 `pm2 logs live-h5-server`
- 检查 Nginx 反代目标是否是 `127.0.0.1:3000`

### 2. HTTPS 证书错误

- 检查证书路径是否正确
- 检查安全组是否放行 `443`
- 检查域名是否已解析到当前服务器

### 3. 微信授权失败

- 检查 `WECHAT_APP_ID` / `WECHAT_APP_SECRET`
- 检查 `WECHAT_REDIRECT_URI`
- 检查微信公众号后台网页授权域名是否只填写了域名
- 检查是否使用了 HTTPS 域名

### 4. m3u8 播放失败

- 检查 `LIVE_STREAM_URL`
- 检查直播状态是否已切换为 `live`
- 检查 OBS 是否已推流到云直播服务
- 检查播放地址是否过期或防盗链失效

### 5. Socket.IO 连接失败

- 检查 Nginx 是否正确代理 `/socket.io/`
- 检查 WebSocket Upgrade 头是否完整
- 检查浏览器控制台是否有连接错误

### 6. 评论不同步

- 检查服务端是否广播 `comment:new` / `comment:delete`
- 检查前端是否成功连接 Socket.IO
- 检查是否误用了不同域名或不同端口

### 7. 管理员后台打不开

- 检查 `/admin/` 是否被 Nginx 正确代理
- 检查 Node.js 服务是否正常运行
- 检查刷新 `/admin/` 时是否仍回到管理员页面

### 8. GitHub 拉取失败

- 检查服务器是否安装 `git`
- 检查仓库地址、SSH Key 或访问令牌配置
- 检查服务器是否能访问 GitHub
