import type { AccessDefinition as DataAccessItem, HttpConfig, HttpPair as HttpKeyValueItem } from '../api/access'
import { sha256Text } from '../core/hash'

export const AGENT_HTTP_ACCESS_DRAFT_TOOL = 'data.fill_http_access_draft'
export const AGENT_HTTP_ACCESS_DRAFT_SCHEMA = 'glrich.http-access-draft/v1'

export interface AgentHttpAccessDraft {
  accessCode: string
  accessName: string
  httpConfig: HttpConfig
  inputParams: NonNullable<DataAccessItem['inputParams']>
  outputFields: NonNullable<DataAccessItem['outputFields']>
  resultType: 'list' | 'object'
  confidence: number
  warnings: string[]
  source: 'ai' | 'fallback'
}

export interface AgentHttpAccessDraftEnvelope {
  schemaVersion: typeof AGENT_HTTP_ACCESS_DRAFT_SCHEMA
  applyMode: 'review_only'
  draft: AgentHttpAccessDraft
}

const METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE'])
const BODY_TYPES = new Set(['none', 'json', 'form-urlencoded', 'raw'])
const VALUE_TYPES = new Set(['string', 'number', 'boolean', 'object', 'array'])
const SENSITIVE_KEY = /authorization|token|api[-_]?key|client[-_]?secret|secret|cookie|session|password|credential/i
const ENV_REFERENCE = /\{\{\s*env(?:\.[^{}]*)?\s*\}\}/i

function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Agent HTTP 草稿字段 ${field} 无效`)
  }
  return value as Record<string, unknown>
}

function text(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function numberValue(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function hasControlCharacters(value: string) {
  return Array.from(value).some(character => {
    const code = character.charCodeAt(0)
    return code <= 31 || code === 127
  })
}

function secretPlaceholder(key: string) {
  if (/authorization/i.test(key)) return 'Bearer {{env.DATA_ACCESS_API_TOKEN}}'
  return /token|session|cookie/i.test(key)
    ? '{{env.DATA_ACCESS_API_TOKEN}}'
    : '{{env.DATA_ACCESS_API_KEY}}'
}

function redactSecrets(value: unknown, maxLength: number) {
  return text(value, maxLength)
    .replace(/\{\{\s*env(?:\.[^{}]*)?\s*\}\}/gi, '[REMOVED_ENV_REFERENCE]')
    .replace(
      /((?:authorization|proxy-authorization|cookie|set-cookie|x-api-key|api-key|x-auth-token)\s*:\s*)[^\r\n'"]+/gi,
      '$1[REDACTED]'
    )
    .replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/gi, '$1[REDACTED]@')
    .replace(
      /([?&](?:token|api[-_]?key|secret|password|session|cookie)=)[^&#\s]+/gi,
      '$1[REDACTED]'
    )
    .replace(/(bearer\s+)[a-z0-9._~+/=-]+/gi, '$1[REDACTED]')
}

function sanitizeItems(value: unknown, field: string): HttpKeyValueItem[] {
  if (value === undefined) return []
  if (!Array.isArray(value) || value.length > 30) throw new Error(`Agent HTTP 草稿字段 ${field} 无效`)
  return value.map((entry, index) => {
    const item = asRecord(entry, `${field}[${index}]`)
    const key = text(item.key, 128)
    if (!key) throw new Error(`Agent HTTP 草稿字段 ${field}[${index}].key 不能为空`)
    if (ENV_REFERENCE.test(key) || hasControlCharacters(key)) {
      throw new Error(`Agent HTTP 草稿字段 ${field}[${index}].key 不安全`)
    }
    if (field === 'headers' && !/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(key)) {
      throw new Error(`Agent HTTP 草稿字段 ${field}[${index}].key 格式无效`)
    }
    const secret = item.secret === true || SENSITIVE_KEY.test(key)
    return {
      key,
      value: secret ? secretPlaceholder(key) : redactSecrets(item.value, 1024),
      enabled: item.enabled !== false,
      secret
    }
  })
}

function sanitizeDefaultValue(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value
  if (typeof value === 'string') return redactSecrets(value, 512)
  if (typeof value === 'number' || typeof value === 'boolean') return value
  if (Array.isArray(value)) return value.slice(0, 20).map(item => sanitizeDefaultValue(item, depth + 1))
  if (typeof value !== 'object') return undefined
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !['__proto__', 'prototype', 'constructor'].includes(key) && !SENSITIVE_KEY.test(key))
      .slice(0, 20)
      .map(([key, child]) => [key, sanitizeDefaultValue(child, depth + 1)])
  )
}

function sanitizeInputParams(value: unknown): AgentHttpAccessDraft['inputParams'] {
  if (!Array.isArray(value) || value.length > 60) throw new Error('Agent HTTP 草稿 inputParams 无效')
  return value.map((entry, index) => {
    const item = asRecord(entry, `inputParams[${index}]`)
    const name = text(item.name, 128)
    if (!name) throw new Error(`Agent HTTP 草稿 inputParams[${index}].name 不能为空`)
    if (ENV_REFERENCE.test(name) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      throw new Error(`Agent HTTP 草稿 inputParams[${index}].name 格式无效`)
    }
    const type = text(item.type, 32).toLowerCase()
    return {
      name,
      type: VALUE_TYPES.has(type) ? type : 'string',
      required: item.required === true,
      defaultValue: SENSITIVE_KEY.test(name) ? undefined : sanitizeDefaultValue(item.defaultValue),
      description: text(item.description, 256),
      valueSource: 'manual' as const,
      controlType: type === 'number' ? ('number' as const) : type === 'boolean' ? ('switch' as const) : ('input' as const)
    }
  })
}

function sanitizeOutputFields(value: unknown): AgentHttpAccessDraft['outputFields'] {
  if (!Array.isArray(value) || value.length > 80) throw new Error('Agent HTTP 草稿 outputFields 无效')
  return value.map((entry, index) => {
    const field = asRecord(entry, `outputFields[${index}]`)
    const name = text(field.name, 128)
    if (!name) throw new Error(`Agent HTTP 草稿 outputFields[${index}].name 不能为空`)
    const type = text(field.type, 32).toLowerCase()
    return {
      name,
      type: VALUE_TYPES.has(type) ? type : 'string',
      alias: text(field.alias, 128) || name,
      description: text(field.description, 256)
    }
  })
}

function sanitizeUrl(value: unknown) {
  const url = redactSecrets(value, 2048)
  if (!url) return ''
  if (!/^https?:\/\//i.test(url)) throw new Error('Agent HTTP 草稿 URL 只允许 http/https')
  return url.replace(/(https?:\/\/)[^\s/@:]+:[^\s/@]+@/i, '$1[REDACTED]@')
}

export function normalizeAgentHttpAccessDraftInput(input: Record<string, unknown>): AgentHttpAccessDraftEnvelope {
  if (input.schemaVersion !== AGENT_HTTP_ACCESS_DRAFT_SCHEMA || input.applyMode !== 'review_only') {
    throw new Error('Agent HTTP 草稿协议版本或应用模式无效')
  }
  const raw = asRecord(input.draft, 'draft')
  const rawConfig = asRecord(raw.httpConfig, 'draft.httpConfig')
  const method = text(rawConfig.method, 10).toUpperCase()
  const bodyType = text(rawConfig.bodyType, 32)
  const accessCode = text(raw.accessCode, 100)
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '')
  const warnings = Array.isArray(raw.warnings)
    ? raw.warnings.slice(0, 12).map(item => redactSecrets(item, 500)).filter(Boolean)
    : []

  return {
    schemaVersion: AGENT_HTTP_ACCESS_DRAFT_SCHEMA,
    applyMode: 'review_only',
    draft: {
      accessCode: accessCode.startsWith('acc_') ? accessCode : `acc_${accessCode || 'http_api'}`,
      accessName: text(raw.accessName, 100) || 'HTTP 接入',
      httpConfig: {
        method: (METHODS.has(method) ? method : 'GET') as HttpConfig['method'],
        url: sanitizeUrl(rawConfig.url),
        headers: sanitizeItems(rawConfig.headers, 'headers'),
        queryParams: sanitizeItems(rawConfig.queryParams, 'queryParams'),
        bodyType: (BODY_TYPES.has(bodyType) ? bodyType : 'none') as NonNullable<HttpConfig['bodyType']>,
        bodyText: redactSecrets(rawConfig.bodyText, 4000),
        bodyParams: sanitizeItems(rawConfig.bodyParams, 'bodyParams'),
        responsePath: redactSecrets(rawConfig.responsePath, 512),
        timeoutMs: Math.min(60000, Math.max(1, Math.round(numberValue(rawConfig.timeoutMs, 10000))))
      },
      inputParams: sanitizeInputParams(raw.inputParams),
      outputFields: sanitizeOutputFields(raw.outputFields),
      resultType: raw.resultType === 'object' ? 'object' : 'list',
      confidence: Math.min(1, Math.max(0, numberValue(raw.confidence, 0))),
      warnings,
      source: raw.source === 'ai' ? 'ai' : 'fallback'
    }
  }
}

export async function hashAgentHttpAccessDraft(envelope: AgentHttpAccessDraftEnvelope) {
  return sha256Text(JSON.stringify(envelope))
}
