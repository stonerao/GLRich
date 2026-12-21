import { useId, useState } from 'react';
import { Button, Checkbox, ChoiceSelect, ColorField, Input, NumericField, Switch, Textarea } from '@w3d/ui';
import { fieldPatch, readPath, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { AssetPickerRequest } from '../ResourcePicker.js';
import { fieldOptions, formatPoints, labelCollectionField, parsePoints, propertyNumberValue, type InspectorField } from './schema.js';
import { PropertyNumber } from './Number.js';
import { bindingComponent, componentReferenceFields } from '../../core/references.js';

export function RawJson({ value, label, disabled, placeholder, onCommit }: { value: unknown; label: string; disabled?: boolean; placeholder?: string; onCommit(value: unknown): boolean | void }) {
    const [draft, setDraft] = useState<{ text: string; base: string | undefined } | null>(null), [error, setError] = useState('');
    const serialized = JSON.stringify(value);
    const summary = Array.isArray(value) ? '已配置 ' + value.length + ' 条数据' : value && typeof value === 'object' ? '已配置 ' + Object.keys(value).length + ' 个字段' : value === null || value === undefined || value === '' ? '暂无配置' : '已配置原始值';
    return <div className="w3dr-property-json"><span>{summary}</span><details><summary>高级配置：查看或粘贴原始 JSON</summary><Textarea aria-label={label} aria-invalid={Boolean(error)} rows={5} disabled={disabled} placeholder={placeholder} value={draft?.text ?? JSON.stringify(value ?? null, null, 2)} onChange={event => { const text = event.target.value; setDraft(previous => ({ text, base: previous ? previous.base : serialized })); setError(''); }} onBlur={() => {
        if (draft === null || disabled) return;
        if (draft.base !== serialized) { setError('配置已变化，请恢复当前值后重新编辑'); return; }
        let next: unknown;
        try { next = JSON.parse(draft.text); } catch { setError('请输入有效 JSON'); return; }
        if (JSON.stringify(next) === serialized) { setDraft(null); setError(''); return; }
        try { if (onCommit(next) !== false) { setDraft(null); setError(''); } else setError('配置未保存，请按错误提示修正'); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '配置未保存'); }
    }} /></details>{error && <><p role="alert" className="w3dr-error">{error}</p><Button size="sm" onClick={() => { setDraft(null); setError(''); }}>恢复当前值</Button></>}</div>;
}
export function PropertyField({ field, component, project, runtime, disabled, commit, openAsset, openAreas, openLabels, openPaths, openHeatmap, openTour }: { field: InspectorField; component: W3DComponent; project: W3DProject; runtime: W3DRuntime | null; disabled: boolean; commit(patch: Config): boolean; openAsset(request: Omit<AssetPickerRequest, 'componentId'>): void; openAreas?(): void; openLabels?(mode: 'list' | 'layout'): void; openPaths?(kind: 'migration' | 'multi'): void; openHeatmap?(tab: 'data' | 'colors' | 'thresholds'): void; openTour?(): void }) {
    const stored = readPath(component.config, field.key), value = ['json', 'array', 'object'].includes(field.type) ? stored : stored ?? field.default, label = field.label || field.key, set = (next: unknown) => commit(fieldPatch(field.key, next));
    if (field.type === 'asset') return <div className="w3dr-asset-field"><Input aria-label={label} defaultValue={String(value ?? '')} key={String(value)} disabled={disabled} placeholder={field.placeholder || '从资源库选择或手动输入'} onBlur={event => { if (event.target.value !== String(value ?? '')) set(event.target.value); }} /><Button size="sm" disabled={disabled} onClick={() => openAsset({ field: field.key, category: field.category || 'model', label, currentValue: String(value ?? '') })}>选择资源</Button></div>;
    if (field.type === 'number') return <PropertyNumber label={label} value={propertyNumberValue(value, field.default)} min={field.min} max={field.max} step={field.step ?? 1} slider={field.control !== 'input'} disabled={disabled} placeholder={field.placeholder} emptyValue={0} onCommit={set} />;
    if (field.type === 'boolean') return component.type === 'ModelLoader'
        ? <ModelToggle label={label} hint={field.key === 'animations' ? undefined : field.description} checked={value === true} disabled={disabled} onChange={set} />
        : <Checkbox aria-label={label} checked={value === true} disabled={disabled} onCheckedChange={next => set(next === true)} />;
    if (field.type === 'color') return <ColorField label={label} value={String(value ?? '#ffffff')} disabled={disabled} onValueChange={set} />;
    if (field.type === 'select') {
        const options = fieldOptions(component, field, project, runtime) || [], referenceType = componentReferenceFields[component.type]?.[field.key];
        const target = referenceType ? bindingComponent(project.components, value, referenceType) : null;
        const strict = options.findIndex(option => option.value === value || target?.id === option.value), index = strict >= 0 ? strict : options.findIndex(option => String(option.value) === String(value)), missing = index < 0 && value !== undefined && value !== null && value !== '';
        return <ChoiceSelect label={label} value={index >= 0 ? options[index].value : missing ? value : undefined} placeholder="请选择" disabled={disabled} options={[...(missing ? [{ value, label: '当前引用不可用：' + String(value), disabled: true }] : []), ...options]} onValueChange={next => {
            if (component.type === 'Heatmap' && field.key === 'surfaceTarget.componentId') commit({ surfaceTarget: { componentId: next, meshName: '' } });
            else set(next);
        }} />;
    }
    if (['vector3', 'vector2', 'numberRange', 'colorRange'].includes(field.type)) {
        const count = field.type === 'vector3' ? 3 : 2, values = Array.isArray(value) ? value : Array.isArray(field.default) ? field.default : [], defaults = Array.isArray(field.default) ? field.default : [];
        return <div className={'w3dr-property-vector is-' + count}>{Array.from({ length: count }, (_, index) => {
            const axis = field.labels?.[index] || (field.type === 'numberRange' ? ['最小值', '最大值'][index] : field.type === 'colorRange' ? ['起始', '结束'][index] : ['X', 'Y', 'Z'][index]), current = values[index] ?? defaults[index] ?? (field.type === 'colorRange' ? '#ffffff' : 0);
            const change = (next: unknown) => {
                const updated = Array.from({ length: Math.max(count, values.length) }, (_, at) => values[at] ?? defaults[at] ?? (field.type === 'colorRange' ? '#ffffff' : 0));
                updated[index] = next;
                return set(updated);
            };
            return <label key={index}><span>{axis}</span>{field.type === 'colorRange' ? <ColorField label={label + axis} value={String(current)} disabled={disabled} onValueChange={change} /> : <NumericField aria-label={label + axis} value={propertyNumberValue(current)} step={field.step ?? (field.type === 'vector2' ? 0.000001 : 0.1)} disabled={disabled} nullable onValueCommit={next => change(next ?? 0)} />}</label>;
        })}</div>;
    }
    if (field.type === 'points2d') return <PointsField value={value} label={label} disabled={disabled} onCommit={set} />;
    if (component.type === 'AreaBlock' && field.key === 'areas') return <div className="w3dr-collection-summary"><span>已配置 {Array.isArray(value) ? value.length : 0} 个区域块</span><Button size="sm" disabled={disabled || !openAreas} onClick={openAreas}>编辑区域块</Button></div>;
    if (labelCollectionField(component, field)) return <div className="w3dr-collection-summary w3dr-label-summary"><span>已配置 {Array.isArray(value) ? value.length : 0} 条标签</span><Button size="sm" disabled={disabled || !openLabels} onClick={() => openLabels?.('list')}>编辑标签列表</Button><Button size="sm" disabled={disabled || !openLabels} onClick={() => openLabels?.('layout')}>布局与卡片</Button></div>;
    if ((component.type === 'MigrationLine' && field.key === 'lines') || (component.type === 'MultiPathAnimation' && field.key === 'paths')) return <PathSummary value={value} migration={component.type === 'MigrationLine'} disabled={disabled || !openPaths} onOpen={() => openPaths?.(component.type === 'MigrationLine' ? 'migration' : 'multi')} />;
    if (component.type === 'Heatmap' && ['data', 'colors', 'thresholds'].includes(field.key)) return <div className="w3dr-collection-summary w3dr-heat-summary"><span>已配置 {Array.isArray(value) ? value.length : 0} 项</span><Button size="sm" disabled={disabled || !openHeatmap} onClick={() => openHeatmap?.(field.key as 'data' | 'colors' | 'thresholds')}>{field.key === 'data' ? '编辑热力点' : field.key === 'colors' ? '编辑颜色梯度' : '编辑阈值映射'}</Button></div>;
    if (component.type === 'CameraTour' && field.key === 'views') return <div className="w3dr-collection-summary w3dr-tour-summary"><span>已配置 {Array.isArray(value) ? value.length : 0} 条视角</span><Button size="sm" disabled={disabled || !openTour} onClick={openTour}>编辑巡游视角</Button></div>;
    if (typeof value === 'object' || field.type === 'json' || field.type === 'array') return <RawJson label={label} value={value} disabled={disabled} placeholder={field.placeholder} onCommit={set} />;
    return <Input aria-label={label} key={String(value)} defaultValue={String(value ?? '')} disabled={disabled} placeholder={field.placeholder} onBlur={event => { if (event.target.value !== String(value ?? '')) set(event.target.value); }} />;
}

function ModelToggle({ label, hint, checked, disabled, onChange }: { label: string; hint?: string; checked: boolean; disabled: boolean; onChange(value: boolean): void }) {
    const id = useId();
    const hintId = hint ? id + '-hint' : undefined;
    return <div className="w3dr-model-toggle">
        <div>
            <label htmlFor={id}>{label}</label>
            {hint && <p id={hintId} className="mogl-field-hint">{hint}</p>}
        </div>
        <Switch id={id} aria-describedby={hintId} checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </div>;
}

function PointsField({ value, label, disabled, onCommit }: { value: unknown; label: string; disabled: boolean; onCommit(value: number[][]): boolean }) {
    const [draft, setDraft] = useState<string | null>(null), [rejected, setRejected] = useState(false);
    return <div><Textarea aria-label={label} aria-invalid={rejected} disabled={disabled} rows={5} value={draft ?? formatPoints(value)} placeholder={'0,0\n4,0\n4,3\n0,3'} onChange={event => { setDraft(event.target.value); setRejected(false); }} onBlur={() => {
        if (draft === null) return;
        if (draft === formatPoints(value)) { setDraft(null); setRejected(false); return; }
        const accepted = onCommit(parsePoints(draft));
        setRejected(!accepted);
        if (accepted) setDraft(null);
    }} />{rejected && <p role="alert" className="w3dr-error">轮廓点配置未保存，请修正后重试</p>}</div>;
}

function PathSummary({ value, migration, disabled, onOpen }: { value: unknown; migration: boolean; disabled: boolean; onOpen(): void }) {
    let count: number | null = null;
    try { const parsed: unknown = typeof value === 'string' ? JSON.parse(value) : value; count = Array.isArray(parsed) ? parsed.length : parsed && typeof parsed === 'object' ? 1 : 0; } catch { count = null; }
    return <div className="w3dr-collection-summary w3dr-path-summary"><span>{count === null ? '数据格式待检查' : '已配置 ' + count + ' 条' + (migration ? '线条' : '路径')}</span><Button size="sm" disabled={disabled} onClick={onOpen}>{migration ? '编辑线条列表' : '编辑多轨迹数据'}</Button></div>;
}
