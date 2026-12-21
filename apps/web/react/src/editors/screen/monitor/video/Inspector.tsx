import { useRef, useState } from 'react';
import { datasetRows, findComponentById, readPath, record, walkComponents, writePath, type DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, Select, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import type { ScreenInspectorProps } from '../../types';
import { StructuredFields } from '../../layout/Structured';
import { MediaPicker } from '../../../../features/media/Picker';
import { insightThemeOptions } from '../../charts/analysis/themes';
import { entityKey } from '../data';
import { videoChannels, videoSample, wallLayouts, type VideoWallOption } from './model';
import { videoOptions } from './options';
import { mapMonitorSample } from '../samples';
import { MediaAuthFields } from '../../runtime/media/AuthFields';
import { useCurrentModelResponse } from '../../data/provider';
import { resolvePondRequest, sourceMode } from '../../data/request';
import { changeRecordDataset, type RecordChange } from '../record-data';
import { videoRecordFields } from './record-fields';
import { VideoWallInitialLayout } from './InitialLayout';
import './style.css';

const fieldLabels: Record<string, string> = { channel: '通道引用', entity: '业务实体引用', name: '名称', url: '地址', protocol: '协议', poster: '封面', auth: '通道认证', resource: '资源引用', sceneFeature: '场景点位来源字段', sceneEntity: '场景点位引用字段', parent: '父实体', status: '状态', time: '时间', eventId: '事件引用', message: '说明' };
const choices = (values: [string, string][]) => values.map(([value, label]) => ({ value, label }));
function channelSecret(path: readonly (string | number)[]) {
    const end = path.length;
    return end >= 1 && (path[end - 1] === 'authToken' || path[end - 1] === 'password') ||
        end >= 3 && path[end - 3] === 'customHeaders' && typeof path[end - 2] === 'number' && path[end - 1] === 'value';
}
function ChannelTextField({ label, value, disabled, target, problem, change }: { label: string; value: unknown; disabled?: boolean; target: string; problem?: string; change: (value: string) => void }) {
    const focused = useRef<string | null>(null), [stale, setStale] = useState(false);
    return <div onFocusCapture={() => { focused.current = target; setStale(false); }}>
        <CommitTextField label={label} value={value} disabled={disabled || Boolean(problem)} onValueCommit={value => {
            if (focused.current !== null && focused.current !== target) { focused.current = null; setStale(true); return; }
            focused.current = null; setStale(false); change(value);
        }} />
        {(problem || stale) && <p className="form-error" role="alert">{problem || '通道或字段映射已变化，原记录未修改，请重新输入'}</p>}
    </div>;
}
export function VideoWallInspector({ component, session, disabled }: ScreenInspectorProps) {
    const authored = component.option, option = videoOptions(authored, component.request), request = record(component.request), remote = sourceMode(request) !== 0, sample = option.dataMode === 'sample';
    const [selected, setSelected] = useState(''), [error, setError] = useState(''), response = useCurrentModelResponse(component);
    let leaf = request, sourceError = '';
    if (option.sourceMode !== 'industrial') try { leaf = resolvePondRequest(request, record(session.getSnapshot().document.requestGlobalConfig)); }
    catch (reason) { sourceError = reason instanceof Error ? reason.message : '公共接口配置无效'; }
    const modelSource = sourceMode(leaf) === 3 && !sample, mapping = record(option.fields), projection = videoRecordFields(option.dataset, mapping, modelSource, leaf, response);
    const { rows, fields, errors } = projection;
    const preserveSample = sample && (remote || authored.monitorSourcePaused === true), dataDisabled = disabled || Boolean(sourceError && !sample);
    const setDataMode = (draft: DataRecord, mode: unknown) => {
        draft.dataMode = mode;
        if (mode === 'sample' || mode === 'pending') draft.monitorSourcePaused = true;
        else if (mode === 'bound') delete draft.monitorSourcePaused;
    };
    const channelKeys = rows.map(row => entityKey(row[String(fields.channel)]));
    const channelError = errors.channel || (channelKeys.some(key => key === null) ? '视频通道引用不能为空，请在结构化通道数据中调整' : new Set(channelKeys).size !== channelKeys.length ? '视频通道引用不能重复，请在结构化通道数据中调整' : '');
    const selectedKey = channelError ? '' : rows.some(row => entityKey(row[String(fields.channel)]) === selected) ? selected : entityKey(rows[0]?.[String(fields.channel)]) || '';
    const rowIndex = rows.findIndex(item => entityKey(item[String(fields.channel)]) === selectedKey), row = rows[rowIndex], rowIdentity = JSON.stringify([selectedKey, rowIndex, fields.channel]);
    const mediaIdentity = JSON.stringify([rowIdentity, fields.url, fields.protocol, fields.resource, errors.url, errors.protocol, errors.resource]), currentMediaIdentity = useRef(mediaIdentity);
    currentMediaIdentity.current = mediaIdentity;
    const sensitive = channelSecret;
    const edit = (label: string, change: (draft: DataRecord) => void) => {
        try {
            const live = findComponentById(session.getSnapshot().document, component.id);
            if (live?.option !== authored || live.request !== component.request) throw Error('视频墙配置或数据来源已变化，请重新选择');
            session.updateComponent(component.id, draft => change(draft.option), { label }); setError(''); return true;
        }
        catch (reason) { setError(reason instanceof Error ? reason.message : '视频墙配置修改失败'); return false; }
    };
    const field = (label: string, path: string, kind: ValueFieldDefinition['kind'], options?: ValueFieldDefinition['options'], min?: number, max?: number) => <FieldRow label={label} key={path}><ValueField
        definition={{ label: '视频墙 ' + label, kind, options, min, max }} value={readPath(option, path.split('.'))} disabled={disabled} onValueCommit={value => edit('修改视频墙' + label, draft => {
            writePath(draft, path.split('.'), value);
            if (path === 'sourceMode') { draft.slots = []; draft.currentChannel = null; if (value === 'industrial') { setDataMode(draft, 'bound'); draft.linkScene = true; } }
            if (path === 'dataMode') { setDataMode(draft, value); if (value === 'pending') { draft.dataset = null; draft.updatedAt = ''; draft.currentChannel = null; } }
        })} /></FieldRow>;
    const changeRows = (change: RecordChange, label: string) => edit(label, draft => { draft.dataset = changeRecordDataset(draft.dataset, modelSource, change); setDataMode(draft, preserveSample ? 'sample' : 'bound'); });
    const changeRow = (path: string, value: unknown) => changeRows({ type: 'replace', index: rowIndex, row: { ...row, [path]: value, ...(path === fields.url && Object.hasOwn(row, String(fields.resource)) ? { [String(fields.resource)]: '' } : {}) } }, '修改视频通道');
    const scenes = [...walkComponents(session.getSnapshot().document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor');
    const playback: [string, string, ValueFieldDefinition['kind'], ValueFieldDefinition['options']?, number?, number?][] = [
        ['自动播放', 'autoplay', 'boolean'], ['静音', 'muted', 'boolean'], ['循环', 'loop', 'boolean'], ['原生控制条', 'controls', 'boolean'], ['直播源', 'live', 'boolean'],
        ['适应方式', 'fit', 'select', ['contain', 'cover', 'fill', 'scale-down', 'none'].map(value => ({ value, label: value }))], ['错误后自动重连', 'autoReconnect', 'boolean'],
        ['重连间隔（毫秒）', 'reconnectInterval', 'number', undefined, 500], ['最多重连次数', 'reconnectMaxCount', 'number', undefined, 0, 20], ['连接超时（毫秒）', 'connectTimeout', 'number', undefined, 1000, 120000]
    ];
    const sceneValue = (id: string) => JSON.stringify(['scene', id]), ref = String(option.sceneRef || '');
    return <div className="inspector-section video-wall-inspector"><section><h3>视频墙展示</h3>
        {field('标题', 'heading', 'text')}{field('通道来源', 'sourceMode', 'select', choices([['dataset', '数据集媒体源'], ['industrial', '工业摄像头目录']]))}
        {field('数据模式', 'dataMode', 'select', choices([['pending', '待接入'], ['sample', '模拟画面'], ['bound', '已绑定']]))}
        {authored.monitorSourcePaused === true && <div className="dialog-actions"><Button size="sm" disabled={disabled || !remote && option.sourceMode !== 'industrial' && option.dataset == null} onClick={() => edit('启用视频来源', draft => setDataMode(draft, 'bound'))}>{option.sourceMode === 'industrial' ? '启用工业来源' : remote ? '启用数据来源' : '使用当前数据'}</Button></div>}
        {authored.monitorSourcePaused === true && <p role="status" className="muted">{sample ? '当前为模拟画面。' : '当前为待接入。'}{remote ? '自动请求已暂停。' : ''}</p>}
        {sourceError && !sample && <p role="status" className="muted">{sourceError}</p>}
        {(option.sourceMode === 'industrial' || option.linkScene === true) && <FieldRow label="点位所在场景"><Select label="视频墙 点位所在场景" value={ref ? sceneValue(ref) : 'auto'} options={[{ value: 'auto', label: '同页唯一场景' }, ...scenes.map(scene => ({ value: sceneValue(scene.id), label: String(scene.chartConfig?.title || scene.id) })), ...(ref && !scenes.some(scene => scene.id === ref) ? [{ value: sceneValue(ref), label: '当前引用：' + ref }] : [])]} disabled={disabled} onValueChange={value => edit('绑定视频墙场景', draft => { draft.sceneRef = value === 'auto' ? '' : JSON.parse(value)[1]; })} /></FieldRow>}
        {field('主题', 'themePreset', 'select', insightThemeOptions)}{field('密度', 'density', 'select', choices([['compact', '紧凑'], ['standard', '标准'], ['comfortable', '宽松']]))}
        {field('分屏布局', 'layout', 'select', wallLayouts.map(({ value, label }) => ({ value, label })))}{field('最大并发连接', 'maxConcurrent', 'number', undefined, 1, 9)}
        {field('实体联动组', 'interactionScope', 'text')}{field('跟随实体选择', 'followSelection', 'boolean')}{field('承接场景点位视频', 'linkScene', 'boolean')}
        {field('编辑器自动预览', 'editorAutoPlay', 'boolean')}
        <Button size="sm" disabled={disabled} onClick={() => edit('自动分配视频通道', draft => { draft.slots = []; })}>自动分配通道</Button>
        <p>每个视频墙独立限制连接数，选中通道优先；放大、离屏或隐藏页面时释放连接。一个实体关联多个通道时由用户选流。</p>
    </section><details><summary>播放与重连</summary>{playback.map(([label, key, kind, options, min, max]) => field(label, 'playback.' + key, kind, options, min, max))}</details>
        <details><summary>默认媒体认证</summary><MediaAuthFields key={component.id} value={option.playback} label="视频墙" disabled={disabled} change={(key, value) => edit('修改媒体认证', draft => writePath(draft, ['playback', key], value))} /></details>
        <details><summary>字段映射</summary>{Object.entries(mapping).map(([key, value]) => <FieldRow label={fieldLabels[key] || key} key={key}><CommitTextField label={'视频映射 ' + (fieldLabels[key] || key)} value={value} disabled={disabled} onValueCommit={value => edit('修改视频字段映射', draft => { writePath(draft, ['fields', key], value); })} /></FieldRow>)}</details>
        {option.sourceMode !== 'industrial' && <section><h3>通道配置</h3>
            {channelError && <p className="form-error" role="alert">{channelError}</p>}
            <Select label="待编辑通道" value={selectedKey || 'none'} disabled={dataDisabled || Boolean(channelError) || !rows.length} options={rows.length && !channelError ? rows.map(row => ({ value: entityKey(row[String(fields.channel)])!, label: String(row[String(fields.name)] ?? row[String(fields.channel)] ?? '无效引用') })) : [{ value: 'none', label: '尚无可编辑通道' }]} onValueChange={setSelected} />
            <div className="dialog-actions"><Button size="sm" disabled={dataDisabled || Boolean(channelError)} onClick={() => {
                const id = crypto.randomUUID(), next: DataRecord = {};
                for (const [name, value] of [['channel', id], ['name', '新通道'], ['entity', ''], ['url', ''], ['protocol', 'file']] as const) {
                    const field = fields[name]; if (typeof field === 'string' && field && !errors[name] && !Object.hasOwn(next, field)) next[field] = value;
                }
                if (changeRows({ type: 'append', row: next }, '添加视频通道')) setSelected(entityKey(id)!);
            }}>添加通道</Button><Button size="sm" disabled={dataDisabled || !row} onClick={() => changeRows({ type: 'remove', index: rowIndex }, '删除视频通道')}>删除通道</Button></div>
            {row && <><p>通道引用：{String(row[String(fields.channel)])}</p>
                {(['name', 'entity', 'url', 'poster'] as const).map(key => <FieldRow key={key} label={fieldLabels[key]}><ChannelTextField label={'视频通道 ' + fieldLabels[key]} value={row[String(fields[key])]} disabled={dataDisabled} target={JSON.stringify([rowIdentity, fields[key]])} problem={errors[key]} change={value => changeRow(String(fields[key]), value)} /></FieldRow>)}
                <FieldRow label="协议"><Select label="视频通道 协议" value={String(row[String(fields.protocol)] || 'file')} options={choices([['file', '视频文件'], ['hls', 'HLS'], ['flv', 'FLV'], ...(row.simulation ? [['simulation', '模拟画面'] as [string, string]] : [])])} disabled={dataDisabled || Boolean(errors.protocol)} onValueChange={value => changeRow(String(fields.protocol), value)} />{errors.protocol && <p className="form-error" role="alert">{errors.protocol}</p>}</FieldRow>
                <MediaPicker key={component.id + ':' + selectedKey} projectId={String(session.getSnapshot().document.editCanvasConfig.projectId || '')} resourceType="VIDEO" types={['VIDEO']} label="选择视频资源" disabled={dataDisabled || Boolean(errors.url || errors.protocol || errors.resource)} choose={resource => {
                    if (currentMediaIdentity.current !== mediaIdentity) { setError('通道或字段映射已变化，请重新选择视频资源'); return false; }
                    const target = selectedKey;
                    return edit('选择视频通道资源', draft => { const rows = datasetRows(draft.dataset, modelSource).rows, index = rows.findIndex(item => entityKey(item[String(fields.channel)]) === target), row = rows[index]; if (!row) throw Error('原视频通道已不存在'); draft.dataset = changeRecordDataset(draft.dataset, modelSource, { type: 'replace', index, row: { ...row, [String(fields.url)]: resource.url, [String(fields.protocol)]: 'file', [String(fields.resource)]: resource.id } }); setDataMode(draft, preserveSample ? 'sample' : 'bound'); });
                }} />
                {(errors.url || errors.protocol || errors.resource) && <p className="form-error" role="alert">视频资源所需字段无法确定，请调整字段映射或数据维度</p>}
                <details><summary>通道认证与扩展</summary><StructuredFields key={rowIdentity} label="通道" value={row} disabled={dataDisabled} sensitive={sensitive} change={value => changeRows({ type: 'replace', index: rowIndex, row: record(value) }, '修改视频通道扩展')} /></details>
            </>}
            <div className="dialog-actions"><Button size="sm" disabled={disabled} onClick={() => edit('载入模拟画面', draft => { Object.assign(draft, { dataset: mapMonitorSample(videoSample(), mapping), slots: [], currentChannel: null, updatedAt: '' }); setDataMode(draft, 'sample'); })}>载入模拟画面</Button><Button size="sm" disabled={disabled} onClick={() => edit('设视频为待接入', draft => { Object.assign(draft, { dataset: null, updatedAt: '', currentChannel: null }); setDataMode(draft, 'pending'); })}>设为待接入</Button></div>
            <details><summary>结构化通道数据</summary><StructuredFields label="视频通道数据" value={option.dataset} disabled={dataDisabled} sensitive={sensitive} change={value => edit('应用视频通道数据', draft => {
                const source = Array.isArray(value) ? value : record(value).source;
                const shape = videoRecordFields(value, mapping, modelSource, leaf, response);
                if (!Array.isArray(source) || source.some((row, index) => index >= shape.headerCount && (!row || typeof row !== 'object'))) throw Error('通道数据必须是记录数组或包含 source 数组的对象');
                const ambiguous = ['channel', 'url', 'protocol', 'auth'].find(field => shape.errors[field]?.includes('歧义')); if (ambiguous) throw Error(shape.errors[ambiguous]);
                if (shape.errors.channel) throw Error(shape.errors.channel);
                const invalid = videoChannels(shape.rows, { ...videoOptions(draft, component.request), fields: shape.fields } as unknown as VideoWallOption).find(item => item.problem); if (invalid) throw Error(invalid.name + '：' + invalid.problem);
                draft.dataset = value; setDataMode(draft, preserveSample ? 'sample' : 'bound'); if (!preserveSample) draft.updatedAt = new Date().toISOString();
            })} /></details>
        </section>}
        <VideoWallInitialLayout component={component} option={option as unknown as VideoWallOption} modelSource={modelSource} request={leaf} response={response} disabled={disabled} edit={edit} />
        <details><summary>状态</summary>{field('来源更新时间', 'updatedAt', 'text')}{field('过期秒数', 'staleAfterSeconds', 'number', undefined, 0)}{field('显示时区', 'timeZone', 'text')}
            <StructuredFields label="状态映射" value={option.statusRules} disabled={disabled} change={value => edit('修改视频状态映射', draft => { draft.statusRules = value; })} />
        </details>
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
