import { useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Button, Checkbox, CommitTextField, IconButton, Select } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { aggregateKinds, type ModelField } from '../../../api/models';
import { FormulaEditor } from './formula/Editor';

export function FieldTable({ fields, change, disabled, sql = false, api = false, factTable, sourceType, sourceIdentity = '', onFormulaDraftChange }: { fields: ModelField[]; change: (value: ModelField[]) => void; disabled?: boolean; sql?: boolean; api?: boolean; factTable?: string; sourceType?: string; sourceIdentity?: string; onFormulaDraftChange?: (dirty: boolean) => void }) {
    const [formula, setFormula] = useState<{ actor: string; sourceIdentity: string; index?: number; field?: ModelField } | null>(null);
    const openFormula = (index?: number) => setFormula({ actor: readToken(), sourceIdentity, index, field: index === undefined ? undefined : fields[index] });
    const edit = (index: number, patch: Partial<ModelField>) => change(fields.map((field, i) => i === index ? { ...field, ...patch } : field));
    const move = (index: number, by: number) => { const next = [...fields]; [next[index], next[index + by]] = [next[index + by], next[index]]; change(next.map((field, sortOrder) => ({ ...field, sortOrder }))); };
    return <section className="model-editor-section" data-graph-fields={!api && !sql || undefined}><div className="section-heading"><div><h2>模型字段 <span className="count">{fields.length}</span></h2>{api && <p className="muted">字段来源填写响应对象中的路径，也兼容旧版完整路径。</p>}{sql && <p className="muted">解析 SQL 获取字段，再调整别名、可见性和格式。</p>}</div>
        {!sql && <Button size="sm" disabled={disabled} onClick={() => {
            if (!api) { openFormula(); return; }
            let index = fields.length + 1; while (fields.some(field => field.fieldName === 'field' + index)) index++;
            change([...fields, { fieldName: 'field' + index, fieldType: 'DIMENSION', sourceField: '', visible: 1, sortOrder: fields.length }]);
        }}><Plus size={14} />{api ? '添加字段' : '计算字段'}</Button>}</div>
        {!fields.length ? <p className="muted">{api ? '未配置字段时读取响应中的全部顶层字段。' : '尚未选择字段。明细/统计模型默认读取事实表全部列；SQL 模型可先解析字段。'}</p> :
            <div className="model-field-table"><table className="project-table"><thead><tr><th>可见</th><th>字段名称</th><th>显示名称</th><th>类型 / 数据类型</th><th>{sql ? 'SQL 结果字段' : '来源 / 计算表达式'}</th><th>聚合</th><th>格式</th>{api && <th>查询默认排序</th>}<th>顺序 / 操作</th></tr></thead>
                <tbody>{fields.map((field, index) => <tr key={field.id as string || index}>
                    <td><Checkbox aria-label={field.fieldName + '可见'} disabled={disabled} checked={field.visible !== false && field.visible !== 0} onCheckedChange={value => edit(index, { visible: value === true ? 1 : 0 })} /></td>
                    <td><CommitTextField label={'字段名称 ' + (index + 1)} disabled={disabled} value={field.fieldName} onValueCommit={fieldName => edit(index, { fieldName })} /></td>
                    <td><CommitTextField label={field.fieldName + '显示名称'} disabled={disabled} value={field.fieldAlias} onValueCommit={fieldAlias => edit(index, { fieldAlias })} /></td>
                    <td><Select label={field.fieldName + '字段类型'} disabled={disabled} value={field.fieldType || 'DIMENSION'} options={[{ value: 'DIMENSION', label: '维度' }, { value: 'MEASURE', label: '度量' }, { value: 'CALCULATED', label: '计算字段' }]}
                        onValueChange={fieldType => edit(index, { fieldType, isCalculated: fieldType === 'CALCULATED' ? 1 : 0 })} />
                        <CommitTextField label={field.fieldName + '数据类型'} disabled={disabled} placeholder="按来源推断" value={field.dataType} onValueCommit={value => edit(index, { dataType: value || undefined })} /></td>
                    <td>{!sql && (field.isCalculated || field.fieldType === 'CALCULATED') ? <><CommitTextField multiline label={field.fieldName + '计算表达式'} disabled={disabled} value={field.calculationExpression ?? field.calculationFormula} placeholder="例如 SUM(sales.amount) / COUNT(*)" onValueCommit={calculationExpression => edit(index, { calculationExpression })} />{!api && <Button size="sm" disabled={disabled} onClick={() => openFormula(index)}>编辑公式</Button>}</> :
                        <><small title={field.sourceTable}>{field.sourceTable || (api ? '响应数据' : '当前 SQL')}</small><CommitTextField label={field.fieldName + '来源字段'} disabled={disabled} value={field.sourceField || field.fieldName} onValueCommit={sourceField => edit(index, { sourceField })} /></>}</td>
                    <td><Select label={field.fieldName + '聚合方式'} disabled={disabled || sql || Boolean(field.isCalculated) || field.fieldType === 'CALCULATED'} value={field.aggregationType || 'NONE'} options={aggregateKinds.map(value => ({ value, label: value === 'NONE' ? '不聚合' : value }))} onValueChange={aggregationType => edit(index, { aggregationType })} /></td>
                    <td><CommitTextField label={field.fieldName + '格式模板'} disabled={disabled} value={field.formatPattern} placeholder="可选" onValueCommit={formatPattern => edit(index, { formatPattern })} /></td>
                    {api && <td><Select label={field.fieldName + '默认排序'} disabled={disabled}
                        value={['ASC', 'DESC'].includes(String(field.sortDirection).toUpperCase()) ? String(field.sortDirection).toUpperCase() : 'NONE'}
                        options={[{ value: 'NONE', label: '不排序' }, { value: 'ASC', label: '升序' }, { value: 'DESC', label: '降序' }]}
                        onValueChange={sortDirection => edit(index, { sortDirection })} /></td>}
                    <td><div className="model-inline-actions"><IconButton label={'上移字段 ' + field.fieldName} disabled={disabled || index === 0} onClick={() => move(index, -1)}><ArrowUp size={14} /></IconButton>
                        <IconButton label={'下移字段 ' + field.fieldName} disabled={disabled || index === fields.length - 1} onClick={() => move(index, 1)}><ArrowDown size={14} /></IconButton>
                        <IconButton label={'移除字段 ' + field.fieldName} disabled={disabled} onClick={() => change(fields.filter((_, i) => i !== index))}><Trash2 size={14} /></IconButton></div></td>
                </tr>)}</tbody></table></div>}
        {formula && <FormulaEditor fields={fields} field={formula.field} index={formula.index} factTable={factTable} sourceType={sourceType} disabled={disabled} onDraftChange={onFormulaDraftChange} close={() => setFormula(null)} apply={value => {
            if (formula.actor !== readToken() || formula.sourceIdentity !== sourceIdentity) throw Error('登录状态或模型来源已变化，请重新打开公式编辑器');
            if (formula.index !== undefined) {
                if (fields[formula.index] !== formula.field) throw Error('当前字段已变化，请重新打开公式编辑器');
                edit(formula.index, { ...value });
            } else change([...fields, { ...value, fieldAlias: value.fieldName, fieldType: 'CALCULATED', isCalculated: 1, visible: 1, sortOrder: fields.length }]);
        }} />}
    </section>;
}
