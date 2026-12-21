import type { DataTransformTemplateBindingConfig, DataTransformTemplateBindingItem } from '@w3d/screen-core/data'
import { sha256Text } from '../../core/hash'

export const AGENT_DATA_BINDING_DRAFT_SCHEMA = 'glrich.data-binding-draft/v1'
export const AGENT_DATA_BINDING_DRAFT_TOOLS = new Set([
  'chart.fill_data_binding_draft',
  'page.fill_data_binding_draft'
])

export interface AgentDataBindingSourceField {
  path: string
  label?: string
}

export interface AgentDataBindingPlanningContext {
  projectId: string
  pageUid: string
  componentId: string
  componentName: string
  componentType: string
  baseRevision: number
  baseBindingHash: string
  sourcePath?: string
  sourceFields: AgentDataBindingSourceField[]
  templateTargets: Array<{ target: string; label?: string }>
  currentBindings?: Array<Pick<DataTransformTemplateBindingItem, 'target' | 'source' | 'label' | 'prefix' | 'suffix'>>
  userPrompt?: string
  createdAt: number
}

export interface AgentDataBindingDraftTarget {
  projectId: string
  pageUid: string
  componentId: string
  componentName: string
  componentType: string
  baseRevision: number
  baseBindingHash: string
}

export interface AgentDataBindingDraft {
  sourcePath: string
  sourceFields: AgentDataBindingSourceField[]
  bindings: DataTransformTemplateBindingItem[]
  confidence: number
  reason: string
  warnings: string[]
  source: 'ai' | 'fallback'
}

export interface AgentDataBindingDraftEnvelope {
  schemaVersion: typeof AGENT_DATA_BINDING_DRAFT_SCHEMA
  applyMode: 'review_only'
  target: AgentDataBindingDraftTarget
  draft: AgentDataBindingDraft
}

const FORBIDDEN_PATH_SEGMENTS = new Set(['__proto__', 'prototype', 'constructor'])

function record(value: unknown, name: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Agent 数据绑定草稿字段 ${name} 无效`)
  }
  return value as Record<string, unknown>
}

function text(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function safePath(value: unknown, name: string) {
  const path = text(value, 256)
  if (!path || hasForbiddenPathSegment(path) || hasControlCharacters(path)) {
    throw new Error(`Agent 数据绑定草稿字段 ${name} 不安全`)
  }
  return path
}

function hasForbiddenPathSegment(value: string) {
  return value
    .replaceAll('[', '.')
    .replaceAll(']', '.')
    .split('.')
    .some(segment => FORBIDDEN_PATH_SEGMENTS.has(segment.toLowerCase()))
}

function hasControlCharacters(value: string) {
  return Array.from(value).some(character => {
    const code = character.charCodeAt(0)
    return code <= 31 || code === 127
  })
}

function finiteNumber(value: unknown, fallback: number) {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

function fallbackValue(value: unknown): string | number | boolean {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'boolean') return value
  return text(value, 256)
}

export function normalizeAgentDataBindingDraftInput(
  input: Record<string, unknown>
): AgentDataBindingDraftEnvelope {
  if (input.schemaVersion !== AGENT_DATA_BINDING_DRAFT_SCHEMA || input.applyMode !== 'review_only') {
    throw new Error('Agent 数据绑定草稿协议版本或应用模式无效')
  }
  const rawTarget = record(input.target, 'target')
  const rawDraft = record(input.draft, 'draft')
  const rawSources = Array.isArray(rawDraft.sourceFields) ? rawDraft.sourceFields : []
  const sourceFields = rawSources.slice(0, 100).map((value, index) => {
    const item = record(value, `sourceFields[${index}]`)
    const path = safePath(item.path, `sourceFields[${index}].path`)
    return { path, label: text(item.label, 256) || path }
  })
  const sourceSet = new Set(sourceFields.map(item => item.path))
  const rawBindings = Array.isArray(rawDraft.bindings) ? rawDraft.bindings : []
  const bindings = rawBindings.slice(0, 100).map((value, index) => {
    const item = record(value, `bindings[${index}]`)
    const target = safePath(item.target, `bindings[${index}].target`)
    const source = text(item.source, 256)
    return {
      target,
      label: text(item.label, 256) || target,
      source: sourceSet.has(source) ? source : '',
      prefix: text(item.prefix, 128),
      suffix: text(item.suffix, 128),
      fallback: fallbackValue(item.fallback)
    }
  })
  const baseBindingHash = text(rawTarget.baseBindingHash, 64)
  if (!/^[a-f0-9]{64}$/.test(baseBindingHash)) throw new Error('Agent 数据绑定草稿基准指纹无效')

  return {
    schemaVersion: AGENT_DATA_BINDING_DRAFT_SCHEMA,
    applyMode: 'review_only',
    target: {
      projectId: text(rawTarget.projectId, 64),
      pageUid: text(rawTarget.pageUid, 64),
      componentId: text(rawTarget.componentId, 128),
      componentName: text(rawTarget.componentName, 160),
      componentType: text(rawTarget.componentType, 128),
      baseRevision: Math.max(0, Math.round(finiteNumber(rawTarget.baseRevision, 0))),
      baseBindingHash
    },
    draft: {
      sourcePath: text(rawDraft.sourcePath, 512),
      sourceFields,
      bindings,
      confidence: Math.min(1, Math.max(0, finiteNumber(rawDraft.confidence, 0))),
      reason: text(rawDraft.reason, 500),
      warnings: Array.isArray(rawDraft.warnings)
        ? rawDraft.warnings.slice(0, 12).map(value => text(value, 500)).filter(Boolean)
        : [],
      source: rawDraft.source === 'ai' ? 'ai' : 'fallback'
    }
  }
}

function stableJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([left], [right]) =>
      left.localeCompare(right)
    )
    return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'undefined'
}

export async function hashDataBindingConfig(config?: DataTransformTemplateBindingConfig) {
  return sha256Text(stableJson(config || {}))
}

export async function hashAgentDataBindingDraft(envelope: AgentDataBindingDraftEnvelope) {
  return sha256Text(stableJson(envelope))
}
