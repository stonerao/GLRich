import { Button, FieldRow, Input, Select } from '@w3d/ui';
import { changeRuleMode, createRuleDraft, type RuleDraft, type RuleField, type RuleMode } from './row-rule-draft';

const modes: { value: RuleMode; label: string }[] = [
    { value: 'source', label: '跟随来源' }, { value: 'always', label: '始终成立' }, { value: 'never', label: '始终不成立' },
    { value: 'truthy', label: '字段为真' }, { value: 'falsy', label: '字段为假' }, { value: '===', label: '字段严格等于' }, { value: '!==', label: '字段严格不等于' },
    { value: '>', label: '字段大于' }, { value: '>=', label: '字段大于或等于' }, { value: '<', label: '字段小于' }, { value: '<=', label: '字段小于或等于' },
    { value: 'all', label: '全部条件成立' }, { value: 'any', label: '任一条件成立' }, { value: 'not', label: '条件不成立' }
];
const groups = ['all', 'any', 'not'], fieldModes = ['truthy', 'falsy', '===', '!==', '>', '>=', '<', '<='];

export function RowRuleEditor({ label, draft, fields, disabled, depth = 0, id, change }: { label: string; draft: RuleDraft; fields: RuleField[]; disabled?: boolean; depth?: number; id(): string; change(value: RuleDraft): void }) {
    const options = fields.filter(item => item.key && item.available).map(item => ({ value: item.key, label: `${item.title}（${item.key}）` }));
    if (draft.field && !options.some(item => item.value === draft.field)) options.push({ value: draft.field, label: `${draft.field}（当前不可用）` });
    const isGroup = groups.includes(draft.mode), shownChildren = draft.mode === 'not' ? draft.children.slice(0, 1) : draft.children;
    const update = (patch: Partial<RuleDraft>) => change({ ...draft, ...patch });
    return <div className="screen-table-rule-node">
        <FieldRow label={depth ? '判断方式' : '条件'}><Select label={label} value={draft.mode} disabled={disabled} options={modes.filter(item => (depth === 0 || item.value !== 'source') && (depth < 8 || !groups.includes(item.value)))} onValueChange={value => change(changeRuleMode(draft, value as RuleMode, id))} /></FieldRow>
        {fieldModes.includes(draft.mode) && <>
            <FieldRow label="字段"><Select label={label + '字段'} value={draft.field || undefined} disabled={disabled} options={options} onValueChange={field => update({ field, source: 'display' })} /></FieldRow>
            <FieldRow label="字段来源"><Select label={label + '字段来源'} value={draft.source} disabled={disabled} options={[{ value: 'display', label: '表格显示字段' }, { value: 'original', label: '原始数据字段' }]} onValueChange={source => update({ source: source as 'original' | 'display' })} /></FieldRow>
            {draft.source === 'original' && <FieldRow label="原始字段名称"><Input aria-label={label + '原始字段名称'} value={draft.field} disabled={disabled} onChange={event => update({ field: event.target.value })} /></FieldRow>}
            {!['truthy', 'falsy'].includes(draft.mode) && <FieldRow label="比较值（JSON）"><Input aria-label={label + '比较值'} value={draft.comparison} disabled={disabled} placeholder={'例如 "停机"、0、true 或 null'} onChange={event => update({ comparison: event.target.value })} /></FieldRow>}
            {['>', '>=', '<', '<='].includes(draft.mode) && <p className="muted">沿用旧表格的比较方式；两个文本值按字典顺序比较。</p>}
        </>}
        {isGroup && <div className="screen-table-rule-group">
            {shownChildren.map((child, index) => <fieldset className="screen-table-rule-branch" key={child.id}><legend>条件 {index + 1}</legend>
                <RowRuleEditor label={label + '第' + (index + 1) + '项'} draft={child} fields={fields} disabled={disabled} depth={depth + 1} id={id} change={next => update({ children: draft.children.map(item => item.id === child.id ? next : item) })} />
                {draft.mode !== 'not' && draft.children.length > 2 && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => update({ children: draft.children.filter(item => item.id !== child.id) })}>删除条件 {index + 1}</Button>}
            </fieldset>)}
            {draft.mode !== 'not' && <Button size="sm" variant="secondary" disabled={disabled || draft.children.length >= 16} onClick={() => update({ children: [...draft.children, { ...createRuleDraft(null, id), mode: 'truthy' }] })}>添加条件</Button>}
        </div>}
    </div>;
}
