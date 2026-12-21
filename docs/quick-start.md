# 从空目录启动

建议使用 Node.js 24、pnpm 11.21.0、MySQL 8.4 和支持 WebGL 2 的桌面 Chrome。首次构建请预留充足内存，前端构建脚本将 Node 堆上限设为 8 GiB。

## 1. 下载源码并生成本地配置

```sh
git clone https://github.com/stonerao/GLRich.git
cd GLRich
pnpm install --frozen-lockfile
pnpm init:env
```

初始化命令按 [环境样例](../services/editor-backend/.env.example) 生成 `services/editor-backend/.env`，为数据库、JWT 和管理员分别创建随机值。已有文件时命令会拒绝覆盖。再次启动无需重新生成。

## 2. 初始化数据库

选择一种方式。

- 使用 Docker 时，确认 `DB_PORT` 未被占用。如本机已有 MySQL，可改为 13306，保留 `DB_HOST=127.0.0.1`，然后执行下面的 Compose 命令。
- 使用自己的 MySQL 8 时，创建独立的 utf8mb4 空库和仅能管理该库的用户。按照[配置指南](configuration.md)填写连接参数，跳过 Compose 命令。

```sh
docker compose --env-file services/editor-backend/.env up -d --wait mysql
```

Docker 仅在首次创建数据卷时初始化数据库账号。后续改动 `DB_PASSWORD` 不会自动修改库内口令。请保留本地配置与卷，勿将迁移指向无关数据库。

## 3. 启动服务

在第一个终端构建后端、运行迁移并启动服务。

```sh
pnpm build:server
pnpm --filter @w3d/editor-backend-service migration:run
pnpm dev:server
```

待后端启动完成，在第二个终端运行 `pnpm dev`。访问 [编辑器](http://127.0.0.1:5180/react/)，输入 `.env` 中的管理员用户名与初始密码。不要把登录信息贴到 issue 或截图中。

## 4. 验证基本操作

新建空白项目，在页面里放入文本组件，修改文本和位置。保存后返回项目列表，再次打开并预览，核对文本与位置。需要三维场景时，先用自己有权使用的小型 GLB 文件验证导入。导出可独立运行的页面前请完成[运行包构建](deployment.md)。

## 常见问题

- 页面无法打开时先检查地址是否带有 `/react/`。5180 被占用可在 `apps/web/react` 运行 `pnpm exec vite --port 5181`，此前应已完成前端构建。
- 接口连接失败时，确认后端启动日志与 `APP_PORT` 相符。修改配置后重启前后端。
- 表不存在时先确认目标数据库，再运行迁移。不要在已有数据的库上开启自动同步。
- 停止服务可在终端按 Ctrl+C。Docker 用户可执行 `docker compose --env-file services/editor-backend/.env stop mysql`，数据卷会保留。
