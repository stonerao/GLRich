import { memo, useState } from 'react';
import { Button, CommitTextField, Dialog, DialogContent, FieldRow, IconButton, Textarea, ValueField } from '@w3d/ui';
import { ArrowDown, ArrowUp, Image as ImageIcon, Trash2 } from 'lucide-react';
import { componentText, findComponentById, readPath, writePath, type DataRecord } from '@w3d/screen-core';
import type { ScreenInspectorProps } from '../types';
import { basicSections } from './fields';
import { FontPicker } from './FontPicker';
import { MediaPicker } from '../../../features/media/Picker';
import type { MediaRecord } from '../../../api/media';
import { StructuredFields } from '../layout/Structured';
import { frameUrl } from './media/data';
import { countdownNumber } from './time/countdown/model';
import { MediaAuthFields } from '../runtime/media/AuthFields';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { useOptionSettingsAI } from '../ai-settings/useOptionSettingsAI';

export function BasicInspector({ component, session, disabled }: ScreenInspectorProps) {
    const [error, setError] = useState(''), [json, setJson] = useState<{ value: string; base: DataRecord } | null>(null);
    const markDraftInput = useStagedDraftRegistration(json !== null && json.value !== JSON.stringify(json.base, null, 2), () => setJson(null));
    const key = component.key || component.chartConfig?.key || '', option = component.option;
    const resourceKind = ['Image', 'Iframe', 'Video', 'FlvPlayer'].includes(key);
    const displayText = option.dataset && typeof option.dataset === 'object' ? componentText(component, resourceKind ? 'url' : 'text') : '';
    const mediaProjectId = String(session.getSnapshot().document.editCanvasConfig.projectId || '');
    let parsed = option, invalid = false;
    if (json !== null) {
        try {
            const value: unknown = JSON.parse(json.value);
            if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('option 必须为 JSON 对象');
            parsed = value as DataRecord;
        } catch { invalid = true; }
    }
    const ai = useOptionSettingsAI({ component, session, disabled, active: json !== null, area: '组件高级配置', option: parsed,
        update: draft => setJson(current => current ? { ...current, value: JSON.stringify(draft, null, 2) } : null),
        blockedReason: invalid ? '请先修正当前 JSON。' : undefined });
    return <div className="screen-basic-inspector">
        <BasicFields id={component.id} kind={key} option={option} displayText={displayText} resourceKind={resourceKind}
            session={session} disabled={disabled} setError={setError} mediaProjectId={mediaProjectId} />
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="screen-basic-section"><Button disabled={disabled} onClick={() => { setJson({ value: JSON.stringify(option, null, 2), base: option }); setError(''); }}>高级配置</Button></div>
        <Dialog open={json !== null} onOpenChange={open => { if (!open) setJson(null); }}><DialogContent title="高级配置" headerActions={ai.action} description="编辑当前组件的 option；未修改的页面字段会保留。" className="screen-basic-json-dialog" onInputCapture={markDraftInput}>
            {ai.panel}
            <Textarea aria-label="组件 option JSON" value={json?.value || ''} className="chart-json-editor" spellCheck={false} onChange={event => { if (json) setJson({ ...json, value: event.target.value }); }} />
            {error && <p role="alert" className="form-error">{error}</p>}<div className="dialog-actions"><Button onClick={() => setJson(null)}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => {
                try {
                    if (!json) return;
                    const next: unknown = JSON.parse(json.value); if (!next || typeof next !== 'object' || Array.isArray(next)) throw Error('option 必须为 JSON 对象');
                    const current = findComponentById(session.getSnapshot().document, component.id); if (current?.option !== json.base) throw Error('组件配置已改变，请关闭后重新打开');
                    session.updateComponent(component.id, draft => { draft.option = next as DataRecord; }, { label: '修改组件高级配置' }); setJson(null); setError('');
                } catch (reason) { setError(reason instanceof Error ? reason.message : '配置更新失败'); }
            }}>应用</Button></div>
        </DialogContent></Dialog>
    </div>;
}

// 坐标变更不影响配置项。字段只接收展示和提交需要的值，避免拖动后重建全部表单。
const BasicFields = memo(function BasicFields({ id, kind: key, option, displayText, resourceKind, session, disabled, setError, mediaProjectId }: {
    id: string; kind: string; option: DataRecord; displayText: string; resourceKind: boolean;
    session: ScreenInspectorProps['session']; disabled?: boolean; setError: (value: string) => void; mediaProjectId: string;
}) {
    const change = (path: (string | number)[], value: unknown, label: string) => {
        try {
            if (key === 'Iframe' && path.length === 1 && path[0] === 'dataset' && typeof value === 'string') { const valid = frameUrl(value); if (!valid) throw Error('请输入完整的 http:// 或 https:// 网页地址'); value = valid; }
            if (findComponentById(session.getSnapshot().document, id)?.option !== option) throw Error('组件配置已变化，请重新选择'); session.updateComponent(id, draft => writePath(draft.option, path, value), { label: '修改' + label }); setError('');
        }
        catch (reason) { setError(reason instanceof Error ? reason.message : '修改配置失败'); }
    };
    const images = Array.isArray(option.dataset) ? option.dataset : [];
    const structuredImages = key === 'ImageCarousel' && option.dataset !== null && typeof option.dataset === 'object' && (!Array.isArray(option.dataset) || option.dataset.some(value => typeof value !== 'string'));
    const swapImages = (from: number, to: number) => { const next = [...images]; [next[from], next[to]] = [next[to], next[from]]; change(['dataset'], next, '图片顺序'); };
    const chooseMedia = (resources: MediaRecord[], path: string, append = false) => {
        try {
            if (findComponentById(session.getSnapshot().document, id)?.option !== option) throw Error('组件配置已变化，请重新打开资源选择');
            session.updateComponent(id, draft => { draft.option[path] = append ? [...images, ...resources.map(resource => resource.url)] : resources[0].url; }, { label: '选择媒体资源' });
            setError(''); return true;
        } catch (reason) { setError(reason instanceof Error ? reason.message : '资源选择失败'); return false; }
    };
    return <>
        {key === 'TextParagraph' && <MediaPicker key={id + ':background'} projectId={mediaProjectId} types={['IMAGE']} disabled={disabled} label="选择段落背景" choose={resource => chooseMedia([resource], 'backgroundImage')} />}
        {key === 'ImageCarousel' && !structuredImages && <MediaPicker key={id} projectId={mediaProjectId} types={['IMAGE']} multiple disabled={disabled} label="从资源库添加图片" choose={resources => chooseMedia(resources, 'dataset', true)} />}
        {['Video', 'FlvPlayer'].includes(key) && <MediaPicker key={id + ':video'} projectId={mediaProjectId} types={['VIDEO']} resourceType="VIDEO" disabled={disabled} choose={resource => chooseMedia([resource], 'dataset')} />}
        {['Video', 'FlvPlayer'].includes(key) && <MediaPicker key={id + ':poster'} projectId={mediaProjectId} types={['IMAGE']} disabled={disabled} label="选择视频封面" choose={resource => chooseMedia([resource], 'poster')} />}
        {basicSections(key, option).map(section => <section className="screen-basic-section" key={section.title}>
            {key === 'Image' && section.title === '图片' ? <div className="screen-image-settings-header">
                <h3>{section.title}</h3>
                <MediaPicker
                    key={id}
                    projectId={mediaProjectId}
                    types={['IMAGE']}
                    disabled={disabled}
                    triggerIcon={<ImageIcon size={14} aria-hidden="true" />}
                    choose={resource => chooseMedia([resource], 'dataset')}
                />
            </div> : <h3>{section.title}</h3>}
            {section.fields.map(field => {
                const path = field.path.split('.'), original = readPath(option, path);
                let value = original === undefined ? field.fallback : original;
                if (field.path === 'textAlign' && (value === 'start' || value === 'end')) value = value === 'start' ? 'left' : 'right';
                if (field.path === 'dataset' && original && typeof original === 'object') value = displayText;
                if (field.kind === 'datetime') { const date = new Date(key === 'CountDown' ? countdownNumber(value) ?? NaN : Number(value)); value = Number.isFinite(date.getTime()) ? new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, key === 'CountDown' ? 19 : 16) : ''; }
                const label = field.label.startsWith(section.title) ? field.label : section.title + ' ' + field.label;
                const fieldDisabled = disabled || key === 'CountDown' && (field.path === 'dataset' && option.useEndDate === true || field.path === 'endDate' && option.useEndDate !== true);
                if (field.path === 'dataset' && (resourceKind || ['TextCommon', 'TextGradient', 'TextBarrage', 'TextParagraph'].includes(key)) && original !== null && typeof original === 'object') return <details key={field.path}><summary>{resourceKind ? '结构化资源数据' : '结构化文本数据'}</summary><p className="muted">当前显示：{displayText}</p><StructuredFields label={resourceKind ? '静态资源数据' : '静态文本数据'} value={original} change={next => change(['dataset'], next, '静态数据')} disabled={disabled} /></details>;
                if (field.path === 'dataset' && key === 'CountDown' && original !== null && typeof original === 'object') return <details key={field.path}><summary>结构化计时数据</summary><p className="muted">当前秒数：{displayText}</p><StructuredFields label="计时数据" value={original} change={next => change(['dataset'], next, '计时数据')} disabled={fieldDisabled} /></details>;
                if (field.path === 'dataset' && key === 'CountDown') value = countdownNumber(value);
                const commit = (next: unknown) => {
                    if (field.kind === 'datetime') { const timestamp = new Date(String(next)).getTime(); if (!Number.isFinite(timestamp)) { setError('截止时间格式无效'); return; } next = timestamp; }
                    change(path, next, field.label);
                };
                return <div data-property-path={field.path} key={field.path}><FieldRow label={field.label}>{key === 'CountDown' && field.kind === 'datetime' ? <CommitTextField label={label} type="datetime-local" step={1} value={value} disabled={fieldDisabled} onValueCommit={commit} /> : <ValueField definition={{ ...field, label }} value={value} disabled={fieldDisabled} onValueCommit={commit} />}</FieldRow></div>;
            })}
            {key === 'TextCommon' && section.title === '文本内容' && <Button disabled={disabled || !option.link} onClick={() => window.open(String(option.linkHead || '') + String(option.link), '_blank', 'noopener,noreferrer')}>跳转</Button>}
            {key === 'TimeCommon' && section.title === '日期格式' && option.dateFormat === 'custom' && <p className="muted">YYYY 年 · MM 月 · DD 日 · HH 24小时 · hh 12小时 · mm 分 · ss 秒 · W 星期 · A / a 上午下午</p>}
            {section.title === '字体与排版' && <FontPicker disabled={disabled} onChoose={font => {
                try {
                    if (findComponentById(session.getSnapshot().document, id)?.option !== option) throw Error('组件配置已变化，请重新打开字体选择');
                    session.updateComponent(id, draft => { draft.option.fontFamily = font.fontFamily; draft.option.fontId = font.id; }, { label: '选择字体' }); setError(''); return true;
                }
                catch (reason) { setError(reason instanceof Error ? reason.message : '选择字体失败'); return false; }
            }} />}
        </section>)}
        {structuredImages && <section className="screen-basic-section"><h3>结构化图片数据</h3><StructuredFields label="图片数据" value={option.dataset} change={next => change(['dataset'], next, '图片数据')} disabled={disabled} /></section>}
        {key === 'ImageCarousel' && !structuredImages && <section className="screen-basic-section"><h3>图片列表</h3>{images.map((url, index) => <div className="screen-image-row" key={index}>
            <CommitTextField label={'图片地址 ' + (index + 1)} value={url} disabled={disabled} onValueCommit={next => change(['dataset'], images.map((value, i) => i === index ? next : value), '图片地址')} />
            <IconButton label={'上移图片 ' + (index + 1)} size="sm" disabled={disabled || index === 0} onClick={() => swapImages(index, index - 1)}><ArrowUp size={13} /></IconButton>
            <IconButton label={'下移图片 ' + (index + 1)} size="sm" disabled={disabled || index === images.length - 1} onClick={() => swapImages(index, index + 1)}><ArrowDown size={13} /></IconButton>
            <IconButton label={'删除图片 ' + (index + 1)} size="sm" disabled={disabled} onClick={() => change(['dataset'], images.filter((_, i) => i !== index), '图片列表')}><Trash2 size={13} /></IconButton>
        </div>)}<Button disabled={disabled} onClick={() => change(['dataset'], [...images, ''], '图片列表')}>添加图片</Button></section>}
        {['Video', 'FlvPlayer'].includes(key) && <section className="screen-basic-section"><h3>访问认证</h3><MediaAuthFields key={id} value={option} label="访问认证" headerLabel="" disabled={disabled} change={(field, value) => change([field], value, '媒体认证')} /></section>}
    </>;
});
