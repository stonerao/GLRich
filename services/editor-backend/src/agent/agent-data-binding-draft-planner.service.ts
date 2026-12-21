import { Injectable } from '@nestjs/common';
import { AIService } from '../ai/ai.service';
import { AIDataTransformMatchDto } from '../ai/dto/page-generate.dto';
import {
  AgentDataBindingReference,
  AgentPlanDefinition,
  AgentRiskLevel,
  AgentRunScope,
} from './agent.types';
import {
  AgentProviderGatewayError,
  AgentProviderGatewayService,
} from './agent-provider-gateway.service';
import { AgentToolCatalogService } from './agent-tool-catalog.service';

const DATA_BINDING_INTENT =
  /(?:AI\s*)?(?:自动)?(?:匹配|生成|配置|建议)[^，。；,;\n]{0,12}(?:数据|接口)字段|(?:自动)?匹配[^，。；,;\n]{0,12}字段|(?:数据|字段|接口)[^，。；,;\n]{0,12}(?:绑定|装配|映射|匹配)|组件数据(?:绑定|装配)/i;
const BINDING_SUBJECT =
  '(?:组件数据|(?:数据|接口)?字段|数据|接口)(?:绑定|装配|映射|匹配)(?:关系|规则|配置)?';
const UNCHANGED_BINDING_ACTION =
  '(?:不要?|别|无需|不用)(?:再|重新|自动)?(?:修改|更改|调整|改动|改|动|匹配|生成|配置|建议|绑定|装配|映射)';
const NEXT_BINDING_DIRECTIVE =
  '(?:并且|同时|然后|之后|另外|随后|而且|接着|但是|重新|但(?=(?:数据|字段|接口|需要))|(?:并|但|再)(?=(?:给|为|将|把|自动|重新|匹配|生成|配置|建议|绑定|装配|映射|修改|调整|更改|设置|更新|替换)))';
const SAME_BINDING_DIRECTIVE = `(?:(?!${NEXT_BINDING_DIRECTIVE})[^，。；,;\\n])`;
const BINDING_MODIFIERS = `${SAME_BINDING_DIRECTIVE}*?`;
// 保留约束作用于整个并列条款；遇到后续明确指令即止，不能只剥掉第一个绑定名词。
const PRESERVED_BINDING = new RegExp(
  `(?:保留|保持|沿用|无需|不需要|${UNCHANGED_BINDING_ACTION})${BINDING_MODIFIERS}(?:${BINDING_SUBJECT}|数据|接口|字段)${SAME_BINDING_DIRECTIVE}*|${BINDING_SUBJECT}${BINDING_MODIFIERS}(?:保持不变|不变|原样保留|${UNCHANGED_BINDING_ACTION})`,
  'g',
);
const NEGATED_FIELD_ACTION = new RegExp(
  `${UNCHANGED_BINDING_ACTION}[^，。；,;\\n]{0,12}(?:${BINDING_SUBJECT}|(?:数据|接口)?字段)`,
  'g',
);
const FORBIDDEN_PATH_SEGMENTS = new Set([
  '__proto__',
  'prototype',
  'constructor',
]);

interface BindingResult {
  transformConfig?: {
    templateBinding?: {
      bindings?: unknown[];
    };
  };
  confidence?: unknown;
  reason?: unknown;
  warnings: string[];
  source?: unknown;
}

@Injectable()
export class AgentDataBindingDraftPlannerService {
  constructor(
    private readonly aiService: AIService,
    private readonly providerGateway: AgentProviderGatewayService,
    private readonly toolCatalog: AgentToolCatalogService,
  ) {}

  matches(scope: AgentRunScope, userInput: string): boolean {
    return (
      [AgentRunScope.CHART, AgentRunScope.PAGE].includes(scope) &&
      DATA_BINDING_INTENT.test(
        userInput
          .replace(PRESERVED_BINDING, '\n')
          .replace(NEGATED_FIELD_ACTION, '\n'),
      )
    );
  }

  async createPlan(input: {
    userId: string;
    scope: AgentRunScope;
    userInput: string;
    projectId?: string;
    pageUid?: string;
    baseRevision?: number;
    context?: AgentDataBindingReference;
  }): Promise<AgentPlanDefinition> {
    if (!input.context) {
      return {
        version: 1,
        summary:
          '当前没有可审核的数据绑定上下文。请在组件“数据整理配置”中点击“在 Agent 中匹配”，再提交要求。',
        steps: [],
      };
    }

    const context = this.sanitizeContext(input.context);
    if (!context.sourceFields.length || !context.templateTargets.length) {
      return {
        version: 1,
        summary:
          '当前组件缺少可匹配的接口字段或数据槽位，请先检查数据请求结果和组件模板。',
        steps: [],
      };
    }
    const dto = this.toMatchDto(context, input.userInput);
    let result: BindingResult;
    try {
      result = this.toBindingResult(
        await this.providerGateway.executeWithPolicy(() =>
          this.aiService.matchDataTransform(dto, {
            throwOnProviderError: true,
            learningUserId: input.userId,
          }),
        ),
      );
    } catch (error) {
      result = this.toBindingResult(
        await this.aiService.matchDataTransform(dto, {
          forceFallback: true,
          learningUserId: input.userId,
        }),
      );
      result = {
        ...result,
        warnings: Array.from(
          new Set([this.fallbackWarning(error), ...result.warnings]),
        ).slice(0, 12),
      };
    }

    const draft = this.normalizeResult(result, context);
    const tool = this.toolCatalog.resolve(
      input.scope,
      'fill_data_binding_draft',
    );
    const toolInput = this.fitToolInput({
      schemaVersion: 'glrich.data-binding-draft/v1',
      applyMode: 'review_only',
      target: {
        projectId: input.projectId || '',
        pageUid: input.pageUid || '',
        componentId: context.componentId,
        componentName: context.componentName,
        componentType: context.componentType,
        baseRevision: input.baseRevision || 0,
        baseBindingHash: context.baseBindingHash,
      },
      draft,
    });
    this.toolCatalog.validateInput(tool, toolInput);

    return {
      version: 1,
      summary:
        draft.source === 'ai'
          ? `已生成 ${draft.bindings.filter((item) => item.source).length} 项数据绑定草稿，置信度 ${Math.round(draft.confidence * 100)}%，请审核后应用。`
          : `AI 暂不可用，已用本地规则生成 ${draft.bindings.filter((item) => item.source).length} 项绑定草稿，请重点核对字段映射。`,
      steps: [
        {
          key: 'step-1',
          title: '生成组件数据绑定草稿',
          toolName: this.toolCatalog.toolName(input.scope, tool),
          riskLevel: AgentRiskLevel.DRAFT,
          dependsOn: [],
          requiresConfirmation: false,
          executionTarget: 'client',
          input: toolInput,
        },
      ],
    };
  }

  private toMatchDto(
    context: AgentDataBindingReference,
    userInput: string,
  ): AIDataTransformMatchDto {
    return {
      rawResponse: {},
      sourceData: {},
      componentDefaultData: {},
      component: {
        id: context.componentId,
        name: context.componentName,
        type: context.componentType,
      },
      sourceFields: context.sourceFields,
      templateTargets: context.templateTargets,
      currentConfig: {
        templateBinding: {
          enabled: true,
          sourcePath: context.sourcePath || '',
          template: {},
          bindings: context.currentBindings || [],
        },
      },
      userPrompt:
        [userInput.trim(), context.userPrompt?.trim()]
          .filter(Boolean)
          .join('\n') || '只绑定能够明确对应的接口字段和组件槽位。',
    };
  }

  private sanitizeContext(
    context: AgentDataBindingReference,
  ): AgentDataBindingReference {
    const sourceFields = context.sourceFields
      .filter((item) => this.isSafePath(item.path))
      .slice(0, 100)
      .map((item) => ({
        path: item.path.trim().slice(0, 256),
        label: String(item.label || item.path)
          .trim()
          .slice(0, 256),
      }));
    const sourceSet = new Set(sourceFields.map((item) => item.path));
    const templateTargets = context.templateTargets
      .filter((item) => this.isSafePath(item.target))
      .slice(0, 100)
      .map((item) => ({
        target: item.target.trim().slice(0, 256),
        label: String(item.label || item.target)
          .trim()
          .slice(0, 256),
      }));
    const targetSet = new Set(templateTargets.map((item) => item.target));
    const currentBindings = (context.currentBindings || [])
      .filter(
        (item) =>
          targetSet.has(item.target) &&
          (!item.source || sourceSet.has(item.source)),
      )
      .slice(0, 100)
      .map((item) => ({
        target: item.target,
        source: item.source,
        label: String(item.label || '').slice(0, 256),
        prefix: String(item.prefix || '').slice(0, 128),
        suffix: String(item.suffix || '').slice(0, 128),
      }));

    return {
      componentId: context.componentId.trim().slice(0, 128),
      componentName: context.componentName.trim().slice(0, 160),
      componentType: context.componentType.trim().slice(0, 128),
      baseBindingHash: context.baseBindingHash,
      sourcePath: String(context.sourcePath || '')
        .trim()
        .slice(0, 512),
      sourceFields,
      templateTargets,
      currentBindings,
      userPrompt: String(context.userPrompt || '')
        .trim()
        .slice(0, 2000),
    };
  }

  private normalizeResult(
    result: BindingResult,
    context: AgentDataBindingReference,
  ) {
    const sourceSet = new Set(context.sourceFields.map((item) => item.path));
    const targetSet = new Set(
      context.templateTargets.map((item) => item.target),
    );
    const labels = new Map(
      context.templateTargets.map((item) => [item.target, item.label || '']),
    );
    const rawBindings = result.transformConfig?.templateBinding?.bindings;
    const bindings = (Array.isArray(rawBindings) ? rawBindings : [])
      .map((item) => this.toRecord(item))
      .filter((item) => targetSet.has(this.safeString(item.target)))
      .slice(0, 100)
      .map((item) => {
        const target = this.safeString(item.target);
        const source = this.safeString(item.source);
        return {
          target,
          label: (
            this.safeString(item.label) ||
            labels.get(target) ||
            target
          ).slice(0, 256),
          source: sourceSet.has(source) ? source : '',
          prefix: this.safeString(item.prefix).slice(0, 128),
          suffix: this.safeString(item.suffix).slice(0, 128),
          fallback: this.safeFallback(item.fallback),
        };
      });
    const returnedTargets = new Set(bindings.map((item) => item.target));
    for (const target of context.templateTargets) {
      if (bindings.length >= 100 || returnedTargets.has(target.target))
        continue;
      bindings.push({
        target: target.target,
        label: target.label || target.target,
        source: '',
        prefix: '',
        suffix: '',
        fallback: '',
      });
    }

    return {
      sourcePath: context.sourcePath || '',
      sourceFields: context.sourceFields,
      bindings,
      confidence: this.clamp(result.confidence),
      reason: this.safeString(result.reason).slice(0, 500),
      warnings: Array.isArray(result.warnings)
        ? result.warnings.map((item) => String(item).slice(0, 500)).slice(0, 12)
        : [],
      source: result.source === 'ai' ? ('ai' as const) : ('fallback' as const),
    };
  }

  private safeFallback(value: unknown): string | number | boolean {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'boolean') return value;
    return typeof value === 'string' ? value.slice(0, 256) : '';
  }

  private clamp(value: unknown): number {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(1, Math.max(0, number)) : 0;
  }

  private isSafePath(value: string): boolean {
    const path = String(value || '').trim();
    return (
      path.length > 0 &&
      path.length <= 256 &&
      !this.hasForbiddenPathSegment(path) &&
      !this.hasControlCharacters(path)
    );
  }

  private hasControlCharacters(value: string): boolean {
    return Array.from(value).some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127;
    });
  }

  private hasForbiddenPathSegment(value: string): boolean {
    return value
      .replaceAll('[', '.')
      .replaceAll(']', '.')
      .split('.')
      .some((segment) => FORBIDDEN_PATH_SEGMENTS.has(segment.toLowerCase()));
  }

  private safeString(value: unknown): string {
    return typeof value === 'string' ? value : '';
  }

  private toRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  }

  private toBindingResult(value: unknown): BindingResult {
    const root = this.toRecord(value);
    const transformConfig = this.toRecord(root.transformConfig);
    const templateBinding = this.toRecord(transformConfig.templateBinding);
    return {
      transformConfig: {
        templateBinding: {
          bindings: Array.isArray(templateBinding.bindings)
            ? templateBinding.bindings
            : [],
        },
      },
      confidence: root.confidence,
      reason: root.reason,
      warnings: Array.isArray(root.warnings)
        ? root.warnings
            .filter((item): item is string => typeof item === 'string')
            .slice(0, 12)
        : [],
      source: root.source,
    };
  }

  private fallbackWarning(error: unknown): string {
    const code =
      error instanceof AgentProviderGatewayError
        ? error.code
        : 'AI_PROVIDER_ERROR';
    return `AI 匹配暂不可用（${code}），已使用本地字段规则生成草稿。`;
  }

  private fitToolInput<
    T extends {
      draft: {
        sourceFields: Array<{ path: string; label?: string }>;
        bindings: Array<Record<string, unknown>>;
        warnings: string[];
      };
    },
  >(input: T): T {
    const warning = '字段或槽位数量较多，草稿已按 Agent 单步大小限制截断。';
    let truncated = false;
    while (Buffer.byteLength(JSON.stringify(input), 'utf8') > 30 * 1024) {
      if (input.draft.bindings.length > 1) {
        input.draft.bindings.pop();
        truncated = true;
        continue;
      }
      if (input.draft.sourceFields.length > 1) {
        input.draft.sourceFields.pop();
        truncated = true;
        continue;
      }
      break;
    }
    if (truncated && !input.draft.warnings.includes(warning)) {
      input.draft.warnings = [warning, ...input.draft.warnings].slice(0, 12);
      while (Buffer.byteLength(JSON.stringify(input), 'utf8') > 30 * 1024) {
        if (input.draft.sourceFields.length > 1) {
          input.draft.sourceFields.pop();
        } else if (input.draft.bindings.length > 1) {
          input.draft.bindings.pop();
        } else {
          break;
        }
      }
    }
    return input;
  }
}
