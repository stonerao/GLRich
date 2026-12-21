# GLRich

GLRich 是一款在桌面浏览器中使用的二维大屏与三维场景编辑器。可以从空白画布开始排版图表和指标，导入自己的三维模型，再把场景和图表放在同一页面中，保存、预览或导出运行包。

本仓库包含 React 编辑器、Three.js 渲染组件、NestJS 服务和 MySQL 迁移。基础编辑无需模型服务密钥。业务模板、公共素材库、地图边界、客户工程和预置三维场景不随源码分发。桌面程序及独立 CLI 不在本次发行范围内。

## 编辑器截图

**二维大屏编辑器** · 从左侧组件库选择图表，在画布上组合用电趋势、用电结构和设备负载等指标。

![GLRich 二维大屏编辑器中的园区能源看板、图表组件库和画布设置](docs/images/screen-editor.jpg)

**三维场景编辑器** · 在「义乌高铁站」项目中俯瞰站房、站台和轨道，查看列车在场景中的运行效果。

![GLRich 三维场景编辑器中的义乌高铁站全景，前景可见两列列车和站台雨棚](docs/images/scene-editor.jpg)

二维看板使用模拟数据，三维截图来自已有项目。仓库不包含图中的工程文件和三维模型。

## 本地启动

准备 Node.js 24、pnpm 11.21.0 和带 Compose 的 Docker。以下命令在仓库根目录执行，默认使用本机 3306、3000、5180 端口。已有 MySQL 或端口被占用时，先阅读[快速启动](docs/quick-start.md)。

```sh
pnpm install --frozen-lockfile
pnpm init:env
docker compose --env-file services/editor-backend/.env up -d --wait mysql
pnpm build:server
pnpm --filter @w3d/editor-backend-service migration:run
pnpm dev:server
```

另开终端运行 `pnpm dev`，打开 [本地编辑器](http://127.0.0.1:5180/react/)。首次使用 `admin` 和本地生成的 `DEFAULT_ADMIN_PASSWORD` 登录。首次编译会构建依赖包，请等终端显示启动地址。

## 文档

| 目标 | 入口 |
| --- | --- |
| 创建第一个项目、排查启动问题 | [快速启动](docs/quick-start.md) |
| 配置数据库、导入素材、接入可选服务 | [配置和资源](docs/configuration.md) |
| 定位编辑器、运行时及后端代码 | [架构](docs/architecture.md) |
| 修改组件和核对构建 | [开发指南](docs/development.md) |
| 自行部署和备份 | [部署指南](docs/deployment.md) |
| 提交改动或报告安全问题 | [贡献指南](CONTRIBUTING.md) · [安全说明](SECURITY.md) |

项目原创代码采用 [MIT 许可证](LICENSE)。第三方代码和素材适用各自的[许可与署名要求](THIRD_PARTY_NOTICES.md)。
