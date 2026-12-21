/**
 * 模型的**协议格式**（不是厂商）。
 *
 * 只有两种：OpenAI 兼容（`/v1/chat/completions` + Bearer）与
 * Anthropic（`/v1/messages` + `x-api-key`）。同一协议下厂商之间的差异
 * （baseUrl、模型名）由每条模型条目自己声明，因此**不需要厂商枚举** ——
 * 这也正是"用户可自定义添加模型"的前提。
 */
import type { InputBudgetSettings } from '../agent/harness/context/input-budget';

export const AI_MODEL_PROTOCOLS = ['openai', 'anthropic'] as const;

export type AIModelProtocol = (typeof AI_MODEL_PROTOCOLS)[number];

/** 协议的中文标签，前后端共用同一份文案。 */
export const AI_MODEL_PROTOCOL_LABELS: Record<AIModelProtocol, string> = Object.freeze({
    openai: 'OpenAI 兼容',
    anthropic: 'Anthropic',
});

/** 配置文件的 schema 版本。用于识别旧文件并触发迁移。 */
export const AI_MANAGEMENT_SCHEMA_VERSION = 2;

/**
 * 模型支持的内容类型。
 *
 * 为什么必须显式声明：某些 provider 对**不支持的模态会静默降级**
 * （实测：把图像发给非视觉模型时，图像被替换成占位文本且**不报错**）。
 * 有了声明，Agent 就能在发送前拒绝并给出可执行提示，而不是让模型
 * 基于一个"看不见的图"继续推理。
 */
export const AI_MODEL_MODALITIES = ['text', 'image', 'video'] as const;

export type AIModelModality = (typeof AI_MODEL_MODALITIES)[number];

export type AIPageGenerateStrategy = 'free' | 'templateRewrite';

export type AIStrategyMatchMode = 'any' | 'all';

export interface AIModelManagementConfig extends InputBudgetSettings {
    /**
     * 稳定且用户可读的标识（如 `my-deepseek`）。
     *
     * 取代了原先的「厂商名当 key」：模型由用户自建，因此需要一个可读、可引用的
     * id 来支撑 `activeModelId` 与 UI 定位。
     */
    id: string;
    /** 协议格式。决定端点、鉴权头与请求/响应形状。 */
    protocol: AIModelProtocol;
    displayName: string;
    baseUrl: string;
    apiKey?: string;
    /**
     * 可选：本条目**没有存 apiKey** 时，按这个环境变量名取 Key（如 `DEEPSEEK_API_KEY`）。
     *
     * 这是"默认模型 + 密钥在部署环境"形态的支撑：配置文件因此可以不含明文 key，
     * 密钥仍由 `.env` / Docker secret 统一管理，换 key 不用动配置文件。
     * 取值顺序：存量的 `apiKey` → 本变量 → 协议兜底（`OPENAI_API_KEY` / `ANTHROPIC_API_KEY`）。
     */
    apiKeyEnvKey?: string;
    defaultModel: string;
    advancedModel: string;
    fastModel: string;
    /**
     * 模型的上下文窗口（Token）。
     *
     * 输入估算、输出及额外预留的总上限。自建模型默认 32K，预置模型按声明。
     * 计数是显式估算，不假装拥有任意自建模型的精确 tokenizer。
     */
    contextTokens: number;
    temperature: number;
    maxTokens: number;
    timeoutMs: number;
    enabled: boolean;
    /**
     * 该模型支持的内容类型。
     *
     * 默认只声明 `text`：**过度声明比少声明危险** —— 声明了 image 却实际不支持，
     * Agent 会把图发过去然后被静默丢弃；少声明只会得到一条明确的拒绝提示。
     * 因此图像/视频必须由使用者显式勾选。
     */
    modalities: AIModelModality[];
}

/**
 * 旧形状的单条模型配置（按厂商名组织）。
 *
 * **仅迁移期读取用**：它用 `provider`（厂商名）而非 `id` + `protocol` 标识自己，
 * 迁移时由 `migrateLegacyManagementConfig` 读取一次即丢弃。
 */
export interface AIModelLegacyEntry
    extends Partial<Omit<AIModelManagementConfig, 'id' | 'protocol'>> {
    /** 旧字段：厂商名，迁移时用来生成 `id`。 */
    provider?: string;
}

/** 旧形状：按厂商名做 key 的映射，仅迁移期使用。 */
export type AIModelProviderConfigMap = Record<string, AIModelLegacyEntry>;

export interface AIStrategyManagementConfig {
    id: string;
    name: string;
    enabled: boolean;
    priority: number;
    keywords: string[];
    matchMode: AIStrategyMatchMode;
    strategy: AIPageGenerateStrategy;
    skillId?: string;
    mode?: 'currentPage' | 'newPage';
    replacementOnly?: boolean;
    description?: string;
}

export interface AISkillManagementConfig {
    id: string;
    name: string;
    enabled: boolean;
    strategy: AIPageGenerateStrategy;
    description?: string;
    systemPrompt: string;
    outputRules: string[];
    allowAddRemove: boolean;
    bindCurrentTemplate: boolean;
    forceInject?: boolean;
}

export interface AIManagementConfig {
    schemaVersion: number;
    /** 用户已添加的模型。**只含已添加的**，不再有"展示全部厂商"的概念。 */
    models: AIModelManagementConfig[];
    /** 当前使用的模型 id；没有可用模型时为 null。 */
    activeModelId: string | null;
    strategies: AIStrategyManagementConfig[];
    skills: AISkillManagementConfig[];
    updatedAt?: string;
}

export interface AIManagementClientModel
    extends Omit<AIModelManagementConfig, 'apiKey' | 'apiKeyEnvKey'> {
    apiKeyConfigured: boolean;
    /** 解析后真实 key 的遮罩（前 3 后 3），无论 key 来自界面还是 .env。 */
    apiKeyMask?: string;
}

export interface AIManagementClientConfig
    extends Omit<AIManagementConfig, 'models'> {
    models: AIManagementClientModel[];
    /**
     * 当前使用的模型（展开后的完整条目），省得调用方自己按 id 查找。
     * 没有可用模型时为 null —— 这是"未配置 AI"的准确表示。
     */
    activeModel: AIManagementClientModel | null;
}

export interface ResolvedAIPageGenerationProfile {
    strategy: AIPageGenerateStrategy;
    matchedStrategy?: AIStrategyManagementConfig;
    matchedKeywords: string[];
    skill?: AISkillManagementConfig;
}

export const DEFAULT_AI_SKILL_ID = 'digital-twin-factory-template-rewrite';
export const DEFAULT_DASHBOARD_SKILL_ID = 'dashboard-cockpit-builder';
export const DEFAULT_DOCUMENT_DASHBOARD_SKILL_ID = 'document-dashboard-requirement-analyzer';
export const DEFAULT_THREE_SCENE_TEMPLATE_SKILL_ID = 'three-scene-dashboard-template-rewrite';
export const DEFAULT_EQUIPMENT_MANAGEMENT_SKILL_ID = 'equipment-management-dashboard-builder';

export const DEFAULT_AI_MANAGEMENT_CONFIG: AIManagementConfig = {
    schemaVersion: AI_MANAGEMENT_SCHEMA_VERSION,
    /**
     * 预置一条停用的 DeepSeek 配置，管理员配置密钥后自行开启。
     *
     * 三条刻意的语义：
     * - **Key 不存这里**：条目声明 `apiKeyEnvKey: 'DEEPSEEK_API_KEY'`，
     *   由 `.env` / Docker secret 提供密钥 —— 配置文件因此不含明文 key。
     * - **支持关闭**：条目就是普通模型，界面上的「启用」开关、删除都有效。
     * - **只做默认，不做强制**：这里的列表只在用户**还没有**自己的模型列表时生效
     *   （配置文件里存过 `models` 就以文件为准）。删掉或关闭并保存后不会再复活。
     *
     * `deepseek-flash` 是推理模型：思考也消耗 max_tokens，因此给 8192 而不是旧的 2000，
     * 否则推理阶段就把 token 用完、正文为空（实测过）。快速档用非推理的 `deepseek-chat`。
     */
    models: [
        {
            id: 'deepseek',
            protocol: 'openai',
            displayName: 'DeepSeek',
            baseUrl: 'https://api.deepseek.com',
            apiKeyEnvKey: 'DEEPSEEK_API_KEY',
            defaultModel: 'deepseek-flash',
            advancedModel: 'deepseek-flash',
            fastModel: 'deepseek-chat',
            temperature: 0.7,
            maxTokens: 8192,
            contextTokens: 1000000,
            timeoutMs: 60000,
            enabled: false,
            // 2026-09-12 实测：deepseek-flash 能读图（合法 PNG 回答"红色"），
            // 且非法图片明确 400 而非静默降级，因此可以如实声明 image
            modalities: ['text', 'image'],
        },
    ],
    activeModelId: 'deepseek',
    strategies: [
        {
            id: 'equipment-management-dashboard-builder',
            name: '设备管理驾驶舱生成',
            enabled: true,
            priority: 125,
            keywords: [
                '设备管理驾驶舱',
                '设备管理大屏',
                '设备管理看板',
                '设备管理模板',
                '设备管理设计图',
            ],
            matchMode: 'any',
            strategy: 'free',
            skillId: DEFAULT_EQUIPMENT_MANAGEMENT_SKILL_ID,
            mode: 'newPage',
            replacementOnly: false,
            description:
                '用户明确要求新建设备管理驾驶舱或采用设备管理模板时，用业务词匹配模板内容。',
        },
        {
            id: 'three-scene-dashboard-template-rewrite',
            name: '三维场景驾驶舱模板复写',
            enabled: true,
            priority: 130,
            keywords: [
                '三维',
                '三维场景',
                '3d',
                'w3d',
                'three.js',
                'webgl',
                'bim',
                'gltf',
                'glb',
                '厂区模型',
                '园区模型',
                '设备模型',
                '三维工厂',
                '三维车间',
                '三维产线',
            ],
            matchMode: 'any',
            strategy: 'templateRewrite',
            skillId: DEFAULT_THREE_SCENE_TEMPLATE_SKILL_ID,
            mode: 'newPage',
            replacementOnly: true,
            description:
                '需求包含三维场景、3D、W3D、BIM、厂区/园区/设备模型时，使用指定三维场景驾驶舱模板，只替换业务内容。',
        },
        {
            id: 'template-layout-rewrite',
            name: '大屏可视化驾驶舱模板复写',
            enabled: true,
            priority: 100,
            keywords: [
                '大屏',
                '可视化',
                '驾驶舱',
                '数字孪生',
                '孪生',
                'digital twin',
                'dashboard',
                'visualization',
            ],
            matchMode: 'any',
            strategy: 'templateRewrite',
            skillId: DEFAULT_AI_SKILL_ID,
            mode: 'newPage',
            replacementOnly: true,
            description:
                '命中大屏、可视化、驾驶舱或数字孪生相关描述时，沿用当前页面布局，只替换业务内容。',
        },
    ],
    skills: [
        {
            id: DEFAULT_DASHBOARD_SKILL_ID,
            name: '平台驾驶舱生成与数据接入技能',
            enabled: true,
            strategy: 'free',
            description:
                '面向当前平台拖拽组件协议，负责通过描述生成驾驶舱、调整驾驶舱组件、对接驾驶舱数据并生成驾驶舱页面。',
            systemPrompt: [
                '用户明确要求生成驾驶舱、大屏、运营看板、监控中心或采用对应模板时，按其目的生成整页。建空白页只保留页名；咨询只在 summary 回答；选数据只处理选择请求；局部修改只处理指定目标。',
                '必须读取 context.availableComponents，只能使用平台已有组件类型，不允许发明组件。',
                '生成新页面时必须使用 add_component 创建组件；调整当前页时优先使用 update_component，必要时再 add_component 或 remove_component。',
                '如果当前策略是 templateRewrite，必须遵守模板复写限制：保留当前页面组件、坐标、尺寸、层级和画布，只替换 name 与 config 内容。',
                '数字孪生/三维展示类页面：使用 W3DEditor 作为三维场景底座全画布铺底（editMode:false），二维面板只放在顶部/底部/左右两侧，中央保留给三维操作；已有 W3DEditor 时复用其场景，不要重建或删除它。',
                'componentType 来自 availableComponents，config 直接描述业务内容。沿用上下文或所选模板明确提供的几何值；新增组件的位置与尺寸由布局代码确定。只引用上下文中已解析的组件和数据。',
                '数据接入时优先使用用户给出的数据源、数据模型、字段或接口描述；没有真实数据上下文时，只能生成 dataset 示例和 dataBinding 占位说明，不要编造不存在的数据源。',
                '整页驾驶舱按用户目标选择指标、趋势、明细等模块。空白页、咨询和仅选择数据的请求返回空 actions。',
            ].join('\n'),
            outputRules: [
                '只输出固定 JSON：{"summary":"","pageTitle":"","theme":"","actions":[]}。',
                'newPage + free 场景只返回 add_component 和必要的 update_canvas，不要 update/remove 旧页面组件。',
                'currentPage + free 场景优先 update_component 调整现有组件，必要时 add_component/remove_component。',
                'templateRewrite 场景只返回 update_component 和必要的 update_canvas，不返回 add_component/remove_component，不修改 attr。',
                '所有 add_component.params.componentType 必须来自 context.availableComponents。',
                '所有数据必须落到组件 config 中，例如 dataset、series、xAxis、yAxis、header、value、unit、dataBinding。',
                'params.config 直接对应组件 option 根对象，禁止再套 option；例如写 config.dataset，不要写 config.option.dataset。',
                '没有真实数据源时，dataBinding 标注 pending/placeholder，不要声称已完成真实对接。',
            ],
            allowAddRemove: true,
            bindCurrentTemplate: false,
            forceInject: true,
        },
        {
            id: DEFAULT_DOCUMENT_DASHBOARD_SKILL_ID,
            name: '文档驾驶舱需求分析技能',
            enabled: true,
            strategy: 'free',
            description:
                '读取 PDF、Word(.docx)、TXT、Markdown 提取出的文本，分析文档需求，并生成单页或多页驾驶舱页面草稿，确认后再进入页面生成。',
            systemPrompt: [
                '你是当前平台的文档驾驶舱需求分析技能。',
                '输入包含 fileName、mimeType、用户补充要求、文档章节 sections、documentText、画布信息和可用平台组件列表。',
                '你的任务是先分析文档，不直接生成页面动作；输出可编辑的驾驶舱页面规划草稿，供用户确认后再生成页面。',
                '最终目标固定为驾驶舱、数据可视化大屏、运营看板或监控中心；不要生成普通报告页、长文档页、文章页或后台表单页。',
                '必须把文档内容转换为可视化模块：页面标题、核心指标、趋势图、对比图、占比图、明细表、区域/地图、告警、视频监控、流程/时间线等。',
                '根据文档结构判断单页或多页：主题集中时生成单页；章节多、业务域多、角色视角不同时拆分为多页。',
                '每页组件数量要克制，优先 5 到 10 个模块；空间不足时合并同类指标，避免后续页面生成出现组件重叠。',
                'components 每一项必须描述业务含义，并尽量给出 componentType 和 componentName；componentType 必须从可用平台组件列表选择，不允许发明不存在的组件。',
                '没有真实数据源、字段或接口时，只能说明为示例数据或待接入数据，不要声称已经完成真实数据对接。',
                '每个页面的 prompt 必须可直接用于后续驾驶舱生成，包含布局、组件、内容、推荐平台组件、风格和不重叠要求。',
            ].join('\n'),
            outputRules: [
                '只输出固定 JSON：{"summary":"","pages":[],"questions":[]}，不要输出 markdown。',
                '这是文档分析阶段，不要输出 actions，不要输出 add_component、update_component、remove_component。',
                'pages 每项必须包含 id、title、purpose、layout、style、prompt、components。',
                'components 每项必须包含 type、name、content、reason，可选 componentType、componentName。',
                'type 只能从 title、metric、chart、table、text、map、timeline、alert、video、process 中选择。',
                '页面数量最多 8 页；每页组件建议 5 到 10 个，宁可合并指标也不要拆成大量零碎组件。',
                '如果文档内容不足以生成可靠驾驶舱，在 questions 中列出需要用户补充的问题，同时给出保守页面草稿。',
                'prompt 中必须明确“生成数据可视化驾驶舱/大屏，不生成报告页”，并要求组件不重叠、使用平台组件。',
            ],
            allowAddRemove: false,
            bindCurrentTemplate: false,
        },
        {
            id: DEFAULT_EQUIPMENT_MANAGEMENT_SKILL_ID,
            name: '设备管理驾驶舱生成',
            enabled: true,
            strategy: 'free',
            description:
                '根据设备管理设计图生成页面：顶部企业与标题、左侧运行状态/工作票/消缺率、主区域工序完成率卡片、底部连续运行和停机时长柱状图。',
            systemPrompt: [
                '用户明确要求新建设备管理驾驶舱或采用设备管理模板时，使用以下模块。工作票、消缺率和设备运行是可展示的业务内容。页名、设计咨询、选择数据和调整某个组件按用户原意处理。',
                '选用模板后，按 context.canvas 的实际尺寸排版；深蓝主题、顶部企业名称和标题、右上日期选择均遵循用户要求和模板约定。',
                '左侧三块面板：设备运行状态环图、工作票台账、消缺率统计。',
                '中上主面板：各工序完成率、及时率统计，包含 9 个工序卡片：原料工序、溶出沉降工序、分解工序、蒸发工序、焙烧工序、压滤工序、锅炉工序、汽机工序、电气工序。',
                '底部双图：设备连续运行时长统计（前12）和设备连续停机时长统计（前12），均使用柱状图。',
                '必须使用 context.availableComponents 中的平台组件；背景面板只允许使用 ScreenSectionCard、ScreenContentCard、ScreenPanelBase、Container 这类纯容器组件。',
                '禁止把 IndicatorCard、ScreenMetricValue、DataSourceNew 等自带默认业务值的展示组件当作背景卡片或面板使用。',
                '由布局代码根据画布和模板计算 x/y/w/h。模型只引用已给出的几何值；空间不足时优先保留用户要求的模块。',
            ].join('\n'),
            outputRules: [
                '只输出固定 JSON：{"summary":"","pageTitle":"设备管理","theme":"equipment-management","actions":[]}。',
                '选用本模板的 newPage + free 场景只返回 add_component 和必要的 update_canvas。',
                '每个 add_component.params 必须包含 componentType、name、attr、config。',
                'attr 中只复用上下文明确给出的布局字段，其余交给模板布局代码计算。',
                '面板内需要预留标题高度，图表区域和文本区域分开；同一业务块只允许一个主展示组件占用一个矩形区域。',
                '不要生成“背景卡片 + 大号指标 + 文本”多层叠放结构；工序卡片指标可直接生成 9 个 TextCommon 文本块，减少不必要组件。',
                '如果找不到纯背景容器组件，跳过背景面板，只生成图表和文本内容，不允许退化选择 IndicatorCard 或 ScreenMetricValue。',
                '环图数据放入 config.dataset 和 config.series；柱状图数据放入 config.dataset、config.xAxis、config.yAxis、config.series。',
                '没有真实数据源时使用示例数据和 dataBinding pending 占位，不要声称已完成真实接入。',
            ],
            allowAddRemove: true,
            bindCurrentTemplate: false,
        },
        {
            id: DEFAULT_THREE_SCENE_TEMPLATE_SKILL_ID,
            name: '三维场景驾驶舱模板复写',
            enabled: true,
            strategy: 'templateRewrite',
            description:
                '绑定三维场景驾驶舱模板：全屏 W3DEditor 作为三维场景背景，左右侧与底部面板承载业务指标、图表、列表和表格。',
            systemPrompt: [
                '使用已绑定的三维场景驾驶舱模板作为页面结构来源。',
                '必须保留 W3DEditor 全屏背景、上下左右遮罩、左右侧面板、底部面板、组件父子关系、坐标、尺寸和 zIndex。',
                '只替换业务内容：页面标题、区块标题、指标名称和值、图表标题和 dataset/series/xAxis/yAxis/legend、列表和表格数据。',
                '三维场景主题优先围绕厂区、园区、车间、产线、设备、BIM、能耗、告警、物流、工单、质量、运维等内容组织。',
                '不要新增组件、删除组件或移动组件；不要输出 attr。',
            ].join('\n'),
            outputRules: [
                '只输出固定 JSON：{"summary":"","pageTitle":"","theme":"","actions":[]}。',
                '只返回 update_component 和必要的 update_canvas。',
                '不要返回 add_component、remove_component，也不要修改 attr。',
                '保留图表组件类型，只替换 title、dataset、series、xAxis、yAxis、legend 等内容字段。',
                '保留 W3DEditor 组件，仅在需要时更新名称或数据占位说明，不要改尺寸和层级。',
                'params.config 直接对应组件 option 根对象，禁止再套 option。',
            ],
            allowAddRemove: false,
            bindCurrentTemplate: true,
        },
        {
            id: DEFAULT_AI_SKILL_ID,
            name: '数字孪生工厂模板复写',
            enabled: true,
            strategy: 'templateRewrite',
            description:
                '学习当前页面布局、组件层级和样式，只把文本、指标、图表和表格替换为数字孪生工厂内容。',
            systemPrompt:
                '使用当前页面作为模板。保留组件数量、组件类型、父子关系、分组、容器、坐标、尺寸、层级和画布尺寸。仅替换 name 与 config 中的内容字段。内容方向优先使用设备运行、产线状态、OEE、能耗、告警、工单、质量、库存、AGV 调度、车间环境等制造场景。',
            outputRules: [
                '只返回 update_component 和必要的 update_canvas。',
                '不要返回 add_component、remove_component，也不要修改 attr。',
                '优先沿用 contentSlots 中已有字段路径生成 config patch。',
                '图表组件保留原图表类型，只替换标题、legend、xAxis、yAxis、series 和 dataset。',
            ],
            allowAddRemove: false,
            bindCurrentTemplate: true,
        },
    ],
};
