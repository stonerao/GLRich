import { normalizeAgentDashboardDraftInput, type AgentDashboardDraftEnvelope, type AgentDashboardDataMode } from './schema'
import type { AgentRunRequestContext } from '../../api/types'
import { dashboardArtifactLimits } from '@w3d/contracts/schemas'

export const AGENT_DASHBOARD_DESIGN_TOOL = 'chart.design_dashboard'
export const AGENT_DASHBOARD_DESIGN_SCHEMA = 'glrich.dashboard-design/v1'
export type DashboardCandidateKey = 'A' | 'B' | 'C'
export type DashboardDesignContinuation = NonNullable<AgentRunRequestContext['dashboardDesign']>
export interface DashboardDesignQuestion {
  key: string
  title: string
  type: 'single' | 'text'
  required: boolean
  defaultValue: string
  options: Array<{ value: string; label: string }>
}
export interface DashboardDesignCandidate {
  key: DashboardCandidateKey
  name: string
  reason: string
  variant: 'overview' | 'analysis' | 'operations'
  envelope: AgentDashboardDraftEnvelope
}
export interface AgentDashboardDesignArtifact {
  phase: 'questions' | 'proposals'
  target: AgentDashboardDraftEnvelope['target']
  brief: {
    intent?: 'scene'
    sceneBlueprintRef?: string
    originalInput: string
    summary: string
    answers: Record<string, string>
    dataMode: AgentDashboardDataMode
    candidateCount: 2 | 3
    layout: 'standard' | 'digital-twin'
  }
  questions: DashboardDesignQuestion[]
  candidates: DashboardDesignCandidate[]
  generatedAt: string
  parentRunId?: string
}

const object = (value: unknown): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('页面设计协议无效')
  return value as Record<string, unknown>
}
const text = (value: unknown, limit = 2000) => {
  if (typeof value !== 'string' || value.length > limit) throw new Error('页面设计文本无效')
  return value
}

export function normalizeDashboardDesign(input: Record<string, unknown>): AgentDashboardDesignArtifact {
  if (input.schemaVersion !== AGENT_DASHBOARD_DESIGN_SCHEMA || input.applyMode !== 'review_only' ||
    new TextEncoder().encode(JSON.stringify(input)).byteLength > dashboardArtifactLimits.designBytes) throw new Error('页面设计协议版本或体积无效')
  const design = object(input.design)
  const brief = object(design.brief)
  const target = object(design.target)
  if (!['questions', 'proposals'].includes(String(design.phase)) || !['pending', 'sample'].includes(String(brief.dataMode)) ||
    ![2, 3].includes(Number(brief.candidateCount)) || !['standard', 'digital-twin'].includes(String(brief.layout)) ||
    !Array.isArray(design.questions) || design.questions.length > 3 || !Array.isArray(design.candidates) || design.candidates.length > 3) throw new Error('页面设计阶段或方案数量无效')
  text(target.projectId, 128)
  text(target.pageUid, 128)
  const questions = design.questions.map(value => {
    const question = object(value)
    if (!['single', 'text'].includes(String(question.type)) || !Array.isArray(question.options) || question.options.length > 100) throw new Error('页面设计问题无效')
    return { key: text(question.key, 64), title: text(question.title), type: question.type as DashboardDesignQuestion['type'],
      required: question.required === true, defaultValue: text(question.defaultValue), options: question.options.map(value => {
        const option = object(value)
        return { value: text(option.value, 256), label: text(option.label, 256) }
      }) }
  })
  const candidates = design.candidates.map(value => {
    const candidate = object(value)
    const envelope = normalizeAgentDashboardDraftInput(object(candidate.envelope))
    if (!['A', 'B', 'C'].includes(String(candidate.key)) || !['overview', 'analysis', 'operations'].includes(String(candidate.variant)) ||
      envelope.target.projectId !== target.projectId || envelope.target.pageUid !== target.pageUid ||
      envelope.target.baseContentHash !== target.baseContentHash || envelope.draft.layout !== brief.layout) throw new Error('页面设计方案目标不一致')
    return { key: candidate.key as DashboardCandidateKey, variant: candidate.variant as DashboardDesignCandidate['variant'],
      name: text(candidate.name, 120), reason: text(candidate.reason), envelope }
  })
  if (design.phase === 'proposals' && (candidates.length < 2 || new Set(candidates.map(candidate => candidate.key)).size !== candidates.length)) throw new Error('至少需要两套不同的页面方案')
  const answers = Object.fromEntries(Object.entries(object(brief.answers)).map(([key, value]) => [key, text(value)]))
  return { phase: design.phase as AgentDashboardDesignArtifact['phase'], target: target as unknown as AgentDashboardDraftEnvelope['target'],
    brief: { ...(brief.intent === 'scene' ? { intent: 'scene' as const } : {}), ...(typeof brief.sceneBlueprintRef === 'string' ? { sceneBlueprintRef: text(brief.sceneBlueprintRef, 64) } : {}), originalInput: text(brief.originalInput, 12000), summary: text(brief.summary), answers,
      dataMode: brief.dataMode as AgentDashboardDataMode, candidateCount: Number(brief.candidateCount) as 2 | 3, layout: brief.layout as 'standard' | 'digital-twin' },
    questions, candidates, generatedAt: text(design.generatedAt, 64),
    ...(design.parentRunId ? { parentRunId: text(design.parentRunId, 64) } : {}) }
}
