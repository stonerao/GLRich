import { Injectable } from '@nestjs/common';
import { AIService } from '../ai/ai.service';
import { AgentPlanDefinition, AgentRunScope } from './agent.types';
import { AgentAttachment } from './entities/agent-attachment.entity';
import {
  AgentProviderGatewayError,
  AgentProviderGatewayService,
} from './agent-provider-gateway.service';
import { AgentToolCatalogService } from './agent-tool-catalog.service';

const HTTP_INTENT_PATTERN =
  /生成|创建|识别|解析|配置|草稿|接入|导入|转换|提取/i;
const HTTP_SOURCE_PATTERN =
  /\b(?:https?|curl|swagger|openapi|api)\b|接口(?:文档|地址|截图|说明|定义)|请求(?:示例|样例)|响应(?:示例|样例)|HTTP\s*(?:接口|请求|数据源|接入)/i;
const IMAGE_DATA_ACCESS_PATTERN = /数据接入|接口|API|请求|响应|截图/i;
const MAX_DOCUMENT_CHARACTERS = 30_000;
const MAX_PLAN_INPUT_BYTES = 30 * 1024;
const SENSITIVE_KEY_PATTERN =
  /authorization|token|api[-_]?key|client[-_]?secret|secret|cookie|session|password|credential/i;

type HttpAccessDraft = Awaited<
  ReturnType<AIService['analyzeHttpAccessDocument']>
>;
type HttpAccessItem = HttpAccessDraft['httpConfig']['headers'][number];

/** 将历史 HTTP 文档解析能力收敛为 Agent 的 DRAFT_ONLY typed tool。 */
@Injectable()
export class AgentHttpAccessDraftPlannerService {
  constructor(
    private readonly aiService: AIService,
    private readonly providerGateway: AgentProviderGatewayService,
    private readonly toolCatalog: AgentToolCatalogService,
  ) {}

  matches(
    scope: AgentRunScope,
    userInput: string,
    attachments: AgentAttachment[],
  ): boolean {
    if (scope !== AgentRunScope.DATA || !HTTP_INTENT_PATTERN.test(userInput)) {
      return false;
    }
    const sourceText = [
      userInput,
      ...attachments.map((item) => item.extractedText || ''),
    ]
      .join('\n')
      .slice(0, 60_000);
    if (HTTP_SOURCE_PATTERN.test(sourceText)) return true;
    return (
      attachments.some((item) => item.mimeType.startsWith('image/')) &&
      IMAGE_DATA_ACCESS_PATTERN.test(userInput)
    );
  }

  async createPlan(
    userInput: string,
    attachments: AgentAttachment[],
    imageDataUrls: string[],
  ): Promise<AgentPlanDefinition> {
    const documentText = this.redactSourceText(
      this.buildDocumentText(userInput, attachments),
    );
    let draft: HttpAccessDraft;

    try {
      draft = await this.providerGateway.executeWithPolicy(() =>
        this.aiService.analyzeHttpAccessDocument(
          { documentText },
          imageDataUrls,
          { throwOnProviderError: true },
        ),
      );
    } catch (error) {
      const fallback = await this.aiService.analyzeHttpAccessDocument(
        { documentText },
        [],
        { forceFallback: true },
      );
      draft = {
        ...fallback,
        warnings: Array.from(
          new Set([this.fallbackWarning(error), ...fallback.warnings]),
        ).slice(0, 12),
      };
    }

    const safeDraft = this.fitPlanSize(this.sanitizeDraft(draft));
    const tool = this.toolCatalog.resolve(
      AgentRunScope.DATA,
      'fill_http_access_draft',
    );
    const input = {
      schemaVersion: 'glrich.http-access-draft/v1',
      applyMode: 'review_only',
      draft: safeDraft,
    };
    this.toolCatalog.validateInput(tool, input);
    return {
      version: 1,
      summary:
        draft.source === 'ai'
          ? `已生成 HTTP 数据接入草稿，置信度 ${Math.round(draft.confidence * 100)}%，请审核后创建。`
          : 'AI 暂不可用，已用本地规则生成 HTTP 数据接入草稿，请重点核对 URL、参数和返回字段。',
      steps: [
        {
          key: 'step-1',
          title: '生成 HTTP 数据接入草稿',
          toolName: this.toolCatalog.toolName(AgentRunScope.DATA, tool),
          riskLevel: tool.riskLevel,
          dependsOn: [],
          requiresConfirmation: tool.requiresConfirmation,
          executionTarget: tool.executionTarget,
          input,
        },
      ],
    };
  }

  private buildDocumentText(
    userInput: string,
    attachments: AgentAttachment[],
  ): string {
    const sections = [`用户明确要求：\n${userInput.trim()}`];
    for (const attachment of attachments) {
      const content = String(attachment.extractedText || '').trim();
      if (!content) continue;
      sections.push(`附件 ${attachment.originalName}：\n${content}`);
    }
    return sections.join('\n\n').slice(0, MAX_DOCUMENT_CHARACTERS);
  }

  private fallbackWarning(error: unknown): string {
    const code =
      error instanceof AgentProviderGatewayError
        ? error.code
        : 'AI_PROVIDER_ERROR';
    return `AI 识别暂不可用（${code}），已使用本地规则生成基础草稿。`;
  }

  /** 原始接口文档在送往外部 Provider 前先剔除常见凭据。 */
  private redactSourceText(value: string): string {
    return value
      .replace(
        /((?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key|x-auth-token)\s*:\s*)[^\r\n'"]+/gi,
        '$1[REDACTED]',
      )
      .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[REDACTED]@')
      .replace(
        /([?&](?:token|api[-_]?key|secret|password|session|cookie)=)[^&#\s]+/gi,
        '$1[REDACTED]',
      )
      .replace(/(bearer\s+)[a-z0-9._~+/=-]+/gi, '$1[REDACTED]')
      .replace(
        /(["']?(?:authorization|token|api[-_]?key|client[-_]?secret|secret|password|session|cookie)["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^,\s;}\r\n]+)/gi,
        '$1[REDACTED]',
      );
  }

  /** 计划与 Step 永不保存真实凭据；敏感值统一转换为环境变量占位。 */
  private sanitizeDraft(draft: HttpAccessDraft): HttpAccessDraft {
    const removedEnvironmentReferences =
      this.hasUntrustedEnvironmentReferences(draft);
    const headers = this.sanitizeItems(draft.httpConfig.headers, 30, 'header');
    const queryParams = this.sanitizeItems(
      draft.httpConfig.queryParams,
      30,
      'query',
    );
    const bodyParams = this.sanitizeItems(
      draft.httpConfig.bodyParams,
      30,
      'body',
    );
    const url = this.clip(
      this.stripUntrustedEnvironmentReferences(draft.httpConfig.url),
      2_048,
    );
    const bodyText = this.clip(
      this.stripUntrustedEnvironmentReferences(draft.httpConfig.bodyText),
      4_000,
    );
    const requiresEnvironmentSecret =
      [...headers, ...queryParams, ...bodyParams].some((item) => item.secret) ||
      url.includes('[REDACTED]') ||
      bodyText.includes('[REDACTED]');
    return {
      ...draft,
      accessCode: this.clip(draft.accessCode, 100),
      accessName: this.clip(draft.accessName, 100),
      httpConfig: {
        ...draft.httpConfig,
        url,
        headers,
        queryParams,
        bodyText,
        bodyParams,
        responsePath: this.clip(
          this.stripUntrustedEnvironmentReferences(
            draft.httpConfig.responsePath,
          ),
          512,
        ),
      },
      inputParams: draft.inputParams.slice(0, 60).map((item, index) => ({
        ...item,
        name: this.sanitizeParameterName(item.name, index),
        defaultValue: SENSITIVE_KEY_PATTERN.test(item.name)
          ? undefined
          : this.sanitizeUnknown(item.defaultValue, item.name, 0),
        description: this.clip(item.description || '', 256),
      })),
      outputFields: draft.outputFields.slice(0, 80).map((field) => ({
        ...field,
        name: this.clip(field.name, 128),
        alias: this.clip(field.alias || '', 128),
        description: this.clip(field.description || '', 256),
      })),
      warnings: Array.from(
        new Set([
          ...(requiresEnvironmentSecret
            ? [
                '检测到敏感凭据，草稿已替换为环境变量占位，请在服务端安全配置对应变量。',
              ]
            : []),
          ...(removedEnvironmentReferences
            ? [
                '检测到资料中夹带的环境变量引用，已从非敏感字段、参数名或键名中移除，请重点核对草稿。',
              ]
            : []),
          ...draft.warnings.map((warning) =>
            this.clip(this.stripUntrustedEnvironmentReferences(warning), 500),
          ),
        ]),
      ).slice(0, 12),
    };
  }

  private sanitizeItems(
    items: HttpAccessItem[],
    limit: number,
    usage: 'header' | 'query' | 'body',
  ) {
    return items.slice(0, limit).flatMap((item) => {
      if (this.hasEnvironmentReference(item.key)) return [];
      const key = this.clip(item.key, 128);
      if (!key || this.hasControlCharacters(key)) return [];
      if (usage === 'header' && !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(key)) {
        return [];
      }
      const secret = item.secret === true || SENSITIVE_KEY_PATTERN.test(key);
      return [
        {
          ...item,
          key,
          value: secret
            ? this.secretPlaceholder(key)
            : this.clip(
                this.stripUntrustedEnvironmentReferences(item.value),
                1_024,
              ),
          secret,
        },
      ];
    });
  }

  private sanitizeUnknown(value: unknown, key: string, depth: number): unknown {
    if (depth > 4 || SENSITIVE_KEY_PATTERN.test(key)) return undefined;
    if (typeof value === 'string') {
      return this.clip(this.stripUntrustedEnvironmentReferences(value), 512);
    }
    if (Array.isArray(value)) {
      return value
        .slice(0, 20)
        .map((item) => this.sanitizeUnknown(item, key, depth + 1));
    }
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(
          ([entryKey]) =>
            !['__proto__', 'prototype', 'constructor'].includes(entryKey),
        )
        .slice(0, 20)
        .map(([entryKey, child]) => [
          entryKey,
          this.sanitizeUnknown(child, entryKey, depth + 1),
        ]),
    );
  }

  private fitPlanSize(draft: HttpAccessDraft): HttpAccessDraft {
    if (this.jsonBytes(draft) <= MAX_PLAN_INPUT_BYTES) return draft;
    const truncatedWarning =
      '草稿内容超过 Agent 单步大小限制，部分字段已截断，请创建前核对。';
    const compact = {
      ...draft,
      httpConfig: {
        ...draft.httpConfig,
        headers: draft.httpConfig.headers.slice(0, 10),
        queryParams: draft.httpConfig.queryParams.slice(0, 10),
        bodyParams: draft.httpConfig.bodyParams.slice(0, 10),
        bodyText: this.clip(draft.httpConfig.bodyText, 2_000),
      },
      inputParams: draft.inputParams.slice(0, 20),
      outputFields: draft.outputFields.slice(0, 40),
      warnings: Array.from(
        new Set([truncatedWarning, ...draft.warnings]),
      ).slice(0, 6),
    };
    if (this.jsonBytes(compact) <= MAX_PLAN_INPUT_BYTES) return compact;
    return {
      ...compact,
      httpConfig: {
        ...compact.httpConfig,
        headers: compact.httpConfig.headers.slice(0, 5).map((item) => ({
          ...item,
          value: this.clip(item.value, 256),
        })),
        queryParams: compact.httpConfig.queryParams
          .slice(0, 5)
          .map((item) => ({ ...item, value: this.clip(item.value, 256) })),
        bodyParams: compact.httpConfig.bodyParams
          .slice(0, 5)
          .map((item) => ({ ...item, value: this.clip(item.value, 256) })),
        bodyText: this.clip(compact.httpConfig.bodyText, 1_000),
      },
      inputParams: compact.inputParams.slice(0, 10).map((item) => ({
        ...item,
        defaultValue: undefined,
        description: '',
      })),
      outputFields: compact.outputFields.slice(0, 20).map((field) => ({
        ...field,
        description: '',
      })),
      warnings: Array.from(
        new Set([truncatedWarning, ...compact.warnings]),
      ).slice(0, 4),
    };
  }

  private secretPlaceholder(key: string): string {
    if (/authorization/i.test(key)) {
      return 'Bearer {{env.DATA_ACCESS_API_TOKEN}}';
    }
    return /token|session|cookie/i.test(key)
      ? '{{env.DATA_ACCESS_API_TOKEN}}'
      : '{{env.DATA_ACCESS_API_KEY}}';
  }

  private sanitizeParameterName(value: string, index: number): string {
    const normalized = this.stripUntrustedEnvironmentReferences(value)
      .replace(/[^A-Za-z0-9_]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 128);
    if (!normalized) return `param_${index + 1}`;
    return /^[A-Za-z_]/.test(normalized) ? normalized : `param_${normalized}`;
  }

  private hasUntrustedEnvironmentReferences(draft: HttpAccessDraft): boolean {
    const items = [
      ...draft.httpConfig.headers,
      ...draft.httpConfig.queryParams,
      ...draft.httpConfig.bodyParams,
    ];
    return (
      [
        draft.httpConfig.url,
        draft.httpConfig.bodyText,
        draft.httpConfig.responsePath,
        ...draft.warnings,
        ...items.map((item) => item.key),
        ...items
          .filter(
            (item) =>
              item.secret !== true && !SENSITIVE_KEY_PATTERN.test(item.key),
          )
          .map((item) => item.value),
        ...draft.inputParams.map((item) => item.name),
      ].some((value) => this.hasEnvironmentReference(value)) ||
      draft.inputParams.some((item) =>
        this.unknownHasEnvironmentReference(item.defaultValue, 0),
      )
    );
  }

  private unknownHasEnvironmentReference(
    value: unknown,
    depth: number,
  ): boolean {
    if (depth > 4 || value === null || value === undefined) return false;
    if (typeof value === 'string') return this.hasEnvironmentReference(value);
    if (Array.isArray(value)) {
      return value
        .slice(0, 20)
        .some((item) => this.unknownHasEnvironmentReference(item, depth + 1));
    }
    if (typeof value !== 'object') return false;
    return Object.entries(value as Record<string, unknown>)
      .slice(0, 20)
      .some(
        ([key, child]) =>
          this.hasEnvironmentReference(key) ||
          this.unknownHasEnvironmentReference(child, depth + 1),
      );
  }

  private hasEnvironmentReference(value: unknown): boolean {
    return (
      typeof value === 'string' && /\{\{\s*env(?:\.[^{}]*)?\s*\}\}/i.test(value)
    );
  }

  private hasControlCharacters(value: string): boolean {
    return Array.from(value).some((character) => {
      const code = character.charCodeAt(0);
      return code <= 31 || code === 127;
    });
  }

  private stripUntrustedEnvironmentReferences(value: string): string {
    return this.redactSourceText(value).replace(
      /\{\{\s*env(?:\.[^{}]*)?\s*\}\}/gi,
      '[REMOVED_ENV_REFERENCE]',
    );
  }

  private clip(value: string, maxLength: number): string {
    return String(value || '')
      .trim()
      .slice(0, maxLength);
  }

  private jsonBytes(value: unknown): number {
    return Buffer.byteLength(JSON.stringify(value), 'utf8');
  }
}
