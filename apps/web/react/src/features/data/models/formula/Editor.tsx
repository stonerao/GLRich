import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, Select, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import type { ModelField } from '../../../../api/models';
import { formulaFieldReference, formulaGroups, insertFormula, type FormulaSnippet } from './model';

export interface FormulaValue { fieldName: string; dataType?: string; calculationExpression: string }
export function FormulaEditor({ fields, field, index, factTable, sourceType, disabled, apply, close, onDraftChange }: {
    fields: ModelField[]; field?: ModelField; index?: number; factTable?: string; sourceType?: string; disabled?: boolean;
    apply: (value: FormulaValue) => void; close: () => void; onDraftChange?: (dirty: boolean) => void;
}) {
    const [name, setName] = useState(field?.fieldName || ''), [dataType, setDataType] = useState(field ? field.dataType || '__auto' : 'DECIMAL');
    const [expression, setExpression] = useState(() => String(field?.calculationExpression ?? field?.calculationFormula ?? ''));
    const baseline = useRef(JSON.stringify([name, dataType, expression]));
    const [error, setError] = useState(''), [selectedSnippet, setSelectedSnippet] = useState<FormulaSnippet | null>(null), input = useRef<HTMLTextAreaElement>(null), selection = useRef<number | null>(null);
    const options = ['__auto', 'DECIMAL', 'INTEGER', 'STRING', 'DATE', 'DATETIME'];
    if (dataType && !options.includes(dataType)) options.push(dataType);
    const available = fields.filter((candidate, candidateIndex) => candidateIndex !== index && Boolean(candidate.fieldName));
    const grouped = new Map<string, ModelField[]>();
    for (const candidate of available) {
        const group = candidate.isCalculated || candidate.fieldType === 'CALCULATED' ? '计算字段' : candidate.sourceTable || factTable || '来源字段';
        grouped.set(group, [...(grouped.get(group) || []), candidate]);
    }
    const insert = (snippet: FormulaSnippet) => {
        const element = input.current; if (!element || disabled) return;
        const next = insertFormula(expression, element.selectionStart, element.selectionEnd, snippet);
        selection.current = next.cursor; setExpression(next.value); setError('');
    };
    useLayoutEffect(() => { onDraftChange?.(baseline.current !== JSON.stringify([name, dataType, expression])); }, [name, dataType, expression, onDraftChange]);
    useEffect(() => () => onDraftChange?.(false), [onDraftChange]);
    useLayoutEffect(() => {
        if (selection.current === null || !input.current) return;
        input.current.focus(); input.current.setSelectionRange(selection.current, selection.current); selection.current = null;
    }, [expression]);
    const save = () => {
        try {
            const fieldName = name.trim();
            if (!fieldName) throw Error('请填写字段名称');
            if (fieldName.length > 255) throw Error('字段名称不能超过 255 个字符');
            if (fields.some((item, itemIndex) => itemIndex !== index && item.fieldName === fieldName)) throw Error('字段名称已存在');
            if (!expression.trim()) throw Error('请填写计算表达式');
            apply({ fieldName, dataType: dataType === '__auto' ? undefined : dataType, calculationExpression: expression }); close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '无法应用计算字段'); }
    };
    const groups = formulaGroups(sourceType);
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={field ? '编辑计算字段' : '新建计算字段'} description="插入字段和函数后应用到模型草稿，可在预览中执行校验。" className="model-formula-dialog" onPointerDownOutside={event => event.preventDefault()}>
        <div className="model-formula-fields"><FieldRow label="字段名称"><Input aria-label="计算字段名称" value={name} maxLength={255} disabled={disabled || Boolean(field)} onChange={event => setName(event.target.value)} /></FieldRow>
            <FieldRow label="数据类型"><Select label="计算字段数据类型" value={dataType} disabled={disabled} options={options.map(value => ({ value, label: ({ __auto: '按来源推断', DECIMAL: '数字', INTEGER: '整数', STRING: '字符串', DATE: '日期', DATETIME: '日期时间' } as Record<string, string>)[value] || value }))} onValueChange={setDataType} /></FieldRow></div>
        <div className="model-formula-layout"><div className="model-formula-main"><label htmlFor="model-formula-expression">计算表达式</label><Textarea id="model-formula-expression" ref={input} aria-label="计算字段表达式" rows={7} value={expression} disabled={disabled} placeholder="例如 SUM(销售额) / COUNT(*)" onChange={event => { setExpression(event.target.value); setError(''); }} />
            <Tabs defaultValue={groups[0].label}><TabsList aria-label="计算函数分类">{groups.map(group => <TabsTrigger key={group.label} value={group.label}>{group.label}</TabsTrigger>)}</TabsList>{groups.map(group => <TabsContent key={group.label} value={group.label}><div className="model-formula-snippets">{group.snippets.map(snippet => <Button key={snippet.label} size="sm" disabled={disabled} onClick={() => { setSelectedSnippet(snippet); insert(snippet); }}>{snippet.label}</Button>)}</div></TabsContent>)}</Tabs>
            {selectedSnippet && <p className="muted" role="status">{selectedSnippet.label} 语法：<code>{selectedSnippet.replace ? selectedSnippet.before : selectedSnippet.before + '字段' + (selectedSnippet.after || '')}</code></p>}
            <p className="muted">点击右侧字段可插入表字段或计算字段的引用。选中文字后插入函数会包裹所选内容，函数与日期语法由当前数据源执行。</p></div>
            <aside className="model-formula-source" aria-label="可用计算字段"><strong>可用字段</strong>{!available.length ? <p className="muted">请先在图形模型中选择来源字段。</p> : [...grouped].map(([group, candidates]) => <section key={group}><h3>{group}</h3><ul>{candidates.map((candidate, candidateIndex) => {
                const reference = formulaFieldReference(candidate, factTable, sourceType);
                return <li key={candidate.fieldName + ':' + candidateIndex}><Button variant="ghost" size="sm" disabled={disabled} title={reference} onClick={() => insert({ label: candidate.fieldName, before: reference, replace: true })}>{candidate.fieldAlias || candidate.fieldName}</Button></li>;
            })}</ul></section>)}</aside></div>
        {error && <p role="alert" className="form-error">{error}</p>}<div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={save}>应用到模型</Button></div>
    </DialogContent></Dialog>;
}
