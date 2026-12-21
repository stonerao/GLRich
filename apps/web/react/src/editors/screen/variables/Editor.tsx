import { useState } from 'react';
import { getDefaultValue, pageVariableGroupPath, pageVariableName, validateVariableValue, VARIABLE_TYPES, type VariableDefinition, type VariableType } from '@w3d/variables';
import { Button, Dialog, DialogContent, FieldRow, Input, Select, Tabs, TabsContent, TabsList, TabsTrigger, Textarea, ValueField, VectorField } from '@w3d/ui';
import type { VariableDraft } from '@w3d/contracts/schemas';
import { StructuredFields } from '../layout/Structured';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { PasteVariableValue } from './PasteValue';
import { VariablePromptDraft } from './PromptDraft';
import { VariableGroupField } from './GroupField';
import { variableNameIssue } from './draft-names';

export function TypedValue({ value, type, label, change, disabled }: { value: unknown; type: VariableType; label: string; change: (value: unknown) => void; disabled?: boolean }) {
    if (type === 'vector2' || type === 'vector3') return <VectorField label={label} value={Array.isArray(value) ? value as number[] : type === 'vector2' ? [0, 0] : [0, 0, 0]} axes={type === 'vector2' ? ['X', 'Y'] : ['X', 'Y', 'Z']} onValueCommit={change} disabled={disabled} />;
    if (['string', 'number', 'boolean'].includes(type)) return <ValueField definition={{ label, kind: type === 'string' ? 'text' : type === 'number' ? 'number' : 'boolean', nullable: true }} value={value} onValueCommit={change} disabled={disabled} />;
    return <StructuredFields label={label} value={value} change={change} disabled={disabled} />;
}
function applyVariableDraft(base: VariableDefinition, draft: VariableDraft): VariableDefinition {
    return { ...base, displayName: draft.name, type: draft.type, value: draft.value, defaultValue: draft.defaultValue,
        description: draft.description ?? base.description };
}

export function VariableEditor({ initial, creating, groups, existingNames, close, save, saveMany, disabled }: {
    initial: VariableDefinition; creating: boolean; close: () => void; save: (value: VariableDefinition) => void;
    groups: readonly (readonly string[])[];
    existingNames: (path: readonly string[]) => ReadonlySet<string>; saveMany: (values: VariableDefinition[]) => void; disabled?: boolean;
}) {
    const [value, setValue] = useState(() => structuredClone(initial)), [base] = useState(() => JSON.stringify(initial)), [error, setError] = useState('');
    const [tab, setTab] = useState('manual');
    const [paste, setPaste] = useState<'value' | 'defaultValue' | null>(null);
    const markDraftInput = useStagedDraftRegistration(JSON.stringify(value) !== base, close);
    const path = pageVariableGroupPath(value), name = pageVariableName(value), initialName = pageVariableName(initial);
    const names = existingNames(path);
    const nameIssue = variableNameIssue(name, names);
    const manual = <>
        <FieldRow label="变量名" error={nameIssue || undefined}><Input aria-label="变量名" value={name} aria-invalid={Boolean(nameIssue)} disabled={disabled}
            onChange={event => setValue({ ...value, displayName: event.target.value })} /></FieldRow>
        {!creating && initial.displayName !== undefined && <FieldRow label="引用名" hint="表达式和脚本可使用此名称">
            <Input aria-label="变量引用名" value={initial.ref.name} readOnly />
        </FieldRow>}
        {!creating && name.trim() !== initialName && initial.displayName === undefined && !path.length && !pageVariableGroupPath(initial).length &&
            <p className="muted">重命名会同步画布、组件属性及内嵌三维的部分绑定。脚本、模板、事件和外部场景中的引用需要检查。</p>}
        <FieldRow label="类型"><Select label="变量类型" value={value.type} disabled={disabled || paste !== null} options={Object.values(VARIABLE_TYPES).map(type => ({ value: type, label: type }))} onValueChange={type => {
            const nextType = type as VariableType;
            setValue(previous => ({ ...previous, type: nextType, value: getDefaultValue(nextType), defaultValue: previous.defaultValue === undefined ? undefined : getDefaultValue(nextType) }));
        }} /></FieldRow>
        {([['value', '当前值'], ['defaultValue', '默认值']] as const).map(([field, label]) => <FieldRow key={field} label={label}>
            <div className="page-variable-value-editor">
                {field === 'defaultValue' && value.defaultValue === undefined ? <Button size="sm" variant="ghost" disabled={disabled || paste !== null}
                    onClick={() => setValue(previous => ({ ...previous, defaultValue: getDefaultValue(previous.type) }))}>设置默认值</Button> :
                    <TypedValue label={'变量' + label} type={value.type} value={value[field]} disabled={disabled} change={next => setValue(previous => ({ ...previous, [field]: next }))} />}
                {paste === field ? <PasteVariableValue label={label} type={value.type} creating={creating} disabled={disabled} close={() => setPaste(null)} apply={parsed => {
                    setValue(previous => parsed.type === previous.type ? { ...previous, [field]: parsed.value } :
                        { ...previous, type: parsed.type, value: getDefaultValue(parsed.type), defaultValue: previous.defaultValue === undefined ? undefined : getDefaultValue(parsed.type), [field]: parsed.value });
                    setPaste(null); setError('');
                }} /> : <Button size="sm" aria-label={'粘贴' + label} disabled={disabled || paste !== null} onClick={() => setPaste(field)}>粘贴数据</Button>}
            </div>
        </FieldRow>)}
        <FieldRow label="描述"><Textarea aria-label="变量描述" value={value.description || ''} disabled={disabled} onChange={event => setValue({ ...value, description: event.target.value })} /></FieldRow>
    </>;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={creating ? '添加页面变量' : `编辑变量 ${initialName}`} className={tab === 'ai' ? 'page-variable-dialog page-variable-dialog--ai' : 'page-variable-dialog'} onInputCapture={markDraftInput} description="保存后可在页面中撤销。变量列表会单独标记与定义不同的运行值。">
        <div className="page-variable-group-field">
            <VariableGroupField label="所属分组" rootLabel="未分组" groups={groups} path={path} disabled={disabled}
                onChange={groupPath => { setValue(previous => ({ ...previous, groupPath: [...groupPath] })); setError(''); }} />
        </div>
        {creating ? <Tabs value={tab} onValueChange={setTab}>
            <TabsList aria-label="创建变量方式"><TabsTrigger value="manual">手动填写</TabsTrigger><TabsTrigger value="ai">AI 解析</TabsTrigger></TabsList>
            <TabsContent value="manual" forceMount hidden={tab !== 'manual'}>{manual}</TabsContent>
            <TabsContent value="ai" forceMount hidden={tab !== 'ai'}><VariablePromptDraft existingNames={names} disabled={disabled} apply={draft => {
                setValue(previous => applyVariableDraft(previous, draft));
                setPaste(null); setError(''); setTab('manual');
            }} saveSelected={drafts => {
                try {
                    saveMany(drafts.map(draft => applyVariableDraft({ ...initial, id: crypto.randomUUID(), groupPath: [...path] }, draft)));
                    close();
                } catch (reason) { setError(reason instanceof Error ? reason.message : '批量保存变量失败'); }
            }} /></TabsContent>
        </Tabs> : manual}
        {disabled && <p role="status">页面正在保存或由 Agent 编辑，变量草稿已保留。</p>}
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="dialog-actions"><Button onClick={close}>取消</Button>{tab === 'manual' && <Button variant="primary" disabled={disabled || paste !== null || Boolean(nameIssue)} onClick={() => {
            try { validateVariableValue(value.type, value.value); if (value.defaultValue !== undefined) validateVariableValue(value.type, value.defaultValue); save(value); close(); }
            catch (reason) { setError(reason instanceof Error ? reason.message : '变量保存失败'); }
        }}>保存变量</Button>}</div>
    </DialogContent></Dialog>;
}
