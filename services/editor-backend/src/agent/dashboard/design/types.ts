import type {
  DashboardDraftEnvelope,
  DashboardDraftTarget,
} from '../dashboard-layout-compiler';
import type { SemanticPlan } from '../dashboard-semantic-plan';
import type { LayoutReference } from '../layout-library';

export const DASHBOARD_DESIGN_VERSION = 'glrich.dashboard-design/v1';
export type CandidateKey = 'A' | 'B' | 'C';
export type DesignVariant = 'overview' | 'analysis' | 'operations';
export interface DesignQuestion {
  key: string;
  title: string;
  type: 'single' | 'text';
  required: boolean;
  defaultValue: string;
  options: Array<{ value: string; label: string }>;
}
export interface DesignBrief {
  intent?: 'scene';
  sceneBlueprintRef?: string;
  originalInput: string;
  effectiveInput: string;
  answers: Record<string, string>;
  summary: string;
  dataMode: 'pending' | 'sample';
  candidateCount: 2 | 3;
  layout: 'standard' | 'digital-twin';
  sourceReference?: LayoutReference;
}
export interface DesignCandidate {
  key: CandidateKey;
  name: string;
  reason: string;
  variant: DesignVariant;
  layoutVariant?: DesignVariant;
  envelope: DashboardDraftEnvelope;
}
export interface DashboardDesign {
  phase: 'questions' | 'proposals';
  target: DashboardDraftTarget;
  brief: DesignBrief;
  questions: DesignQuestion[];
  candidates: DesignCandidate[];
  semantic?: Omit<SemanticPlan, 'learnedLayout'>;
  semanticSource?: 'ai' | 'fallback';
  generatedAt: string;
  parentRunId?: string;
}
export interface DashboardDesignEnvelope {
  schemaVersion: typeof DASHBOARD_DESIGN_VERSION;
  applyMode: 'review_only';
  design: DashboardDesign;
}
export interface DashboardDesignContinuation {
  runId: string;
  answers: Record<string, string>;
  candidateKey?: CandidateKey;
  dataMode?: 'pending' | 'sample';
  candidateCount?: 2 | 3;
}
