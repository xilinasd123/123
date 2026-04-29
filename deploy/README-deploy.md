# 腾讯云部署补充说明

## 服务器与安全组

推荐系统：Ubuntu 22.04。

腾讯云安全组至少放行：

- `22`：SSH 登录
- `80`：HTTP 跳转 HTTPS
- `443`：HTTPS 正式访问

不建议把 `3000` 端口直接开放到公网。  
Node.js 进程应只监听本机 `127.0.0.1:3000`，由 Nginx 统一反向代理。

## 目录约定

示例部署目录：

```text
/www/live-h5-project
```

## 部署步骤

1. 从 GitHub 拉取代码到服务器
2. 进入 `server/` 目录，手动创建 `server/.env`
3. 安装依赖：`npm install`
4. 使用 PM2 启动：`pm2 start ecosystem.config.js --env production`
5. 配置 Nginx，参考 `nginx.conf.example`
6. 检查配置：`sudo nginx -t`
7. 重载服务：`sudo systemctl reload nginx`

## 部署脚本

给脚本执行权限：

```bash
chmod +x deploy/deploy.sh
```

执行部署：

```bash
./deploy/deploy.sh
```

脚本会执行：

1. `cd /www/live-h5-project`
2. `git pull`
3. `cd server`
4. `npm install --production`
5. `pm2 restart live-h5-server`

## SSL 与 WebSocket

- 安装 SSL 证书前，请先确认腾讯云安全组已开放 `443`
- `/socket.io/` 必须支持 WebSocket Upgrade
- 修改 Nginx 配置后务必执行：

```bash
sudo nginx -t
sudo systemctl reload nginx
```

如果需要完全重启，也可以执行：

```bash
sudo systemctl restart nginx
```
