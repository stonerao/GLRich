import { useId, useRef, type CSSProperties } from 'react';
import type { ScreenRendererProps } from '../../types';
import { useComponentEvent } from '../../data/provider';
import { useDepthVisibility } from '../../charts/depth/visibility';
import { coordinateModel } from './model';
import './styles.css';

export function RadarRenderer({ component, editing, dataState }: ScreenRendererProps) {
    const host = useRef<HTMLDivElement>(null),
        id = useId(),
        visibility = useDepthVisibility(host),
        events = useComponentEvent(component),
        pending = dataState?.remote && (dataState.loading || dataState.error);
    const model = coordinateModel(
            pending ? { ...component, option: { ...component.option, dataset: null } } : component
        ),
        {
            option,
            width,
            height,
            centerX: cx,
            centerY: cy,
            axisLength: axis,
            radius,
            point
        } = model;
    const gradient = 'coordinate-' + id.replace(/[^a-zA-Z0-9_-]/g, ''),
        active = !editing && events.enabled && visibility.visible && !visibility.reducedMotion;
    return (
        <div
            ref={host}
            className="screen-coordinate"
            data-indicator-kind="RadarCoordinate"
            style={{ '--indicator-play': active ? 'running' : 'paused' } as CSSProperties}
        >
            <svg
                width={width}
                height={height}
                viewBox={`0 0 ${width} ${height}`}
                role="img"
                aria-label={component.chartConfig?.title || '雷达坐标'}
            >
                <defs>
                    <linearGradient id={gradient} x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor={option.ringColorStart} />
                        <stop offset="100%" stopColor={option.ringColorEnd} />
                    </linearGradient>
                </defs>
                {option.circleShow &&
                    Array.from(
                        { length: Math.max(0, Math.floor(option.circleCount)) },
                        (_, index) => (
                            <circle
                                key={index}
                                cx={cx}
                                cy={cy}
                                r={
                                    (Math.max(0, option.ringRadius - option.ringWidth) *
                                        (index + 1)) /
                                    (option.circleCount + 1)
                                }
                                fill="none"
                                stroke={option.circleColor}
                                strokeWidth={option.circleWidth}
                            />
                        )
                    )}
                {option.ringShow && (
                    <circle
                        cx={cx}
                        cy={cy}
                        r={radius}
                        fill="none"
                        stroke={option.ringBgColor}
                        strokeWidth={option.ringWidth}
                    />
                )}
                {option.ringShow && model.ringOffset !== null && (
                    <circle
                        cx={cx}
                        cy={cy}
                        r={radius}
                        fill="none"
                        stroke={`url(#${gradient})`}
                        strokeWidth={option.ringWidth}
                        strokeDasharray={model.circumference}
                        strokeDashoffset={model.ringOffset}
                        strokeLinecap="round"
                        transform={`rotate(90 ${cx} ${cy})`}
                    />
                )}
                {option.ringShow && option.ringDotShow && model.ringDot && (
                    <circle
                        cx={model.ringDot.x}
                        cy={model.ringDot.y}
                        r={option.ringDotSize / 2}
                        fill={option.ringDotColor}
                    />
                )}
                <line
                    x1={cx - axis}
                    y1={cy}
                    x2={cx + axis}
                    y2={cy}
                    stroke={option.axisColor}
                    strokeWidth={option.axisWidth}
                />
                <line
                    x1={cx}
                    y1={cy + axis}
                    x2={cx}
                    y2={cy - axis}
                    stroke={option.axisColor}
                    strokeWidth={option.axisWidth}
                />
                {option.showArrow && (
                    <>
                        <polygon
                            points={`${cx + axis},${cy} ${cx + axis - 8},${cy - 4} ${cx + axis - 8},${cy + 4}`}
                            fill={option.axisColor}
                        />
                        <polygon
                            points={`${cx},${cy - axis} ${cx - 4},${cy - axis + 8} ${cx + 4},${cy - axis + 8}`}
                            fill={option.axisColor}
                        />
                    </>
                )}
                {point && (
                    <g>
                        <title>
                            {String(option.xAxisLabel)}：{String(model.rawX)}；
                            {String(option.yAxisLabel)}：{String(model.rawY)}
                        </title>
                        {option.dotGlow && (
                            <circle
                                className="screen-coordinate-glow"
                                cx={point.x}
                                cy={point.y}
                                r={option.dotSize / 2 + option.dotGlowSize}
                                fill={option.dotGlowColor}
                            />
                        )}
                        <circle
                            cx={point.x}
                            cy={point.y}
                            r={option.dotSize / 2}
                            fill={option.dotColor}
                        />
                    </g>
                )}
                <text
                    x={cx - axis - 10}
                    y={cy}
                    fill={option.xAxisColor}
                    fontSize={option.xAxisFontSize}
                    textAnchor="end"
                    dominantBaseline="middle"
                >
                    {String(option.xAxisLabel)}
                </text>
                <text
                    x={cx}
                    y={cy - axis - 20}
                    fill={option.yAxisColor}
                    fontSize={option.yAxisFontSize}
                    textAnchor="middle"
                >
                    {String(option.yAxisLabel)}
                </text>
            </svg>
            {!point && (
                <span role="status">
                    {dataState?.error
                        ? '坐标来源不可用'
                        : pending
                          ? '正在加载坐标'
                          : !model.range
                            ? '坐标量程需大于 0'
                            : '坐标缺测'}
                </span>
            )}
        </div>
    );
}
