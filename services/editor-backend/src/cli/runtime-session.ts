import { Column, Entity, Index, PrimaryColumn } from 'typeorm';
import type { CliRuntimeAnimationAction, CliRuntimeAnimationResult, CliRuntimeAnimationSnapshot, CliRuntimeCamera, CliRuntimeLayerVisibility, CliRuntimeModelTargetItem, CliRuntimeModelTargetQuery,
  CliRuntimePageControlAction, CliRuntimePageControlSnapshot, CliRuntimePageControlType,
  CliRuntimeObservedCamera, CliRuntimeTarget, CliRuntimeTourAction, CliRuntimeTourSnapshot, CliRuntimeVariableAction, CliRuntimeVariableSnapshot } from '@w3d/contracts/schemas';
import type { VariableDefinition } from '@w3d/variables';
import type { CliExportArtifact } from './entities';
import { cliError } from './protocol';

export type RuntimeTarget = CliRuntimeTarget;
export type RuntimeVariableTarget = Pick<VariableDefinition, 'id' | 'type' | 'ref'>;
type StoredVariableValue = string | number | boolean | null | object;
type StoredVariableAction = Extract<CliRuntimeVariableAction, { type: 'preview.variable.inspect' }> |
  (Omit<Extract<CliRuntimeVariableAction, { type: 'preview.variable.set' }>, 'value'> & { value: StoredVariableValue });
export interface RuntimeCameraView {
  id: string;
  name: string;
  camera: CliRuntimeCamera;
}

type RuntimeAction = 'preview.navigate' | 'w3d.camera.apply-view' | 'w3d.camera.focus-component' | 'w3d.camera.inspect' | 'preview.capture' | 'w3d.model.targets' |
  'preview.layer.set-visible' | 'w3d.component.set-visible' | 'preview.layer.inspect' | 'w3d.component.inspect' | CliRuntimeTourAction['type'] |
  CliRuntimeAnimationAction['type'] | CliRuntimeVariableAction['type'] | CliRuntimePageControlAction['type'];
type RuntimeScope = 'runtime:control' | 'runtime:capture';

export interface RuntimeReceipt<Action extends string = RuntimeAction> {
  action: Action;
  runtimeScope?: RuntimeScope;
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'expired' | 'unconfirmed';
  operationId: string;
  projectId: string;
  sessionId: string;
  from: RuntimeTarget;
  target: RuntimeTarget;
  expiresAt: string;
  confirmedAt?: string;
  code?: string;
  runtimeExecuted: boolean | null;
  browserApplied: boolean | null;
  draftCommitted: false;
  cameraView?: RuntimeCameraView;
  focusComponentId?: string;
  appliedCamera?: CliRuntimeCamera;
  observedCamera?: CliRuntimeObservedCamera;
  tourAction?: CliRuntimeTourAction;
  observedTour?: CliRuntimeTourSnapshot & { componentId: string };
  animationAction?: CliRuntimeAnimationAction;
  observedAnimation?: CliRuntimeAnimationSnapshot & { componentId: string; nextOffset?: number | null; clips?: Extract<CliRuntimeAnimationResult, { ok: true }>['clips'] };
  variableAction?: StoredVariableAction;
  variableTarget?: RuntimeVariableTarget;
  observedVariable?: Omit<CliRuntimeVariableSnapshot, 'value'> & { id: string; name: string; type: RuntimeVariableTarget['type']; value: StoredVariableValue };
  pageControlAction?: CliRuntimePageControlAction;
  pageControlType?: CliRuntimePageControlType;
  observedControl?: CliRuntimePageControlSnapshot & { componentId: string };
  captureId?: string;
  sourceFingerprint?: string;
  artifact?: RuntimeCaptureArtifact;
  modelTargetQuery?: CliRuntimeModelTargetQuery;
  modelAsset?: { id: string; version: string };
  modelTargets?: { total: number; items: CliRuntimeModelTargetItem[]; nextOffset: number | null };
  layerVisibility?: CliRuntimeLayerVisibility;
  appliedLayer?: CliRuntimeLayerVisibility & { mounted: boolean };
  inspectComponentId?: string;
  observedLayer?: CliRuntimeLayerVisibility & { mounted: boolean };
}

export type RuntimeCaptureArtifact = CliExportArtifact & {
  width: number;
  height: number;
  capturedAt: string;
  sourceFingerprint: string;
  projectId: string;
  sessionId: string;
  target: RuntimeTarget;
};

export function isRuntimeReceipt(receipt: object): receipt is RuntimeReceipt {
  return 'action' in receipt && (receipt.action === 'preview.navigate' || receipt.action === 'w3d.camera.apply-view' ||
    receipt.action === 'preview.capture' || receipt.action === 'w3d.model.targets' || receipt.action === 'preview.layer.set-visible' ||
    receipt.action === 'w3d.component.set-visible' || receipt.action === 'w3d.camera.focus-component' || receipt.action === 'w3d.camera.inspect' ||
    receipt.action === 'preview.layer.inspect' || receipt.action === 'w3d.component.inspect' ||
    receipt.action === 'w3d.tour.inspect' || receipt.action === 'w3d.tour.control' ||
    receipt.action === 'w3d.animation.inspect' || receipt.action === 'w3d.animation.control' ||
    receipt.action === 'preview.variable.inspect' || receipt.action === 'preview.variable.set' ||
    receipt.action === 'preview.control.inspect' || receipt.action === 'preview.control.act');
}

export function scopeForRuntimeAction(action: RuntimeAction): RuntimeScope {
  return action === 'preview.capture' ? 'runtime:capture' : 'runtime:control';
}

export function isStoredRuntimeReceipt(receipt: object): receipt is RuntimeReceipt<string> {
  return isRuntimeReceipt(receipt) || 'runtimeScope' in receipt || 'runtimeExecuted' in receipt;
}

export function storedRuntimeReceiptScope(receipt: RuntimeReceipt<string>): RuntimeScope {
  // 新旧版本使用已保存的权限。早期没有权限字段的已知回执沿用原规则。
  if (receipt.runtimeScope === 'runtime:control' || receipt.runtimeScope === 'runtime:capture') return receipt.runtimeScope;
  if (!Object.hasOwn(receipt, 'runtimeScope') && isRuntimeReceipt(receipt)) return scopeForRuntimeAction(receipt.action);
  throw cliError(409, 'RUNTIME_RECEIPT_UNSUPPORTED', '当前版本无法验证此运行时回执的权限');
}

export function runtimeStatus<Action extends string>(receipt: RuntimeReceipt<Action>): RuntimeReceipt<Action> {
  if (Date.parse(receipt.expiresAt) > Date.now()) return receipt;
  if (receipt.status === 'queued') return { ...receipt, status: 'expired', code: 'RUNTIME_NOT_DISPATCHED' };
  if (receipt.status === 'running') return { ...receipt, status: 'unconfirmed', code: 'RUNTIME_RECEIPT_MISSING' };
  return receipt;
}

@Entity('cli_runtime_sessions')
@Index('IDX_cli_runtime_sessions_actor', ['projectId', 'userId', 'onlineUntil'])
export class CliRuntimeSession {
  @PrimaryColumn({ type: 'varchar', length: 36 })
  id: string;

  @Column({ type: 'varchar', length: 36 })
  projectId: string;

  @Column({ type: 'varchar', length: 36 })
  userId: string;

  @Column({ type: 'char', length: 64 })
  digest: string;

  @Column({ type: 'varchar', length: 36 })
  releaseId: string;

  @Column({ type: 'varchar', length: 64, nullable: true })
  pageUid: string | null;

  @Column({ type: 'varchar', length: 128, nullable: true })
  sceneId: string | null;

  @Column({ type: 'boolean', default: false })
  allowCapture: boolean;

  @Column({ type: 'boolean', default: false })
  allowModelTargets: boolean;

  @Column({ type: 'boolean', default: false })
  allowLayerControl: boolean;

  @Column({ type: 'boolean', default: false })
  allowCameraFocus: boolean;

  @Column({ type: 'boolean', default: false })
  allowVisibilityRead: boolean;

  @Column({ type: 'boolean', default: false })
  allowCameraRead: boolean;

  @Column({ type: 'boolean', default: false })
  allowCameraTours: boolean;

  @Column({ type: 'boolean', default: false })
  allowModelAnimations: boolean;

  @Column({ type: 'boolean', default: false })
  allowPageVariables: boolean;

  @Column({ type: 'boolean', default: false })
  allowPageControls: boolean;

  @Column({ type: 'boolean', default: false })
  allowAnalysisControls: boolean;

  @Column({ type: 'datetime', precision: 6 })
  onlineUntil: Date;

  @Column({ type: 'datetime', precision: 6 })
  consentUntil: Date;

  @Column({ type: 'json', nullable: true })
  pending: { familyId: string; operationId: string } | null;
}
