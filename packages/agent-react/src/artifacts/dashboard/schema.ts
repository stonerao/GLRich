/**
 * 当前页驾驶舱草稿契约（与后端 dashboard-layout-compiler 输出对应）。
 *
 * 遵循本仓库既有 Agent 草稿的本地契约模式（componentCombinationDraft.ts 等）：
 * 类型 + 运行时守卫 + 稳定哈希。后端只产出语义化的组件补丁；
 * 真实组件默认配置由前端 createComponent 构造后叠加补丁。
 */

import { sceneRecipeDomainSchema } from '@w3d/contracts/schemas'
import { sha256Text } from '../../core/hash'

export const AGENT_CHART_DASHBOARD_DRAFT_SCHEMA = 'glrich.chart-dashboard-draft/v1'
export const AGENT_CHART_DASHBOARD_DRAFT_TOOL = 'chart.fill_dashboard_draft'

export type AgentDashboardDataMode = 'pending' | 'sample'
export type AgentDashboardLayoutMode = 'standard' | 'digital-twin'
export type AgentDashboardPriority = 'primary' | 'secondary' | 'supporting'

/**
 * 设计方案摘要（后端配方层产出）。
 * 用于预览卡片展示"这次用的是哪套配方/主题/密度"，也便于把问题定位到配方。
 */
export interface AgentDashboardDesign {
  archetype: string
  visualPreset: string
  density: string
}

export interface AgentDashboardDraftComponent {
  children?: AgentDashboardDraftComponent[]
  containerSlot?: string
  key: string
  componentType: string
  name: string
  attr: { x: number; y: number; w: number; h: number; zIndex: number }
  /** 待接入模式补丁 */
  option: Record<string, unknown>
  /** 示例模式补丁；纯容器/标题类组件可缺省 */
  sampleOption?: Record<string, unknown>
}

export interface AgentDashboardPeriod {
  timeZone?: string
  explicit?: boolean
  label: string
  start: string
  end: string
  dayCount: number
}

export interface AgentDashboardDraft {
  generationMode?: 'template' | 'compose'
  templateReference?: AgentLayoutReference
  layoutReference?: AgentLayoutReference
  background?: string
  source: 'ai' | 'fallback'
  replaceCurrent: boolean
  defaultDataMode: AgentDashboardDataMode
  /** 布局模式：digital-twin 时组件数组第一项是 W3DEditor 三维底座 */
  layout: AgentDashboardLayoutMode
  /** digital-twin 三维场景来源：reuse=复用页面现有场景；empty=空底座 */
  scene: { source: 'reuse' | 'empty' | 'generated'; operation?: 'update' | 'create'; targetComponentId?: string; recipe?: import('@w3d/contracts/schemas').SceneRecipeSpec; mergeMode?: 'merge' | 'replace' }
  /** 使用的设计方案（配方 + 主题 + 密度） */
  design: AgentDashboardDesign
  summary: string
  warnings: string[]
  period: AgentDashboardPeriod
  canvas: { width: number; height: number }
  modules: Array<{
    id: string
    kind: string
    title: string
    /** 语义角色：质量报告与修复建议用它定位模块，不用下标 */
    role: string
    priority: AgentDashboardPriority
  }>
  components: AgentDashboardDraftComponent[]
}

export interface AgentDashboardDraftEnvelope {
  schemaVersion: typeof AGENT_CHART_DASHBOARD_DRAFT_SCHEMA
  applyMode: 'review_only'
  target: {
    projectId: string
    pageUid: string
    baseProjectRevision: number | null
    pageEmpty: boolean
    baseContentHash: string
    canvas: { width: number; height: number }
    baseCanvas?: { width: number; height: number }
  }
  draft: AgentDashboardDraft
}

const MAX_COMPONENTS = 128

export interface AgentLayoutReference {
  family: 'ocean' | 'central' | 'minimal'
  key: string
  name: string
  version: number
  contentHash: string
  catalogVersion: string
  componentCount: number
}

function normalizeReference(value: unknown): AgentLayoutReference | undefined {
  if (value === undefined) return undefined
  const reference = record(value, 'layoutReference')
  if (!['ocean', 'central', 'minimal'].includes(String(reference.family)) ||
    !/^[a-f0-9]{64}$/.test(String(reference.contentHash)) || !/^[a-f0-9]{64}$/.test(String(reference.catalogVersion)) ||
    !Number.isInteger(reference.version) || Number(reference.version) < 1) throw new Error('布局引用无效')
  return { family: reference.family as AgentLayoutReference['family'], key: text(reference.key, 128), name: text(reference.name, 120),
    version: Number(reference.version), contentHash: String(reference.contentHash), catalogVersion: String(reference.catalogVersion),
    componentCount: Number(reference.componentCount) }
}

function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Agent 驾驶舱草稿字段 ${field} 无效`)
  }
  return value as Record<string, unknown>
}

function text(value: unknown, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : ''
}

function numberOf(value: unknown): number {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}

function normalizeAttr(value: unknown, canvas: { width: number; height: number }) {
  const attr = record(value, 'attr')
  const clampX = Math.min(Math.max(0, numberOf(attr.x)), canvas.width)
  const clampY = Math.min(Math.max(0, numberOf(attr.y)), canvas.height)
  return {
    x: Math.round(clampX),
    y: Math.round(clampY),
    w: Math.max(20, Math.round(numberOf(attr.w))),
    h: Math.max(20, Math.round(numberOf(attr.h))),
    zIndex: Math.round(numberOf(attr.zIndex))
  }
}

function normalizeComponent(value: unknown, canvas: { width: number; height: number }, depth = 0): AgentDashboardDraftComponent | null {
  if (depth > 6) throw new Error('草稿组件层级过深')
  const component = record(value, 'component')
  const componentType = text(component.componentType, 64)
  if (!componentType) return null
  const normalized: AgentDashboardDraftComponent = {
    key: text(component.key, 64) || componentType,
    componentType,
    name: text(component.name, 120) || componentType,
    attr: normalizeAttr(component.attr, canvas),
    option: record(component.option, 'option')
  }
  if (component.containerSlot) normalized.containerSlot = text(component.containerSlot, 64)
  if (component.sampleOption && typeof component.sampleOption === 'object' && !Array.isArray(component.sampleOption)) {
    normalized.sampleOption = component.sampleOption as Record<string, unknown>
  }
  if (Array.isArray(component.children)) normalized.children = component.children
    .map(child => normalizeComponent(child, { width: normalized.attr.w, height: normalized.attr.h }, depth + 1))
    .filter((child): child is AgentDashboardDraftComponent => Boolean(child))
  return normalized
}

function normalizeDraft(value: unknown, canvas: { width: number; height: number }): AgentDashboardDraft {
  const draft = record(value, 'draft')
  const rawComponents = Array.isArray(draft.components) ? draft.components : []
  const count = (items: unknown[], depth = 0): number => {
    if (depth > 6) throw new Error('草稿组件层级过深')
    return items.reduce<number>((total, item) => {
    const children = (item as { children?: unknown[] })?.children
    return total + 1 + (Array.isArray(children) ? count(children, depth + 1) : 0)
  }, 0)
  }
  if (count(rawComponents) > MAX_COMPONENTS) throw new Error('草稿组件超过上限，请减少模块后重新生成')
  const components = rawComponents
    .map(item => normalizeComponent(item, canvas))
    .filter((item): item is AgentDashboardDraftComponent => Boolean(item))
  if (!components.length) throw new Error('Agent 驾驶舱草稿没有可用组件')

  const periodRaw = record(draft.period, 'period')
  const mode = draft.defaultDataMode === 'sample' ? 'sample' : 'pending'
  const sceneRaw = record(draft.scene ?? {}, 'scene')
  const designRaw = record(draft.design ?? {}, 'design')
  return {
    generationMode: draft.generationMode === 'template' ? 'template' : 'compose',
    templateReference: normalizeReference(draft.templateReference),
    layoutReference: normalizeReference(draft.layoutReference),
    background: text(draft.background, 80),
    source: draft.source === 'ai' ? 'ai' : 'fallback',
    replaceCurrent: draft.replaceCurrent === true,
    defaultDataMode: mode,
    layout: draft.layout === 'digital-twin' ? 'digital-twin' : 'standard',
    scene: {
      source: sceneRaw.source === 'generated' ? 'generated' : sceneRaw.source === 'reuse' ? 'reuse' : 'empty',
      ...(sceneRaw.operation === 'update' || sceneRaw.operation === 'create' ? { operation: sceneRaw.operation } : {}),
      ...(typeof sceneRaw.targetComponentId === 'string' ? { targetComponentId: text(sceneRaw.targetComponentId, 128) } : {}),
      ...(sceneRaw.recipe ? { recipe: sceneRecipeDomainSchema.parse(sceneRaw.recipe) } : {}),
      ...(sceneRaw.mergeMode === 'merge' || sceneRaw.mergeMode === 'replace' ? { mergeMode: sceneRaw.mergeMode } : {})
    },
    design: {
      archetype: text(designRaw.archetype, 32) || 'generic',
      visualPreset: text(designRaw.visualPreset, 32) || 'industrial-blue',
      density: text(designRaw.density, 16) || 'balanced'
    },
    summary: text(draft.summary, 500),
    warnings: Array.isArray(draft.warnings) ? draft.warnings.map(item => text(item, 300)).filter(Boolean).slice(0, 8) : [],
    period: {
      ...(typeof periodRaw.timeZone === 'string' ? { timeZone: text(periodRaw.timeZone, 80) } : {}),
      ...(periodRaw.explicit === true ? { explicit: true } : {}),
      label: text(periodRaw.label, 40),
      start: text(periodRaw.start, 40),
      end: text(periodRaw.end, 40),
      dayCount: Math.min(Math.max(1, Math.round(numberOf(periodRaw.dayCount))), 31)
    },
    canvas,
    modules: Array.isArray(draft.modules)
      ? draft.modules.slice(0, 12).map(item => {
          const module = record(item, 'module')
          const priority = text(module.priority, 16)
          return {
            id: text(module.id, 32),
            kind: text(module.kind, 24),
            title: text(module.title, 40),
            role: text(module.role, 32),
            priority: (priority === 'primary' || priority === 'supporting'
              ? priority
              : 'secondary') as AgentDashboardPriority
          }
        })
      : [],
    components
  }
}

/** 运行时归一化：后端输出不信任，任何缺省/越界都收敛到安全值 */
export function normalizeAgentDashboardDraftInput(input: Record<string, unknown>): AgentDashboardDraftEnvelope {
  const envelope = record(input, 'envelope')
  if (envelope.schemaVersion !== AGENT_CHART_DASHBOARD_DRAFT_SCHEMA) {
    throw new Error('Agent 驾驶舱草稿版本不匹配')
  }
  if (envelope.applyMode !== 'review_only') {
    throw new Error('Agent 驾驶舱草稿 applyMode 无效')
  }
  const target = record(envelope.target, 'target')
  const projectId = text(target.projectId, 64)
  const pageUid = text(target.pageUid, 64)
  if (!projectId || !pageUid) throw new Error('Agent 驾驶舱草稿缺少目标页面')

  const canvasRaw = record(target.canvas, 'canvas')
  const canvas = {
    width: Math.min(Math.max(800, Math.round(numberOf(canvasRaw.width)) || 1920), 7680),
    height: Math.min(Math.max(600, Math.round(numberOf(canvasRaw.height)) || 1080), 4320)
  }
  const revision = numberOf(target.baseProjectRevision)
  const baseCanvasRaw = target.baseCanvas ? record(target.baseCanvas, 'baseCanvas') : null
  const baseCanvas = baseCanvasRaw ? { width: numberOf(baseCanvasRaw.width), height: numberOf(baseCanvasRaw.height) } : undefined
  if (baseCanvas && (baseCanvas.width <= 0 || baseCanvas.height <= 0)) throw new Error('页面设计缺少有效的原画布尺寸')

  return {
    schemaVersion: AGENT_CHART_DASHBOARD_DRAFT_SCHEMA,
    applyMode: 'review_only',
    target: {
      projectId,
      pageUid,
      baseProjectRevision: revision >= 1 ? revision : null,
      pageEmpty: target.pageEmpty === true,
      baseContentHash: text(target.baseContentHash, 80),
      canvas,
      ...(baseCanvas ? { baseCanvas } : {})
    },
    draft: normalizeDraft(envelope.draft, canvas)
  }
}

async function sha256(value: unknown) {
  return sha256Text(JSON.stringify(value))
}

export function hashAgentDashboardDraft(envelope: AgentDashboardDraftEnvelope) {
  return sha256(envelope)
}

/** 当前页面内容的轻量指纹：应用前校验「草稿看到的就是现在这份内容」 */
export function fingerprintPageContent(components: Array<Record<string, unknown>>) {
  const compact = components.map(component => ({
    id: component.id,
    key: (component as { key?: string }).key,
    attr: component.attr,
    option: component.option,
    request: component.request,
    groupList: component.groupList,
    childrenList: component.childrenList, status: component.status, chartConfig: component.chartConfig
  }))
  return sha256(compact)
}
