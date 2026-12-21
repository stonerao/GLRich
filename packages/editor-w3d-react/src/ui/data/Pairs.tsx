import { Badge, Button, Input, Select } from '@w3d/ui';
import { ReferenceName } from './source/References.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { asRecord, type AvailableVariable, type W3DProject, type Config } from '../../core/index.js';

function status(row: Config) {
    const key = String(row.key ?? '').trim(), variable = String(row.variableName ?? '').trim(), value = String(row.value ?? '').trim();
    if (!key && !variable && !value) return { text: '-', tone: 'neutral' as const };
    if (!key) return { text: '不完整', tone: 'warning' as const };
    const references: Record<string, string> = { local: '变量已绑定', localStorage: 'localStorage 已绑定', cookie: 'Cookie 已绑定' };
    if (references[String(row.valueSource)]) return variable ? { text: references[String(row.valueSource)], tone: 'success' as const } : { text: '不完整', tone: 'warning' as const };
    return value ? { text: '格式通过', tone: 'success' as const } : { text: '不完整', tone: 'warning' as const };
}
export function KeyValueEditor({ value, onChange, disabled = false, label = '参数', keyPlaceholder = '键', valuePlaceholder = '值', addButtonText = '添加项', emptyText = '暂无数据', valueSources = false, project, variables, runtime, onOpenVariables }: { value: unknown; onChange(rows: Config[]): void; disabled?: boolean; label?: string; keyPlaceholder?: string; valuePlaceholder?: string; addButtonText?: string; emptyText?: string; valueSources?: boolean; project?: W3DProject; variables?: AvailableVariable[]; runtime?: W3DRuntime | null; onOpenVariables?(): void }) {
    const rows = (Array.isArray(value) ? value : []).map(asRecord), update = (index: number, patch: Config) => onChange(rows.map((row, i) => i === index ? { ...row, ...patch } : row));
    const insert = (index: number) => { const row = { key: '', value: '', ...(valueSources ? { valueSource: 'input', variableName: '' } : {}) }; onChange([...rows.slice(0, index + 1), row, ...rows.slice(index + 1)]); };
    return <div className="w3dr-data-pairs">{!rows.length && <p className="w3dr-property-message">{emptyText}</p>}{rows.map((row, index) => { const state = status(row); return <div key={index} className="w3dr-data-pair" data-value-sources={valueSources || undefined}>
        <Input aria-label={`${label}键 ${index + 1}`} placeholder={keyPlaceholder} disabled={disabled} value={String(row.key ?? '')} onChange={event => update(index, { key: event.target.value })} />
        {valueSources && <Select label={`${label}来源 ${index + 1}`} disabled={disabled} value={String(row.valueSource || 'input')} options={[{ value: 'input', label: '输入值' }, { value: 'local', label: '工程变量' }, { value: 'localStorage', label: 'localStorage' }, { value: 'cookie', label: 'Cookie' }]} onValueChange={valueSource => update(index, { valueSource })} />}
        {valueSources && row.valueSource && row.valueSource !== 'input' ? <ReferenceName label={`${label}变量名 ${index + 1}`} disabled={disabled} kind={String(row.valueSource)} value={String(row.variableName || '')} project={project} variables={variables} runtime={runtime} onChange={variableName => update(index, { variableName })} /> : <Input aria-label={`${label}值 ${index + 1}`} placeholder={valuePlaceholder} disabled={disabled} value={String(row.value ?? '')} onChange={event => update(index, { value: event.target.value })} />}
        <div className="w3dr-data-pair-actions">{valueSources && <Badge tone={state.tone} aria-label={`${label}状态 ${index + 1}`}>{state.text}</Badge>}<Button size="sm" variant="ghost" aria-label={`在${label} ${index + 1} 后插入`} disabled={disabled} onClick={() => insert(index)}>+</Button><Button size="sm" variant="ghost" aria-label={`删除${label} ${index + 1}`} disabled={disabled} onClick={() => onChange(rows.filter((_, i) => i !== index))}>删除</Button></div>
    </div>; })}<div className="w3dr-device-actions"><Button size="sm" disabled={disabled} onClick={() => insert(rows.length - 1)}>{addButtonText}</Button>{valueSources && onOpenVariables && <Button size="sm" disabled={disabled} onClick={onOpenVariables}>变量面板</Button>}</div></div>;
}
