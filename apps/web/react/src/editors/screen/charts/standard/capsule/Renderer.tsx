import { useMemo } from 'react';
import { Button } from '@w3d/ui';
import { record } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../../types';
import { useComponentEvent } from '../../../data/provider';
import { option as defaults } from '../../../components/Charts/Bars/CapsuleChart/defaults';
import { display, namedValues } from '../data';
import './renderer.css';

function paint(value: unknown): string {
    const gradient = record(value);
    return gradient.type === 'linear' && Array.isArray(gradient.colorStops) ? `linear-gradient(${Number(gradient.angle ?? 90)}deg,${gradient.colorStops.map(stop => String(record(stop).color) + ' ' + Number(record(stop).offset) * 100 + '%').join(',')})` : String(value);
}

export function Capsule({ component, editing, interacting }: ScreenRendererProps) {
    const option = { ...defaults, ...component.option }, rows = useMemo(() => namedValues(component), [component]);
    const events = useComponentEvent(component), interactive = !editing || Boolean(interacting), maximum = rows.length ? Math.max(...rows.map(row => row.value ?? 0)) : 0;
    const colors = Array.isArray(option.colors) && option.colors.length ? option.colors : defaults.colors, height = Math.max(0, Number(option.itemHeight ?? 10));
    const labels = [...new Set(Array.from({ length: 6 }, (_, index) => Math.ceil(index * maximum / 5)))];
    return <div className="screen-capsule-host" onClick={event => event.stopPropagation()}>
        <div className="screen-capsule-chart" style={{ paddingLeft: Number(option.paddingLeft ?? 50), paddingRight: Number(option.paddingRight ?? 50), fontSize: Number(option.valueFontSize ?? 16) }}>
            {!rows.length ? <span role="status">暂无数据</span> : <>
                <div className="screen-capsule-labels">{rows.map(row => <div key={row.dataIndex} style={{ height, lineHeight: height + 'px' }}>{display(row.name)}</div>)}<div>&nbsp;</div></div>
                <div className="screen-capsule-bars">{rows.map((row, index) => <Button key={row.dataIndex} variant="ghost" className="screen-capsule-track" style={{ height }} disabled={!interactive}
                    aria-label={display(row.name) + ': ' + display(row.rawValue)} onClick={() => { if (!editing) void events.emit('click', { name: row.name, value: row.rawValue, dataIndex: row.dataIndex, row: row.row }); }}>
                    <span className="screen-capsule-fill" style={{ width: (row.value === null || maximum === 0 ? 0 : Math.max(0, row.value / maximum) * 100) + '%', background: paint(colors[index % colors.length]) }}>
                        {option.showValue !== false && <span className="screen-capsule-value">{display(row.rawValue)}</span>}
                    </span>
                </Button>)}<div className="screen-capsule-scale">{labels.map(value => <span key={value}>{value}</span>)}</div></div>
                {option.unit ? <span className="screen-capsule-unit">{String(option.unit)}</span> : null}
            </>}
        </div>
    </div>;
}
