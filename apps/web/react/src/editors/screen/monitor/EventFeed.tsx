import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Input, Select, VirtualList } from '@w3d/ui';
import { filterInsightRows, filterTimeRows } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { sourceMode } from '../data/request';
import { monitorProps } from './defaults';
import { useMonitor } from './useMonitor';
import { entityKey, eventTimeLabel, mergeEvents, reconcileEventSelection } from './data';
import type { EventRecord } from './types';
import { resolveStatus } from './status';
import { MonitorFrame, MonitorMessage, StatusBadge } from './Frame';

export function EventFeedRenderer(input: ScreenRendererProps) {
    const props = monitorProps(input), model = useMonitor(props), { option, rows } = model, viewport = useRef<HTMLDivElement>(null), [paused, setPaused] = useState(false), [atTop, setAtTop] = useState(true), [search, setSearch] = useState(''), [status, setStatus] = useState('all');
    const remote = props.dataState?.remote ?? (sourceMode(props.component.request) !== 0), identity = JSON.stringify([option.dataMode, option.fields, remote, props.dataState?.requestIdentity || props.component.request]), maxRecords = option.maxRecords || 1000;
    const [buffer, setBuffer] = useState({ identity, records: [] as EventRecord[], displayed: [] as EventRecord[], error: '' });
    useEffect(() => {
        setBuffer(previous => {
            const before = previous.identity === identity ? previous : { identity, records: [], displayed: [], error: '' };
            if (option.dataMode === 'pending') return { identity, records: [], displayed: [], error: '' };
            try { const records = mergeEvents(remote ? before.records : [], rows, option.fields, maxRecords); return { identity, records, displayed: !paused && atTop ? records : before.displayed, error: '' }; }
            catch (reason) { return { ...before, error: reason instanceof Error ? reason.message : '事件数据无效' }; }
        });
    }, [rows, identity, maxRecords, paused, atTop, remote]);
    useEffect(() => { setAtTop(true); if (viewport.current) viewport.current.scrollTop = 0; }, [identity]);
    const current = buffer.identity === identity ? buffer : { records: [], displayed: [], error: '' }, previousRows = new Map(current.displayed.map(item => [item.key, JSON.stringify(item.row)])), currentKeys = new Set(current.records.map(item => item.key)), pending = current.records.filter(item => previousRows.get(item.key) !== JSON.stringify(item.row)).length + current.displayed.filter(item => !currentKeys.has(item.key)).length;
    useEffect(() => {
        model.reconcileOwnedSelection(selected => current.error ? null : reconcileEventSelection(selected, current.displayed, option.fields));
    }, [model.selection, current.displayed, current.error, identity, JSON.stringify(option.fields), props.dataState?.loading, props.dataState?.error]);
    let timeError = ''; try { eventTimeLabel(0, option.timeZone); } catch { timeError = '显示时区无效，请配置有效的 IANA 时区'; }
    const filteredResult = useMemo(() => { const timed = filterTimeRows(current.displayed.map(item => item.row), { time: option.fields.time, start: '', end: '' }, model.time?.sample && !model.sample ? null : model.time, option.timeFilter || 'none'); return timed.error ? timed : filterInsightRows(timed.rows, option.filterFields || {}, model.filters); }, [current.displayed, model.time, model.sample, model.filters, option.timeFilter, JSON.stringify(option.fields), JSON.stringify(option.filterFields)]);
    const visibleRows = new Set(filteredResult.rows), text = search.trim().toLocaleLowerCase(), filtered = current.displayed.filter(item => {
        const rule = resolveStatus(item.row[option.fields.status], option.statusRules);
        return visibleRows.has(item.row) && (status === 'all' || (status === 'unknown' ? rule.tone === 'unknown' : JSON.stringify(['value', rule.value]) === status)) && (!text || [option.fields.message, option.fields.name, option.fields.entity].map(key => String(item.row[key] ?? '')).join(' ').toLocaleLowerCase().includes(text));
    });
    const rowHeight = option.density === 'compact' ? 84 : option.density === 'comfortable' ? 112 : 96, selectedEvents = new Set((model.selection?.recordValues || []).map(entityKey));
    const latest = () => { setBuffer(previous => ({ ...previous, displayed: previous.records })); setAtTop(true); if (viewport.current) viewport.current.scrollTop = 0; };
    return <MonitorFrame option={option} stale={model.stale} normalSubtitle="按事件时间排序" toolbar={<><Input aria-label="搜索事件" placeholder="搜索事件或设备" value={search} disabled={!model.interactive} onChange={event => setSearch(event.target.value)} />
        <Select label="事件状态" value={status} disabled={!model.interactive} options={[{ value: 'all', label: '全部状态' }, ...option.statusRules.map(rule => ({ value: JSON.stringify(['value', rule.value]), label: rule.label })), { value: 'unknown', label: '未知状态' }]} onValueChange={setStatus} />
        <Button size="sm" disabled={!model.interactive} aria-pressed={paused} onClick={() => setPaused(value => !value)}>{paused ? '恢复跟随' : '暂停跟随'}</Button>{pending ? <Button size="sm" disabled={!model.interactive} onClick={latest}>查看 {pending} 条更新</Button> : <span>{paused || !atTop ? '阅读位置已保留' : '自动显示最新事件'}</span>}
        {model.selection && <Button size="sm" disabled={!model.interactive} onClick={() => model.select([], '')}>清除选择</Button>}</>}
        footer={`当前 ${filtered.length} 条 · 最多保留最近 ${maxRecords} 条 · ${option.timeZone}`}>
        <MonitorMessage>{model.message || current.error || timeError || filteredResult.error || (!filtered.length ? '当前条件下暂无事件' : '')}</MonitorMessage>
        {!model.message && !current.error && !timeError && !filteredResult.error && <VirtualList ref={viewport} items={filtered} itemHeight={rowHeight} itemKey={item => item.key} label={option.heading + '事件列表'} onScroll={event => setAtTop(event.currentTarget.scrollTop < 4)} renderItem={item => <Button variant="ghost" className="monitor-event" disabled={!model.interactive} aria-pressed={option.selectionMode === 'records' ? selectedEvents.has(item.key) : model.selectedKeys.has(entityKey(item.row[option.fields.entity]) || '')} title={String(item.row[option.fields.message] ?? '')} onClick={() => model.select([item.row], String(item.row[option.fields.message] ?? ''), item.row[option.fields.entity])}>
            <span><StatusBadge value={item.row[option.fields.status]} rules={option.statusRules} /><time>{eventTimeLabel(item.time, option.timeZone)}</time></span><strong>{String(item.row[option.fields.message] ?? '未提供事件说明')}</strong><small>{String(item.row[option.fields.name] ?? item.row[option.fields.entity] ?? '未关联实体')}</small>
        </Button>} />}
    </MonitorFrame>;
}
