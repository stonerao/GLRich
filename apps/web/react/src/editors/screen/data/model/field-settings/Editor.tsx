import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, Dialog, DialogContent, FieldRow, NumericField, Select, Switch } from '@w3d/ui';
import { readToken } from '../../../../../api/client';
import { MapFields } from '../../parameters/Map';
import { commitModelField, readModelField, type ModelFieldKind } from './model';
import { useStagedDraftRegistration } from '../../../plan/points/navigation';

function FieldDialog({ config, kind, field, change, close }: { config: DataRecord; kind: ModelFieldKind; field: string; change: (value: DataRecord) => void; close: () => void }) {
    const [base] = useState(() => ({ config, token: readToken() })), [draft, setDraft] = useState(() => structuredClone(readModelField(config, kind, field))), [error, setError] = useState('');
    const markDraftInput = useStagedDraftRegistration(JSON.stringify(draft) !== JSON.stringify(readModelField(base.config, kind, field)), close);
    const edit = (patch: DataRecord) => { setDraft(value => ({ ...value, ...patch })); setError(''); }, aggregation = record(draft.aggregation);
    const metric = (patch: DataRecord) => edit({ aggregation: { ...aggregation, ...patch } });
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="模型字段设置" onInputCapture={markDraftInput} description={field + ' · 确认后更新当前请求草稿，外层确认可整体撤销。'} className="screen-request-dialog">
        <div className="screen-request-body"><FieldRow label="字段别名"><CommitTextField label="字段显示别名" value={draft.alias} onValueCommit={alias => edit({ alias })} /></FieldRow>
            {kind === 'metrics' ? <>
                {config.modelType === 'AGGREGATION' && <FieldRow label="聚合函数"><Select label="指标聚合函数" value={String(aggregation.function || 'NONE')} options={[['NONE', '无'], ['SUM', '求和'], ['AVG', '平均值'], ['COUNT', '计数'], ['COUNT_DISTINCT', '去重计数'], ['MAX', '最大值'], ['MIN', '最小值']].map(([value, label]) => ({ value, label }))} onValueChange={value => metric({ function: value })} /></FieldRow>}
                <FieldRow label="数值换算"><Select label="指标数值换算" value={String(aggregation.format || 'number')} options={[['number', '原始数值'], ['percent', '比例转百分比（×100）'], ['hundred', '百（÷100）'], ['thousand', '千（÷1,000）'], ['wan', '万（÷10,000）'], ['million', '百万（÷1,000,000）'], ['ten_million', '千万（÷10,000,000）'], ['hundred_million', '亿（÷100,000,000）']].map(([value, label]) => ({ value, label }))} onValueChange={format => metric({ format })} /></FieldRow>
                <FieldRow label="显示单位"><CommitTextField label="指标显示单位" value={aggregation.unit} onValueCommit={unit => metric({ unit })} /></FieldRow>
                <FieldRow label="固定小数位"><Switch aria-label="指标固定小数位" checked={aggregation.decimals !== undefined} onCheckedChange={checked => metric({ decimals: checked ? 2 : undefined })} /></FieldRow>
                {aggregation.decimals !== undefined && <FieldRow label="小数位数"><NumericField aria-label="指标小数位数" min={0} max={20} step={1} value={Number(aggregation.decimals)} onValueCommit={decimals => metric({ decimals })} /></FieldRow>}
            </> : <>
                <FieldRow label="转换类型"><Select label="维度转换类型" value={String(record(draft.transform).type || 'none')} options={[{ value: 'none', label: '无（保留已有映射）' }, { value: 'escape', label: '转义（正向值映射）' }, { value: 'unescape', label: '反转义（反向值映射）' }]} onValueChange={type => edit({ transform: { ...record(draft.transform), type } })} /></FieldRow>
                <MapFields label="字段值映射" value={draft.valueMapping} change={valueMapping => edit({ valueMapping })} />
                <p className="muted">正向使用原值查找显示值，反向使用显示值查找原值。反向结果重复时需要修正映射。</p>
            </>}
        </div>{error && <p className="form-error" role="alert">{error}</p>}<div className="screen-request-actions"><Button variant="secondary" onClick={close}>取消字段设置</Button><Button onClick={() => {
            try { if (config !== base.config || readToken() !== base.token) throw Error('字段配置或编辑身份已改变，请重新打开'); change(commitModelField(config, kind, field, draft)); close(); }
            catch (reason) { setError(reason instanceof Error ? reason.message : '更新字段设置失败'); }
        }}>应用字段设置</Button></div>
    </DialogContent></Dialog>;
}

export function ModelFieldSettings({ config, kind, field, change }: { config: DataRecord; kind: ModelFieldKind; field: string; change: (value: DataRecord) => void }) {
    const [open, setOpen] = useState(false);
    return <><Button size="sm" variant="secondary" disabled={!field} aria-label={'设置' + (kind === 'metrics' ? '指标 ' : kind === 'series' ? '系列 ' : '维度 ') + field} onClick={() => setOpen(true)}>字段设置</Button>{open && <FieldDialog key={kind + field} config={config} kind={kind} field={field} change={change} close={() => setOpen(false)} />}</>;
}
