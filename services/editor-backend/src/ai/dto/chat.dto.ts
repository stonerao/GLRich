import { IsString, IsArray, IsOptional, ValidateNested, ArrayMaxSize, IsBoolean } from 'class-validator';
import { Type } from 'class-transformer';

/**
 * 消息角色
 */
export type MessageRole = 'system' | 'user' | 'assistant';

/**
 * 单条消息
 */
export class MessageDto {
    @IsString()
    role: MessageRole;

    @IsString()
    content: string;
}

/**
 * 场景上下文 - 用于让 AI 理解当前编辑器状态
 */
export class SceneContextDto {
    @IsOptional()
    @IsArray()
    @ArrayMaxSize(10)
    @IsString({ each: true })
    skillIds?: string[];

    @IsOptional()
    @IsString()
    editorKind?: string;

    @IsOptional()
    @IsArray()
    components?: Array<{
        id: string;
        name: string;
        type: string;
        config: Record<string, any>;
        exposedProperties?: Array<{
            label: string;
            path: string;
            valueType: 'string' | 'number' | 'boolean' | 'object' | 'any';
            writable: boolean;
        }>;
        hasMoreExposedProperties?: boolean;
    }>;

    @IsOptional()
    @IsArray()
    pages?: Array<{
        id: string;
        pageUid: string;
        name: string;
        isHome?: number;
        pageRole?: string;
    }>;

    @IsOptional()
    @IsString()
    selectedComponentId?: string;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(100)
    @IsString({ each: true })
    selectedComponentIds?: string[];

    @IsOptional()
    variables?: Record<string, any>;

    @IsOptional()
    dataSources?: Array<{
        id: string;
        type: string;
        name: string;
    }>;

    @IsOptional()
    editor?: Record<string, any>;

    @IsOptional()
    actionProtocol?: Record<string, any>;

    @IsOptional()
    componentCatalog?: Array<Record<string, any>>;

    @IsOptional()
    @IsArray()
    capabilityQueryResults?: Array<Record<string, unknown>>;

    @IsOptional()
    @IsArray()
    @ArrayMaxSize(12)
    recentActionResults?: Array<Record<string, unknown>>;

    @IsOptional()
    @IsBoolean()
    continuingTask?: boolean;

    @IsOptional()
    scene?: Record<string, any>;

    @IsOptional()
    buildingPoints?: Record<string, any>;

    @IsOptional()
    cameraViews?: Record<string, any>;
}

/**
 * AI 对话请求
 */
export class ChatRequestDto {
    @IsArray()
    @ValidateNested({ each: true })
    @Type(() => MessageDto)
    messages: MessageDto[];

    @IsOptional()
    @ValidateNested()
    @Type(() => SceneContextDto)
    context?: SceneContextDto;

    @IsOptional()
    @IsString()
    model?: string;
}

/**
 * AI 对话响应
 */
export class ChatResponseDto {
    content: string;
    role: 'assistant';
    finishReason?: string;
}

/**
 * 创建对话请求
 */
export class CreateConversationDto {
    @IsOptional()
    @IsString()
    title?: string;

    @IsOptional()
    @IsString()
    projectId?: string;
}

/**
 * 对话中发送消息请求
 */
export class SendMessageDto {
    @IsString()
    content: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => SceneContextDto)
    context?: SceneContextDto;

    @IsOptional()
    @IsString()
    model?: string;
}

/**
 * 生成组件配置请求
 */
export class GenerateComponentDto {
    @IsString()
    description: string;

    @IsOptional()
    @IsString()
    componentType?: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => SceneContextDto)
    context?: SceneContextDto;
}

/**
 * 生成代码请求
 */
export class GenerateCodeDto {
    @IsString()
    description: string;

    @IsString()
    codeType: 'event' | 'binding' | 'script';

    @IsOptional()
    @ValidateNested()
    @Type(() => SceneContextDto)
    context?: SceneContextDto;
}

/**
 * 场景分析请求
 */
export class AnalyzeSceneDto {
    @ValidateNested()
    @Type(() => SceneContextDto)
    context: SceneContextDto;

    @IsOptional()
    @IsString()
    focus?: 'performance' | 'structure' | 'lighting' | 'all';
}

/**
 * 意图识别请求
 */
export class IntentDto {
    @IsString()
    input: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => SceneContextDto)
    context?: SceneContextDto;
}

/**
 * 意图识别响应
 */
export class IntentResponseDto {
    intent: string;
    confidence: number;
    action?: {
        type: string;
        params: Record<string, any>;
    } | null;
    message: string;
}

/**
 * Agent 操作定义
 */
export class AgentActionDto {
    @IsString()
    type: string;

    @IsOptional()
    params?: Record<string, any>;
}

/**
 * Agent 执行请求
 */
export class AgentExecuteDto {
    @IsString()
    input: string;

    @IsOptional()
    @ValidateNested()
    @Type(() => SceneContextDto)
    context?: SceneContextDto;

    @IsOptional()
    autoExecute?: boolean; // 是否自动执行识别到的操作
}

/**
 * Agent 执行响应
 */
export class AgentResponseDto {
    // AI 的文字回复
    message: string;

    // 识别到的操作列表
    actions: AgentActionDto[];

    // 操作是否已执行（前端执行）
    executed: boolean;

    // 是否需要用户确认
    requireConfirmation: boolean;

    // 操作的简要描述
    actionSummary?: string;

    protocolVersion?: string;

    actionProtocolVersion?: string;
}
