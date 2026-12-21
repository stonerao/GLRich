import type { DataRecord } from '@w3d/screen-core';
import type { AccessField, AccessParameter, HttpConfig, SourceType } from '../../../../api/data-access';
import type { WebhookConfig } from '../../../../api/access-dataset';

export type PipelineKind = 'source' | 'join' | 'union' | 'filter' | 'map' | 'sortLimit' | 'aggregate';
export interface FieldMapping extends DataRecord { source?: string; target?: string; defaultValue?: unknown; transformType?: string; transformConfig?: DataRecord }
export interface PipelineCondition extends DataRecord { field?: string; operator?: string; value?: unknown; valueParam?: string; leftField?: string; rightField?: string }
export interface PipelineMetric extends DataRecord { source?: string; target?: string; func?: string }
export interface PipelineNode extends DataRecord {
    id: string; type: string; label?: string; sourceType?: SourceType | 'webhook'; dbCode?: string; fileSourceId?: string; tableName?: string; physicalTableName?: string;
    httpConfig?: HttpConfig; webhookConfig?: WebhookConfig; inputParams?: AccessParameter[]; outputFields?: AccessField[]; rowLimit?: number;
    left?: string; right?: string; joinType?: string; input?: string; inputs?: string[]; alignFields?: boolean; conditions?: PipelineCondition[]; fields?: FieldMapping[];
    sortBy?: string; order?: string; offset?: number; limit?: number; groupFields?: string[]; metrics?: PipelineMetric[];
}
export interface PipelineEdge extends DataRecord { id?: string; source: string; target: string; sourceHandle?: string | null; targetHandle?: string | null }
export interface PipelineDocument extends DataRecord { version?: number; rowLimit?: number; nodes: PipelineNode[]; edges?: PipelineEdge[]; outputNode?: string }
export interface Position { x: number; y: number }
export interface PipelineLayout extends DataRecord { positions?: Record<string, Position>; viewport?: Position & { zoom: number } }
export interface InputPort { id: string; label: string; source: string }
export interface SemanticEdge { source: string; target: string; port: string }
export const pipelineKinds: { value: PipelineKind; label: string; description: string }[] = [
    { value: 'source', label: '数据来源', description: '读取数据库、文件或 HTTP' }, { value: 'join', label: '关联', description: '按条件关联两路输入' },
    { value: 'union', label: '合并', description: '按顺序合并多路记录' }, { value: 'filter', label: '筛选', description: '按条件或参数保留记录' },
    { value: 'map', label: '字段映射', description: '重命名、默认值与数值转换' }, { value: 'sortLimit', label: '排序与截取', description: '排序、偏移和记录上限' },
    { value: 'aggregate', label: '聚合', description: '按维度分组并计算指标' }
];
