import { useEffect, useState } from 'react';
import { Button, Textarea } from '@w3d/ui';
import { datasetRows, isCanonicalModelDataset, markCanonicalModelDataset, record, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../Fields';
import { TableDataEditor } from '../DataEditor';
import { text } from '../schema';
import { entityGraph, graphFields } from './charts/graph';
import { insightThemes } from './themes';
import { analysisFieldKey, finishAnalysisDataEdit } from './model-edit';
import { analysisModelRows } from './model-rows';
import type { AnalysisOption } from './types';

export function GraphRelations({ option, edit, modelSource = false, modelAliases = {}, remoteSource = modelSource, onPendingChange }: { option: DataRecord; edit: EditOption; modelSource?: boolean; modelAliases?: DataRecord; remoteSource?: boolean; onPendingChange?: (pending: boolean) => void }) {
    const [draft, setDraft] = useState<string | null>(null), [error, setError] = useState('');
    const linksText = JSON.stringify(record(option.dataset).links || [], null, 2);
    useEffect(() => { setDraft(null); setError(''); onPendingChange?.(false); }, [linksText, onPendingChange]);
    const changeDraft = (value: string | null) => { setDraft(value); onPendingChange?.(value !== null); };
    let parsed: unknown;
    try { parsed = JSON.parse(draft ?? linksText); } catch { parsed = null; }
    const links = Array.isArray(parsed) ? parsed : null, mapping = { ...graphFields, ...record(option.graphFields) };
    const columns = [...new Set([mapping.source, mapping.target, mapping.relation, mapping.edgeId].filter((value): value is string => typeof value === 'string' && Boolean(value)))];
    const identities = new Set([mapping.source, mapping.target, mapping.edgeId]);
    const cellTypes = Object.fromEntries(columns.map(field => [field, identities.has(field) ? 'identity' as const : 'text' as const]));
    const sample = option.dataMode === 'sample', aliasesEnabled = modelSource && !sample;
    const preserveSample = sample && (remoteSource || option.analysisSourcePaused === true);
    const recordKey = (row: DataRecord, field: string) => analysisFieldKey(option.dataset, modelAliases, aliasesEnabled, field, key => Object.hasOwn(row, key));
    return <ChartSection title="只读关系来源"><ChartFields option={option} edit={edit} prefix={['graphFields']} fields={[
        text('name', '实体名称字段'), text('parent', '上级实体字段'), text('source', '关系起点字段'), text('target', '关系终点字段'), text('relation', '关系说明字段'), text('edgeId', '来源关系标识字段')
    ]} /><p className="muted">实体行使用上方数据表。可用 parent 声明上级，或提供 links；仅展示来源关系，不修改工程连线或推断因果。</p>
        {links && <TableDataEditor title="关系明细" description="编辑起点、终点和来源标识，文本与数值类型分别保留；校验通过后统一应用。" option={{ dataset: { source: links } }} recordFields={columns} recordFieldKey={recordKey} cellTypes={cellTypes} pageSize={10} showJsonEditor={false} edit={update => {
            const next = { dataset: { source: structuredClone(links) } }; update(next);
            changeDraft(JSON.stringify(next.dataset.source, null, 2)); setError('');
        }} />}
        {!links && <p className="muted">关系数据需要是 JSON 数组，修正后可逐行编辑。</p>}
        <details><summary>关系数据 JSON</summary><Textarea aria-label="关系数据" rows={6} value={draft ?? linksText} onChange={event => { changeDraft(event.target.value); setError(''); }} /></details>
        <Button onClick={() => {
            try {
                const links: unknown = JSON.parse(draft ?? linksText);
                if (!Array.isArray(links)) throw Error('links 必须是结构化关系对象数组');
                const dataset = Array.isArray(option.dataset) ? { source: option.dataset, sourceHeader: false, links } : { ...record(option.dataset), links };
                if (isCanonicalModelDataset(option.dataset)) markCanonicalModelDataset(dataset);
                const rows = datasetRows(dataset, aliasesEnabled).rows;
                const projected = analysisModelRows(dataset, rows, modelAliases, aliasesEnabled);
                const next = { ...option, dataset: { source: projected.source, links: projected.links } } as unknown as AnalysisOption;
                entityGraph(projected.source, next, insightThemes[next.themePreset] || insightThemes['bi-light']);
                edit(value => { value.dataset = dataset; finishAnalysisDataEdit(value, preserveSample); }); changeDraft(null); setError('');
            } catch (reason) { setError(reason instanceof Error ? reason.message : '关系数据无效'); }
        }}>校验并应用关系</Button> <Button variant="secondary" disabled={draft === null} onClick={() => { changeDraft(null); setError(''); }}>取消关系修改</Button>{error && <p role="alert" className="form-error">{error}</p>}
    </ChartSection>;
}
