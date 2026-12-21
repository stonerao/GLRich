import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumber,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
  IsObject,
  IsDefined,
} from 'class-validator';
import { AgentRequestSource, AgentRunScope } from '../agent.types';

export class PreparePageEditsDto {
  @IsString()
  @Length(2, 10000000)
  content: string;
}

export class AgentExposedPropertyDto {
  @IsString()
  @Length(1, 160)
  label: string;

  @IsString()
  @Length(1, 256)
  path: string;

  @IsIn(['string', 'number', 'boolean', 'object', 'any'])
  valueType: 'string' | 'number' | 'boolean' | 'object' | 'any';

  @IsBoolean()
  writable: boolean;
}

export class AgentComponentReferenceDto {
  @IsString()
  @Length(1, 128)
  id: string;

  @IsString()
  @Length(1, 160)
  name: string;

  @IsString()
  @Length(1, 128)
  type: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(32)
  @ValidateNested({ each: true })
  @Type(() => AgentExposedPropertyDto)
  exposedProperties?: AgentExposedPropertyDto[];

  @IsOptional()
  @IsBoolean()
  hasMoreExposedProperties?: boolean;
}

export class AgentDataSelectionDto {
  @IsOptional()
  @IsUUID()
  resourceId?: string;

  @IsIn(['access', 'model'])
  kind: 'access' | 'model';

  @IsString()
  @Length(1, 256)
  key: string;

  @IsString()
  @Length(1, 256)
  name: string;
}

export class AgentDataBindingSourceFieldDto {
  @IsString()
  @Length(1, 256)
  path: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  label?: string;
}

export class AgentDataBindingTargetDto {
  @IsString()
  @Length(1, 256)
  target: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  label?: string;
}

export class AgentDataBindingCurrentItemDto {
  @IsString()
  @Length(1, 256)
  target: string;

  @IsString()
  @MaxLength(256)
  source: string;

  @IsOptional()
  @IsString()
  @MaxLength(256)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  prefix?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  suffix?: string;
}

export class AgentDataBindingReferenceDto {
  @IsString()
  @Length(1, 128)
  componentId: string;

  @IsString()
  @Length(1, 160)
  componentName: string;

  @IsString()
  @Length(1, 128)
  componentType: string;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  baseBindingHash: string;

  @IsOptional()
  @IsString()
  @MaxLength(512)
  sourcePath?: string;

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AgentDataBindingSourceFieldDto)
  sourceFields: AgentDataBindingSourceFieldDto[];

  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AgentDataBindingTargetDto)
  templateTargets: AgentDataBindingTargetDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AgentDataBindingCurrentItemDto)
  currentBindings?: AgentDataBindingCurrentItemDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  userPrompt?: string;
}

export class AgentCombinationCanvasDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  width: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  height: number;
}

export class AgentCombinationComponentDto extends AgentComponentReferenceDto {
  @Type(() => Number)
  @IsInt()
  @Min(-10000)
  @Max(10000)
  x: number;

  @Type(() => Number)
  @IsInt()
  @Min(-10000)
  @Max(10000)
  y: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  w: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10000)
  h: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(-10000)
  @Max(10000)
  zIndex?: number;
}

export class AgentCombinationAvailableComponentDto {
  @IsString()
  @Length(1, 128)
  key: string;

  @IsString()
  @Length(1, 128)
  type: string;

  @IsString()
  @Length(1, 160)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(300)
  description?: string;
}

export class AgentComponentCombinationReferenceDto {
  @IsUUID()
  combinationId: string;

  @IsString()
  @Length(1, 120)
  combinationName: string;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  baseDefinitionHash: string;

  @IsIn([true, false])
  replaceCurrent: boolean;

  @ValidateNested()
  @Type(() => AgentCombinationCanvasDto)
  canvas: AgentCombinationCanvasDto;

  @IsArray()
  @ArrayMaxSize(80)
  @ValidateNested({ each: true })
  @Type(() => AgentCombinationComponentDto)
  components: AgentCombinationComponentDto[];

  @IsArray()
  @ArrayMaxSize(160)
  @ValidateNested({ each: true })
  @Type(() => AgentCombinationAvailableComponentDto)
  availableComponents: AgentCombinationAvailableComponentDto[];
}

export class AgentCustomComponentCodeDto {
  @IsString()
  @MaxLength(8192)
  template: string;

  @IsString()
  @MaxLength(12288)
  script: string;

  @IsString()
  @MaxLength(6144)
  style: string;

  @IsObject()
  manifest: Record<string, unknown>;
}

export class AgentCustomComponentReferenceDto {
  @IsUUID()
  componentId: string;

  @IsString()
  @Length(1, 120)
  componentName: string;

  @IsIn(['generate', 'repair', 'migrate-react'])
  mode: 'generate' | 'repair' | 'migrate-react';

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  baseEditorSourceHash: string;

  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  expectedServerSourceHash: string;

  @ValidateNested()
  @Type(() => AgentCustomComponentCodeDto)
  currentCode: AgentCustomComponentCodeDto;

  @IsOptional()
  @IsString()
  @MaxLength(128)
  skillId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  previewError?: string;
}

/** 项目页面清单条目：只带定位信息（id/pageUid/名称/首页标记/角色），不带页面内容。 */
export class AgentPageReferenceDto {
  @IsString()
  @Length(1, 64)
  id: string;

  @IsString()
  @Length(1, 64)
  pageUid: string;

  @IsString()
  @Length(1, 160)
  name: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1)
  isHome?: number;

  @IsOptional()
  @IsIn(['display', 'control'])
  pageRole?: 'display' | 'control';
}

export class AgentDashboardDesignContinuationDto {
  @IsUUID()
  runId: string;

  @IsObject()
  answers: Record<string, string>;

  @IsOptional()
  @IsIn(['A', 'B', 'C'])
  candidateKey?: 'A' | 'B' | 'C';

  @IsOptional()
  @IsIn(['pending', 'sample'])
  dataMode?: 'pending' | 'sample';

  @IsOptional()
  @IsIn([2, 3])
  candidateCount?: 2 | 3;
}

/** 只接收规划所需的轻量定位信息，不接收组件完整配置。 */
export class AgentEmbeddedSceneDto {
  @IsString() @MaxLength(128) componentId: string;
  @IsString() @MaxLength(120) name: string;
  @IsOptional() @IsString() @MaxLength(64) blueprintRef?: string;
  @IsString() @MaxLength(160) namespace: string;
  @IsArray() @ArrayMaxSize(7) @IsString({ each: true }) features: string[];
  @IsString() @Length(64, 64) contentHash: string;
  @IsOptional() @IsBoolean() editable?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(100)
  @ValidateNested({ each: true }) @Type(() => AgentComponentReferenceDto)
  components?: AgentComponentReferenceDto[];
}

export class AgentResolutionProfileDto {
  @IsString()
  @Length(1, 256)
  key: string;

  @IsString()
  @Length(1, 160)
  name: string;

  @IsIn(['base', 'profile'])
  mode: 'base' | 'profile';

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(1)
  width: number;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(1)
  height: number;
}

export class AgentClarificationReplyDto {
  @IsUUID()
  runId: string;

  @IsOptional()
  @IsString()
  @Length(1, 100)
  option?: string;

  @IsOptional()
  @IsString()
  @Length(1, 1200)
  detail?: string;
}

export class AgentRunContextDto {
  @IsOptional()
  @ValidateNested()
  @Type(() => AgentClarificationReplyDto)
  clarification?: AgentClarificationReplyDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => AgentResolutionProfileDto)
  resolutionProfile?: AgentResolutionProfileDto;

  @IsOptional()
  @IsString()
  @Matches(/^[a-f0-9]{64}$/)
  componentFingerprint?: string;

  @IsOptional()
  @IsBoolean()
  runtimeOnly?: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @ValidateNested({ each: true })
  @Type(() => AgentEmbeddedSceneDto)
  embeddedScenes?: AgentEmbeddedSceneDto[];
  @IsEnum(AgentRequestSource)
  source: AgentRequestSource;

  @IsOptional()
  @IsIn(['project', 'chart', 'w3d'])
  editorKind?: 'project' | 'chart' | 'w3d';

  @IsOptional()
  @IsString()
  @MaxLength(255)
  route?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  currentPanel?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  selectedComponentIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(128)
  referencedComponentId?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AgentDataSelectionDto)
  selectedData?: AgentDataSelectionDto;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => AgentComponentReferenceDto)
  components?: AgentComponentReferenceDto[];

  /**
   * 项目页面清单（左侧页面树的轻量投影）。
   * 让模型直接回答「项目有哪些页面」并按语义引用页面，切换由客户端确定性解析。
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => AgentPageReferenceDto)
  pages?: AgentPageReferenceDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  availableActions?: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  skillIds?: string[];

  @IsOptional()
  @IsString()
  @MaxLength(128)
  editorInstanceId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(20)
  locale?: string;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AgentDataBindingReferenceDto)
  dataBinding?: AgentDataBindingReferenceDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AgentComponentCombinationReferenceDto)
  componentCombination?: AgentComponentCombinationReferenceDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AgentCustomComponentReferenceDto)
  customComponent?: AgentCustomComponentReferenceDto;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => AgentDashboardDesignContinuationDto)
  dashboardDesign?: AgentDashboardDesignContinuationDto;

  /** 大屏编辑器画布尺寸（驾驶舱布局编译需要） */
  @IsOptional()
  @IsObject()
  canvas?: { width?: number; height?: number };

  /** 规划时页面内容指纹（驾驶舱应用前一致性校验） */
  @IsOptional()
  @IsString()
  @Length(64, 64)
  contentFingerprint?: string;
}

/** 第一阶段只创建不可执行的 Agent 草案。 */
export class CreateAgentRunDto {
  @IsUUID()
  clientRequestId: string;

  @IsString()
  @Length(1, 12000)
  input: string;

  @IsEnum(AgentRunScope)
  scope: AgentRunScope;

  @IsOptional()
  @IsUUID()
  projectId?: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;

  /**
   * 可选：本次任务使用的模型条目 id（Agent 聊天下拉的模型选择）。
   * 不传 = 平台「当前使用」的模型；传了但不存在/被停用会得到可执行的 400 提示。
   */
  @IsOptional()
  @IsString()
  @Length(1, 64)
  modelId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(5)
  @IsUUID(undefined, { each: true })
  attachmentIds?: string[];

  @IsOptional()
  @IsString()
  @Length(1, 64)
  pageUid?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  baseRevision?: number;

  @IsOptional()
  @ValidateNested()
  @Type(() => AgentRunContextDto)
  context?: AgentRunContextDto;
}

export class NativeSceneDesignDto {
  @IsString() @Length(1, 12000) input: string;
  @IsOptional() @IsString() @MaxLength(128) projectId?: string;
  @ValidateNested() @Type(() => AgentRunContextDto) context: AgentRunContextDto;
  @IsOptional() @IsObject() previous?: Record<string, unknown>;
  @IsOptional() @IsObject() continuation?: Record<string, unknown>;
}

export class DesktopRunDto extends CreateAgentRunDto {
  @IsOptional()
  @IsString()
  @MaxLength(14000)
  desktopGuidance?: string;
}

export class ContinueAgentTaskDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  baseRevision?: number;

  @IsDefined()
  @ValidateNested()
  @Type(() => AgentRunContextDto)
  context: AgentRunContextDto;
}

export class QueryAgentEventsDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/)
  after = '0';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit = 100;
}

export class StreamAgentEventsDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d+$/)
  after = '0';
}
