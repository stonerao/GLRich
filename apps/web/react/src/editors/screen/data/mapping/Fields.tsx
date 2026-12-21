import { useId, useState } from 'react';
import { type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, CommitTextField, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { useComponentPreview } from '../provider';
import { commitFieldMappings, mappingFrame, mappingSource, matchesField } from './model';
import { useStagedDraftRegistration } from '../../plan/points/navigation';
import { pathField } from '../../ai-settings/model';
import { useSettingsAI } from '../../ai-settings/useSettingsAI';

function MappingDialog({ component, session, runtime, close }: { component: ScreenComponent; session: ScreenSession; runtime: ReturnType<typeof useComponentPreview>; close: () => void }) {
    const [base] = useState(() => ({ component, session, token: readToken() }));
    const [source, setSource] = useState(runtime.remote && runtime.available ? 'runtime' : 'template');
    const [patch, setPatch] = useState<DataRecord>({}), [error, setError] = useState('');
    const markDraftInput = useStagedDraftRegistration(Object.keys(patch).length > 0, close);
    const list = useId(), editable = mappingFrame(base.component) === 'VChart';
    const available = source !== 'runtime' || runtime.available;
    const data = mappingSource(source === 'runtime' ? runtime.component.option.dataset : component.option.dataset);
    const fields = Object.keys(base.component.option).filter(key => key.endsWith('Field'));
    const values = { ...base.component.option, ...patch };
    const change = (field: string, value: unknown) => { setPatch(before => ({ ...before, [field]: value })); setError(''); };
    const status = (field: unknown) => !available ? '等待数据' : matchesField(field, data) ? '匹配成功' : '匹配失败';
    const apply = () => {
        try {
            if (session !== base.session || readToken() !== base.token) throw Error('编辑身份已变化，请重新打开字段映射');
            commitFieldMappings(session, base.component, patch); close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '字段映射应用失败'); }
    };
    const ai = useSettingsAI({ component, session, disabled: !editable, area: source === 'runtime' ? '实际响应字段映射' : '静态数据模板字段映射',
        revisionContext: source + ':' + JSON.stringify(data.candidates),
        draft: values, update: next => {
            setPatch(Object.fromEntries(fields.filter(field => JSON.stringify(next[field]) !== JSON.stringify(base.component.option[field])).map(field => [field, next[field]])));
            setError('');
        },
        fields: draft => fields.filter(field => !Array.isArray(draft[field])).map(field => pathField(draft, [field], field + ' 映射字段', 'choice',
            { options: data.candidates.filter(value => value.length <= 160).slice(0, 60).map(value => ({ value, label: value })) })),
        blockedReason: !available || !data.candidates.length ? '请先读取有字段的组件模板或运行结果。' : undefined,
    });
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="组件字段映射" headerActions={ai.action} onInputCapture={markDraftInput} description={editable ? '配置图表使用的字段，确认后可整体撤销。' : '按数据维度检查每一行的字段。'} className="screen-request-dialog">
        {ai.panel}
        <div className="screen-request-body">
            {runtime.remote && <FieldRow label="检查数据"><Select label="字段映射数据来源" value={source} options={[{ value: 'template', label: '组件模板' }, { value: 'runtime', label: '运行结果' }]} onValueChange={setSource} /></FieldRow>}
            <p className="muted" role="status">{available ? `共 ${data.rows.length} 条记录` : '等待当前运行结果'}</p>
            <datalist id={list}>{data.candidates.map(field => <option key={field} value={field} />)}</datalist>
            <table className="screen-mapping-table"><thead><tr><th>字段</th><th>{editable ? '接口映射字段' : '映射'}</th><th>状态</th></tr></thead><tbody>
                {editable ? fields.map(field => {
                    const value = values[field];
                    return <tr key={field}><th scope="row">{field}</th><td>{Array.isArray(value) ? <div className="screen-mapping-array">
                        {value.map((item, index) => <div key={index}><CommitTextField label={`${field} 映射 ${index + 1}`} value={item} list={list} onValueCommit={next => change(field, value.map((previous, position) => position === index ? next : previous))} />
                            <Button size="sm" variant="ghost" aria-label={`移除 ${field} 映射 ${index + 1}`} onClick={() => change(field, value.filter((_, position) => position !== index))}>移除</Button></div>)}
                        <Button size="sm" variant="secondary" onClick={() => change(field, [...value, ''])}>添加 {field} 映射</Button>
                    </div> : <CommitTextField label={`${field} 映射`} value={value} list={list} onValueCommit={next => change(field, next)} />}</td>
                        <td>{Array.isArray(value) ? value.map((item, index) => <div key={index}>{status(item)}</div>) : status(value)}</td></tr>;
                }) : data.dimensions.map((field, index) => <tr key={index}><th scope="row">{index === 0 ? '通用标识' : `数据项-${index}`}</th><td>{field}</td><td>{index === 0 ? '无' : status(field)}</td></tr>)}
            </tbody></table>
            {!(editable ? fields.length : data.dimensions.length) && <p className="muted">{editable ? '当前组件没有字段映射配置' : '当前数据没有声明 dimensions'}</p>}
            <p className="muted">{editable ? '候选字段可直接输入。' : '维度名称来自数据中的 dimensions。'}匹配状态按所有记录检查，null、0 和 false 均为有效值。</p>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="screen-request-actions"><Button variant="secondary" onClick={close}>{editable ? '取消' : '关闭'}</Button>{editable && <Button onClick={apply}>确认字段映射</Button>}</div>
    </DialogContent></Dialog>;
}

export function FieldMappingSettings({ component, session, disabled }: { component: ScreenComponent; session: ScreenSession; disabled?: boolean }) {
    const [open, setOpen] = useState(false), runtime = useComponentPreview(component), frame = mappingFrame(component);
    if (frame !== 'echarts' && frame !== 'VChart') return null;
    return <><Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>字段映射</Button>{open && <MappingDialog key={component.id} component={component} session={session} runtime={runtime} close={() => setOpen(false)} />}</>;
}
