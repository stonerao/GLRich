# 配置和资源

后端读取 `services/editor-backend/.env`。可提交的模板为 [.env.example](../services/editor-backend/.env.example)。实际密钥仅保存在运行环境。不要将它们写到前端变量、页面数据、模型 URL 或浏览器构建文件。

| 配置 | 含义 |
| --- | --- |
| `APP_HOST`、`APP_PORT` | 本地默认监听 127.0.0.1 的 3000 端口。Vite 开发代理读取后端端口 |
| `DB_HOST`、`DB_PORT`、`DB_DATABASE`、`DB_USERNAME`、`DB_PASSWORD` | MySQL 连接信息。Compose 读取同一文件并将数据库端口仅映射到本机 |
| `DB_SYNCHRONIZE` | 保持 false，用迁移管理表结构 |
| `JWT_SECRET`、`JWT_EXPIRATION` | 使用独立随机签名密钥，有效期以秒为单位。更换密钥将使已有会话失效 |
| `SEED_AUTO_RUN`、`DEFAULT_ADMIN_USERNAME`、`DEFAULT_ADMIN_PASSWORD` | 首次初始化角色和管理员。已存在的账号不会因修改初始密码而重置 |
| `LOCAL_DEV_AUTH_ENABLED` | 默认 false，正式部署必须关闭 |

## 可选功能

- **AI**。基础编辑可在所有模型密钥留空时使用。要启用模型，在模型管理中选择对应协议和端点，填写自有模型名并启用。后端可用 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY` 或条目指定的环境变量。接入前确认允许将相关提示词和项目上下文发送到该服务。运行时配置也应按秘密文件保护。
- **模型与贴图**。通过编辑器上传自有 GLB 等资源。Draco 和 Basis 解码器由构建脚本从 Three.js 依赖复制。导入 IFC 时可能从 jsDelivr 加载 web-ifc，隔离网络需提供可达的解码器地址。
- **地图**。按需配置后端 `MAP_API_KEY`。本地边界数据放在 `apps/web/react/public/geojson_datav/`，按行政区代码命名 JSON 文件。全国、世界分别使用 `100000.json` 和 `world.json`。请自行核实授权和使用地区适用的地图规定。
- **图标与视频**。在线图标按需访问 Iconify。使用 Jessibuca 时自行提供有授权的 `apps/web/react/public/jessibuca/jessibuca.js` 及配套解码文件。
- **云存储**。本地部署无需云存储密钥。启用对象存储时按服务端配置提供桶、区域及最小权限凭据，禁止将长期密钥下发给浏览器。

自行放入 public 的文件可随构建公开访问。请勿放置私有数据。生产环境需按第三方许可保存相关声明。
