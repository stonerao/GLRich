# 代码结构

| 路径 | 责任 |
| --- | --- |
| `apps/web/react` | 浏览器入口、项目管理、二维画布、预览与独立运行时 |
| `packages/screen-core` | 页面文档、布局、组件目录和编辑操作 |
| `packages/editor-w3d-react` | 三维编辑器、场景状态和属性面板 |
| `packages/engine`、`core`、`components`、`model` | 渲染、组件元数据、文件加载与三维行为 |
| `packages/contracts`、`variables`、`industrial` | 前后端共同使用的契约、变量和工业场景逻辑 |
| `packages/agent`、`agent-react` | 可选 AI 助手的客户端接口及交互 |
| `packages/sdk`、`ui`、`utils` | SDK 入口、通用界面与工具 |
| `services/editor-backend` | 登录、鉴权、项目和页面持久化、上传、运行包导出 |
| `tooling`、`patches` | 工作区构建、目录生成、打包和依赖补丁 |

## 从编辑到预览

浏览器通过同源路径访问后端。编辑器加载项目与页面文档，在内存中应用编辑操作，保存时携带当前项目版本。若服务端返回 409，先重新读取最新数据，避免覆盖他人的修改。预览与运行包复用 React 渲染器。

组件元数据来自 `packages/screen-core/src/catalog` 与三维组件描述。构建脚本从这些源文件生成后端目录，并核对渲染器和属性面板路径。生成文件无需入库。

## 数据边界

MySQL 保存账号和项目记录。上传文件、运行包、模型配置分别由服务端数据目录管理。迁移实例时一起备份数据库和文件。运行包可以包含用户自行填写的文本、接口和媒体，交付前请重新审查。
