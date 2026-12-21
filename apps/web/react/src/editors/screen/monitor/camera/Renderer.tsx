import { Button, Input, Select } from '@w3d/ui';
import { Star } from 'lucide-react';
import { AnalysisFrame } from '../../charts/analysis/Frame';
import type { ScreenRendererProps } from '../../types';
import { sourceLabels, connectionLabels } from './model';
import { useCameraBrowser } from './useBrowser';
import './style.css';

const modes = [{ value: 'all', label: '全厂' }, { value: 'nearby', label: '附近' }, { value: 'favorites', label: '收藏' }, { value: 'patrol', label: '轮巡' }] as const;
const choices = (values: Record<string, string>) => Object.entries(values).map(([value, label]) => ({ value, label }));
export function CameraBrowserRenderer(props: ScreenRendererProps) {
    const model = useCameraBrowser(props), { option, selected, active, points, filtered, wallStatus } = model;
    return <div className="screen-camera-browser"><AnalysisFrame option={option} subtitle={model.catalog.refreshing ? '正在刷新' : `${points.length} 个来源`} toolbar={option.dataMode === 'bound' ? <div className="camera-browser-controls">
        <nav aria-label="监控范围">{modes.map(mode => <Button size="sm" key={mode.value} variant={option.mode === mode.value ? 'secondary' : 'ghost'} disabled={!active} aria-pressed={option.mode === mode.value} onClick={() => model.change({ mode: mode.value })}>{mode.label}</Button>)}<Button size="sm" disabled={!active} onClick={() => { void model.catalog.refresh(); }}>刷新</Button></nav>
        <Input type="search" aria-label="搜索摄像头" placeholder="搜索名称、编号、区域" value={model.keyword} disabled={!active} onChange={event => model.setKeyword(event.target.value)} />
        <div className="camera-browser-filter-row"><Select label="摄像头区域" value={model.area ? JSON.stringify(model.area) : 'all'} options={[{ value: 'all', label: '全部区域' }, ...model.areas.map(value => ({ value: JSON.stringify(value), label: value }))]} disabled={!active} onValueChange={value => model.setArea(value === 'all' ? '' : JSON.parse(value))} />
            <Select label="摄像头来源" value={model.source || 'all'} options={[{ value: 'all', label: '全部来源' }, ...choices(sourceLabels)]} disabled={!active} onValueChange={value => model.setSource(value === 'all' ? '' : value)} />
            <Select label="通信与告警筛选" value={model.status || 'all'} options={[{ value: 'all', label: '全部状态' }, ...choices({ online: '通信在线', offline: '通信离线', unknown: '通信未知', planned: '规划待接入', alarm: '关联或配置告警' })]} disabled={!active} onValueChange={value => model.setStatus(value === 'all' ? '' : value)} /></div>
        <div className="camera-browser-tour"><Select label="视频槽位" value={String(model.activeSlot)} options={Array.from({ length: wallStatus?.count || 1 }, (_, index) => ({ value: String(index), label: '窗口 ' + (index + 1) }))} disabled={!active || !wallStatus} onValueChange={value => model.setActiveSlot(Number(value))} />
            <Button size="sm" disabled={!active || !wallStatus || !filtered.length} onClick={model.togglePatrol}>{model.patrol ? '停止轮巡' : `开始 ${option.tourIntervalSeconds ?? 15} 秒轮巡`}</Button></div>
    </div> : undefined} footer={option.dataMode === 'bound' ? <><span>{model.catalog.refreshing ? '目录刷新中' : `${filtered.length} / ${points.length} 个来源`}</span><Button size="sm" disabled={!active || model.page === 0} onClick={() => model.changePage(-1)}>上一页</Button><span>{model.page + 1} / {model.pageCount}</span><Button size="sm" disabled={!active || model.page + 1 >= model.pageCount} onClick={() => model.changePage(1)}>下一页</Button></> : undefined}>
        {option.dataMode === 'pending' ? <div className="chart-analysis-state" role="status">待接入工业摄像头目录，请配置场景与目标视频墙</div> : option.dataMode === 'sample' ? <div className="camera-browser-sample"><p>示例界面 · 不连接现场或写入任务</p>{['模拟点位 · 本地演示画面', '规划点位 · 未接入视频', '正式配置 · 通信状态未知'].map(label => <p key={label}>{label}</p>)}</div> : <div className="camera-browser-content">
            {model.patrol && <p role="status">轮巡中，隐藏页面暂停切换</p>}
            {option.mode === 'nearby' && !model.catalog.refreshing && <p>{model.nearbyObject ? `附近对象：${model.nearbyObject.name} · 每5秒更新` : option.nearbyEntityRef ? '指定对象不存在或不唯一' : '请绑定或在三维场景选择巡检、设备、人员或车辆对象'}</p>}
            {(model.error || model.notice || model.storageError || model.catalog.message || !model.active) && <p role="status">{model.catalog.refreshing ? model.catalog.message : model.error || model.notice || model.storageError || model.catalog.message || (!model.interactive ? '进入组件交互可浏览目录' : '当前为只读审核，工业来源已暂停')}</p>}
            {!model.catalog.refreshing && <>
            <ul className="camera-browser-list">{model.rows.map(point => <li key={point.ref} data-selected={point.ref === selected?.ref || undefined}>
                <Button variant="ghost" className="camera-browser-select" disabled={!active} aria-pressed={point.ref === selected?.ref} onClick={() => model.select(point)}><strong>{point.name}</strong><span>{point.area} · {point.deviceCode}</span><small>{sourceLabels[point.source]} · 通信{connectionLabels[point.connection]} · {point.protocol === 'simulation' ? '模拟画面' : !point.url ? '未接入视频' : ['file', 'hls', 'flv'].includes(point.protocol) ? '已绑定视频' : '视频协议待转换'}</small></Button>
                <Button size="sm" variant="ghost" disabled={!active || Boolean(model.storageError)} aria-label={`${model.favorites.includes(point.ref) ? '取消收藏' : '收藏'} ${point.name}`} aria-pressed={model.favorites.includes(point.ref)} onClick={() => model.favorite(point)}><Star size={14} fill={model.favorites.includes(point.ref) ? 'currentColor' : 'none'} /></Button>
            </li>)}</ul>
            {!model.rows.length && !model.catalog.message && <p>没有符合条件的来源。<Button size="sm" disabled={!active} onClick={model.reset}>重置筛选</Button></p>}
            {selected && <section className="camera-browser-detail" aria-label="摄像头上下文"><h4>{selected.name}</h4><p>{sourceLabels[selected.source]} · 配置{selected.configuredStatus} · 通信{connectionLabels[selected.connection]}</p>
                <p>通信{selected.updatedAt ? '已更新且在60秒有效期内' : '未接入或已过期'}；监控平台告警{selected.alarms ? `${selected.alarms.length}项` : '未知'}。播放状态不代表设备在线。</p>
                <Button size="sm" disabled={!active || !selected.featureRef} onClick={() => { void model.focus(selected); }}>三维定位</Button>
                {selected.alarms?.map(alarm => <p key={alarm.id}>监控平台告警：{alarm.message}</p>)}{selected.configuredStatus === 'alarm' && <p>点位配置标记告警，待核实。</p>}
                <p>下列对象为空间或显式关联，不代表视频识别结果。</p>{model.associations.map(object => <div className="camera-browser-object" key={object.id}><span>{object.name} · {object.issue || '无运行异常'}</span>
                    {option.showActions && object.issue && <Button size="sm" disabled={!model.available(object.entityId || object.id, 'task.create')} onClick={() => model.entry(object.entityId || object.id, 'task.create')}>创建任务</Button>}
                    {option.showActions && <Button size="sm" disabled={!model.available(object.entityId || object.id, 'observation.create')} onClick={() => model.entry(object.entityId || object.id, 'observation.create')}>巡视记录</Button>}</div>)}
                {option.showActions && model.nearbyObject && <Button size="sm" disabled={!model.available(model.nearbyObject.entityId || model.nearbyObject.id, 'observation.create')} onClick={() => model.entry(model.nearbyObject!.entityId || model.nearbyObject!.id, 'observation.create')}>记录当前巡检结果</Button>}
            </section>}
            </>}
        </div>}
    </AnalysisFrame></div>;
}
