# 开发指南

先按[快速启动](quick-start.md)安装依赖、生成本地配置并初始化数据库。根目录的命令使用 pnpm 工作区，勿单独为子包生成其他锁文件。

| 命令 | 用途 |
| --- | --- |
| `pnpm dev`、`pnpm dev:server` | 分别启动前端和后端开发服务 |
| `pnpm build:server` | 生成组件目录和三维元数据，再编译后端 |
| `pnpm build` | 构建工作区依赖，检查前端类型并生成 Web 文件 |
| `pnpm build:sdk` | 单独构建三维 SDK |
| `pnpm generate:component-config` | 从源目录重新生成组件配置 |
| `pnpm check:component-catalog` | 比对组件配置、渲染器与属性面板 |
| `pnpm build:runtime`、`pnpm runtime:pack` | 依次构建和打包独立运行时 |

修改二维组件时，核对组件目录中的键、默认配置、渲染器和属性编辑器。修改三维组件时，检查组件描述和编辑器的注册策略。先运行受影响包的检查，再用空白项目验证保存、重新加载和预览。

后端可以运行 `pnpm --filter @w3d/editor-backend-service exec jest --runInBand ai-model-env-key.spec.ts` 检查密钥映射和脱敏。集成验证使用专用数据库与临时运行目录。不要将开发项目或生产数据当作测试夹具。
