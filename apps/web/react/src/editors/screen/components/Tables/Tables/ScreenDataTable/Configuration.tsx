import { useRef, useState } from 'react';
import { record, type ScreenComponent } from '@w3d/screen-core';
import { Button, ColorField, FieldRow, NumericField, Select, Textarea, ValueField } from '@w3d/ui';
import { useDataDraftPending } from '../../../../charts/pending';
import { useComponentPreview, useCurrentComponentSource, usePageControlContext } from '../../../../data/provider';
import { resolvePondRequest, sourceMode } from '../../../../data/request';
import { screenTableData } from './data';

type ListKey = 'columns' | 'statusRules';
const alignments = [{ value: 'left', label: '左对齐' }, { value: 'center', label: '居中' }, { value: 'right', label: '右对齐' }];

function ArrayJsonEditor({ value, label, disabled, change }: { value: unknown; label: string; disabled?: boolean; change: (value: unknown[]) => void }) {
    const [raw, setRaw] = useState<string | null>(null), [error, setError] = useState(''), base = useRef('');
    useDataDraftPending(raw !== null);
    return <div className="layout-structured">
        <Textarea aria-label={label + ' JSON'} className="chart-json-editor" spellCheck={false} disabled={disabled}
            value={raw ?? JSON.stringify(value ?? [], null, 2)} onChange={event => { if (raw === null) base.current = JSON.stringify(value ?? []); setRaw(event.target.value); setError(''); }} />
        <div className="layout-array-tools"><Button size="sm" disabled={disabled || raw === null} onClick={() => {
            try {
                if (JSON.stringify(value ?? []) !== base.current) throw new Error(label + '在 JSON 编辑期间已改变，请取消后重新编辑');
                const next: unknown = JSON.parse(raw || 'null');
                if (!Array.isArray(next) || next.some(item => !item || typeof item !== 'object' || Array.isArray(item))) throw new Error(label + '必须是对象数组');
                change(next); setRaw(null); setError('');
            } catch (reason) { setError(reason instanceof Error ? reason.message : 'JSON 格式错误'); }
        }}>应用 JSON</Button><Button size="sm" variant="secondary" disabled={raw === null} onClick={() => { setRaw(null); setError(''); }}>取消编辑</Button></div>
        {error && <p role="alert" className="form-error">{error}</p>}
    </div>;
}

export function ScreenTableListEditor({ component, listKey, disabled, change }: { component: ScreenComponent; listKey: ListKey; disabled?: boolean; change: (value: unknown[]) => void }) {
    const value = component.option[listKey], items = Array.isArray(value) ? value : [], columns = listKey === 'columns', label = columns ? '列配置' : '状态规则';
    const preview = useComponentPreview(component), current = useCurrentComponentSource(component), context = usePageControlContext(), request = record(component.request);
    let leaf = request;
    try { leaf = resolvePondRequest(request, record(context?.document.requestGlobalConfig)); } catch { /* 公共接口不可用时不推测模型字段。 */ }
    const projectedRequest = sourceMode(leaf) === 3 ? { ...request, requestDataType: 3, dataModelConfig: leaf.dataModelConfig } : request;
    const sourceReady = preview.available && (!preview.remote || Boolean(current));
    const displayed = { ...preview.component, request: projectedRequest, option: { ...preview.component.option, dataset: sourceReady ? preview.component.option.dataset : undefined } };
    const validColumns = (Array.isArray(component.option.columns) ? component.option.columns : []).every(item => item && typeof item === 'object' && !Array.isArray(item));
    const resolved = validColumns ? screenTableData(displayed).columns : [], available = resolved.map(item => item.key).filter((key): key is string => typeof key === 'string' && Boolean(key));
    const used = new Set(items.map(item => String(record(item).key || '')));
    const inferredKeys = new Set(used), inferred = columns ? resolved.flatMap(item => {
        if (typeof item.key !== 'string' || !item.key || inferredKeys.has(item.key)) return [];
        inferredKeys.add(item.key);
        return [Object.fromEntries(Object.entries(item).filter(([, field]) => field !== undefined))];
    }) : [];
    const shown = [...items, ...inferred], update = (index: number, field: string, next: unknown) => change((index < items.length ? items : shown).map((item, i) => i === index ? { ...record(item), [field]: next } : item));
    const move = (index: number, direction: -1 | 1) => { const next = [...(index >= items.length || index + direction >= items.length ? shown : items)]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; change(next); };
    return <div className="layout-structured">
        {columns && sourceMode(leaf) === 3 && <p className="muted">数据模型的显示列由字段映射决定，列样式按字段标识匹配。</p>}
        {columns && preview.remote && !sourceReady && <p role="status" className="muted">当前数据尚未加载；已配置列和模型映射仍可编辑。</p>}
        {columns && inferred.length > 0 && <p className="muted">自动识别的列在首次编辑时按当前顺序加入列配置；删除配置不会隐藏数据源仍提供的字段。</p>}
        {!shown.length && <p className="muted">{columns ? '尚未配置列，画面可根据数据字段生成列。' : '尚未配置状态着色规则。'}</p>}
        {shown.map((item, index) => {
            const entry = record(item), prefix = (columns ? '列 ' : '规则 ') + (index + 1), align = String(entry.align || 'left');
            const automatic = columns && index >= items.length;
            const options = alignments.some(option => option.value === align) ? alignments : [...alignments, { value: align, label: '自定义：' + align }];
            const text = (field: string, name: string) => <FieldRow label={name}><ValueField definition={{ label: prefix + ' · ' + name, kind: 'text' }} value={entry[field]} disabled={disabled} onValueCommit={next => update(index, field, next)} /></FieldRow>;
            const color = (field: string, name: string) => <FieldRow label={name}><ColorField label={prefix + ' · ' + name} value={typeof entry[field] === 'string' ? entry[field] : ''} disabled={disabled} onValueChange={next => update(index, field, next)} /></FieldRow>;
            return <details key={automatic ? 'auto:' + entry.key : 'saved:' + index + ':' + String(entry.key || entry.field || '')}><summary>{prefix}{typeof entry.title === 'string' && entry.title ? ' · ' + entry.title : typeof entry.field === 'string' && entry.field ? ' · ' + entry.field : ''}{automatic ? sourceReady ? ' · 当前数据识别' : ' · 模型映射' : ''}</summary>
                {(!item || typeof item !== 'object' || Array.isArray(item)) && <p className="form-error">此项不是对象，可删除或在高级 JSON 中修复。</p>}
                {columns ? <>{text('key', '数据字段')}{text('title', '列标题')}
                    <FieldRow label="列宽"><NumericField aria-label={prefix + ' · 列宽'} value={typeof entry.width === 'number' ? entry.width : null} nullable min={1} disabled={disabled} onValueCommit={next => update(index, 'width', next)} /></FieldRow>
                    <FieldRow label="对齐"><Select label={prefix + ' · 对齐'} value={align} options={options} disabled={disabled} onValueChange={next => update(index, 'align', next)} /></FieldRow>
                    {text('unit', '单位')}{color('valueColor', '数值颜色')}{color('unitColor', '单位颜色')}
                </> : <>{text('field', '匹配字段')}{text('matchValue', '匹配值')}{color('color', '文字颜色')}</>}
                <div className="layout-array-tools"><Button size="sm" variant="ghost" aria-label={'上移' + prefix} disabled={disabled || index === 0} onClick={() => move(index, -1)}>上移</Button>
                    <Button size="sm" variant="ghost" aria-label={'下移' + prefix} disabled={disabled || index === shown.length - 1} onClick={() => move(index, 1)}>下移</Button>
                    <Button size="sm" variant="ghost" aria-label={'删除' + prefix} disabled={disabled || automatic} onClick={() => change(items.filter((_, i) => i !== index))}>删除</Button></div>
            </details>;
        })}
        <Button size="sm" variant="secondary" disabled={disabled} onClick={() => {
            if (!columns) { change([...items, { field: available[0] || '', matchValue: '', color: '#FFFFFF' }]); return; }
            let index = 1;
            while (used.has('field' + index)) index++;
            const field = available.find(key => !used.has(key)) || 'field' + index;
            change([...items, { key: field, title: field, width: 140, align: 'left', unit: '' }]);
        }}>添加{columns ? '列' : '规则'}</Button>
        <details><summary>高级 JSON</summary><ArrayJsonEditor value={value} label={label} disabled={disabled} change={change} /></details>
    </div>;
}
