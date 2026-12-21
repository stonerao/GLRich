import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    IsArray,
    IsBoolean,
    IsIn,
    IsNumber,
    IsObject,
    IsOptional,
    IsString,
    Length,
    MaxLength,
    ValidateNested,
} from 'class-validator';

export class AIModelManagementDto {
    /** 稳定可读的模型 id（如 `my-deepseek`）。 */
    @IsOptional()
    @IsString()
    @Length(1, 64)
    id?: string;

    /**
     * 协议格式。**这是模型管理能"自定义添加"的关键**：
     * 决定端点、鉴权头与请求/响应形状，而不再是厂商枚举。
     */
    @IsOptional()
    @IsIn(['openai', 'anthropic'])
    protocol?: 'openai' | 'anthropic';

    @IsOptional()
    @IsString()
    displayName?: string;

    @IsOptional()
    @IsString()
    baseUrl?: string;

    @IsOptional()
    @IsString()
    apiKey?: string;

    /**
     * 可选：本条目未存 Key 时按该环境变量取 Key（如 `DEEPSEEK_API_KEY`）。
     * 提交为空串表示清除该声明。
     */
    @IsOptional()
    @IsString()
    @MaxLength(64)
    apiKeyEnvKey?: string;

    @IsOptional()
    @IsString()
    defaultModel?: string;

    @IsOptional()
    @IsString()
    advancedModel?: string;

    @IsOptional()
    @IsString()
    fastModel?: string;

    @IsOptional()
    @IsNumber()
    temperature?: number;

    @IsOptional()
    @IsNumber()
    maxTokens?: number;

    /** 模型的上下文窗口（Token）。 */
    @IsOptional()
    @IsNumber()
    contextTokens?: number;

    @IsOptional()
    @IsIn(['utf8-bytes', 'utf8-half-bytes'])
    inputTokenEstimator?: 'utf8-bytes' | 'utf8-half-bytes';

    @IsOptional()
    @IsNumber()
    inputReserveTokens?: number;

    @IsOptional()
    @IsNumber()
    imageTokenEstimate?: number;

    @IsOptional()
    @IsNumber()
    timeoutMs?: number;

    @IsOptional()
    @IsBoolean()
    enabled?: boolean;

    /**
     * 该模型支持的内容类型。
     *
     * 允许为空数组/缺省：归一化时会退回 `['text']`，因此历史前端不传也不会报错。
     */
    @IsOptional()
    @IsArray()
    @IsIn(['text', 'image', 'video'], { each: true })
    modalities?: Array<'text' | 'image' | 'video'>;
}

export class UpdateAIManagementConfigDto {
    /**
     * 当前使用的模型 id。
     *
     * 刻意**不加 `@IsIn` 白名单**：模型由用户自建，id 是任意可读字符串，
     * 用固定枚举会把自定义 id 直接判为非法。
     */
    @IsOptional()
    @IsString()
    @MaxLength(64)
    activeModelId?: string;

    /** 提交的完整模型列表（以它为准：不在列表里的 id 即被删除）。 */
    @IsOptional()
    @IsArray()
    @ArrayMaxSize(50)
    @ValidateNested({ each: true })
    @Type(() => AIModelManagementDto)
    models?: AIModelManagementDto[];

    @IsOptional()
    @IsArray()
    strategies?: Record<string, any>[];

    @IsOptional()
    @IsArray()
    skills?: Record<string, any>[];

    /**
     * 以下三个字段是**旧客户端的兼容入口**，只读不写。
     *
     * 保留是为了让升级期间仍在运行的旧前端不会因为 `forbidNonWhitelisted`
     * 直接 400 —— 但它们不再影响任何行为，避免"提交了却被静默忽略"的困惑。
     */
    @IsOptional()
    @IsString()
    activeProvider?: string;

    @IsOptional()
    @IsObject()
    model?: AIModelManagementDto;

    @IsOptional()
    @IsObject()
    providers?: Record<string, AIModelManagementDto>;
}

export class TestAIManagementPromptDto {
    @IsString()
    prompt: string;

    @IsOptional()
    @IsObject()
    config?: Record<string, any>;
}

export class GenerateAIManagementItemDto {
    @IsString()
    @IsIn(['strategy', 'skill'])
    targetType: 'strategy' | 'skill';

    @IsString()
    prompt: string;

    @IsOptional()
    @IsObject()
    config?: Record<string, any>;

    @IsOptional()
    @IsString()
    imageDataUrl?: string;

    @IsOptional()
    @IsString()
    imageName?: string;
}

/**
 * 连通性验证请求。
 *
 * 刻意接收**草稿**配置而不是"读已保存的配置"：用户需要在**保存之前**
 * 就知道填的 baseUrl 与 api-key 能不能用。因此这里允许传入尚未落盘的
 * modelId / protocol / baseUrl / model。
 *
 * `apiKey` 留空表示沿用已保存或环境变量里的 key（与保存语义一致），
 * 避免用户为了测一下而把 key 再敲一遍。
 */
export class VerifyAIManagementConnectionDto {
    /** 要验证的已保存模型；留空则用当前使用的那条。 */
    @IsOptional()
    @IsString()
    @MaxLength(64)
    modelId?: string;

    /** 草稿协议（尚未保存时用来构造最小配置）。 */
    @IsOptional()
    @IsIn(['openai', 'anthropic'])
    protocol?: 'openai' | 'anthropic';

    @IsOptional()
    @IsString()
    baseUrl?: string;

    /** 留空则沿用已保存 / 环境变量中的 key。 */
    @IsOptional()
    @IsString()
    apiKey?: string;

    /** 要验证的模型名；留空则用该条目的默认模型。 */
    @IsOptional()
    @IsString()
    model?: string;
}
