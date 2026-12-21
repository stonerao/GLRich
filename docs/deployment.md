# 自行部署

以下部署方式将前端静态文件和 API 放在同一域名。仓库中的 Compose 文件只启动本机开发数据库。

## 构建

按[快速启动](quick-start.md)安装锁定依赖。配置生产专用数据库和独立凭据，将 `NODE_ENV` 设置为 `production`，关闭本地认证和表结构自动同步。配置文件应仅对服务账号可读。首次部署在受控环境下创建管理员，完成后关闭自动初始化。

```sh
pnpm build:server
pnpm build
pnpm build:runtime
pnpm runtime:pack
pnpm --filter @w3d/editor-backend-service migration:run
pnpm --filter @w3d/editor-backend-service start:prod
```

若不需要导出独立运行包，可跳过运行时的两个命令。启用导出时将生成的 `services/editor-backend/runtime/glrich-react-runtime.zip` 与配套元数据部署到后端，随编辑器版本更新。服务端运行需要工作区依赖、各包编译产物、组件配置及服务端文件目录。

## 接入反向代理

将 `apps/web/react/dist/` 的内容部署在站点的 `/react/` 下，客户端路由回退到 `/react/index.html`。使用 HTTPS 并保留请求路径。参照 [Vite 的代理配置](../apps/web/react/vite.config.ts)，把 `/api` 和 `/w3d-api` 转发到后端，按需转发模型、素材和上传路径。为实时接口启用 WebSocket 升级。限制上传大小，禁止访问配置、日志、备份与运行时管理文件。不要对外暴露开发服务器或 MySQL 端口。

## 升级与恢复

先备份 MySQL、上传目录、服务端运行配置及正在使用的版本。用副本验证迁移和登录，再安排停写和升级。失败时恢复相匹配的数据库、文件与程序版本。恢复后验证项目、页面版本、模型加载、保存与导出。
