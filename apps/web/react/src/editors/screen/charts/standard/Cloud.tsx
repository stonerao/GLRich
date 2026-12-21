import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent } from 'react';
import { record } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../../types';
import { useComponentEvent } from '../../data/provider';
import { useRenderStatus } from '../../runtime/health';
import { display, namedValues } from './data';
import { advanceCloud, cloudFontSize, cloudPositions, type CloudWord } from './geometry';
import { dynamicCloudPalette, readDynamicCloudControls } from './dynamic-cloud/model';
import { cloudPaint } from './dynamic-cloud/paint';
import { resolveChartTheme } from '../../runtime/echarts/options';
import './styles.css';

function titleOffset(value: unknown, fallback: number) {
    if (value === undefined || value === null) return fallback;
    const text = String(value).trim();
    return /^-?\d+(?:\.\d+)?$/.test(text) ? Number(text) : text;
}

export function WordCloud({ component, canvas: canvasConfig, editing, interacting, previewing }: ScreenRendererProps) {
    const option = { ...component.option, ...readDynamicCloudControls(component.option) }, events = useComponentEvent(component), canvas = useRef<HTMLCanvasElement>(null), host = useRef<HTMLDivElement>(null), words = useRef<CloudWord[]>([]), pointer = useRef<{ x: number; y: number } | undefined>(undefined), [size, setSize] = useState({ width: component.attr.w, height: component.attr.h }), [tooltip, setTooltip] = useState<{ word: CloudWord; x: number; y: number } | null>(null), [error, setError] = useState('');
    const rows = useMemo(() => namedValues(component).filter(row => row.name !== null && row.name !== undefined && String(row.name).trim()).slice(0, Math.max(0, Number(option.displayCount ?? 20))).map(row => ({ ...row, name: String(row.name) })), [component, option.displayCount]);
    const font = String(option.fontFamily || 'Microsoft YaHei'), weight = String(option.fontWeight || 'normal'), mode = String(option.animationType || 'sphere');
    const colors = dynamicCloudPalette(option, resolveChartTheme(component, canvasConfig).color);
    const paletteKey = JSON.stringify(colors), title = record(record(option.mixed25D).title), titlePosition = String(title.position || 'left');
    const titleStyle: CSSProperties = { color: String(title.color || '#bcd3eb'), fontSize: Number(title.fontSize || 24), fontWeight: String(title.fontWeight || 'normal'), top: titleOffset(title.top, 15),
        ...(titlePosition === 'center' ? { left: '50%', transform: 'translateX(-50%)' } : titlePosition === 'right' ? { right: titleOffset(title.right, 30) } : { left: titleOffset(title.left, 30) }) };
    useRenderStatus(error);
    useEffect(() => {
        const element = host.current; if (!element) return;
        const update = () => setSize({ width: Math.max(1, element.clientWidth || component.attr.w), height: Math.max(1, element.clientHeight || component.attr.h) });
        const observer = new ResizeObserver(update); observer.observe(element); update(); return () => observer.disconnect();
    }, [component.attr.w, component.attr.h]);
    useEffect(() => {
        const element = canvas.current, container = host.current, context = element?.getContext('2d');
        if (!element || !container || !context) { setError('无法创建词云画布'); return; }
        setError(''); setTooltip(null);
        const scale = Math.min(2, Math.max(1, window.devicePixelRatio || 1)); element.width = Math.round(size.width * scale); element.height = Math.round(size.height * scale); context.setTransform(scale, 0, 0, scale, 0, 0);
        const minimum = Math.max(1, Number(option.minFontSize ?? 12)), maximum = Math.max(minimum, Number(option.maxFontSize ?? 40));
        words.current = cloudPositions(rows, size.width, size.height, mode, minimum, maximum, JSON.parse(paletteKey) as unknown[]);
        let frame: number | undefined, visible = true, previous = 0;
        const draw = () => { context.clearRect(0, 0, size.width, size.height); for (const word of [...words.current].sort((a, b) => a.z - b.z)) {
            context.save(); context.globalAlpha = word.alpha;
            const fontSize = cloudFontSize(word), x = size.width / 2 + word.x, y = size.height / 2 + word.y;
            context.font = `${weight} ${fontSize}px ${font}`; context.textAlign = 'center'; context.textBaseline = 'middle';
            if (typeof word.color === 'string' && !word.color.includes('gradient(')) context.fillStyle = word.color;
            else {
                const width = context.measureText(word.name).width;
                context.fillStyle = cloudPaint(context, word.color, { x: x - width / 2, y: y - fontSize / 2, width, height: fontSize });
            }
            context.fillText(word.name, x, y); context.restore();
        } };
        const stop = () => { if (frame !== undefined) cancelAnimationFrame(frame); frame = undefined; previous = 0; };
        const tick = (time: number) => { frame = undefined; advanceCloud(words.current, mode, size.width, size.height, Number(option.animationSpeed ?? 500), previous ? time - previous : 0, pointer.current); previous = time; draw(); frame = requestAnimationFrame(tick); };
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const start = () => { stop(); if ((previewing || (!editing || interacting) && events.enabled) && visible && !document.hidden && !media.matches && rows.length) frame = requestAnimationFrame(tick); };
        const observer = new IntersectionObserver(entries => { visible = entries.some(entry => entry.isIntersecting); start(); }); observer.observe(container);
        document.addEventListener('visibilitychange', start); media.addEventListener('change', start); draw(); start();
        return () => { stop(); observer.disconnect(); document.removeEventListener('visibilitychange', start); media.removeEventListener('change', start); words.current = []; pointer.current = undefined; context.clearRect(0, 0, size.width, size.height); };
    }, [rows, size, mode, option.minFontSize, option.maxFontSize, option.animationSpeed, paletteKey, font, weight, editing, interacting, previewing, events.enabled]);
    const hit = (event: MouseEvent<HTMLCanvasElement>) => {
        const element = canvas.current, context = element?.getContext('2d'); if (!element || !context) return null;
        const bounds = element.getBoundingClientRect(), x = (event.clientX - bounds.left) * size.width / Math.max(1, bounds.width), y = (event.clientY - bounds.top) * size.height / Math.max(1, bounds.height);
        pointer.current = { x, y };
        for (const word of [...words.current].sort((a, b) => b.z - a.z)) { const height = cloudFontSize(word); context.font = `${weight} ${height}px ${font}`; const width = context.measureText(word.name).width;
            if (Math.abs(x - size.width / 2 - word.x) <= width / 2 && Math.abs(y - size.height / 2 - word.y) <= height / 2) return { word, x, y };
        }
        return null;
    };
    return <div ref={host} className="screen-word-cloud" onClick={event => event.stopPropagation()}>
        {title.show === true && <div className="screen-cloud-title" style={titleStyle}>{String(title.text || '图表标题')}</div>}
        <canvas ref={canvas} role="img" aria-label={component.chartConfig?.title || '动态词云'} onPointerMove={event => { const result = hit(event); setTooltip(option.showTooltip !== false ? result : null); }} onPointerLeave={() => { pointer.current = undefined; setTooltip(null); }} onClick={event => { if (editing) return; const result = hit(event); if (result) void events.emit('click', { name: result.word.name, value: result.word.value, rawValue: result.word.rawValue, dataIndex: result.word.dataIndex, row: result.word.row }); }} />
        {!rows.length && <span className="screen-chart-overlay" role="status">暂无数据</span>}
        {tooltip && <span className="screen-cloud-tooltip" role="tooltip" style={{ left: Math.min(size.width - 100, Math.max(0, tooltip.x)), top: Math.min(size.height - 30, Math.max(0, tooltip.y + 12)) }}>{tooltip.word.name}: {display(tooltip.word.value)}</span>}
        {error && <span role="alert">{error}</span>}
    </div>;
}
