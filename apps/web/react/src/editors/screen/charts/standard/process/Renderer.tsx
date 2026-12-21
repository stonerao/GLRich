import { useId } from 'react';
import { readPath, record } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../../types';
import { option as defaults } from '../../../components/Charts/Mores/Process/defaults';
import { display, scalarCell } from '../data';
import './renderer.css';

export function Progress({ component, dataState }: ScreenRendererProps) {
    const gradientId = 'screen-process-' + useId().replace(/:/g, ''), option = { ...defaults, ...component.option };
    const cell = scalarCell(component), source = cell.path ? readPath(component.option, cell.path) : null;
    const value = dataState?.remote && typeof source === 'string' && cell.value !== null ? Number(cell.value.toFixed(2)) : cell.value;
    const text = value === null ? '—' : display(value) + ' ' + String(option.unit ?? '%');
    const line = option.type === 'line', dashboard = option.type === 'dashboard', inside = option.indicatorPlacement === 'inside';
    const size = Number(option.indicatorTextSize ?? 34), textStyle = { color: String(option.indicatorTextColor || '#fff'), fontSize: size };
    const stops = record(option.color).stops, gradient = Array.isArray(stops) && stops.length >= 2 ? [String(stops[0]), String(stops[1])] : null;
    const color = gradient ? `url(#${gradientId})` : String(option.color || defaults.color), lineColor = gradient ? `linear-gradient(to right, ${gradient[0]}, ${gradient[1]})` : color;
    const rail = String(option.railColor || defaults.railColor), offset = Number(option.offsetDegree ?? 0), gap = dashboard ? 75 : 0, length = 2 * Math.PI * 50 - gap;
    const path = 'M 53.5,53.5 m 0,50 a 50,50 0 1 1 0,-100 a 50,50 0 1 1 0,100';
    return <div className="screen-process-host"><div className={'screen-process ' + (line ? 'screen-process--line' : 'screen-process--circle')}
        data-processing={line && Boolean(option.processing) || undefined} role="progressbar" aria-label={String(component.chartConfig?.title || '进度条') + ': ' + text}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={value === null ? undefined : Math.max(0, Math.min(100, value))}>
        {line ? <><div className="screen-process-rail" style={{ background: rail, height: component.attr.h, borderRadius: component.attr.h / 2 }}>
            <div className="screen-process-fill" style={{ background: lineColor, maxWidth: (value ?? 0) + '%', lineHeight: component.attr.h + 'px', borderRadius: component.attr.h / 2 }}>
                {inside && <div className="screen-process-inside" style={textStyle}>{text}</div>}
            </div>
        </div>{!inside && <span className="screen-process-outside" style={textStyle}>{text}</span>}</> : <>
            <svg viewBox="0 0 107 107" aria-hidden="true">
                {gradient && <defs><linearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%"><stop offset="0%" stopColor={gradient[0]} /><stop offset="100%" stopColor={gradient[1]} /></linearGradient></defs>}
                <path d={path} fill="none" stroke={rail} strokeWidth="7" strokeLinecap="round" style={{ strokeDasharray: length + 'px 800px', strokeDashoffset: -gap / 2 + 'px' }} />
                <path className="screen-process-circle-fill" d={path} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" style={{ strokeDasharray: (value ?? 0) / 100 * length + 'px 800px', strokeDashoffset: -gap / 2 + 'px', opacity: value === null || value === 0 ? 0 : undefined, transform: offset ? `rotate(${offset}deg)` : undefined, transformOrigin: offset ? 'center' : undefined }} />
            </svg>
            <span className="screen-process-center" style={textStyle}>{text}</span>
        </>}
    </div></div>;
}
