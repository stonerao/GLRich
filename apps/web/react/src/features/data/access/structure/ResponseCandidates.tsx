import { useState } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';
import type { ResponseCandidate, ResponseSample, ResponseTemplate } from './response';

const templates: { value: ResponseTemplate; label: string }[] = [
    { value: 'table-list', label: '表格列表' },
    { value: 'echarts-dataset', label: 'ECharts dataset' },
    { value: 'single-value', label: '单值' },
    { value: 'tree', label: '树结构' }
];
const pathLabel = (path: string) => path || '（响应根）';

export function ResponseCandidates({ sample, currentPath, disabled, configuration, hasMappings, apply }: {
    sample: ResponseSample | null;
    currentPath: string;
    disabled?: boolean;
    configuration: string;
    hasMappings: boolean;
    apply: (candidate: ResponseCandidate, template: ResponseTemplate, includeFields: boolean) => void;
}) {
    const [path, setPath] = useState<string | null>(null), [template, setTemplate] = useState<ResponseTemplate | null>(null);
    const [pending, setPending] = useState<{ candidate: ResponseCandidate; template: ResponseTemplate; configuration: string; sample: ResponseSample } | null>(null);
    const candidate = sample?.candidates.find(item => item.path === path) || sample?.candidates[0];
    const selectedTemplate = template || candidate?.template || 'table-list';
    return <section className="access-response-candidates"><h3>响应数据候选</h3>
        {!sample ? <p className="muted">在结果预览中运行 HTTP 接入后，可从返回数据选择路径和字段。</p> : !candidate ? <p className="muted">最近一次响应没有可用数据。</p> : <>
            <p className="muted">基于最近一次试运行识别；字段来自样本。当前路径：{pathLabel(currentPath)}。</p>
            <FieldRow label="响应路径"><Select label="响应数据候选路径" value={'path:' + candidate.path} disabled={disabled} options={sample.candidates.map(item => ({ value: 'path:' + item.path, label: pathLabel(item.path) + ' · ' + (item.kind === 'array' ? '数组 ' + item.count + ' 条' : item.kind === 'object' ? '对象' : '单值') }))} onValueChange={value => { setPath(value.slice(5)); setTemplate(null); }} /></FieldRow>
            <p className="muted">{candidate.fields.length ? '样本字段：' + candidate.fields.map(field => field.name).join('、') : '当前样本没有可识别的字段，可先选择路径后重新运行。'}</p>
            <FieldRow label="输出模板"><Select label="响应候选输出模板" value={selectedTemplate} disabled={disabled} options={templates} onValueChange={value => setTemplate(value as ResponseTemplate)} /></FieldRow>
            <div className="access-actions"><Button size="sm" disabled={disabled} onClick={() => apply(candidate, selectedTemplate, false)}>仅使用路径</Button>
                <Button size="sm" variant="secondary" disabled={disabled || !candidate.fields.length} onClick={() => {
                    if (hasMappings) setPending({ candidate, template: selectedTemplate, configuration, sample });
                    else apply(candidate, selectedTemplate, true);
                }}>应用路径与字段</Button></div>
        </>}
        <Dialog open={Boolean(pending)} onOpenChange={open => { if (!open) setPending(null); }}><DialogContent title="替换输出字段与映射" description="将使用所选响应样本重建输出字段和结构映射；其他接入配置会保留。">
            {pending && <p>响应路径：{pathLabel(pending.candidate.path)} · 输出模板：{templates.find(item => item.value === pending.template)?.label}</p>}
            {pending && (pending.configuration !== configuration || pending.sample !== sample) && <p role="alert" className="form-error">响应样本或接入配置已变化，请关闭后重新选择。</p>}
            <div className="dialog-actions"><Button onClick={() => setPending(null)}>取消</Button><Button variant="primary" disabled={disabled || !pending || pending.configuration !== configuration || pending.sample !== sample} onClick={() => { if (pending) apply(pending.candidate, pending.template, true); setPending(null); }}>确认替换</Button></div>
        </DialogContent></Dialog>
    </section>;
}
