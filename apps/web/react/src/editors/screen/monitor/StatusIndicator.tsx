import { Button } from '@w3d/ui';
import { analysisTimestamp, record } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { recordCell } from '../charts/analysis/records/model';
import { monitorProps } from './defaults';
import { useMonitor } from './useMonitor';
import { currentEntityRecord } from './entity-model';
import { resolveStatus, statusSymbols } from './status';
import { MonitorFrame, MonitorMessage } from './Frame';

export function StatusIndicatorRenderer(input: ScreenRendererProps) {
    const props = monitorProps(input), raw = props.component.option;
    props.component = { ...props.component, option: { ...raw, fields: { ...record(raw.fields), entity: String(raw.entityField || 'entity'), name: String(raw.labelField || 'name'), status: String(raw.statusField || 'status'), time: String(raw.updatedAtField || raw.timeField || 'time') }, updatedAt: raw.updatedAt ?? '' } };
    const model = useMonitor(props, { filterRows: true, eventData: 'row' }), { option } = model, resolved = record(option), selected = option.interactionScope ? model.selection?.entityValues : undefined;
    const entityField = String(resolved.entityField), labelField = String(resolved.labelField), statusField = String(resolved.statusField);
    const current = raw.requireEntitySelection ? currentEntityRecord(model.rows, entityField, String(resolved.timeField), selected || []) : { row: (selected ? model.rows.find(row => selected.includes(row[entityField])) : model.rows[0]) || null, error: '' }, row = current.row || {};
    const observed = row[String(resolved.updatedAtField)], stamp = observed === undefined || observed === null || observed === '' ? '' : recordCell(observed, true, String(option.timeZone || 'Asia/Shanghai'));
    const time = analysisTimestamp(observed), stale = option.dataMode === 'bound' && option.staleAfterSeconds > 0 && time !== null && model.now - time > option.staleAfterSeconds * 1000, status = resolveStatus(row[statusField], option.statusRules);
    const empty = !Object.keys(row).length;
    return <MonitorFrame option={option} stale={stale} footer={stamp ? '数据时间 ' + stamp : undefined}>
        {model.message || current.error || empty ? <MonitorMessage>{model.message || current.error || (model.sourceLoading ? '正在加载状态数据…' : '当前条件下暂无状态记录')}</MonitorMessage> : <Button variant="ghost" className="monitor-indicator-body" disabled={!model.interactive} onClick={() => model.select([row], String(row[labelField] ?? ''), row[entityField])}>
            <span className="monitor-indicator-symbol" data-tone={status.tone} aria-hidden="true">{statusSymbols[status.tone]}</span><span className="monitor-indicator-detail"><strong>{status.label}</strong><span>{String(row[labelField] ?? '未命名对象')}</span></span>
        </Button>}
    </MonitorFrame>;
}
